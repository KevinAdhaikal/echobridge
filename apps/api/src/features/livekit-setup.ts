import type { Database } from 'bun:sqlite'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { accessSync, constants } from 'node:fs'
import { chmod, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { Elysia } from 'elysia'
import { RoomServiceClient } from 'livekit-server-sdk'
import { validateGeminiKey } from './gemini'

export const setupSchema = `
  CREATE TABLE IF NOT EXISTS installation (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    mode TEXT NOT NULL CHECK (mode IN ('local', 'remote')),
    url TEXT NOT NULL,
    api_key TEXT NOT NULL,
    secret TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS gemini_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    api_key TEXT NOT NULL
  );
`

type LiveKitSettings = { mode: 'local' | 'remote'; url: string; api_key: string; secret: string }

function roomService({ url, api_key, secret }: LiveKitSettings, timeout = 10) {
  return new RoomServiceClient(url.replace(/^ws/, 'http'), api_key, secret, {
    requestTimeout: timeout,
    failover: false,
  })
}

export type LiveKitConnection = LiveKitSettings & { rooms: RoomServiceClient }

const liveKitVersion = '1.14.1'
const linuxAssets: Record<string, { arch: string; sha256: string }> = {
  x64: { arch: 'amd64', sha256: '29343c0fec9fd0ef87e68fd339eb7aae4b8c9c22217db7b5695bb0290f91eb54' },
  arm64: { arch: 'arm64', sha256: 'b1c0e69aee187f43b31bf819abd269458a1d592cea10a6b2e7b839739740d21b' },
}
const asset = process.platform === 'linux' ? linuxAssets[process.arch] : undefined

function existingBinary(installedPath?: string) {
  if (installedPath) {
    try {
      accessSync(installedPath, constants.X_OK)
      return installedPath
    } catch {
      // A system installation is also supported.
    }
  }
  return Bun.which('livekit-server')
}

async function downloadLocal(installedPath: string) {
  if (!asset) throw new Error('LiveKit is unavailable for automatic installation on this server.')
  const name = `livekit_${liveKitVersion}_linux_${asset.arch}.tar.gz`
  const response = await fetch(`https://github.com/livekit/livekit/releases/download/v${liveKitVersion}/${name}`, {
    signal: AbortSignal.timeout(90_000),
  })
  if (!response.ok) throw new Error('Could not download LiveKit.')
  const bytes = await response.bytes()
  if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256) {
    throw new Error('The LiveKit download did not pass verification.')
  }
  const binary = (await new Bun.Archive(bytes).files('livekit-server')).get('livekit-server')
  if (!binary) throw new Error('The LiveKit release did not contain the server executable.')
  const staged = `${installedPath}.${randomBytes(8).toString('hex')}.tmp`
  try {
    await Bun.write(staged, binary)
    await chmod(staged, 0o700)
    await rename(staged, installedPath)
  } finally {
    await unlink(staged).catch(() => {})
  }
  return installedPath
}

function remoteSettings(input: Record<string, unknown>): LiveKitSettings | null {
  const { url, apiKey, apiSecret } = input
  if (typeof url !== 'string' || url.length > 2048 || typeof apiKey !== 'string' || typeof apiSecret !== 'string' ||
      !apiKey.trim() || apiKey.length > 256 || !apiSecret.trim() || apiSecret.length > 512) return null
  try {
    const address = new URL(url.trim())
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname)
    if ((address.protocol !== 'wss:' && !(address.protocol === 'ws:' && loopback)) ||
        address.username || address.password || address.search || address.hash) return null
    return {
      mode: 'remote', url: address.href.replace(/\/$/, ''),
      api_key: apiKey.trim(), secret: apiSecret.trim(),
    }
  } catch {
    return null
  }
}

export function liveKitSetup(db: Database, dataDirectory?: string) {
  const installedPath = dataDirectory && join(dataDirectory, 'livekit-server')
  const saved = db.query<LiveKitSettings, []>('SELECT mode, url, api_key, secret FROM installation WHERE id = 1').get()
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: apiKey, LIVEKIT_API_SECRET: secret } = Bun.env
  const settings = saved ?? (url && apiKey && secret && /^wss?:\/\//.test(url)
    ? { mode: 'remote' as const, url, api_key: apiKey, secret }
    : null)
  let connection: LiveKitConnection | null = settings && { ...settings, rooms: roomService(settings) }
  let geminiKey = Bun.env.GEMINI_API_KEY?.trim() ||
    db.query<{ api_key: string }, []>('SELECT api_key FROM gemini_settings WHERE id = 1').get()?.api_key
  let setupCode = connection && geminiKey ? null : randomBytes(24).toString('base64url')
  let configuring = false
  let localProcess: ReturnType<typeof launchLocal> | undefined

  function launchLocal(binary: string, config: LiveKitSettings) {
    return Bun.spawn([binary, '--bind', '127.0.0.1'], {
      stdin: 'ignore', stdout: 'inherit', stderr: 'inherit',
      env: {
        PATH: Bun.env.PATH,
        LIVEKIT_CONFIG: JSON.stringify({
          port: 7880,
          rtc: { tcp_port: 7881, udp_port: 7882, use_external_ip: Bun.env.LIVEKIT_USE_EXTERNAL_IP === 'true' },
          room: { auto_create: false },
          keys: { [config.api_key]: config.secret },
        }),
      },
    })
  }

  async function stop() {
    const child = localProcess
    localProcess = undefined
    if (!child || child.exitCode !== null || child.signalCode !== null) return
    child.kill('SIGINT')
    await Promise.race([child.exited, Bun.sleep(1500)])
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    await child.exited
  }

  async function startLocal(config: LiveKitSettings, binary: string) {
    const child = launchLocal(binary, config)
    localProcess = child
    const rooms = roomService(config, 1)
    for (let attempt = 0; attempt < 20; attempt++) {
      if (child.exitCode !== null || child.signalCode !== null) break
      try {
        await rooms.listRooms()
        return
      } catch {
        await Bun.sleep(200)
      }
    }
    await stop()
    throw new Error('Local LiveKit could not start. Check that ports 7880, 7881, and 7882 are free.')
  }

  async function start() {
    if (connection?.mode !== 'local') return
    const binary = existingBinary(installedPath)
    if (!binary) throw new Error('The local LiveKit executable is missing.')
    await startLocal(connection, binary)
  }

  function validSetupCode(input: unknown) {
    const code = typeof input === 'string' ? input.trim() : ''
    return setupCode && Buffer.byteLength(code) === setupCode.length &&
      timingSafeEqual(Buffer.from(code), Buffer.from(setupCode))
  }

  function saveGeminiKey(key: string) {
    db.query('INSERT INTO gemini_settings (id, api_key) VALUES (1, ?)').run(key)
  }

  function finishGeminiSetup(key: string) {
    geminiKey = key
    setupCode = null
  }

  const routes = new Elysia({ prefix: '/api/setup' })
    .get('', ({ set }) => {
      set.headers['Cache-Control'] = 'no-store'
      const binary = !connection && existingBinary(installedPath)
      return {
        required: !connection,
        database: 'sqlite',
        localAvailable: Boolean(binary || (!connection && installedPath && asset)),
        localDownload: Boolean(!connection && !binary && installedPath && asset),
        geminiAvailable: Boolean(geminiKey),
      }
    })
    .post('', async ({ body, set }) => {
      set.headers['Cache-Control'] = 'no-store'
      if (connection || configuring) {
        set.status = 409
        return { error: connection ? 'EchoBridge is already configured.' : 'Setup is already running.' }
      }
      const input = body as Record<string, unknown> | null
      if (!validSetupCode(input?.code)) {
        set.status = 403
        return { error: 'Enter the setup code shown in the EchoBridge terminal.' }
      }

      const config = input?.mode === 'local'
        ? { mode: 'local' as const, url: 'ws://127.0.0.1:7880', api_key: 'echobridge-local', secret: randomBytes(32).toString('hex') }
        : input?.mode === 'remote' ? remoteSettings(input) : null
      if (!config) {
        set.status = 400
        return { error: 'Enter a LiveKit WebSocket URL, API key, and API secret. Use wss:// for a remote server.' }
      }
      const newGeminiKey = typeof input?.geminiApiKey === 'string' ? input.geminiApiKey.trim() : ''
      if (newGeminiKey.length > 512) {
        set.status = 400
        return { error: 'Enter a valid Gemini API key.' }
      }

      configuring = true
      try {
        if (newGeminiKey && !geminiKey) {
          try {
            await validateGeminiKey(newGeminiKey)
          } catch (error) {
            set.status = 400
            return { error: (error as Error).message }
          }
        }
        if (config.mode === 'local') {
          let binary = existingBinary(installedPath)
          if (!binary && installedPath && asset) binary = await downloadLocal(installedPath)
          if (!binary) {
            set.status = 400
            return { error: 'Connect an existing LiveKit server or install LiveKit on this computer first.' }
          }
          await startLocal(config, binary)
        } else {
          await roomService(config, 5).listRooms()
        }
        db.transaction(() => {
          db.query('INSERT INTO installation (id, mode, url, api_key, secret) VALUES (1, ?, ?, ?, ?)')
            .run(config.mode, config.url, config.api_key, config.secret)
          if (newGeminiKey && !geminiKey) saveGeminiKey(newGeminiKey)
        })()
        connection = { ...config, rooms: roomService(config) }
        if (newGeminiKey && !geminiKey) finishGeminiSetup(newGeminiKey)
        else if (geminiKey) setupCode = null
        return { configured: true }
      } catch (error) {
        if (config.mode === 'local') await stop()
        set.status = 502
        return {
          error: config.mode === 'local' && error instanceof Error
            ? error.message
            : 'Could not connect to LiveKit. Check the URL and API credentials.',
        }
      } finally {
        configuring = false
      }
    })
    .post('/gemini', async ({ body, set }) => {
      set.headers['Cache-Control'] = 'no-store'
      if (!connection || geminiKey || configuring) {
        set.status = 409
        return { error: 'Gemini setup is not available.' }
      }
      const input = body as { code?: unknown; geminiApiKey?: unknown } | null
      if (!validSetupCode(input?.code)) {
        set.status = 403
        return { error: 'Enter the setup code shown in the EchoBridge terminal.' }
      }
      const key = typeof input?.geminiApiKey === 'string' ? input.geminiApiKey.trim() : ''
      if (!key || key.length > 512) {
        set.status = 400
        return { error: 'Enter a valid Gemini API key.' }
      }
      configuring = true
      try {
        await validateGeminiKey(key)
        saveGeminiKey(key)
        finishGeminiSetup(key)
        return { configured: true }
      } catch (error) {
        set.status = 400
        return { error: (error as Error).message }
      } finally {
        configuring = false
      }
    })

  return { routes, start, stop, connection: () => connection, code: () => setupCode, geminiKey: () => geminiKey }
}

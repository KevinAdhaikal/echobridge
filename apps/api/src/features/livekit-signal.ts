import { Elysia } from 'elysia'

export const signalPath = '/livekit'

export function localSignalTarget(url?: string) {
  if (!url) return null
  try {
    const target = new URL(url)
    if (!['ws:', 'wss:'].includes(target.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
        target.username || target.password || target.hash || target.search) return null
    return target
  } catch {
    return null
  }
}

type SignalSocket = Bun.ServerWebSocket<unknown>
const maxBuffer = 1024 * 1024

function signalHandlers(target: URL) {
  let upstream: WebSocket | undefined
  let handshake: ReturnType<typeof setTimeout> | undefined
  let pendingBytes = 0
  const pending: Array<string | Buffer> = []
  return {
    open(ws: SignalSocket) {
      try {
        const socket = new WebSocket(target)
        upstream = socket
        socket.binaryType = 'arraybuffer'
        handshake = setTimeout(() => ws.close(1011, 'LiveKit connection timed out'), 8000).unref()
        socket.onopen = () => {
          clearTimeout(handshake)
          for (const message of pending) socket.send(message)
          pending.length = 0
          pendingBytes = 0
        }
        socket.onmessage = ({ data }) => {
          if (ws.send(data) <= 0) ws.close(1011, 'LiveKit signaling stalled')
        }
        socket.onerror = () => ws.close(1011, 'Could not reach LiveKit')
        socket.onclose = ({ code }) => ws.close(code === 1000 ? 1000 : 1011)
      } catch {
        ws.close(1011, 'Could not reach LiveKit')
      }
    },
    message(ws: SignalSocket, message: string | Buffer) {
      if (upstream?.readyState === WebSocket.OPEN && upstream.bufferedAmount < maxBuffer) {
        upstream.send(message)
      } else if (upstream?.readyState === WebSocket.CONNECTING && pendingBytes + Buffer.byteLength(message) <= maxBuffer) {
        pendingBytes += Buffer.byteLength(message)
        pending.push(message)
      } else {
        ws.close(1011, 'LiveKit signaling stalled')
      }
    },
    close() {
      clearTimeout(handshake)
      pending.length = 0
      upstream?.close()
    },
  }
}

export function liveKitSignalRoutes(connectionUrl: () => string | undefined) {
  const routes = new Elysia({ prefix: signalPath })

  function createTarget(request: Request) {
    const target = localSignalTarget(connectionUrl())
    if (!target) return null
    const incoming = new URL(request.url)
    target.pathname = target.pathname.replace(/\/$/, '') + incoming.pathname.slice(signalPath.length)
    target.search = incoming.search
    return target
  }

  for (const path of ['/rtc', '/rtc/v1']) {
    routes.route('WS', path, ({ request, server, set }) => {
      const target = createTarget(request)
      if (!target) {
        set.status = 404
        return
      }
      if (!server?.upgrade(request, { data: signalHandlers(target) })) {
        set.status = 400
        return 'Expected a WebSocket connection.'
      }
    })
    routes.get(path + '/validate', async ({ request, set }) => {
      const target = createTarget(request)
      if (!target) {
        set.status = 404
        return
      }
      target.protocol = target.protocol === 'wss:' ? 'https:' : 'http:'
      const authorization = request.headers.get('authorization')
      try {
        return await fetch(target, {
          headers: authorization ? { Authorization: authorization } : {},
          redirect: 'error',
          signal: AbortSignal.timeout(3000),
        })
      } catch {
        set.status = 502
        return 'Could not reach LiveKit.'
      }
    })
  }

  return routes
}

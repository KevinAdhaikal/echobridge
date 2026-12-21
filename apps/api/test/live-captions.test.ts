import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { once } from 'node:events'
import { setDefaultBaseUrls } from '@google/genai'
import { Elysia } from 'elysia'
import { liveCaptionRoutes } from '../src/features/live-captions'

async function nextMessage(socket: WebSocket) {
  const [event] = await once(socket, 'message') as [MessageEvent<string>]
  return JSON.parse(event.data)
}

test('streams captions only to call participants in their own saved languages', async () => {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, preferred_language TEXT NOT NULL);
    CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL);
    CREATE TABLE voice_calls (
      id TEXT PRIMARY KEY, caller_id INTEGER, recipient_id INTEGER, caller_session TEXT, recipient_session TEXT,
      caller_until INTEGER, recipient_until INTEGER
    );
    INSERT INTO users VALUES (1, 'id'), (2, 'en'), (3, 'de');
    INSERT INTO sessions VALUES ('alice', 1), ('bob', 2), ('other', 3), ('alternate', 1);
  `)
  const expiry = Date.now() + 30_000
  db.run('INSERT INTO voice_calls VALUES (?, 1, 2, ?, ?, ?, ?)', ['test-call', 'alice', 'bob', expiry, expiry])

  const prompts: string[] = []
  const provider = Bun.serve<{ language?: string }>({
    hostname: '127.0.0.1', port: 0,
    fetch(request, server) {
      if (server.upgrade(request, { data: {} })) return
      return new Response('Expected WebSocket', { status: 400 })
    },
    websocket: {
      message(ws, raw) {
        const message = JSON.parse(String(raw))
        if (message.setup) {
          const prompt = message.setup.systemInstruction.parts[0].text
          prompts.push(prompt)
          ws.data.language = prompt.includes('into Indonesian as JSON') ? 'Indonesian' : 'English'
          ws.send(JSON.stringify({ setupComplete: {} }))
        } else if (message.realtimeInput?.audio) {
          const args = { transcript: 'Original phrase', translation: `Translation in ${ws.data.language}` }
          ws.send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'first', name: 'publish_caption', args }] } }))
        }
      },
    },
  })

  setDefaultBaseUrls({ geminiUrl: provider.url.origin })
  const app = new Elysia().use(liveCaptionRoutes(db, () => 'gemini-test-key')).listen({ hostname: '127.0.0.1', port: 0 })
  const open = (token: string) => {
    const socket = new WebSocket(`ws://127.0.0.1:${app.server!.port}/api/voice-calls/test-call/captions`)
    socket.addEventListener('open', () => socket.send(JSON.stringify({ token })), { once: true })
    return socket
  }

  const outsider = open('other')
  const wrongSession = open('alternate')
  try {
    expect((await nextMessage(outsider)).type).toBe('error')
    expect((await nextMessage(wrongSession)).type).toBe('error')
    expect(prompts).toHaveLength(0)
    for (const [token, language] of [['alice', 'Indonesian'], ['bob', 'English']]) {
      const socket = open(token!)
      try {
        expect(await nextMessage(socket)).toEqual({ type: 'ready', language })
        const pending = nextMessage(socket)
        socket.send(new Uint8Array(3200))
        expect(await pending).toEqual({
          type: 'caption', transcript: 'Original phrase', translation: `Translation in ${language}`,
        })
        expect(prompts.at(-1)).toContain(`into ${language} as JSON`)
      } finally {
        socket.close()
      }
    }
  } finally {
    outsider.close()
    wrongSession.close()
    await app.stop(true)
    await provider.stop(true)
    setDefaultBaseUrls({})
    db.close()
  }
}, 10_000)

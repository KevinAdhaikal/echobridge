import type { Database } from 'bun:sqlite'
import { Elysia } from 'elysia'
import { startGeminiCaptions } from './gemini'

type CaptionConnection = {
  authorize: (message: unknown) => void
  close: () => void
  write?: (audio: Uint8Array) => void
  authorized: boolean
}

const languageNames = new Intl.DisplayNames(['en'], { type: 'language' })

function captionLanguage(code: string) {
  try {
    return /^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}$/i.test(code) ? languageNames.of(code) ?? 'English' : 'English'
  } catch {
    return 'English'
  }
}

export function liveCaptionRoutes(db: Database, geminiKey: () => string | undefined) {
  const sockets = new WeakMap<object, CaptionConnection>()
  const listeners = new Map<string, CaptionConnection>()
  const listener = db.query<{ id: number; preferred_language: string }, [string, string, number]>(`
    SELECT users.id, users.preferred_language
    FROM voice_calls
    JOIN sessions ON sessions.token = ?2
    JOIN users ON users.id = sessions.user_id
    WHERE voice_calls.id = ?1 AND recipient_session IS NOT NULL
      AND ((caller_session = ?2 AND caller_id = users.id) OR (recipient_session = ?2 AND recipient_id = users.id))
      AND caller_until > ?3 AND recipient_until > ?3
  `)

  return new Elysia().ws('/api/voice-calls/:id/captions', {
    open(ws) {
      let upstream: ReturnType<typeof startGeminiCaptions> | undefined
      let slot: string | undefined
      let checkCall: ReturnType<typeof setInterval> | undefined
      let budget = 64_000
      let lastAudio = Date.now()
      let closed = false
      const cleanup = () => {
        if (closed) return false
        closed = true
        clearTimeout(startup)
        clearInterval(checkCall)
        upstream?.close()
        if (slot && listeners.get(slot) === connection) listeners.delete(slot)
        sockets.delete(ws.raw)
        return true
      }
      const disconnect = (code: number, error?: string) => {
        if (!cleanup()) return
        if (error) ws.send({ type: 'error', message: error })
        ws.close(code)
      }
      const startup = setTimeout(() => disconnect(1011, 'Could not start live captions.'), 12_000).unref()
      const connection: CaptionConnection = {
        authorized: false,
        close: () => { cleanup() },
        authorize(message) {
          const token = message && typeof message === 'object' && 'token' in message ? message.token : undefined
          const callId = ws.data.params.id
          const user = typeof token === 'string' && token.length <= 128 && listener.get(callId, token, Date.now())
          if (!user || typeof token !== 'string') {
            disconnect(1008, 'An active call is required for live captions.')
            return
          }
          const key = geminiKey()
          if (!key) {
            disconnect(1008, 'Gemini has not been configured for this installation.')
            return
          }
          connection.authorized = true
          slot = `${callId}:${user.id}`
          if (listeners.has(slot)) {
            disconnect(1008, 'Live captions are already running in another tab.')
            return
          }
          listeners.set(slot, connection)
          const language = captionLanguage(user.preferred_language)
          checkCall = setInterval(() => {
            const current = listener.get(callId, token, Date.now())
            if (!current) disconnect(1000)
            else if (current.preferred_language !== user.preferred_language) disconnect(1012)
          }, 2000).unref()
          upstream = startGeminiCaptions(key, language, {
            ready() {
              clearTimeout(startup)
              ws.send({ type: 'ready', language })
            },
            caption(caption) { ws.send({ type: 'caption', ...caption }) },
            unavailable() { disconnect(1011, 'Gemini Live is unavailable. Try turning live captions on again.') },
            reconnect() { disconnect(1012) },
          })
          connection.write = (audio) => {
            const now = Date.now()
            budget = Math.min(64_000, budget + (now - lastAudio) * 40)
            lastAudio = now
            if (audio.length > budget || audio.length > 6400 || audio.length % 2) {
              disconnect(1008, 'Invalid caption audio stream.')
              return
            }
            budget -= audio.length
            upstream?.write(audio)
          }
        },
      }
      sockets.set(ws.raw, connection)
    },
    message(ws, message) {
      const connection = sockets.get(ws.raw)
      if (!connection) return
      if (!connection.authorized) {
        connection.authorize(message)
      } else if (message instanceof Uint8Array) {
        connection.write?.(message)
      }
    },
    close(ws) {
      sockets.get(ws.raw)?.close()
    },
  })
}

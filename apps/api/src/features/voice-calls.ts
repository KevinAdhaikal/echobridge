import type { Database } from 'bun:sqlite'
import { Elysia } from 'elysia'
import { AccessToken, TrackSource } from 'livekit-server-sdk'
import type { LiveKitConnection } from './livekit-setup'
import { localSignalTarget, signalPath } from './livekit-signal'
import type { Authenticate } from './presence'
import type { WorkspaceEvents } from './realtime'

export const voiceCallSchema = `
  CREATE TABLE IF NOT EXISTS voice_calls (
    id TEXT PRIMARY KEY,
    caller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    caller_session TEXT NOT NULL,
    recipient_session TEXT,
    ring_until INTEGER NOT NULL,
    caller_until INTEGER NOT NULL,
    recipient_until INTEGER,
    connect_until INTEGER,
    caller_ready INTEGER NOT NULL DEFAULT 0,
    recipient_ready INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS voice_calls_caller ON voice_calls(caller_id);
  CREATE INDEX IF NOT EXISTS voice_calls_recipient ON voice_calls(recipient_id);
`

type VoiceCall = {
  id: string
  caller_id: number
  recipient_id: number
  caller_session: string
  recipient_session: string | null
  caller_until: number
  recipient_until: number | null
  started_at: number | null
  created_at: string
}
type Session = NonNullable<ReturnType<Authenticate>>

const ringTime = 35_000
const heartbeatTime = 45_000
const connectTime = 75_000

export function voiceCalls(
  db: Database,
  authenticate: Authenticate,
  events: WorkspaceEvents,
  liveKit: () => LiveKitConnection | null,
) {
  const byId = db.query<VoiceCall, [string]>('SELECT * FROM voice_calls WHERE id = ?')
  const forUser = db.query<VoiceCall, [number]>(
    'SELECT * FROM voice_calls WHERE caller_id = ?1 OR recipient_id = ?1',
  )
  const peer = db.query(`
    SELECT id, display_name, username, country, region_code, preferred_language
    FROM users WHERE id = ?
  `)

  function owns(call: VoiceCall, user: Session) {
    return call.caller_session === user.token || call.recipient_session === user.token
  }

  function canRespond(call: VoiceCall, user: Session) {
    return call.recipient_id === user.id && call.recipient_session === null
  }

  function describe(call: VoiceCall, user: Session) {
    const outgoing = call.caller_id === user.id
    return {
      id: call.id,
      direction: outgoing ? 'outgoing' : 'incoming',
      accepted: call.recipient_session !== null,
      startedAt: call.started_at,
      peer: peer.get(outgoing ? call.recipient_id : call.caller_id),
    }
  }

  function saveAndRemove(call: VoiceCall, now: number) {
    const duration = call.started_at === null ? 0 : Math.max(0, Math.floor((now - call.started_at) / 1000))
    db.query(`
      INSERT INTO calls (caller_id, recipient_id, direction, duration_seconds, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(call.caller_id, call.recipient_id, call.started_at === null ? 'missed' : 'outgoing', duration, call.created_at)
    db.query('DELETE FROM voice_calls WHERE id = ?').run(call.id)
  }

  function notifyFinished(call: VoiceCall) {
    events.publish('voice', call.caller_id, call.recipient_id)
    events.publish('history', call.caller_id, call.recipient_id)
    if (call.started_at !== null) events.contactsChanged(call.caller_id, call.recipient_id)
  }

  async function closeRoom(id: string) {
    try {
      await liveKit()?.rooms.deleteRoom(id)
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'not_found') return
      console.warn('Could not close LiveKit room', id, error instanceof Error ? error.message : error)
    }
  }

  const removeExpired = db.transaction((now: number) => {
    const expired = db.query<VoiceCall, [number]>(`
      SELECT * FROM voice_calls
      WHERE caller_until <= ?1
        OR NOT EXISTS (SELECT 1 FROM sessions WHERE token = caller_session)
        OR (recipient_session IS NULL AND ring_until <= ?1)
        OR (recipient_session IS NOT NULL AND (
          recipient_until <= ?1 OR (started_at IS NULL AND connect_until <= ?1)
          OR NOT EXISTS (SELECT 1 FROM sessions WHERE token = recipient_session)
        ))
    `).all(now)
    for (const call of expired) saveAndRemove(call, Math.min(now, call.caller_until, call.recipient_until ?? now))
    return expired
  })

  async function expire() {
    const expired = removeExpired.immediate(Date.now())
    for (const call of expired) notifyFinished(call)
    await Promise.all(expired.filter((call) => call.recipient_session).map((call) => closeRoom(call.id)))
  }

  const invite = db.transaction((caller: Session, recipient: number) => {
    const friend = db.query(`
      SELECT users.presence, EXISTS (SELECT 1 FROM connected_users WHERE user_id = users.id) AS connected
      FROM users JOIN friend_requests ON friend_requests.status = 'accepted'
        AND ((sender_id = ?1 AND receiver_id = ?2) OR (sender_id = ?2 AND receiver_id = ?1))
      WHERE users.id = ?2
    `).get(caller.id, recipient) as { presence: string; connected: number } | null
    if (!friend) return { status: 404, error: 'Friend not found.' } as const
    if (!friend.connected || !['online', 'idle'].includes(friend.presence) || forUser.get(caller.id) || forUser.get(recipient)) {
      return { status: 409, error: 'One of the participants is unavailable.' } as const
    }
    const id = crypto.randomUUID()
    const now = Date.now()
    db.query(`
      INSERT INTO voice_calls (id, caller_id, recipient_id, caller_session, ring_until, caller_until)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, caller.id, recipient, caller.token, now + ringTime, now + heartbeatTime)
    return { status: 201, call: describe(byId.get(id)!, caller) } as const
  })

  function renewCall(user: Session) {
    const call = forUser.get(user.id)
    if (!call || (!owns(call, user) && !canRespond(call, user))) return null
    if (owns(call, user)) {
      const now = Date.now()
      if (call.caller_session === user.token && call.caller_until > now && call.caller_until < now + heartbeatTime - 10_000) {
        db.query('UPDATE voice_calls SET caller_until = ? WHERE id = ?').run(now + heartbeatTime, call.id)
      }
      if (call.recipient_session === user.token && call.recipient_until !== null &&
          call.recipient_until > now && call.recipient_until < now + heartbeatTime - 10_000) {
        db.query('UPDATE voice_calls SET recipient_until = ? WHERE id = ?').run(now + heartbeatTime, call.id)
      }
    }
    return call
  }

  const routes = new Elysia({ prefix: '/api/voice-calls' })
    .post('/poll', ({ headers, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      if (!forUser.get(user.id)) return { call: null }
      void expire()
      const call = renewCall(user)
      return { call: call ? describe(call, user) : null }
    })
    .post('', ({ headers, body, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      if (!liveKit()) {
        set.status = 503
        return { error: 'Voice calling is unavailable. Configure LiveKit on the server.' }
      }
      const recipient = (body as { recipientId?: unknown } | null)?.recipientId
      if (typeof recipient !== 'number' || !Number.isSafeInteger(recipient) || recipient < 1 || recipient === user.id) {
        set.status = 400
        return { error: 'Choose one friend to call.' }
      }
      void expire()
      const result = invite.immediate(user, recipient)
      set.status = result.status
      if ('call' in result) {
        setTimeout(() => void expire(), ringTime).unref()
        events.publish('voice', user.id, recipient)
      }
      return 'error' in result ? { error: result.error } : { call: result.call }
    })
    .post('/:id/accept', ({ headers, params, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      void expire()
      const now = Date.now()
      const call = db.query<VoiceCall, [string, number, string, number, number]>(`
        UPDATE voice_calls SET recipient_session = ?3, recipient_until = ?4, connect_until = ?5
        WHERE id = ?1 AND recipient_id = ?2 AND recipient_session IS NULL
        RETURNING *
      `).get(params.id, user.id, user.token, now + heartbeatTime, now + connectTime)
      if (!call) {
        set.status = 404
        return { error: 'This invitation is no longer available.' }
      }
      events.publish('voice', call.caller_id, call.recipient_id)
      return { call: describe(call, user) }
    })
    .post('/:id/token', async ({ headers, params, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      void expire()
      const call = byId.get(params.id)
      if (!call?.recipient_session || !owns(call, user)) {
        set.status = 404
        return { error: 'This call is unavailable.' }
      }
      const connection = liveKit()
      if (!connection) {
        set.status = 503
        return { error: 'Voice calling is unavailable.' }
      }
      try {
        await connection.rooms.createRoom({ name: call.id, maxParticipants: 2, emptyTimeout: 90, departureTimeout: 15 })
        const token = new AccessToken(connection.api_key, connection.secret, { identity: String(user.id), ttl: '45s' })
        token.addGrant({
          room: call.id,
          roomJoin: true,
          canSubscribe: true,
          canPublish: true,
          canPublishSources: [TrackSource.MICROPHONE],
          canPublishData: false,
          canUpdateOwnMetadata: false,
        })
        const jwt = await token.toJwt()
        void expire()
        if (!byId.get(call.id)) {
          void closeRoom(call.id)
          set.status = 404
          return { error: 'This call has ended.' }
        }
        set.headers['Cache-Control'] = 'no-store'
        return { url: connection.url, token: jwt, signalProxy: localSignalTarget(connection.url) ? signalPath : undefined }
      } catch (error) {
        console.error('Could not open LiveKit room', call.id, error instanceof Error ? error.message : error)
        set.status = 502
        return { error: 'Could not connect to LiveKit.' }
      }
    })
    .post('/:id/ready', ({ headers, params, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      void expire()
      const previous = byId.get(params.id)
      const call = db.query<VoiceCall, [string, string, number]>(`
        UPDATE voice_calls SET
          caller_ready = caller_ready OR caller_session = ?2,
          recipient_ready = recipient_ready OR recipient_session = ?2,
          started_at = CASE
            WHEN (caller_ready OR caller_session = ?2) AND (recipient_ready OR recipient_session = ?2)
            THEN COALESCE(started_at, ?3) ELSE started_at END
        WHERE id = ?1 AND recipient_session IS NOT NULL AND (caller_session = ?2 OR recipient_session = ?2)
        RETURNING *
      `).get(params.id, user.token, Date.now())
      if (!call) {
        set.status = 404
        return { error: 'This call is unavailable.' }
      }
      if (previous?.started_at === null && call.started_at !== null) {
        events.publish('voice', call.caller_id, call.recipient_id)
        events.contactsChanged(call.caller_id, call.recipient_id)
      }
      return { call: describe(call, user) }
    })
    .post('/:id/end', ({ headers, params, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      const call = db.transaction(() => {
        const current = byId.get(params.id)
        if (!current || (!owns(current, user) && !canRespond(current, user))) return null
        saveAndRemove(current, Date.now())
        return current
      }).immediate()
      if (call) {
        notifyFinished(call)
        if (call.recipient_session) void closeRoom(call.id)
      }
      return { status: 'ended' }
    })

  return { routes, expire, renewCall }
}

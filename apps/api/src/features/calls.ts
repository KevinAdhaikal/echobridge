import type { Database } from 'bun:sqlite'
import { Elysia } from 'elysia'
import type { Authenticate } from './presence'

export const callSchema = `
  CREATE TABLE calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    caller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    direction TEXT NOT NULL CHECK (direction IN ('incoming', 'outgoing', 'missed')),
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER REFERENCES users(id) ON DELETE CASCADE,
    client_id TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(created_by, client_id)
  );

  CREATE TABLE call_transcripts (
    call_id INTEGER NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_language TEXT NOT NULL,
    target_language TEXT NOT NULL,
    entries TEXT NOT NULL,
    PRIMARY KEY (call_id, owner_id)
  );

  CREATE TABLE hidden_calls (
    call_id INTEGER NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (call_id, user_id)
  );
`

type LogEntry = {
  speaker: 'friend' | 'self'
  offsetSeconds: number
  text: string
  language: string
  status: 'translated' | 'original' | 'unavailable'
  original?: string
}

const languageCode = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9-]{2,16}$/i.test(value)
const lineText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 4000

function readTranscript(value: unknown, duration: number) {
  if (!value || typeof value !== 'object') return null
  const data = value as Record<string, unknown>
  if (!languageCode(data.sourceLanguage) || !languageCode(data.targetLanguage) ||
      !Array.isArray(data.entries) || !data.entries.length || data.entries.length > 1000) return null
  const entries: LogEntry[] = []
  for (const raw of data.entries) {
    if (!raw || typeof raw !== 'object') return null
    const { speaker, offsetSeconds, text, original, language, status } = raw as Partial<LogEntry>
    if ((speaker !== 'self' && speaker !== 'friend') || typeof offsetSeconds !== 'number' ||
        !Number.isSafeInteger(offsetSeconds) || offsetSeconds < 0 || offsetSeconds > duration ||
        !lineText(text) || !languageCode(language) ||
        (status !== 'translated' && status !== 'original' && status !== 'unavailable') ||
        (original !== undefined && !lineText(original))) return null
    entries.push({ speaker, offsetSeconds, text, language, status, original })
  }
  entries.sort((a, b) => a.offsetSeconds - b.offsetSeconds)
  return { sourceLanguage: data.sourceLanguage, targetLanguage: data.targetLanguage, entries }
}

export function callRoutes(db: Database, authenticate: Authenticate) {
  const findLog = db.query('SELECT 1 FROM call_transcripts WHERE call_id = ? AND owner_id = ?')
  const findCall = db.query('SELECT id FROM calls WHERE id = ? AND (caller_id = ? OR recipient_id = ?)')
  return new Elysia({ prefix: '/api/calls' })
    .get('', ({ headers, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      const calls = db.query(`
        SELECT calls.id, calls.caller_id, calls.recipient_id, calls.duration_seconds, calls.created_at,
          CASE WHEN calls.direction = 'missed' THEN 'missed' WHEN calls.caller_id = ?1 THEN 'outgoing' ELSE 'incoming' END AS direction,
          users.display_name, users.username, users.country, users.region_code, users.presence, users.avatar_data,
          EXISTS (SELECT 1 FROM call_transcripts WHERE call_id = calls.id AND owner_id = ?1) AS has_transcript
        FROM calls JOIN users ON users.id = CASE WHEN calls.caller_id = ?1 THEN calls.recipient_id ELSE calls.caller_id END
        WHERE (calls.caller_id = ?1 OR calls.recipient_id = ?1)
          AND NOT EXISTS (SELECT 1 FROM hidden_calls WHERE call_id = calls.id AND user_id = ?1)
        ORDER BY calls.created_at DESC, calls.id DESC
      `).all(user.id)
      return { calls }
    })
    .get('/:id/transcript', ({ headers, params, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      const saved = db.query('SELECT source_language, target_language, entries FROM call_transcripts WHERE call_id = ? AND owner_id = ?')
        .get(Number(params.id), user.id) as { source_language: string; target_language: string; entries: string } | null
      if (!saved) {
        set.status = 404
        return { error: 'No translation log is available for this call.' }
      }
      return { transcript: { sourceLanguage: saved.source_language, targetLanguage: saved.target_language, entries: JSON.parse(saved.entries) } }
    })
    .post('', ({ headers, body, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      const input = body as {
        recipientId?: number; direction?: 'incoming' | 'outgoing' | 'missed'; durationSeconds?: number;
        clientId?: string; transcript?: unknown
      } | null
      const duration = input?.durationSeconds ?? 0
      if (!input?.recipientId || !Number.isSafeInteger(input.recipientId) || input.recipientId === user.id ||
          !['incoming', 'outgoing', 'missed'].includes(input.direction ?? '') ||
          !Number.isSafeInteger(duration) || duration < 0 ||
          (input.clientId !== undefined && (typeof input.clientId !== 'string' || !/^[a-f0-9]{32}$/i.test(input.clientId)))) {
        set.status = 400
        return { error: 'Provide a valid recipient, call direction, and duration.' }
      }
      const transcript = input.transcript === undefined ? null : readTranscript(input.transcript, duration)
      if (input.transcript !== undefined && (!transcript || input.direction === 'missed')) {
        set.status = 400
        return { error: 'The translation log is invalid for this call.' }
      }
      const recipient = db.query('SELECT id FROM users WHERE id = ?').get(input.recipientId) as { id: number } | null
      if (!recipient) {
        set.status = 404
        return { error: 'Recipient not found.' }
      }
      const persist = db.transaction(() => {
        if (input.clientId) {
          const existing = db.query('SELECT id FROM calls WHERE created_by = ? AND client_id = ?')
            .get(user.id, input.clientId) as { id: number } | null
          if (existing) return { id: existing.id, hasTranscript: Boolean(findLog.get(existing.id, user.id)) }
        }
        const callerId = input.direction === 'incoming' ? recipient.id : user.id
        const recipientId = input.direction === 'incoming' ? user.id : recipient.id
        const row = db.query(`
          INSERT INTO calls (caller_id, recipient_id, direction, duration_seconds, created_by, client_id) VALUES (?, ?, ?, ?, ?, ?)
        `).run(callerId, recipientId, input.direction!, duration, user.id, input.clientId ?? null)
        const id = Number(row.lastInsertRowid)
        if (transcript) {
          db.query('INSERT INTO call_transcripts (call_id, owner_id, source_language, target_language, entries) VALUES (?, ?, ?, ?, ?)')
            .run(id, user.id, transcript.sourceLanguage, transcript.targetLanguage, JSON.stringify(transcript.entries))
        }
        return { id, hasTranscript: Boolean(transcript) }
      })
      const saved = persist()
      set.status = 201
      return saved
    })
    .delete('/:id', ({ headers, params, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      const id = Number(params.id)
      if (findCall.get(id, user.id, user.id)) {
        db.transaction(() => {
          db.query('INSERT OR IGNORE INTO hidden_calls (call_id, user_id) VALUES (?, ?)').run(id, user.id)
          db.query('DELETE FROM call_transcripts WHERE call_id = ? AND owner_id = ?').run(id, user.id)
        })()
      }
      return { status: 'deleted' }
    })
}

import type { Database } from 'bun:sqlite'
import { Elysia } from 'elysia'
import type { Authenticate } from './presence'
import type { WorkspaceEvents } from './realtime'

export const callSchema = `
  CREATE TABLE IF NOT EXISTS calls (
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

  CREATE TABLE IF NOT EXISTS call_transcripts (
    call_id INTEGER NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_language TEXT NOT NULL,
    target_language TEXT NOT NULL,
    entries TEXT NOT NULL,
    PRIMARY KEY (call_id, owner_id)
  );

  CREATE TABLE IF NOT EXISTS hidden_calls (
    call_id INTEGER NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (call_id, user_id)
  );
`

export function callRoutes(db: Database, authenticate: Authenticate, events: WorkspaceEvents) {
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
    .delete('/:id', ({ headers, params, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      const id = Number(params.id)
      if (findCall.get(id, user.id, user.id)) {
        db.transaction(() => {
          db.query('INSERT OR IGNORE INTO hidden_calls (call_id, user_id) VALUES (?, ?)').run(id, user.id)
          db.query('DELETE FROM call_transcripts WHERE call_id = ? AND owner_id = ?').run(id, user.id)
        })()
        events.publish('history', user.id)
      }
      return { status: 'deleted' }
    })
}

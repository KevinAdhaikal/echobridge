import type { Database } from 'bun:sqlite'
import { Elysia } from 'elysia'

export type Authenticate = (
  headers: Record<string, string | undefined>,
  response: { status?: number | string },
) => { id: number; token: string } | null

export type Presence = 'online' | 'idle' | 'dnd' | 'offline'

// Keep the user's availability preference separate from activity in any signed-in session.
export const visiblePresence = `
  CASE
    WHEN users.presence = 'offline' OR NOT EXISTS (SELECT 1 FROM sessions WHERE user_id = users.id) THEN 'offline'
    WHEN users.presence = 'dnd' THEN 'dnd'
    WHEN EXISTS (SELECT 1 FROM sessions WHERE user_id = users.id AND in_call = 1) THEN 'busy'
    ELSE users.presence
  END
`

export function presenceRoutes(db: Database, authenticate: Authenticate) {
  const preferences = new Set(['online', 'idle', 'dnd', 'offline'])
  return new Elysia().patch('/api/presence', ({ headers, body, set }) => {
    const user = authenticate(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const update = body as { presence?: unknown; statusMessage?: unknown; inCall?: unknown } | null
    if (!update || typeof update !== 'object' || Array.isArray(update)) {
      set.status = 400
      return { error: 'Provide a presence or status update.' }
    }
    const { presence, statusMessage, inCall } = update
    if ((presence === undefined && statusMessage === undefined && inCall === undefined) ||
        (presence !== undefined && (typeof presence !== 'string' || (!preferences.has(presence) && presence !== 'busy'))) ||
        (statusMessage !== undefined && (typeof statusMessage !== 'string' || statusMessage.trim().length > 80)) ||
        (inCall !== undefined && typeof inCall !== 'boolean')) {
      set.status = 400
      return { error: 'Choose a valid presence and use at most 80 characters for your status.' }
    }
    const preference = typeof presence === 'string' && preferences.has(presence) ? presence : null
    const message = typeof statusMessage === 'string' ? statusMessage.trim() : null
    const activity = typeof inCall === 'boolean' ? inCall : presence === 'busy' ? true : preference === 'online' ? false : null
    const apply = db.transaction(() => {
      if (preference !== null || message !== null) {
        db.query('UPDATE users SET presence = COALESCE(?, presence), status_message = COALESCE(?, status_message) WHERE id = ?')
          .run(preference, message, user.id)
      }
      if (activity !== null) db.query('UPDATE sessions SET in_call = ? WHERE token = ?').run(Number(activity), user.token)
      return db.query('SELECT presence, status_message AS statusMessage FROM users WHERE id = ?').get(user.id) as
        { presence: Presence; statusMessage: string }
    })
    const updated = apply()
    return { ...updated, status: presence === 'busy' ? 'busy' : updated.presence }
  })
}

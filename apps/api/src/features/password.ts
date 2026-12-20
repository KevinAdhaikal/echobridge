import type { Database } from 'bun:sqlite'
import { Elysia } from 'elysia'
import type { Authenticate } from './presence'

type PasswordInput = {
  currentPassword?: unknown
  newPassword?: unknown
  signOutOthers?: unknown
}

export function passwordRoutes(db: Database, authenticate: Authenticate, sessionsRevoked: (userId: number) => void) {
  const update = db.transaction((id: number, token: string, previousHash: string, nextHash: string, signOutOthers: boolean) => {
    // Verification and hashing run asynchronously. Recheck the session and password at write time.
    const result = db.query(`
      UPDATE users SET password_hash = ?
      WHERE id = ? AND password_hash = ?
        AND EXISTS (SELECT 1 FROM sessions WHERE token = ? AND user_id = users.id)
    `).run(nextHash, id, previousHash, token)
    if (!result.changes) return false
    if (signOutOthers) {
      db.query('DELETE FROM sessions WHERE user_id = ? AND token <> ?').run(id, token)
    }
    return true
  })

  return new Elysia().patch('/api/auth/password', async ({ headers, body, set }) => {
    const user = authenticate(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const { currentPassword, newPassword, signOutOthers = false } = (body ?? {}) as PasswordInput
    if (typeof currentPassword !== 'string' || !currentPassword ||
        typeof newPassword !== 'string' || newPassword.length < 8 || typeof signOutOthers !== 'boolean') {
      set.status = 400
      return { error: 'Enter your current password and a new password of at least 8 characters.' }
    }
    if (newPassword === currentPassword) {
      set.status = 400
      return { error: 'Choose a password different from your current one.' }
    }

    const row = db.query('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string }
    if (!await Bun.password.verify(currentPassword, row.password_hash)) {
      set.status = 400
      return { error: 'Your current password is incorrect.' }
    }
    const hash = await Bun.password.hash(newPassword, { algorithm: 'argon2id' })
    if (!update(user.id, user.token, row.password_hash, hash, signOutOthers)) {
      set.status = 409
      return { error: 'Your session or password changed. Sign in again and retry.' }
    }
    if (signOutOthers) sessionsRevoked(user.id)
    return { status: 'ok' }
  })
}

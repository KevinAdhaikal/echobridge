import { Database } from 'bun:sqlite'
import { cors } from '@elysiajs/cors'
import { Elysia } from 'elysia'

type UserRow = {
  id: number
  display_name: string
  username: string
  email: string
  country: string
  region_code: string
  preferred_language: string
  bio: string
  avatar_data: string
  banner_data: string
  presence: 'online' | 'busy' | 'offline'
  created_at: string
}

type SessionUser = UserRow & { token: string }

const port = Number(Bun.env.PORT ?? 3001)
const webOrigin = Bun.env.WEB_ORIGIN ?? 'http://localhost:5173'

// Each API process gets a fresh in-memory SQLite database.
// Nothing survives a server restart.
const db = new Database(':memory:')
db.exec('PRAGMA foreign_keys = ON;')
db.exec(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    display_name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    country TEXT NOT NULL,
    region_code TEXT NOT NULL,
    preferred_language TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    avatar_data TEXT NOT NULL DEFAULT '',
    banner_data TEXT NOT NULL DEFAULT '',
    presence TEXT NOT NULL DEFAULT 'online' CHECK (presence IN ('online', 'busy', 'offline')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE friend_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(sender_id, receiver_id)
  );

  CREATE TABLE calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    caller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    direction TEXT NOT NULL CHECK (direction IN ('incoming', 'outgoing', 'missed')),
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`)

const publicUser = (row: UserRow) => ({
  id: row.id,
  displayName: row.display_name,
  username: row.username,
  country: row.country,
  regionCode: row.region_code,
  preferredLanguage: row.preferred_language,
  bio: row.bio,
  avatarData: row.avatar_data,
  bannerData: row.banner_data,
  presence: row.presence,
  createdAt: row.created_at,
})

const publicContact = (row: UserRow) => ({
  id: row.id,
  displayName: row.display_name,
  username: row.username,
  country: row.country,
  regionCode: row.region_code,
  preferredLanguage: row.preferred_language,
  avatarData: row.avatar_data,
  presence: row.presence,
  createdAt: row.created_at,
})

function getSession(token?: string): SessionUser | null {
  if (!token) return null
  const row = db.query(`
    SELECT users.*, sessions.token
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token = ?
  `).get(token) as SessionUser | null
  return row ?? null
}

function bearer(headers: Record<string, string | undefined>) {
  const value = headers.authorization
  return value?.startsWith('Bearer ') ? value.slice(7) : undefined
}

function requireUser(headers: Record<string, string | undefined>, set: { status?: number | string }) {
  const user = getSession(bearer(headers))
  if (!user) set.status = 401
  return user
}

const app = new Elysia()
  .use(cors({
    origin: webOrigin,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  }))
  .get('/health', () => ({
    status: 'ok',
    service: 'echobridge-api',
    database: 'sqlite-memory',
    timestamp: new Date().toISOString(),
  }))
  .post('/api/auth/register', async ({ body, set }) => {
    const input = body as Record<string, string>
    const displayName = input.displayName?.trim()
    const username = input.username?.trim().replace(/^@/, '')
    const email = input.email?.trim().toLowerCase()
    const password = input.password ?? ''
    const country = input.country?.trim()
    const regionCode = input.regionCode?.trim()
    const preferredLanguage = input.preferredLanguage?.trim()

    if (!displayName || !username || !email || password.length < 8 || !country || !regionCode || !preferredLanguage) {
      set.status = 400
      return { error: 'Complete every field. Password must contain at least 8 characters.' }
    }
    if (!/^[a-zA-Z0-9_.]{3,24}$/.test(username)) {
      set.status = 400
      return { error: 'Username must be 3–24 characters and may contain letters, numbers, underscores, and periods.' }
    }
    try {
      const passwordHash = await Bun.password.hash(password, { algorithm: 'argon2id' })
      const insert = db.query(`
        INSERT INTO users (display_name, username, email, password_hash, country, region_code, preferred_language)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(displayName, username, email, passwordHash, country, regionCode, preferredLanguage)
      const user = db.query('SELECT * FROM users WHERE id = ?').get(Number(insert.lastInsertRowid)) as UserRow
      const token = crypto.randomUUID()
      db.query('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, user.id)
      set.status = 201
      return { token, user: publicUser(user) }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Registration failed.'
      if (message.includes('UNIQUE constraint failed')) {
        set.status = 409
        return { error: 'That username or email is already registered in this temporary session.' }
      }
      set.status = 500
      return { error: 'Could not create account.' }
    }
  }, {
    detail: { summary: 'Register a temporary account' },
  })
  .post('/api/auth/login', async ({ body, set }) => {
    const input = body as Record<string, string>
    const email = input.email?.trim().toLowerCase()
    const password = input.password ?? ''
    if (!email || !password) {
      set.status = 400
      return { error: 'Enter your email and password.' }
    }
    const user = db.query('SELECT * FROM users WHERE email = ?').get(email) as (UserRow & { password_hash: string }) | null
    if (!user || !(await Bun.password.verify(password, user.password_hash))) {
      set.status = 401
      return { error: 'Email or password is incorrect. Temporary accounts reset when the API stops.' }
    }
    const token = crypto.randomUUID()
    db.query('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, user.id)
    db.query("UPDATE users SET presence = 'online' WHERE id = ?").run(user.id)
    return { token, user: publicUser(user) }
  })
  .get('/api/auth/me', ({ headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    return { user: publicUser(user) }
  })
  .post('/api/auth/logout', ({ headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    db.query('DELETE FROM sessions WHERE token = ?').run(user.token)
    db.query("UPDATE users SET presence = 'offline' WHERE id = ?").run(user.id)
    return { status: 'ok' }
  })
  .patch('/api/presence', ({ headers, body, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const presence = (body as { presence?: string }).presence
    if (!['online', 'busy', 'offline'].includes(presence ?? '')) {
      set.status = 400
      return { error: 'Presence must be online, busy, or offline.' }
    }
    db.query('UPDATE users SET presence = ? WHERE id = ?').run(presence, user.id)
    return { status: presence }
  })
  .get('/api/profile', ({ headers, set }) => {
    const user = requireUser(headers, set)
    return user ? { user: publicUser(user) } : { error: 'Authentication required.' }
  })
  .patch('/api/profile', ({ headers, body, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.values(body).some((value) => typeof value !== 'string')) {
      set.status = 400
      return { error: 'Profile fields must be text.' }
    }
    const input = body as Partial<Record<string, string>>
    const displayName = input.displayName?.trim() ?? user.display_name
    const username = input.username?.trim().replace(/^@/, '') ?? user.username
    const country = input.country?.trim() ?? user.country
    const regionCode = input.regionCode?.trim() ?? user.region_code
    const preferredLanguage = input.preferredLanguage?.trim() ?? user.preferred_language
    const bio = input.bio?.trim() ?? user.bio
    const avatarData = input.avatarData ?? user.avatar_data
    const bannerData = input.bannerData ?? user.banner_data
    const validImage = (value: string) => value === '' || (
      value.length <= 2_800_000 &&
      /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)
    )
    if (!displayName || !country || !regionCode || !preferredLanguage) {
      set.status = 400
      return { error: 'Display name, region, and preferred language are required.' }
    }
    if (input.username !== undefined && !/^[a-zA-Z0-9_.]{3,24}$/.test(username)) {
      set.status = 400
      return { error: 'Use 3–24 letters, numbers, periods, or underscores for the username.' }
    }
    if (username !== user.username && db.query('SELECT 1 FROM users WHERE username = ? AND id != ?').get(username, user.id)) {
      set.status = 409
      return { error: 'That username is already taken.' }
    }
    if (typeof avatarData !== 'string' || typeof bannerData !== 'string' || !validImage(avatarData) || !validImage(bannerData)) {
      set.status = 400
      return { error: 'Profile images must be PNG, JPEG, or WebP and no larger than 2 MB.' }
    }
    db.query(`
      UPDATE users SET display_name = ?, username = ?, country = ?, region_code = ?, preferred_language = ?, bio = ?, avatar_data = ?, banner_data = ?
      WHERE id = ?
    `).run(displayName, username, country, regionCode, preferredLanguage, bio, avatarData, bannerData, user.id)
    const updated = db.query('SELECT * FROM users WHERE id = ?').get(user.id) as UserRow
    return { user: publicUser(updated) }
  })
  .get('/api/users/:username', ({ params, headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const username = params.username.replace(/^@/, '')
    const result = db.query('SELECT * FROM users WHERE username = ? AND id != ?').get(username, user.id) as UserRow | null
    if (!result) {
      set.status = 404
      return { error: 'User not found.' }
    }
    return { user: publicContact(result) }
  })
  .get('/api/friends', ({ headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const rows = db.query(`
      SELECT users.* FROM friend_requests
      JOIN users ON users.id = CASE WHEN friend_requests.sender_id = ? THEN friend_requests.receiver_id ELSE friend_requests.sender_id END
      WHERE (friend_requests.sender_id = ? OR friend_requests.receiver_id = ?) AND friend_requests.status = 'accepted'
      ORDER BY users.display_name COLLATE NOCASE
    `).all(user.id, user.id, user.id) as UserRow[]
    return { friends: rows.map(publicContact) }
  })
  .post('/api/friend-requests', ({ headers, body, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const username = (body as { username?: string }).username?.trim().replace(/^@/, '')
    if (!username) {
      set.status = 400
      return { error: 'Username is required.' }
    }
    const target = db.query('SELECT id FROM users WHERE username = ?').get(username) as { id: number } | null
    if (!target || target.id === user.id) {
      set.status = 404
      return { error: 'User not found.' }
    }
    const existing = db.query(`
      SELECT id, status FROM friend_requests
      WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
    `).get(user.id, target.id, target.id, user.id) as { id: number; status: string } | null
    if (existing) {
      set.status = 409
      return { error: existing.status === 'accepted' ? 'You are already connected.' : 'A friend request already exists.' }
    }
    const inserted = db.query('INSERT INTO friend_requests (sender_id, receiver_id) VALUES (?, ?)').run(user.id, target.id)
    set.status = 201
    return { requestId: Number(inserted.lastInsertRowid), status: 'pending' }
  })
  .get('/api/friend-requests', ({ headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const incoming = db.query(`
      SELECT friend_requests.id AS request_id, users.id, users.display_name, users.username, users.country, users.region_code, users.preferred_language, users.presence, users.avatar_data, friend_requests.created_at
      FROM friend_requests JOIN users ON users.id = friend_requests.sender_id
      WHERE friend_requests.receiver_id = ? AND friend_requests.status = 'pending'
      ORDER BY friend_requests.created_at DESC
    `).all(user.id)
    const outgoing = db.query(`
      SELECT friend_requests.id AS request_id, users.id, users.display_name, users.username, users.country, users.region_code, users.preferred_language, users.avatar_data, users.presence, friend_requests.created_at
      FROM friend_requests JOIN users ON users.id = friend_requests.receiver_id
      WHERE friend_requests.sender_id = ? AND friend_requests.status = 'pending'
      ORDER BY friend_requests.created_at DESC
    `).all(user.id)
    return { incoming, outgoing }
  })
  .post('/api/friend-requests/:id/accept', ({ params, headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const result = db.query(`
      UPDATE friend_requests SET status = 'accepted'
      WHERE id = ? AND receiver_id = ? AND status = 'pending'
    `).run(Number(params.id), user.id)
    if (!result.changes) {
      set.status = 404
      return { error: 'Pending friend request not found.' }
    }
    return { status: 'accepted' }
  })
  .delete('/api/friend-requests/:id', ({ params, headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    db.query(`
      DELETE FROM friend_requests WHERE id = ? AND (sender_id = ? OR receiver_id = ?) AND status = 'pending'
    `).run(Number(params.id), user.id, user.id)
    return { status: 'deleted' }
  })
  .delete('/api/friends/:userId', ({ params, headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    db.query(`
      DELETE FROM friend_requests
      WHERE status = 'accepted'
      AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
    `).run(user.id, Number(params.userId), Number(params.userId), user.id)
    return { status: 'deleted' }
  })
  .get('/api/calls', ({ headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const calls = db.query(`
      SELECT calls.*, users.display_name, users.username, users.country, users.region_code, users.presence, users.avatar_data
      FROM calls JOIN users ON users.id = CASE WHEN calls.caller_id = ? THEN calls.recipient_id ELSE calls.caller_id END
      WHERE calls.caller_id = ? OR calls.recipient_id = ?
      ORDER BY calls.created_at DESC
    `).all(user.id, user.id, user.id)
    return { calls }
  })
  .post('/api/calls', ({ headers, body, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    const input = body as { recipientId?: number; direction?: 'incoming' | 'outgoing' | 'missed'; durationSeconds?: number }
    if (!input.recipientId || !['incoming', 'outgoing', 'missed'].includes(input.direction ?? '')) {
      set.status = 400
      return { error: 'Recipient and call direction are required.' }
    }
    const recipient = db.query('SELECT id FROM users WHERE id = ?').get(input.recipientId) as { id: number } | null
    if (!recipient) {
      set.status = 404
      return { error: 'Recipient not found.' }
    }
    const callerId = input.direction === 'incoming' ? recipient.id : user.id
    const recipientId = input.direction === 'incoming' ? user.id : recipient.id
    const inserted = db.query(`
      INSERT INTO calls (caller_id, recipient_id, direction, duration_seconds) VALUES (?, ?, ?, ?)
    `).run(callerId, recipientId, input.direction, Math.max(0, input.durationSeconds ?? 0))
    set.status = 201
    return { id: Number(inserted.lastInsertRowid) }
  })
  .delete('/api/calls/:id', ({ params, headers, set }) => {
    const user = requireUser(headers, set)
    if (!user) return { error: 'Authentication required.' }
    db.query('DELETE FROM calls WHERE id = ? AND (caller_id = ? OR recipient_id = ?)').run(Number(params.id), user.id, user.id)
    return { status: 'deleted' }
  })
  .listen(port)

console.log(`EchoBridge API is running at http://localhost:${app.server?.port}`)
console.log('Temporary database: SQLite in-memory (reset on API restart)')

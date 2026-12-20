import type { Database } from 'bun:sqlite'
import { Elysia } from 'elysia'
import type { Authenticate } from './presence'

type Session = NonNullable<ReturnType<Authenticate>>
type Topic = 'account' | 'contacts' | 'friends' | 'history' | 'voice'
type Subscriber = {
  token: string
  send: (event: Uint8Array) => void
  close: (immediate?: boolean) => void
}

export function workspaceEvents(db: Database) {
  db.exec('CREATE TEMP TABLE connected_users (user_id INTEGER PRIMARY KEY)')
  const subscribers = new Map<number, Set<Subscriber>>()
  const pendingOffline = new Map<number, ReturnType<typeof setTimeout>>()
  const encoder = new TextEncoder()
  const ready = encoder.encode('data: ready\n\n')
  const ping = encoder.encode(': heartbeat\n\n')
  const hasSession = db.query('SELECT 1 FROM sessions WHERE token = ?')
  const findFriends = db.query<{ id: number }, [number]>(`
    SELECT CASE WHEN sender_id = ?1 THEN receiver_id ELSE sender_id END AS id
    FROM friend_requests
    WHERE status = 'accepted' AND (sender_id = ?1 OR receiver_id = ?1)
  `)

  function publish(topic: Topic, ...userIds: number[]) {
    const message = encoder.encode(`data: ${topic}\n\n`)
    for (const id of new Set(userIds)) {
      for (const connection of subscribers.get(id) ?? []) connection.send(message)
    }
  }

  function contactsChanged(...userIds: number[]) {
    const contacts = new Set<number>()
    for (const userId of userIds) {
      for (const { id } of findFriends.all(userId)) contacts.add(id)
    }
    publish('contacts', ...contacts)
  }

  function goOffline(userId: number) {
    clearTimeout(pendingOffline.get(userId))
    pendingOffline.delete(userId)
    if (db.query('DELETE FROM connected_users WHERE user_id = ?').run(userId).changes) contactsChanged(userId)
  }

  function disconnectRevoked(userId: number) {
    for (const connection of subscribers.get(userId) ?? []) {
      if (!hasSession.get(connection.token)) connection.close(true)
    }
    if (!subscribers.has(userId) && !db.query('SELECT 1 FROM sessions WHERE user_id = ?').get(userId)) goOffline(userId)
  }

  function routes(authenticate: Authenticate, renewCall: (user: Session) => void) {
    return new Elysia().get('/api/events', ({ headers, request, server, set }) => {
      const user = authenticate(headers, set)
      if (!user) return { error: 'Authentication required.' }
      server?.timeout(request, 0)
      let unsubscribe: () => void
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          if (request.signal.aborted) {
            unsubscribe = () => {}
            controller.close()
            return
          }
          const id = user.id
          const group = subscribers.get(id) ?? new Set<Subscriber>()
          let open = true
          const send = (message: Uint8Array) => {
            if (!open) return
            if ((controller.desiredSize ?? 0) > 0) controller.enqueue(message)
            else connection.close()
          }
          const cleanup = (immediate: boolean) => {
            if (!open) return false
            open = false
            clearInterval(timer)
            request.signal.removeEventListener('abort', abort)
            group.delete(connection)
            if (!group.size) {
              subscribers.delete(id)
              if (immediate) goOffline(id)
              else pendingOffline.set(id, setTimeout(() => goOffline(id), 3_000).unref())
            }
            return true
          }
          const connection: Subscriber = {
            token: user.token,
            send,
            close(immediate = false) {
              if (cleanup(immediate)) controller.close()
            },
          }
          const abort = () => connection.close()
          const timer = setInterval(() => {
            if (!hasSession.get(user.token)) {
              connection.close(true)
              return
            }
            renewCall(user)
            send(ping)
          }, 15_000).unref()

          unsubscribe = () => { cleanup(false) }
          request.signal.addEventListener('abort', abort, { once: true })
          clearTimeout(pendingOffline.get(id))
          pendingOffline.delete(id)
          group.add(connection)
          subscribers.set(id, group)

          renewCall(user)
          send(ready)
          if (db.query('INSERT OR IGNORE INTO connected_users (user_id) VALUES (?)').run(id).changes) contactsChanged(id)
        },
        cancel() {
          unsubscribe()
        },
      }, { highWaterMark: 32 })

      return new Response(stream, { headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      } })
    })
  }

  return { routes, publish, contactsChanged, disconnectRevoked }
}

export type WorkspaceEvents = ReturnType<typeof workspaceEvents>

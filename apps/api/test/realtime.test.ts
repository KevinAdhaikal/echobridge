import { expect, test } from 'bun:test'
import { app } from '../src/index'

function request(method: string, path: string, token?: string, body?: object) {
  return app.handle(new Request('http://localhost/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  }))
}

async function register(username: string) {
  const response = await request('POST', '/auth/register', undefined, {
    username, email: username + '@example.test', password: 'test realtime password',
    displayName: username, country: 'Indonesia', regionCode: 'id', preferredLanguage: 'id',
  })
  expect(response.status).toBe(201)
  return await response.json() as { token: string; user: { id: number } }
}

async function subscribe(token: string) {
  const response = await request('GET', '/events', token)
  expect(response.headers.get('Content-Type')).toContain('text/event-stream')
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  return {
    async next() {
      const { done, value } = await reader.read()
      return done ? null : decoder.decode(value)
    },
    close: () => reader.cancel(),
  }
}

test('streams friendship and presence updates, and keeps a user online until their last tab closes', async () => {
  expect((await request('GET', '/events')).status).toBe(401)
  const [alice, bob, other] = await Promise.all([
    register('realtimealice'), register('realtimebob'), register('realtimeother'),
  ])
  const aliceTab = await subscribe(alice.token)
  const bobTab = await subscribe(bob.token)
  const otherBobTab = await subscribe(bob.token)
  const unrelatedTab = await subscribe(other.token)

  try {
    for (const tab of [aliceTab, bobTab, otherBobTab, unrelatedTab]) expect(await tab.next()).toBe('data: ready\n\n')
    const sendInvite = () => request('POST', '/friend-requests', alice.token, { username: 'realtimebob' })
    const { requestId: declined } = await (await sendInvite()).json() as { requestId: number }
    const expectFriendEvents = async () => {
      expect(await aliceTab.next()).toBe('data: friends\n\n')
      expect(await bobTab.next()).toBe('data: friends\n\n')
      expect(await otherBobTab.next()).toBe('data: friends\n\n')
    }
    await expectFriendEvents()
    expect((await request('DELETE', '/friend-requests/' + declined, bob.token)).status).toBe(200)
    await expectFriendEvents()
    const { requestId } = await (await sendInvite()).json() as { requestId: number }
    await expectFriendEvents()
    expect((await request('POST', '/friend-requests/' + requestId + '/accept', bob.token)).status).toBe(200)
    await expectFriendEvents()

    const status = async () => {
      const { friends } = await (await request('GET', '/friends', alice.token)).json() as { friends: { presence: string }[] }
      return friends[0]?.presence
    }
    expect(await status()).toBe('online')
    expect((await request('PATCH', '/presence', bob.token, { presence: 'offline' })).status).toBe(200)
    expect(await aliceTab.next()).toBe('data: contacts\n\n')
    expect(await status()).toBe('offline')
    expect((await request('PATCH', '/presence', bob.token, { presence: 'online' })).status).toBe(200)
    expect(await aliceTab.next()).toBe('data: contacts\n\n')
    await bobTab.close()
    expect(await status()).toBe('online')
    await otherBobTab.close()
    expect(await aliceTab.next()).toBe('data: contacts\n\n')
    expect(await status()).toBe('offline')

    const restoredBobTab = await subscribe(bob.token)
    try {
      expect(await restoredBobTab.next()).toBe('data: ready\n\n')
      expect(await aliceTab.next()).toBe('data: contacts\n\n')
      expect(await status()).toBe('online')
      expect((await request('POST', '/auth/logout', bob.token)).status).toBe(200)
      expect(await restoredBobTab.next()).toBeNull()
      expect(await aliceTab.next()).toBe('data: contacts\n\n')
      expect(await status()).toBe('offline')
    } finally {
      await restoredBobTab.close()
    }

    expect((await request('DELETE', '/friends/' + bob.user.id, alice.token)).status).toBe(200)
    expect(await aliceTab.next()).toBe('data: friends\n\n')
    expect(await status()).toBeUndefined()
    expect((await request('PATCH', '/presence', other.token, { presence: 'idle' })).status).toBe(200)
    expect(await unrelatedTab.next()).toBe('data: account\n\n')
  } finally {
    await Promise.all([aliceTab.close(), bobTab.close(), otherBobTab.close(), unrelatedTab.close()])
  }
}, 10_000)

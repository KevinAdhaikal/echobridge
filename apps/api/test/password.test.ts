import { expect, test } from 'bun:test'
import { app } from '../src/index'

function auth(path: string, token?: string, data?: object) {
  return app.handle(new Request('http://localhost/api/auth/' + path, {
    method: path === 'me' ? 'GET' : path === 'password' ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(data),
  }))
}

async function session(response: Response) {
  expect(response.ok).toBe(true)
  const { token } = await response.json() as { token: string }
  expect(token).toBeTruthy()
  return token
}

const original = 'test original password'
const replacement = 'test replacement password'
const change = { currentPassword: original, newPassword: replacement }

async function register(username: string) {
  const email = username + '@example.test'
  const token = await session(await auth('register', undefined, {
    username, email, password: original, displayName: username,
    country: 'Indonesia', regionCode: 'id', preferredLanguage: 'id',
  }))
  return { token, login: (password: string) => auth('login', undefined, { email, password }) }
}

test('invalid changes leave the original password and other sessions intact', async () => {
  const { token, login } = await register('validation')
  const other = await session(await login(original))
  expect((await auth('password', undefined, change)).status).toBe(401)
  for (const invalid of [
    { currentPassword: 'incorrect' }, { newPassword: 'short' },
    { newPassword: original }, { signOutOthers: 'true' },
  ]) {
    expect((await auth('password', token, { ...change, signOutOthers: true, ...invalid })).status).toBe(400)
  }
  expect((await auth('me', other)).status).toBe(200)
  expect((await login(original)).status).toBe(200)
})

test('other sessions stay active by default and can be revoked without affecting other accounts', async () => {
  const { token, login } = await register('sessions')
  const other = await session(await login(original))
  const unrelated = await register('unrelated')
  expect((await auth('password', token, change)).status).toBe(200)
  expect((await login(original)).status).toBe(401)
  expect((await auth('me', other)).status).toBe(200)
  const another = await session(await login(replacement))

  const next = { currentPassword: replacement, newPassword: 'another test password', signOutOthers: true }
  expect((await auth('password', token, next)).status).toBe(200)
  expect((await auth('me', token)).status).toBe(200)
  expect((await auth('me', other)).status).toBe(401)
  expect((await auth('me', another)).status).toBe(401)
  expect((await auth('me', unrelated.token)).status).toBe(200)
  expect((await login(next.newPassword)).status).toBe(200)
})

test('two concurrent changes cannot both replace the same password', async () => {
  const { token } = await register('concurrent')
  const results = await Promise.all([auth('password', token, change), auth('password', token, change)])
  expect(results.map(response => response.status).sort()).toEqual([200, 409])
})

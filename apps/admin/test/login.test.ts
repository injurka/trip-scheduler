import type { postAdmin } from '../src/00.infrastructure'
import { expect, it, mock } from 'bun:test'
import { createAuth } from '../src/03.domain/auth'

const identity = { admin: { id: 'test', name: null }, accessToken: 'test' }

it.each([
  [400, 'формат'],
  [401, 'почту и пароль'],
  [403, 'нет прав администратора'],
  [404, 'HTTP 404'],
  [405, 'HTTP 405'],
  [429, 'через минуту'],
  [503, 'HTTP 503'],
] as const)('explains HTTP %i without starting a session', async (status, message) => {
  const { login, loginError, pending, session } = createAuth(async () => new Response(null, { status }))
  await login('admin@example.test', 'test')
  expect(loginError.value).toContain(message)
  expect(session.value).toBeUndefined()
  expect(pending.value).toBe(false)
})

it('rejects an HTML fallback and allows a retry against the admin API', async () => {
  const post = mock<typeof postAdmin>()
    .mockResolvedValueOnce(new Response('<html></html>'))
    .mockResolvedValueOnce(Response.json(identity))
  const { login, loginError, session } = createAuth(post)
  await login('admin@example.test', 'test')
  expect(loginError.value).toContain('адрес и версию API')
  expect(session.value).toBeUndefined()
  await login('admin@example.test', 'test')
  expect(session.value).toEqual(identity)
  expect(loginError.value).toBe('')
})

it('ignores a duplicate submission and a stale login completion after logout', async () => {
  const reply = Promise.withResolvers<Response>()
  const post = mock<typeof postAdmin>(() => reply.promise)
  const auth = createAuth(post)
  const first = auth.login('admin@example.test', 'test')
  await auth.login('admin@example.test', 'test')
  expect(auth.pending.value).toBe(true)
  expect(post).toHaveBeenCalledTimes(1)
  auth.logout()
  expect(post.mock.calls[0][2]?.signal?.aborted).toBe(true)
  reply.resolve(Response.json(identity))
  await first
  expect(auth.session.value).toBeUndefined()
  expect(auth.pending.value).toBe(false)
})

it('restores a tab session at app creation and removes it on expiry', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const store = new Map<string, string>()
  const storage = { getItem: store.get.bind(store), setItem: store.set.bind(store), removeItem: store.delete.bind(store) }
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage })
  try {
    const key = 'trip-scheduler.admin.session'
    store.set(key, 'invalid JSON')
    const auth = createAuth(async () => Response.json(identity))
    const other = createAuth()
    expect(auth.session.value).toBeUndefined()
    await auth.login('admin@example.test', 'test')
    expect(other.session.value).toBeUndefined()
    expect(JSON.parse(store.get(key)!)).toEqual(identity)
    const restored = createAuth()
    expect(restored.session.value).toEqual(identity)
    restored.expire()
    expect(store.has(key)).toBe(false)
    expect(restored.loginError.value).toContain('Сеанс завершён')
  }
  finally {
    if (original)
      Object.defineProperty(globalThis, 'sessionStorage', original)
    else
      Reflect.deleteProperty(globalThis, 'sessionStorage')
  }
})

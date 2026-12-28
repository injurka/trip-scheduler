import { afterEach, expect, it, mock, spyOn } from 'bun:test'
import { login, loginError, logout, pending, session } from '../src/api'

afterEach(() => {
  mock.restore()
  logout()
})

it.each([
  [400, 'формат'],
  [401, 'почту и пароль'],
  [403, 'нет прав администратора'],
  [404, 'HTTP 404'],
  [405, 'HTTP 405'],
  [429, 'через минуту'],
  [503, 'HTTP 503'],
] as const)('explains HTTP %i without starting a session', async (status, message) => {
  spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status }))
  await login('admin@example.test', 'test')
  expect(loginError.value).toContain(message)
  expect(session.value).toBeUndefined()
  expect(pending.value).toBe(false)
})

it('rejects an HTML fallback and allows a retry against the admin API', async () => {
  const identity = { admin: { id: 'test', name: null }, accessToken: 'test' }
  spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('<html></html>'))
    .mockResolvedValueOnce(Response.json(identity))
  await login('admin@example.test', 'test')
  expect(loginError.value).toContain('адрес и версию API')
  expect(session.value).toBeUndefined()
  await login('admin@example.test', 'test')
  expect(session.value).toEqual(identity)
  expect(loginError.value).toBe('')
})

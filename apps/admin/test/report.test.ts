import type { Adoption, ReportQuery } from '@injurka/trip-contract/admin'
import type { EffectScope } from 'vue'
import type { postAdmin } from '../src/00.infrastructure'
import { afterEach, beforeEach, expect, it, mock, spyOn } from 'bun:test'
import { effectScope, nextTick, shallowRef } from 'vue'
import { createAuth } from '../src/03.domain/auth'
import { useReport } from '../src/03.domain/reports'

const empty: Adoption = { kind: 'adoption', actions: [], returns: [] }
let scope: EffectScope

beforeEach(() => {
  scope = effectScope()
})
afterEach(() => {
  scope.stop()
  mock.restore()
})

function setup(post?: typeof postAdmin) {
  const query = shallowRef<ReportQuery>({ kind: 'adoption', days: 7 })
  const auth = createAuth(async (_, body) => {
    const { email } = body as { email: string }
    return Response.json({ admin: { id: email, name: null }, accessToken: email })
  })
  const report = scope.run(() => useReport(() => query.value, auth, post))!
  return { auth, query, ...report }
}

// Let both the Vue watcher and the asynchronous Response body reader finish.
const settle = () => new Promise<void>(resolve => setImmediate(resolve))

it('only fetches with a session and preserves the last successful refresh on failure', async () => {
  const fetch = spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json(empty))
  const { auth, query, data, error, updated, refresh } = setup()
  expect(fetch).not.toHaveBeenCalled()
  await auth.login('first', 'test')
  await settle()
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/api\/admin\/report$/), expect.objectContaining({
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer first' },
    cache: 'no-store',
    credentials: 'omit',
    body: JSON.stringify(query.value),
  }))
  expect(data.value).toEqual(empty)
  const time = updated.value
  expect(time).toMatch(/^\d\d:\d\d:\d\d$/)
  refresh()
  await settle()
  expect(error.value).toContain('Не удалось загрузить отчёт')
  expect(data.value).toEqual(empty)
  expect(updated.value).toBe(time)
  refresh()
  await settle()
  expect(error.value).toBe('')
  expect(fetch).toHaveBeenCalledTimes(3)
})

it.each([401, 403])('clears private data and expires the session on HTTP %i', async (status) => {
  const post = mock<typeof postAdmin>()
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(new Response(null, { status }))
  const { auth, data, error, updated, loading, refresh } = setup(post)
  await auth.login('admin', 'test')
  await settle()
  expect(data.value).toEqual(empty)
  refresh()
  await settle()
  expect(auth.session.value).toBeUndefined()
  expect(auth.loginError.value).toContain('Сеанс завершён')
  expect(data.value).toBeUndefined()
  expect(loading.value).toBe(false)
  expect(error.value).toBe('')
  expect(updated.value).toBe('')
})

it('cancels the obsolete request, ignores its late result and aborts on unmount', async () => {
  const stale = Promise.withResolvers<Response>()
  const post = mock<typeof postAdmin>()
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(Response.json(empty))
  const { auth, query, data, loading, refresh } = setup(post)
  await auth.login('admin', 'test')
  await nextTick()
  expect(loading.value).toBe(true)
  refresh()
  await nextTick()
  expect(post).toHaveBeenCalledTimes(1)
  query.value = { kind: 'adoption', days: 30 }
  await settle()
  expect(post.mock.calls[0][2]?.signal?.aborted).toBe(true)
  stale.resolve(Response.json({ ...empty, actions: [{ operation: 'old' }] }))
  await settle()
  expect(data.value).toEqual(empty)
  refresh()
  await nextTick()
  scope.stop()
  expect(post.mock.calls[2][2]?.signal?.aborted).toBe(true)
})

it('never expires a new session because a previous account received a late 401', async () => {
  const stale = Promise.withResolvers<Response>()
  const post = mock<typeof postAdmin>()
    .mockResolvedValueOnce(Response.json(empty))
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
  const { auth, data, refresh, updated } = setup(post)
  await auth.login('first', 'test')
  await settle()
  expect(data.value).toEqual(empty)
  refresh()
  await nextTick()
  auth.logout()
  await auth.login('second', 'test')
  await settle()
  stale.resolve(new Response(null, { status: 401 }))
  await settle()
  expect(data.value).toBeUndefined()
  expect(updated.value).toBe('')
  expect(auth.session.value?.admin.id).toBe('second')
  expect(auth.loginError.value).toBe('')
  expect(post.mock.calls[2][2]?.accessToken).toBe('second')
})

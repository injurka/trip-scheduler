import type { TelemetryEvent } from './recorder'
import { TRPCError } from '@trpc/server'
import { expect, it } from 'bun:test'
import { Hono } from 'hono'
import { TelemetryRecorder } from './recorder'
import { observeHttp, observeTrpc } from './request'

function captureRequests() {
  const events: TelemetryEvent[] = []
  const recorder = new TelemetryRecorder(async (rows) => {
    events.push(...rows)
    return rows.length
  }, true)
  return { events, recorder }
}

it('marks only confirmed product results without saving post bodies or client-supplied IDs', async () => {
  const { events, recorder } = captureRequests()
  const account = crypto.randomUUID()
  const id = crypto.randomUUID()
  const app = new Hono().get('/', (c) => {
    function success(operation: string, data: unknown, userId?: string) {
      observeTrpc(c, userId, operation, 1, { ok: true, data }, recorder)
    }
    const draft = { id, status: 'draft', title: 'private' }
    success('post.create', draft, account)
    success('post.update', draft, account)
    success('post.update', { ...draft, status: 'completed' }, account)
    success('aiTrip.generate', { jobId: id }, account)
    success('aiTrip.generate', { jobId: 'private' }, account)
    success('aiTrip.generate', { jobId: id })
    success('post.getById', { ...draft, status: 'completed' }, account)
    return c.body(null)
  })
  await app.request('/')
  await recorder.flush()
  expect(events.map(e => e.resultId ?? null)).toEqual([id, null, id, id, null, null, null])
  expect(events.filter(e => e.code === 'POST_COMPLETED').map(e => e.operation)).toEqual(['post.update'])
  expect(JSON.stringify(events)).not.toContain('private')
})

it('uses registered routes and records only relevant HTTP operations without identifiers from the URL', async () => {
  const { events, recorder } = captureRequests()
  const paths: string[] = []
  const id = crypto.randomUUID()
  const app = new Hono()
  app.use('*', async (c, next) => {
    await next()
    paths.push(observeHttp(c, 12.6, recorder))
  })
  app.put('/api/upload/multipart/chunk', (c) => {
    c.set('authenticatedUserId', id)
    c.set('uploadBytes', 42)
    return c.body(null, 500)
  })
  app.get('/api/admin/events', c => c.body(null, 200))
  app.get('/api/calendar/:slug', c => c.body(null, 200))
  app.get('/image/*', c => c.body(null, 200))
  app.all('*', c => c.body(null, 404))
  await app.request('/api/upload/multipart/chunk?key=private', {
    method: 'PUT',
    headers: { 'x-guest-id': crypto.randomUUID(), 'x-platform': 'unknown-platform' },
  })
  await app.request('/api/admin/events')
  await app.request('/api/calendar/private')
  await app.request('/image/user/private')
  await app.request('/api/upload/private')
  expect(paths).toEqual(['/api/upload/multipart/chunk', '/api/admin/events', '/api/calendar/:slug', '/image/*', '/*'])
  await recorder.flush()
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({
    userId: id,
    guestId: null,
    operation: '/api/upload/multipart/chunk',
    source: 'http',
    bytes: 42,
    status: 500,
    code: 'HTTP_500',
    failed: true,
    durationMs: 13,
  })
  expect(JSON.stringify(events)).not.toContain('private')
  expect(JSON.stringify(events)).not.toContain('unknown-platform')
})

it('records successful tRPC procedures and authorization failures without response data', async () => {
  const { events, recorder } = captureRequests()
  const app = new Hono().get('/', (c) => {
    const error = new TRPCError({ code: 'UNAUTHORIZED', message: 'sensitive' })
    observeTrpc(c, undefined, 'publicData', 1, { ok: true, data: 'тайна' }, recorder)
    observeTrpc(c, undefined, 'privateData', 3, { ok: false, error }, recorder)
    observeTrpc(c, crypto.randomUUID(), 'user.deleteAccount', 12, { ok: true, data: null }, recorder)
    return c.body(null, 200)
  })
  const guestId = crypto.randomUUID()
  const sessionId = crypto.randomUUID()
  await app.request('/', {
    headers: { 'x-guest-id': guestId, 'x-session-id': sessionId, 'x-platform': 'web' },
  })
  await recorder.flush()
  expect(events).toHaveLength(2)
  expect(events[0]).toMatchObject({
    guestId,
    sessionId,
    platform: 'web',
    source: 'trpc',
    operation: 'publicData',
    failed: false,
    status: 200,
    bytes: 12,
  })
  expect(events[1]).toMatchObject({
    source: 'trpc',
    operation: 'privateData',
    failed: true,
    status: 401,
    code: 'UNAUTHORIZED',
  })
  expect(events[1].bytes).toBeUndefined()
  expect(JSON.stringify(events)).not.toContain('тайна')
  expect(JSON.stringify(events)).not.toContain('sensitive')
})

it('keeps timing when a result has no JSON size and skips measuring disabled telemetry', async () => {
  const { events, recorder } = captureRequests()
  const disabled = new TelemetryRecorder(async () => 0, false)
  let serialized = 0
  const app = new Hono().get('/', (c) => {
    const data = { toJSON: () => ++serialized }
    observeTrpc(c, undefined, 'disabled', 1, { ok: true, data }, disabled)
    observeTrpc(c, undefined, 'empty', 2, { ok: true, data: undefined }, recorder)
    observeTrpc(c, undefined, 'unsupported', 3, { ok: true, data: 1n }, recorder)
    return c.body(null)
  })
  expect((await app.request('/')).status).toBe(200)
  await recorder.flush()
  expect(serialized).toBe(0)
  expect(events.map(e => [e.durationMs, e.bytes])).toEqual([[2, undefined], [3, undefined]])
})

it('links a guest only to the account confirmed by a successful login in the same visit', async () => {
  const { events, recorder } = captureRequests()
  const account = crypto.randomUUID()
  const headers = { 'x-guest-id': crypto.randomUUID(), 'x-session-id': crypto.randomUUID(), 'x-user-id': crypto.randomUUID() }
  const app = new Hono().get('/', (c) => {
    const error = new TRPCError({ code: 'UNAUTHORIZED' })
    const login = { ok: true, data: { user: { id: account } } } as const
    observeTrpc(c, undefined, 'user.signIn', 3, login, recorder)
    observeTrpc(c, undefined, 'user.verifyEmail', 3, login, recorder)
    observeTrpc(c, undefined, 'user.signIn', 3, { ok: false, error }, recorder)
    observeTrpc(c, undefined, 'user.signUp', 3, login, recorder)
    observeTrpc(c, undefined, 'user.signIn', 3, { ok: true, data: {} }, recorder)
    return c.body(null, 200)
  })
  await app.request('/', { headers })
  await app.request('/', { headers: { ...headers, 'x-session-id': '' } })
  await app.request('/', { headers: { ...headers, authorization: 'Bearer invalid' } })
  await recorder.flush()
  expect(events).toHaveLength(15)
  expect(events.filter(event => event.linkedUserId).map(event => event.operation)).toEqual(['user.signIn', 'user.verifyEmail'])
  expect(events[0]).toMatchObject({ guestId: headers['x-guest-id'], userId: null, linkedUserId: account })
  expect(JSON.stringify(events)).not.toContain(headers['x-user-id'])
})

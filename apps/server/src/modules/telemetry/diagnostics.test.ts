import type { TelemetryEvent } from './recorder'
import { telemetryBatchSchema } from '@injurka/trip-contract/telemetry'
import { expect, it } from 'bun:test'
import { Hono } from 'hono'
import { createTelemetryController } from './ingest'
import { TelemetryRecorder } from './recorder'
import { observeTrpc } from './request'

const platform = 'mobile-web'
const deviceId = crypto.randomUUID()
const guestId = crypto.randomUUID()
const sessionId = crypto.randomUUID()
const headers = { 'content-type': 'application/json', 'x-guest-id': guestId, 'x-session-id': sessionId }
const screen = 'trip-info'

it('accepts only numeric stack positions, known families, scoped diagnostic fields and bounded values', () => {
  const page = { name: 'page.view', screen }
  const error = { name: 'client.error', screen, code: 'vue' }
  const sync = { name: 'sync.queue', screen, deviceId, code: 'gps', dbVersion: 1 }
  const base = { platform, events: [page] }
  for (const invalid of [
    { ...base, os: 'Linux /home/private' },
    { ...base, browser: 'Mozilla/5.0' },
    { ...base, release: 'feature/private' },
    { ...base, events: [{ ...page, deviceId }] },
    { ...base, events: [{ ...error, stack: 'at secret (https://a.com/a.js:10:8)' }] },
    { ...base, events: [{ ...error, stack: 'js:1:2\nsecret' }] },
    { ...base, events: [{ ...sync, queueSize: -1 }] },
    { ...base, events: [{ ...sync, dbVersion: 0 }] },
    { ...base, events: [{ ...sync, lat: 1 }] },
    { ...base, events: [{ name: 'page.cls', screen, durationMs: 200 }] },
  ]) {
    expect(telemetryBatchSchema.safeParse(invalid).success).toBeFalse()
  }
})

it('preserves occurrence times and stores CLS independently of durations', async () => {
  const events: TelemetryEvent[] = []
  const recorder = new TelemetryRecorder(async (rows) => {
    events.push(...rows)
    return rows.length
  }, true)
  const app = createTelemetryController(recorder)
  const occurredAt = Date.now() - 600000
  const send = (batch: unknown[]) => app.request('/', {
    method: 'POST',
    headers,
    body: JSON.stringify({ platform, release: '2.0.1-rc.3', browser: 'Chrome', os: 'Android', events: batch }),
  })
  for (const skew of [Date.now() + 3600000, Date.now() - 864000000]) {
    expect((await send([{ name: 'page.view', screen, occurredAt: skew }])).status).toBe(400)
  }
  expect((await send([
    { name: 'sync.error', deviceId, screen, occurredAt, code: 'partial', queueSize: 9, dbVersion: 2, lastSyncAt: occurredAt - 1000 },
    { name: 'page.cls', screen, cls: 0.125 },
    { name: 'page.inp', screen, durationMs: 56 },
    { name: 'client.error', screen, code: 'promise', stack: 'js:1:345\nvue:22:90' },
    { name: 'network.error', screen, code: 'timeout' },
  ])).status).toBe(202)
  await recorder.flush()
  expect(events[0]).toMatchObject({
    platform,
    deviceId,
    os: 'Android',
    browser: 'Chrome',
    release: '2.0.1-rc.3',
    failed: true,
    code: 'partial',
    queueSize: 9,
    dbVersion: 2,
    occurredAt: new Date(occurredAt),
    lastSyncAt: new Date(occurredAt - 1000),
  })
  expect(events[1]).toMatchObject({ cls: 0.125, durationMs: null, failed: false })
  expect(events[2]).toMatchObject({ durationMs: 56, failed: false })
  expect(events[3].stack).toBe('js:1:345\nvue:22:90')
  expect(events[4].failed).toBeTrue()
})

it('allows a verified link only on a successful guest sign-in with a session', async () => {
  const linkedUserId = crypto.randomUUID()
  const events: TelemetryEvent[] = []
  const recorder = new TelemetryRecorder(async (rows) => {
    events.push(...rows)
    return rows.length
  }, true)
  const app = new Hono().get('/', (c) => {
    for (const operation of ['user.signIn', 'user.verifyEmail', 'trip.list'])
      observeTrpc(c, undefined, operation, 3, { ok: true, data: { user: { id: linkedUserId } } }, recorder)
    return c.body(null)
  })
  await app.request('/', { headers: { ...headers, 'x-os': 'private', 'x-release': '3.2.1', 'x-browser': 'Firefox' } })
  await app.request('/', { headers: { ...headers, 'x-session-id': '' } })
  await recorder.flush()
  expect(events.map(e => e.linkedUserId)).toEqual([linkedUserId, linkedUserId, undefined, undefined, undefined, undefined])
  expect(events[0]).toMatchObject({ release: '3.2.1', browser: 'Firefox', os: undefined })
})

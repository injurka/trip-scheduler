import type { TelemetryEvent } from './recorder'
import { describe, expect, it } from 'bun:test'
import { Hono } from 'hono'
import { authUtils } from '~/lib/auth.utils'
import { createTelemetryController } from './ingest'
import { TelemetryRecorder } from './recorder'

const guestId = crypto.randomUUID()
const sessionId = crypto.randomUUID()
const page = { name: 'page.view', screen: 'trip-info' }
const batch = { platform: 'web', events: [page] }

function harness(enabled = true, capacity?: number) {
  const events: TelemetryEvent[] = []
  const recorder = new TelemetryRecorder(async (rows) => {
    events.push(...rows)
    return rows.length
  }, enabled, capacity)
  const app = new Hono().route('/api/telemetry', createTelemetryController(recorder))
  function send(input: unknown = batch, headers: Record<string, string> = {}) {
    return app.request('/api/telemetry', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-guest-id': guestId,
        'x-session-id': sessionId,
        ...headers,
      },
      body: JSON.stringify(input),
    })
  }
  return { send, events, recorder }
}

describe('client telemetry', () => {
  it('keeps the validated device settings from each batch, including UTC and legacy clients', async () => {
    const { send, events, recorder } = harness()
    expect((await send({ ...batch, timeZone: 'America/Argentina/Buenos_Aires', language: 'es' })).status).toBe(202)
    expect((await send({ ...batch, timeZone: 'UTC', language: 'fil' })).status).toBe(202)
    expect((await send()).status).toBe(202)
    await recorder.flush()
    expect(events.map(({ timeZone, language }) => [timeZone, language])).toEqual([
      ['America/Argentina/Buenos_Aires', 'es'],
      ['UTC', 'fil'],
      [undefined, undefined],
    ])
  })

  it('keeps guest event order, durations and safe client error codes', async () => {
    const { send, events, recorder } = harness()
    expect((await send({ platform: 'android', events: [
      page,
      { name: 'trip.section', screen: 'map' },
      { name: 'page.lcp', screen: 'trip-info', durationMs: 2000 },
      { name: 'client.error', screen: 'trip-info', code: 'promise' },
    ] })).status).toBe(202)
    await recorder.flush()
    expect(events.map(e => e.operation)).toEqual(['page.view', 'trip.section', 'page.lcp', 'client.error'])
    expect(events[0]).toMatchObject({ source: 'client', platform: 'android', screen: 'trip-info', userId: null, guestId, sessionId, failed: false })
    expect(events[1].screen).toBe('map')
    expect(events[2].durationMs).toBe(2000)
    expect(events[3]).toMatchObject({ failed: true, code: 'promise' })
    expect(recorder.stats()).toMatchObject({ pending: 0, stored: 4, dropped: 0 })
  })

  it('accepts a positive document size only on page.load and keeps legacy timings', async () => {
    const { send, events, recorder } = harness()
    const load = { ...page, name: 'page.load', durationMs: 43 }
    expect((await send({ ...batch, events: [{ ...load, bytes: 4096 }, load, page] })).status).toBe(202)
    for (const bytes of [0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1, '12', null])
      expect((await send({ ...batch, events: [{ ...load, bytes }] })).status).toBe(400)
    expect((await send({ ...batch, events: [{ ...load, name: 'page.fcp', bytes: 4096 }] })).status).toBe(400)
    await recorder.flush()
    expect(events.map(e => [e.operation, e.durationMs, e.bytes])).toEqual([
      ['page.load', 43, 4096],
      ['page.load', 43, null],
      ['page.view', null, null],
    ])
  })

  it('uses the verified account instead of a supplied guest ID, rejecting invalid or OAuth credentials', async () => {
    const { send, events, recorder } = harness()
    const id = crypto.randomUUID()
    const token = await authUtils.generateAccessToken({ id, email: 'account@example.test' })
    const state = await authUtils.createOAuthState('state', id)
    for (const authorization of ['Bearer invalid', `Bearer ${state}`, 'Basic invalid'])
      expect((await send(batch, { authorization })).status).toBe(401)
    expect((await send(batch, { authorization: `Bearer ${token}` })).status).toBe(202)
    await recorder.flush()
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ userId: id, guestId: null, sessionId })
    expect(JSON.stringify(events)).not.toContain('account@example.test')
    expect(JSON.stringify(events)).not.toContain(token)
  })

  it('rejects unknown fields, PII, arbitrary paths, server operations and invalid limits', async () => {
    const { send, events, recorder } = harness()
    for (const invalid of [
      { ...batch, userId: crypto.randomUUID() },
      { ...batch, geoCountryCode: 'FR', geoCity: 'Paris' },
      { ...batch, events: [{ ...page, geo: { countryCode: 'US', city: 'Denver' } }] },
      { ...batch, language: 'ru-RU' },
      { ...batch, language: 'zz' },
      { ...batch, language: 'secret' },
      { ...batch, timeZone: 'Europe/Private' },
      { ...batch, timeZone: '+04:00' },
      { ...batch, timeZone: 'Europe/Moscow?secret' },
      { ...batch, events: [{ ...page, url: 'https://example.test?token=secret' }] },
      { ...batch, events: [{ ...page, screen: '/trip/secret' }] },
      { ...batch, events: [{ name: 'trip.create', screen: 'trip-info' }] },
      { ...batch, events: [{ ...page, name: 'page.load', durationMs: -1 }] },
      { ...batch, events: [{ ...page, name: 'page.load', durationMs: 600_001 }] },
      { ...batch, events: [{ ...page, name: 'client.error', code: 'sensitive message' }] },
      { ...batch, events: Array.from({ length: 21 }).fill(page) },
    ]) {
      expect((await send(invalid)).status).toBe(400)
    }
    expect((await send(batch, { 'x-guest-id': 'invalid' })).status).toBe(400)
    expect((await send(batch, { 'x-session-id': '' })).status).toBe(400)
    expect((await send(batch, { 'content-type': 'text/plain' })).status).toBe(415)
    expect((await send('x'.repeat(8193))).status).toBe(413)
    await recorder.flush()
    expect(events).toEqual([])
  })

  it('limits each actor independently of the session ID', async () => {
    const { send, recorder } = harness()
    const many = { ...batch, events: Array.from({ length: 20 }).fill(page) }
    for (let i = 0; i < 12; i++)
      expect((await send(many)).status).toBe(202)
    expect((await send(batch, { 'x-session-id': crypto.randomUUID() })).status).toBe(429)
    expect((await send(batch, { 'x-guest-id': crypto.randomUUID() })).status).toBe(202)
    await recorder.flush()
    expect(recorder.stats().stored).toBe(241)
  })

  it('accepts no events when disabled and rejects a whole batch under pressure', async () => {
    const off = harness(false)
    expect((await off.send()).status).toBe(204)
    expect(off.recorder.stats().pending).toBe(0)
    const small = harness(true, 1)
    expect((await small.send({ ...batch, events: [page, page] })).status).toBe(503)
    expect(small.recorder.stats()).toMatchObject({ pending: 0, dropped: 2 })
  })

  it('keeps one in-flight write, recovers after failure and never exceeds capacity', async () => {
    const { promise, reject } = Promise.withResolvers<number>()
    let writes = 0
    const recorder = new TelemetryRecorder(async rows => ++writes === 1 ? promise : rows.length, true, 2)
    const event: TelemetryEvent = { operation: 'page.view', source: 'client', failed: false }
    recorder.enqueue([event])
    const flushing = recorder.flush()
    expect(recorder.enqueue([event])).toBe(true)
    expect(recorder.enqueue([event])).toBe(false)
    await recorder.flush()
    expect(writes).toBe(1)
    expect(recorder.stats().pending).toBe(2)
    reject(new Error('database offline'))
    await flushing
    expect(recorder.stats()).toMatchObject({ pending: 0, dropped: 2, stored: 1 })
  })
})

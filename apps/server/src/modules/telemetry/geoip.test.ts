import type { TelemetryEvent } from './recorder'
import { expect, it } from 'bun:test'
import { Hono } from 'hono'
import { geoIpMiddleware } from './geoip'
import { createTelemetryController } from './ingest'
import { TelemetryRecorder } from './recorder'
import { observeHttp, observeTrpc } from './request'

const city = { country: { iso_code: 'RU' }, city: { names: { ru: 'Казань', en: 'Kazan' } }, location: { latitude: 55.8 } }
const geo = { geoCountryCode: 'RU', geoCity: 'Казань' }
const guest = { 'x-guest-id': crypto.randomUUID(), 'x-session-id': crypto.randomUUID() }
const connection = (address: string) => ({ requestIP: () => ({ address }) })

function harness(lookup: Parameters<typeof geoIpMiddleware>[0], proxies = '') {
  const rows: TelemetryEvent[] = []
  const recorder = new TelemetryRecorder(async (batch) => {
    rows.push(...batch)
    return batch.length
  }, true)
  const app = new Hono().use('*', geoIpMiddleware(lookup, proxies))
  app.route('/api/telemetry', createTelemetryController(recorder))
  app.get('/trpc', (c) => {
    for (const op of ['user.me', 'trip.list'])
      observeTrpc(c, undefined, op, 1, { ok: true, data: null }, recorder)
    return c.body(null)
  })
  app.post('/api/upload', (c) => {
    c.set('authenticatedUserId', crypto.randomUUID())
    observeHttp(c, 2, recorder)
    return c.body(null)
  })
  async function send(peer?: string, forwarded = '') {
    const res = await app.request('/api/telemetry', {
      method: 'POST',
      headers: { ...guest, 'content-type': 'application/json', 'x-forwarded-for': forwarded, 'x-real-ip': '1.1.1.1' },
      body: JSON.stringify({ platform: 'web', events: [{ name: 'page.view', screen: 'trip-list' }] }),
    }, peer ? connection(peer) : {})
    expect(res.status).toBe(202)
    await recorder.flush()
    return rows.at(-1)!
  }
  return { app, recorder, rows, send }
}

it('trusts only configured hops from the right and keeps just country and city', async () => {
  const addresses: string[] = []
  const { send, rows } = harness((address) => {
    addresses.push(address)
    return city
  }, '10.0.0.7, fd00:12::/64')
  expect(await send('::ffff:10.0.0.7', '1.1.1.1, 8.8.8.8, fd00:12::9')).toMatchObject(geo)
  expect(await send('10.0.0.7', '::ffff:808:404')).toMatchObject(geo)
  expect(await send('2606:4700:4700::1111', '1.1.1.1')).toMatchObject(geo)
  expect(addresses).toEqual(['8.8.8.8', '8.8.4.4', '2606:4700:4700::1111'])
  for (const value of [...addresses, '10.0.0.7', 'latitude', 'Kazan'])
    expect(JSON.stringify(rows)).not.toContain(value)
})

it('never guesses from private addresses, missing peers, bad headers or untrusted proxies', async () => {
  let calls = 0
  const { send } = harness(() => {
    calls++
    return city
  }, '10.1.1.0/24')
  for (const peer of [undefined, '127.0.0.1', '::1', '::ffff:192.168.1.1', '100.64.0.2', '2001:db8::1', 'fd00::2', '10.0.0.7'])
    expect((await send(peer, '8.8.8.8')).geoCountryCode).toBeUndefined()
  for (const chain of ['', '8.8.8.8, unknown', '8.8.8.8, 10.1.2.3', '8.8.8.8, 127.1', '10.1.1.9', '8.8.8.8,'.repeat(150)])
    expect((await send('10.1.1.8', chain)).geoCountryCode).toBeUndefined()
  expect(calls).toBe(0)
  expect(() => geoIpMiddleware(() => city, '0.0.0.0/0')).toThrow()
})

it('allows country-only results and lookup failures without blocking telemetry', async () => {
  for (const en of ['', 'a'.repeat(101), 'bad\0text', 'London (West End)']) {
    const { send } = harness(() => ({ country: { iso_code: 'GB' }, city: { names: { en } } }))
    expect(await send('8.8.8.8')).toMatchObject({ geoCountryCode: 'GB', geoCity: en.startsWith('London') ? 'London' : null })
  }
  function unavailable(): never {
    throw new Error('lookup failed')
  }
  for (const lookup of [() => null, () => ({ country: { iso_code: 'ZZ' } }), unavailable]) {
    const { send } = harness(lookup)
    expect((await send('8.8.8.8')).geoCountryCode).toBeUndefined()
  }
})

it('looks up each identified HTTP request just once including batched procedures', async () => {
  let calls = 0
  const { app, rows, recorder } = harness(() => {
    calls++
    return city
  })
  const peer = connection('8.8.8.8')
  await app.request('/trpc', {}, peer)
  expect(calls).toBe(0)
  await app.request('/trpc', { headers: guest }, peer)
  expect(calls).toBe(1)
  await app.request('/api/upload', { method: 'POST' }, peer)
  await recorder.flush()
  expect(calls).toBe(2)
  expect(rows).toHaveLength(5)
  for (const row of rows.slice(2))
    expect(row).toMatchObject(geo)
})

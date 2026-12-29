import type { TrackingStatus } from '../src/shared/services/tracking/tracking-types'
import { bufferTtlMs, telemetryBatchSchema } from '@injurka/trip-contract/telemetry'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { onlineFetch, setForcedOffline } from '../src/shared/lib/connectivity'
import { bindDiagnostics, observeTrackingStatus } from '../src/shared/services/telemetry/diagnostics'
import { clientEnvironment, safeStack } from '../src/shared/services/telemetry/environment'
import { apiHeaders } from '../src/shared/services/telemetry/identity'
import { observePage } from '../src/shared/services/telemetry/page'
import { createReporter } from '../src/shared/services/telemetry/reporter'

vi.mock('web-vitals', () => ({
  onFCP: (cb: VitalCallback) => cb({ value: 172.6, entries: ['private'] }),
  onCLS: (cb: VitalCallback) => cb({ value: 0.1234, entries: ['private'] }),
  onINP: (cb: VitalCallback) => cb({ value: 88, entries: ['private'] }),
}))

type VitalCallback = (sample: { value: number, entries: string[] }) => void
const owner = crypto.randomUUID()
const other = crypto.randomUUID()
const key = 'trip-scheduler:telemetry-buffer'
const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 202 }))
const events = () => send.mock.calls.flatMap(([, init]) => telemetryBatchSchema.parse(JSON.parse(String(init.body))).events)

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', send)
  sessionStorage.clear()
  localStorage.clear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  setForcedOffline(false)
  send.mockReset()
})

it('removes user agents, names, arbitrary release labels and paths at the client boundary', () => {
  expect(clientEnvironment('Linux Android private Chrome/100 Safari/500 EdgA/100', '2.1.3')).toEqual({ os: 'Android', browser: 'Edge', release: '2.1.3' })
  expect(clientEnvironment('Mozilla/5.0 (iPhone) Safari/605.1', 'secret')).toEqual({ browser: 'Safari', os: 'iOS', release: undefined })
  const error = new Error('private')
  error.stack = [
    'Error: private',
    '  at UserName (https://private.com/map.js?secret=token:1:123)',
    'onInput@file:///home/name/private.vue:55:9',
    '  at /unknown/file:55:6',
    ...Array.from({ length: 10 }).fill('  at fn (/src/secret.mjs:4:5)'),
  ].join('\n')
  expect(safeStack(error)).toBe('js:1:123\nvue:55:9\njs:4:5\njs:4:5\njs:4:5')
  expect(safeStack({ stack: 'private' })).toBeUndefined()
})

it('replays a bounded queue only for the matching account, original session and occurrence time', async () => {
  setForcedOffline(true)
  const original = apiHeaders('secret-token', owner)
  const report = createReporter(() => apiHeaders('secret-token', owner))
  const recordedAt = Date.now()

  for (let i = 0; i < 104; i++)
    report.record({ name: 'page.view', screen: 'trip-info' })

  report.diagnostic('trip-info', { name: 'sync.error', queueSize: 9, code: 'storage' }, owner)
  report.diagnostic('trip-info', { name: 'sync.error', queueSize: 999, code: 'storage' }, other)
  expect(send).not.toHaveBeenCalled()
  expect(localStorage.getItem(key)).not.toMatch(/secret|authorization|"queueSize":999/i)
  setForcedOffline(false)
  vi.advanceTimersByTime(60 * 60000)
  await createReporter(() => apiHeaders('other-secret', other)).resume()
  await createReporter(apiHeaders).resume()
  expect(send).not.toHaveBeenCalled()
  const restored = createReporter(() => apiHeaders('refreshed', owner))
  await restored.resume()
  expect(events()).toHaveLength(100)
  expect(events().at(-1)).toMatchObject({ name: 'sync.error', code: 'storage', queueSize: 9, occurredAt: recordedAt })
  expect(events().every(e => e.occurredAt === recordedAt)).toBe(true)
  expect(new Set(events().map(e => e.clientEventId)).size).toBe(100)

  for (const [, init] of send.mock.calls) {
    const headers = new Headers(init.headers)
    expect(headers.get('authorization')).toBe('Bearer refreshed')
    expect(headers.get('x-session-id')).toBe(original['x-session-id'])
  }

  expect(localStorage.getItem(key)).toBeNull()
})

it('ignores injected or expired payloads and preserves pending batches on temporary server errors', async () => {
  const report = createReporter(apiHeaders)
  setForcedOffline(true)
  report.record({ name: 'page.view', screen: 'trip-info' })
  const [stored] = JSON.parse(localStorage.getItem(key)!)
  const unsafe = structuredClone(stored)
  unsafe.body.events[0].url = 'https://private.com'
  localStorage.setItem(key, JSON.stringify([unsafe, stored]))
  setForcedOffline(false)
  send.mockResolvedValueOnce(new Response(null, { status: 503 }))
  await report.resume()
  expect(events()).toHaveLength(1)
  expect(localStorage.getItem(key)).not.toContain('private')
  vi.advanceTimersByTime(bufferTtlMs + 1)
  await report.resume()
  expect(send).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem(key)).toBeNull()
})

it('samples queue growth and native recovery without ever transmitting GPS, raw errors or account ids in event data', () => {
  const record = vi.fn()
  const stop = bindDiagnostics(record)
  const status: TrackingStatus = {
    ownerId: owner,
    running: true,
    network: 'offline',
    unsentCount: 5,
    batteryIgnored: null,
    lastFixTsUtc: null,
    nativeSyncError: 'private',
    telemetry: {
      lat: 45.6789,
      lng: 123.45,
      activity: 'bike',
      speedKmh: 1,
      accuracyM: 1,
      distanceM: 2,
      durationMs: 2000,
    },
  }
  observeTrackingStatus(status)
  observeTrackingStatus({ ...status, unsentCount: 8 })
  observeTrackingStatus({ ...status, unsentCount: 0, nativeSyncError: null, lastSyncAt: Date.now() })
  stop()
  const data = record.mock.calls.map(([d]) => d)
  expect(data.map(d => d.name)).toEqual(['sync.queue', 'sync.error', 'sync.queue', 'sync.success', 'sync.recovered'])
  expect(data.map(d => d.queueSize)).toEqual([5, 5, 0, 0, 0])
  expect(JSON.stringify(data)).not.toMatch(/private|45\.6789|123\.45|bike/)
  expect(JSON.stringify(data)).not.toContain(owner)
})

it('reports Web Vitals, offline transitions and network rejections without URLs, cancellations or telemetry recursion', async () => {
  const app = createApp({ render: () => null })
  const report = createReporter(apiHeaders)
  const page = observePage(app, report, () => 'trip-list')
  app.mount(document.createElement('div'))
  page.mounted()
  send.mockRejectedValueOnce(new DOMException('private', 'AbortError'))
  await expect(onlineFetch('/private')).rejects.toThrow()
  send.mockRejectedValueOnce(new TypeError('secret'))
  await expect(onlineFetch('/private')).rejects.toThrow()
  send.mock.calls.splice(-2)
  setForcedOffline(true)
  setForcedOffline(false)
  await vi.advanceTimersByTimeAsync(2000)
  expect(events()).toContainEqual(expect.objectContaining({ name: 'page.cls', cls: 0.1234 }))
  expect(events()).toContainEqual(expect.objectContaining({ name: 'page.fcp', durationMs: 173 }))
  expect(events()).toContainEqual(expect.objectContaining({ name: 'page.inp', durationMs: 88 }))
  expect(events().filter(e => e.name === 'network.error')).toMatchObject([{ code: 'fetch' }])
  expect(events()).toContainEqual(expect.objectContaining({ name: 'offline.start', code: 'manual' }))
  expect(events()).toContainEqual(expect.objectContaining({ name: 'offline.end', code: 'manual' }))
  expect(JSON.stringify(events())).not.toMatch(/secret|private/)
  app.unmount()
})

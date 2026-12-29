import { telemetryBatchSchema } from '@injurka/trip-contract/telemetry'
import { version } from 'uuid'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { setForcedOffline } from '../src/shared/lib/connectivity'
import { readAuthValue, TOKEN_KEY } from '../src/shared/services/api/auth-keys'
import { apiHeaders } from '../src/shared/services/telemetry/identity'
import { createReporter } from '../src/shared/services/telemetry/reporter'
import { installTelemetry } from '../src/shared/services/telemetry/router'

const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 202 }))

function payload(call: number) {
  const [url, init] = send.mock.calls[call]
  expect(url.endsWith('/api/telemetry')).toBe(true)
  expect(init.method).toBe('POST')
  expect(init.referrerPolicy).toBe('no-referrer')

  return telemetryBatchSchema.parse(JSON.parse(String(init.body)))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', send)
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.useRealTimers()
  send.mockClear()
  setForcedOffline(false)
})

describe('telemetry identity', () => {
  it('keeps a guest across reloads, starts fresh sessions on timeout, and replaces corrupt IDs', async () => {
    localStorage.setItem('trip-scheduler:guest-id', 'not-an-identifier')
    const guest = apiHeaders()
    expect(version(guest['x-guest-id'])).toBe(4)
    expect(version(guest['x-session-id'])).toBe(4)
    expect(guest.Authorization).toBeUndefined()
    expect(guest['x-platform']).toBeTruthy()
    vi.resetModules()
    const { apiHeaders: afterReload } = await import('../src/shared/services/telemetry/identity')
    expect(afterReload()).toEqual(guest)
    vi.advanceTimersByTime(29 * 60_000)
    expect(afterReload()).toEqual(guest)
    vi.advanceTimersByTime(30 * 60_000)
    const next = afterReload()
    expect(next['x-session-id']).not.toBe(guest['x-session-id'])
    expect(next['x-guest-id']).toBe(guest['x-guest-id'])
    localStorage.clear()
    expect(afterReload()['x-guest-id']).not.toBe(guest['x-guest-id'])
  })

  it('uses only memory when access to browser storage is blocked', () => {
    const blocked = {
      getItem() {
        throw new Error('Blocked')
      },
    }
    vi.stubGlobal('localStorage', blocked)
    vi.stubGlobal('sessionStorage', blocked)
    expect(readAuthValue(TOKEN_KEY)).toBeNull()
    const first = apiHeaders()
    expect(version(first['x-guest-id'])).toBe(4)
    expect(apiHeaders()).toEqual(first)
  })

  it('rotates on sign-in, switch and logout without sending the guest ID alongside a token', () => {
    const guest = apiHeaders()
    const userId = crypto.randomUUID()
    const a = apiHeaders('access-a', userId)
    const b = apiHeaders('access-b', 'account-b')
    const logout = apiHeaders()
    expect(new Set([guest, a, b, logout].map(headers => headers['x-session-id'])).size).toBe(4)
    expect(logout['x-guest-id']).toBe(guest['x-guest-id'])
    expect(a['x-guest-id']).toBeUndefined()
    expect(b.Authorization).toBe('Bearer access-b')
    expect(apiHeaders('access-a', userId)['x-session-id']).toBe(apiHeaders('refreshed', userId)['x-session-id'])
    expect(apiHeaders(null, userId)).toEqual({})
    expect(sessionStorage.getItem('trip-scheduler:telemetry-session')).not.toContain('refreshed')
  })

  it('preserves API auth without telemetry or storage when collection is disabled', async () => {
    vi.stubEnv('VITE_TELEMETRY_ENABLED', 'false')
    vi.resetModules()
    const { apiHeaders: disabled } = await import('../src/shared/services/telemetry/identity')
    expect(disabled('access-a', 'account-a')).toEqual({ Authorization: 'Bearer access-a' })
    expect(disabled()).toEqual({})
    expect(localStorage.length + sessionStorage.length).toBe(0)
  })
})

describe('telemetry delivery', () => {
  it('retries a rejected batch only once without locale fields and keeps identity and event IDs', async () => {
    vi.useRealTimers()
    setForcedOffline(true)
    const report = createReporter(apiHeaders)
    report.record({ name: 'page.view', screen: 'trip-list' })
    setForcedOffline(false)
    send.mockResolvedValueOnce(new Response(null, { status: 400 }))
    send.mockResolvedValueOnce(new Response(null, { status: 400 }))
    await report.resume()
    await report.resume()

    expect(send).toHaveBeenCalledTimes(2)
    expect(payload(0).timeZone).toBeTruthy()
    expect(payload(1)).not.toHaveProperty('timeZone')
    expect(payload(1)).not.toHaveProperty('language')
    expect(payload(1).events).toEqual(payload(0).events)
    expect(send.mock.calls[1][1].headers).toEqual(send.mock.calls[0][1].headers)
  })

  it('snapshots the device zone and only the primary language when recording each batch', () => {
    vi.useRealTimers()
    const report = createReporter(apiHeaders)
    const defaults = new Intl.DateTimeFormat().resolvedOptions()
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    zone.mockReturnValue({ ...defaults, timeZone: 'Europe/Moscow' })
    const language = vi.spyOn(navigator, 'language', 'get').mockReturnValue('ru-RU')
    report.record({ name: 'page.view', screen: 'trip-list' })
    zone.mockReturnValue({ ...defaults, timeZone: 'Asia/Singapore' })
    report.record({ name: 'page.view', screen: 'trip-info' })
    language.mockReturnValue('zh-Hant-TW')
    report.record({ name: 'page.view', screen: 'about' })
    report.flush()

    expect(send).toHaveBeenCalledTimes(3)
    expect(payload(0)).toMatchObject({ timeZone: 'Europe/Moscow', language: 'ru', events: [{ screen: 'trip-list' }] })
    expect(payload(1)).toMatchObject({ timeZone: 'Asia/Singapore', language: 'ru', events: [{ screen: 'trip-info' }] })
    expect(payload(2)).toMatchObject({ timeZone: 'Asia/Singapore', language: 'zh', events: [{ screen: 'about' }] })
  })

  it('keeps a known primary language even when browser date formatting does not support it', () => {
    vi.useRealTimers()
    vi.spyOn(Intl.DateTimeFormat, 'supportedLocalesOf').mockReturnValue([])
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('ne-NP')
    const report = createReporter(apiHeaders)
    report.record({ name: 'page.view', screen: 'about' })
    report.flush()

    expect(payload(0).language).toBe('ne')
  })

  it('keeps offline batches separate across changes of zone and language, including after reload', async () => {
    vi.useRealTimers()
    setForcedOffline(true)
    const report = createReporter(apiHeaders)
    const defaults = new Intl.DateTimeFormat().resolvedOptions()
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    zone.mockReturnValue({ ...defaults, timeZone: 'UTC' })
    const language = vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US')
    report.record({ name: 'page.view', screen: 'about' })
    language.mockReturnValue('fil-PH')
    report.record({ name: 'page.view', screen: 'onboarding' })
    zone.mockReturnValue({ ...defaults, timeZone: 'Asia/Manila' })
    report.record({ name: 'page.view', screen: 'sign-in' })
    zone.mockReturnValue({ ...defaults, timeZone: 'Asia/Tokyo' })
    setForcedOffline(false)
    await createReporter(apiHeaders).resume()

    expect(send).toHaveBeenCalledTimes(3)
    expect(payload(0)).toMatchObject({ timeZone: 'UTC', language: 'en' })
    expect(payload(1)).toMatchObject({ timeZone: 'UTC', language: 'fil' })
    expect(payload(2)).toMatchObject({ timeZone: 'Asia/Manila', language: 'fil' })
  })

  it('sends the event without regional settings when the browser does not expose them', () => {
    vi.useRealTimers()
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(() => {
      throw new Error('Blocked')
    })
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('private value')
    const report = createReporter(apiHeaders)
    report.record({ name: 'page.view', screen: 'about' })
    report.flush()

    expect(payload(0)).not.toHaveProperty('timeZone')
    expect(payload(0)).not.toHaveProperty('language')
    expect(payload(0).events).toMatchObject([{ screen: 'about' }])
  })

  it('preserves the load timing and event ID if an older API rejects document bytes alone', async () => {
    vi.useRealTimers()
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(() => {
      throw new Error('Blocked')
    })
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('')
    setForcedOffline(true)
    const report = createReporter(apiHeaders)
    report.pageTiming('about')('page.load', 45, 4096)
    setForcedOffline(false)
    send.mockResolvedValueOnce(new Response(null, { status: 400 }))
    await report.resume()

    expect(send).toHaveBeenCalledTimes(2)
    const original = payload(0)
    expect(original.events[0]).toMatchObject({ name: 'page.load', durationMs: 45, bytes: 4096 })
    expect(payload(1).events[0]).toEqual({
      name: 'page.load',
      screen: 'about',
      durationMs: 45,
      occurredAt: original.events[0].occurredAt,
      clientEventId: original.events[0].clientEventId,
    })
  })

  it('keeps page load timings even if the document size is unavailable or invalid', () => {
    const report = createReporter(apiHeaders)
    const measure = report.pageTiming('about')
    const sizes = [undefined, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]

    for (const size of sizes)
      measure('page.load', 45, size)

    report.flush()
    const { events } = payload(0)
    expect(events).toHaveLength(sizes.length)
    expect(events.every(event => event.name === 'page.load' && event.durationMs === 45 && !('bytes' in event))).toBe(true)
  })

  it('never sends pending events under a different token', () => {
    let token: string | undefined
    const report = createReporter(() => apiHeaders(token, token))
    const measureGuest = report.pageTiming('sign-in')
    report.record({ name: 'page.view', screen: 'sign-in' })
    token = 'secret'
    measureGuest('page.lcp', 900)
    measureGuest('page.load', 900, 4096)
    report.record({ name: 'page.view', screen: 'trip-list' })
    token = 'other-secret'
    report.record({ name: 'page.view', screen: 'blog-list' })
    vi.advanceTimersByTime(1500)
    expect(send).toHaveBeenCalledTimes(3)
    expect(send.mock.calls.map(([, request]) => new Headers(request.headers).get('authorization'))).toEqual([null, 'Bearer secret', 'Bearer other-secret'])
    expect([0, 1, 2].map(index => payload(index).events.map(event => event.screen))).toEqual([['sign-in'], ['trip-list'], ['blog-list']])
    expect(send.mock.calls.every(([, request]) => !String(request.body).includes('secret'))).toBe(true)
  })

  it('bounds batches and only resumes failed and offline events on a separate delivery attempt', async () => {
    const report = createReporter(apiHeaders)
    send.mockRejectedValueOnce(new Error('Network failed'))

    for (let i = 0; i < 21; i++)
      report.record({ name: 'page.view', screen: 'trip-list' })

    expect(payload(0).events).toHaveLength(20)
    setForcedOffline(true)
    report.record({ name: 'page.view', screen: 'blog-list' })
    await vi.advanceTimersByTimeAsync(2000)
    setForcedOffline(false)
    report.flush()
    expect(send).toHaveBeenCalledTimes(1)
    await report.resume()
    expect(send.mock.calls.slice(1).flatMap((_, i) => payload(i + 1).events)).toHaveLength(22)
  })

  it('shares guest and account sessions across real tRPC and upload headers', async () => {
    vi.useRealTimers()
    vi.resetModules()
    const auth = { user: null as { id: string } | null, tokenPair: { accessToken: '' } }
    vi.doMock('~/shared/store/auth.store', () => ({ TOKEN_KEY: 'auth_token', useAuthStore: () => auth }))
    const { trpc } = await import('../src/shared/services/trpc/trpc.service')
    const { uploadHeaders } = await import('../src/shared/services/trpc/auth-token.service')
    const { apiHeaders: current } = await import('../src/shared/services/telemetry/identity')

    send.mockResolvedValueOnce(Response.json([{ result: { data: {} } }]))
    await trpc.geo.catalogStatus.query()
    const guest = new Headers(send.mock.calls[0][1].headers)
    expect(guest.get('x-guest-id')).toBe(current()['x-guest-id'])
    expect(guest.get('x-session-id')).toBe(current()['x-session-id'])
    expect(guest.has('authorization')).toBe(false)

    auth.user = { id: 'alice' }
    auth.tokenPair.accessToken = 'access-a'
    send.mockResolvedValueOnce(Response.json([{ result: { data: {} } }]))
    await trpc.geo.catalogStatus.query()
    const signedIn = new Headers(send.mock.calls[1][1].headers)
    expect(signedIn.has('x-guest-id')).toBe(false)
    expect(signedIn.get('authorization')).toBe('Bearer access-a')
    expect(signedIn.get('x-session-id')).toBe(uploadHeaders()['x-session-id'])
    expect(signedIn.get('x-session-id')).not.toBe(guest.get('x-session-id'))
    vi.doUnmock('~/shared/store/auth.store')
  })

  it('records only known screens, sections, timing values and safe error codes across navigation', async () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ responseStart: 121.3, loadEventEnd: 842.4, decodedBodySize: 4096, encodedBodySize: 1024 } as PerformanceNavigationTiming])
    vi.stubGlobal('PerformanceObserver', class {
      static supportedEntryTypes = ['largest-contentful-paint']
      observe() {}
      takeRecords() { return [{ startTime: 412 }, { startTime: 701.6 }] }
      disconnect() {}
    })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/trip/:id', name: 'trip-info', component: {} },
        { path: '/blog', name: 'blog-list', component: {} },
      ],
    })
    const app = createApp({})
    const previousErrorHandler = vi.fn()
    app.config.errorHandler = previousErrorHandler
    const mounted = installTelemetry(app, router, apiHeaders)
    await router.push('/trip/private-id?shareSlug=secret&token=secret')
    mounted()
    await router.isReady()
    window.dispatchEvent(new Event('load'))
    await vi.advanceTimersByTimeAsync(1)
    await router.push('/trip/private-id?section=bookings')
    await router.push('/trip/private-id?section=bookings&booking=private-id')
    await router.push('/trip/private-id?section=secret')
    await router.push('/trip/private-id?day=private-id')
    await router.push('/blog')
    app.config.errorHandler?.(new Error('secret'), null, 'secret')
    app.config.errorHandler?.(new Error('again'), null, 'other')
    window.dispatchEvent(new Event('pagehide'))
    expect(previousErrorHandler).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenCalledTimes(1)
    const { events } = payload(0)
    expect(JSON.stringify(events)).not.toMatch(/secret|private-id/)
    expect(events.filter(event => event.name === 'page.view').map(event => event.screen)).toEqual(['trip-info', 'blog-list'])
    expect(events.filter(event => event.name === 'trip.section').map(event => event.screen)).toEqual(['overview', 'bookings', 'day'])
    expect(events.every(event => event.occurredAt && event.clientEventId && version(event.clientEventId) === 4)).toBe(true)
    expect(events.filter(event => event.name === 'client.error')).toMatchObject([{ name: 'client.error', screen: 'blog-list', code: 'vue' }])
    expect(events).toContainEqual(expect.objectContaining({ name: 'page.ttfb', durationMs: 121, screen: 'trip-info' }))
    expect(events.filter(event => 'bytes' in event)).toMatchObject([{ name: 'page.load', durationMs: 842, screen: 'trip-info', bytes: 4096 }])
    expect(events).toContainEqual(expect.objectContaining({ name: 'page.lcp', durationMs: 702, screen: 'trip-info' }))
    expect(events).toContainEqual(expect.objectContaining({ name: 'app.ready', screen: 'trip-info' }))
    expect(events).toContainEqual(expect.objectContaining({ name: 'route.change', screen: 'blog-list' }))
  })
})

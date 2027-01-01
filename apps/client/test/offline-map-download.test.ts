import type { OfflineMapCoverage, OfflineMapOptions } from '../src/shared/lib/offline-map-options'
import type { TripWithDays } from '../src/shared/types/models/trip'
import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test'
import { memoryCaches, MemoryStorage } from './helpers/offline-browser'

mock.module('~/shared/lib/map-styles-sources', () => ({
  getEffectiveMapTilerKey: () => '',
  getMapStyle: () => '',
}))
const planner = await import('../src/shared/lib/offline-map')
let restorePlan: () => void
afterEach(() => restorePlan())
const { downloadOfflineMapAreas } = await import('../src/shared/lib/offline-map-download')
const { OFFLINE_CACHE_READY_URL } = await import('../src/shared/lib/offline-cache')
const trip = {
  id: 'trip',
  sections: [],
  days: ['day-1', 'day-2'].map(id => ({ id, title: id, activities: [{ sections: [{ type: 'geolocation', points: [{ coordinates: [121, 25] }] }] }] })),
} as unknown as TripWithDays
let cache = memoryCaches()
let failedUrl = ''
let plannedUrls: string[] | undefined
let fetched: string[] = []
let checkpoints: OfflineMapCoverage[] = []
const options: OfflineMapOptions = { maxZoom: 12, style: 'osm' }

beforeEach(() => {
  plannedUrls = undefined
  const plan = spyOn(planner, 'planOfflineMap').mockImplementation(async (trip: TripWithDays) => plannedUrls ?? ['https://maps.test/shared.pbf', `https://maps.test/${trip.days[0].id}.pbf`])
  restorePlan = () => plan.mockRestore()
  cache = memoryCaches()
  failedUrl = ''
  fetched = []
  checkpoints = []
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: cache.api })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() })
  localStorage.setItem('auth_user', JSON.stringify({ id: 'alice' }))
  globalThis.fetch = mock(async (url: string | URL | Request) => {
    fetched.push(String(url))

    return new Response('tile', { status: String(url) === failedUrl ? 503 : 200 })
  }) as unknown as typeof fetch
})
async function download(settings = options, signal?: AbortSignal) {
  return downloadOfflineMapAreas(
    trip,
    'test-map',
    'alice',
    settings,
    () => {},
    async (coverage) => { checkpoints.push(coverage) },
    signal,
  )
}

describe('incremental map downloads within one trip', () => {
  it('shares common resources and checkpoints each finished area', async () => {
    const result = await download()
    expect(result.completedAreas).toBe(2)
    expect(checkpoints.map(area => area.areaId)).toEqual(['day-1', 'day-2'])
    expect(fetched.filter(url => url.endsWith('shared.pbf'))).toHaveLength(1)
    expect(cache.data.get('test-map')?.has(OFFLINE_CACHE_READY_URL)).toBe(true)
  })
  it('keeps completed areas and retries only missing resources', async () => {
    failedUrl = 'https://maps.test/day-2.pbf'
    expect((await download()).failedAreas).toBe(1)
    expect(checkpoints.map(area => area.areaId)).toEqual(['day-1'])
    failedUrl = ''
    fetched = []
    const result = await download()
    expect(result.failedAreas).toBe(0)
    expect(fetched).toEqual(['https://maps.test/day-2.pbf'])
  })
  it('downloads a chosen day without fetching other areas', async () => {
    await download({ ...options, areaIds: ['day-2'] })
    expect(fetched).not.toContain('https://maps.test/day-1.pbf')
    expect(checkpoints).toHaveLength(1)
    expect(checkpoints[0].maxZoom).toBe(12)
  })
  it('allows explicitly refreshing already saved resources', async () => {
    await download()
    fetched = []
    const result = await download({ ...options, refresh: true })
    expect(result.downloadedBytes).toBe(12)
    expect(result.storedBytesDelta).toBe(0)
    expect(fetched).toContain('https://maps.test/day-1.pbf')
    expect(fetched).toContain('https://maps.test/day-2.pbf')
    expect(fetched.filter(url => url.endsWith('shared.pbf'))).toHaveLength(1)
  })
  it('cleans up an old three-host OSM cache without touching a unique tile or reloading the canonical one', async () => {
    const saved = await cache.api.open('test-map')
    const url = 'https://a.tile.openstreetmap.org/0/0/0.png'
    plannedUrls = [url]

    for (const part of ['a', 'b', 'c'])
      await saved.put(url.replace('a.tile', `${part}.tile`), new Response('tile'))

    const unique = 'https://b.tile.openstreetmap.org/1/1/1.png'
    await saved.put(unique, new Response('old'))
    const result = await download()
    expect(fetched).toEqual([])
    expect(result.storedBytesDelta).toBe(-8)
    expect((await saved.keys()).map(item => item.url).sort()).toEqual([url, unique, OFFLINE_CACHE_READY_URL].sort())
  })
  it('aborts requests in flight without scheduling the rest of the map', async () => {
    const controller = new AbortController()
    const signals: AbortSignal[] = []
    const started = Promise.withResolvers<void>()
    globalThis.fetch = mock((_url: RequestInfo | URL, options: RequestInit) => {
      const signal = options.signal!
      signals.push(signal)
      started.resolve()

      return new Promise<Response>((_, reject) => {
        if (signal.aborted)
          reject(signal.reason)
        else
          signal.addEventListener('abort', () => reject(signal.reason))
      })
    }) as unknown as typeof fetch
    const saving = download(options, controller.signal)
    await started.promise
    controller.abort()
    await expect(saving).rejects.toThrow()
    expect(signals.every(signal => signal.aborted)).toBe(true)
    expect(checkpoints).toEqual([])
    expect(cache.data.get('test-map')?.size).toBe(0)
  })
  it('preserves checkpoints on storage exhaustion and does not suggest splitting the trip', async () => {
    const open = cache.api.open.bind(cache.api)
    cache.api.open = async (name) => {
      const saved = await open(name)
      const put = saved.put.bind(saved)
      saved.put = async (request, response) => {
        if (String(request).endsWith('day-2.pbf'))
          throw new DOMException('Full', 'QuotaExceededError')

        return put(request, response)
      }

      return saved
    }
    await expect(download()).rejects.toThrow('Скачанные участки сохранены')
    expect(checkpoints.map(area => area.areaId)).toEqual(['day-1'])
    expect(cache.data.get('test-map')?.has('https://maps.test/day-1.pbf')).toBe(true)
  })
})

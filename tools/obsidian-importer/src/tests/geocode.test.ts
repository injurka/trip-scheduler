import type { GeoCache, GeocodeCacheEntry, GeocodeCoords, GeocodeTraceEvent } from '../lib/geocode'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { loadImporterConfig } from '../config/loader'
import {
  buildGeocodeCacheKey,
  CITY_CENTER_CACHE_PREFIX,
  countGeocodeLocations,
  geocodeDistanceKm,
  geocodeLocation,
  getGeocodeStats,
  normalizeGeocodeCacheKey,
  resetGeocodeStats,
  reverseGeocodeLocation,
} from '../lib/geocode'

const originalFetch = globalThis.fetch
const SINGAPORE_CENTER: GeocodeCoords = [103.851959, 1.290270]
const SINGAPORE: GeocodeCoords = [103.868591, 1.282334]
const HUNGARY: GeocodeCoords = [19.0895082, 47.5121016]

let testConfigDir: string | undefined

function entry(coordinates: GeocodeCoords | null, source = 'test'): GeocodeCacheEntry {
  return { coordinates, updatedAt: new Date().toISOString(), source }
}

function makeCacheWithCenter(): GeoCache {
  const cache: GeoCache = new Map()
  cache.set(`${CITY_CENTER_CACHE_PREFIX}сингапур`, entry(SINGAPORE_CENTER, 'derived'))
  return cache
}

function mockFetch(handler: (url: string) => Response): { calls: string[] } {
  const calls: string[] = []
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input)
    calls.push(url)
    return handler(url)
  }) as typeof fetch
  return { calls }
}

function emptyProviderResponses(url: string): Response {
  if (url.includes('photon.komoot.io'))
    return Response.json({ features: [] })
  return Response.json([])
}

describe('geocode cache keys', () => {
  it('normalizes case, punctuation and location context', () => {
    expect(buildGeocodeCacheKey('  Gardens by the Bay! ', 'Сингапур')).toBe('gardens by the bay__сингапур')
    expect(normalizeGeocodeCacheKey('Gardens by the Bay Singapore__Сингапур')).toBe('gardens by the bay singapore__сингапур')
    expect(normalizeGeocodeCacheKey('__city__::Сингапур')).toBe('__city__::сингапур')
  })

  it('counts only location entries and skips city centers', () => {
    const cache = makeCacheWithCenter()
    cache.set(buildGeocodeCacheKey('Gardens by the Bay', 'Сингапур'), entry(SINGAPORE))
    cache.set(buildGeocodeCacheKey('Missing', 'Сингапур'), entry(null, 'miss'))
    expect(cache.size).toBe(3)
    expect(countGeocodeLocations(cache)).toBe(1)
  })

  it('measures distance between coordinates', () => {
    expect(geocodeDistanceKm(SINGAPORE, HUNGARY)).toBeGreaterThan(9000)
    expect(geocodeDistanceKm(SINGAPORE, SINGAPORE_CENTER)).toBeLessThan(10)
  })
})

describe('geocodeLocation cache behavior', () => {
  beforeAll(() => {
    testConfigDir = mkdtempSync(join(tmpdir(), 'geocode-test-config-'))
    const configPath = join(testConfigDir, 'importer.config.json')
    writeFileSync(configPath, JSON.stringify({
      geocoding: {
        nominatimMinIntervalMs: 0,
        retryDelayMs: 0,
      },
    }))
    loadImporterConfig(configPath)
  })

  afterAll(() => {
    if (testConfigDir)
      rmSync(testConfigDir, { recursive: true, force: true })
  })

  beforeEach(() => {
    resetGeocodeStats()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('returns cached coordinates without network and reports a cache hit', async () => {
    const cache = makeCacheWithCenter()
    cache.set(buildGeocodeCacheKey('Gardens by the Bay Singapore', 'Сингапур'), entry([103.86496, 1.2811486]))
    const fetchMock = mockFetch(emptyProviderResponses)
    const events: GeocodeTraceEvent[] = []

    const coords = await geocodeLocation('  gardens by the bay singapore! ', cache, 'Сингапур', event => events.push(event))

    expect(coords).toEqual([103.86496, 1.2811486])
    expect(fetchMock.calls).toHaveLength(0)
    expect(events.map(event => event.source)).toEqual(['cache-hit'])
    expect(getGeocodeStats()).toMatchObject({ cacheHits: 1, networkRequests: 0 })
  })

  it('simplifies an airport terminal query when providers miss the full name', async () => {
    const cache = makeCacheWithCenter()
    const fetchMock = mockFetch((url) => {
      const decoded = decodeURIComponent(url)
      if (decoded.includes('Terminal'))
        return emptyProviderResponses(url)
      if (url.includes('photon.komoot.io'))
        return Response.json({ features: [{ geometry: { coordinates: SINGAPORE }, properties: { name: 'Changi Airport' } }] })
      return Response.json([{ lat: String(SINGAPORE[1]), lon: String(SINGAPORE[0]), display_name: 'Changi Airport' }])
    })
    const key = buildGeocodeCacheKey('Changi Airport Terminal 4 Departures', 'Сингапур')

    const coords = await geocodeLocation('Changi Airport Terminal 4 Departures', cache, 'Сингапур')

    expect(coords).toEqual(SINGAPORE)
    expect(cache.get(key)?.source).toBe('photon')
    expect(fetchMock.calls.some(url => /q=Changi(?:\+|%20| )Airport/.test(decodeURIComponent(url)))).toBe(true)
  })

  it('does not pin a negative entry when one provider is offline and another returns empty', async () => {
    const cache: GeoCache = new Map()
    mockFetch((url) => {
      if (url.includes('photon.komoot.io'))
        throw new Error('offline')
      return Response.json([])
    })
    const events: GeocodeTraceEvent[] = []

    const coords = await geocodeLocation('Unknown Place', cache, undefined, event => events.push(event))

    expect(coords).toBeNull()
    expect(cache.has(buildGeocodeCacheKey('Unknown Place'))).toBe(false)
    expect(events.map(event => event.source)).toEqual(['network', 'not-found'])
    expect(getGeocodeStats()).toMatchObject({ notFound: 1, networkErrors: 1 })
  })

  it('reuses an embedded coordinate entry through a longer name alias', async () => {
    const cache = makeCacheWithCenter()
    cache.set(buildGeocodeCacheKey('The Pod @ Beach Road', 'Сингапур'), entry([103.860678, 1.300817], 'embedded'))
    const fetchMock = mockFetch(emptyProviderResponses)

    const coords = await geocodeLocation('The Pod @ Beach Road Boutique Capsule Hotel Singapore', cache, 'Сингапур')

    expect(coords).toEqual([103.860678, 1.300817])
    expect(fetchMock.calls).toHaveLength(0)
    expect(getGeocodeStats()).toMatchObject({ cacheHits: 1, networkRequests: 0 })
  })

  it('geocodes over network once and reuses the result from cache', async () => {
    const cache = makeCacheWithCenter()
    const fetchMock = mockFetch(() => Response.json({
      features: [{
        geometry: { coordinates: SINGAPORE },
        properties: { name: 'Satay by the Bay', city: 'Singapore', country: 'Singapore', osm_value: 'restaurant' },
      }],
    }))

    const first = await geocodeLocation('Satay by the Bay', cache, 'Сингапур')
    expect(first).toEqual(SINGAPORE)
    const key = buildGeocodeCacheKey('Satay by the Bay', 'Сингапур')
    expect(cache.get(key)?.coordinates).toEqual(SINGAPORE)
    expect(cache.get(key)?.source).toBe('photon')
    expect(cache.get(key)?.accuracy).toBe('restaurant')
    expect(getGeocodeStats()).toMatchObject({ cacheHits: 0, networkRequests: 1 })

    const events: GeocodeTraceEvent[] = []
    const second = await geocodeLocation('satay by the bay', cache, 'Сингапур', event => events.push(event))

    expect(second).toEqual(SINGAPORE)
    expect(fetchMock.calls).toHaveLength(1)
    expect(events.map(event => event.source)).toEqual(['cache-hit'])
    expect(getGeocodeStats()).toMatchObject({ cacheHits: 1, networkRequests: 1 })
  })

  it('retries a transient network failure once', async () => {
    const cache = makeCacheWithCenter()
    let attempts = 0
    globalThis.fetch = (async () => {
      attempts++
      if (attempts === 1)
        throw new Error('temporary')
      return Response.json({ features: [{ geometry: { coordinates: SINGAPORE } }] })
    }) as unknown as typeof fetch

    const coords = await geocodeLocation('Satay by the Bay', cache, 'Сингапур')

    expect(coords).toEqual(SINGAPORE)
    expect(attempts).toBe(2)
    expect(getGeocodeStats()).toMatchObject({ networkRequests: 2, networkErrors: 0 })
  })

  it('rejects a cached result too far from the city and re-geocodes', async () => {
    const cache = makeCacheWithCenter()
    const key = buildGeocodeCacheKey('World of Plants', 'Сингапур')
    cache.set(key, entry(HUNGARY))
    const fetchMock = mockFetch(emptyProviderResponses)
    const events: GeocodeTraceEvent[] = []

    const coords = await geocodeLocation('World of Plants', cache, 'Сингапур', event => events.push(event))

    expect(coords).toBeNull()
    // Один вариант запроса (кириллический контекст не добавляется к латинскому запросу) × два провайдера.
    expect(fetchMock.calls).toHaveLength(2)
    expect(events.map(event => event.source)).toEqual(['cache-rejected', 'network', 'not-found'])
    expect(getGeocodeStats()).toMatchObject({
      cacheRejected: 1,
      networkRequests: 2,
      notFound: 1,
    })

    // Заведомо неудачный поиск закеширован: повторный вызов не ходит в сеть.
    expect(cache.get(key)?.coordinates).toBeNull()
    const repeatEvents: GeocodeTraceEvent[] = []
    const repeated = await geocodeLocation('World of Plants', cache, 'Сингапур', event => repeatEvents.push(event))
    expect(repeated).toBeNull()
    expect(fetchMock.calls).toHaveLength(2)
    expect(repeatEvents.map(event => event.source)).toEqual(['cache-negative'])
    expect(getGeocodeStats()).toMatchObject({ cacheNegativeHits: 1 })
  })

  it('derives the city center from cached locations when the center is not cached yet', async () => {
    const cache: GeoCache = new Map()
    cache.set(buildGeocodeCacheKey('Gardens by the Bay', 'Сингапур'), entry([103.86496, 1.2811486]))
    cache.set(buildGeocodeCacheKey('Satay by the Bay Singapore', 'Сингапур'), entry(SINGAPORE))
    cache.set(buildGeocodeCacheKey('Singapore Botanic Gardens', 'Сингапур'), entry([103.8156151, 1.3146321]))
    const key = buildGeocodeCacheKey('World of Plants', 'Сингапур')
    cache.set(key, entry(HUNGARY))
    const fetchMock = mockFetch(emptyProviderResponses)

    const coords = await geocodeLocation('World of Plants', cache, 'Сингапур')

    expect(coords).toBeNull()
    expect(cache.get(key)?.coordinates).toBeNull()
    expect(cache.get(`${CITY_CENTER_CACHE_PREFIX}сингапур`)?.coordinates).toBeDefined()
    expect(fetchMock.calls.length).toBe(2)
  })

  it('expires stale negative cache entries after the configured TTL', async () => {
    const cache: GeoCache = new Map()
    const key = buildGeocodeCacheKey('Nowhere Place')
    cache.set(key, {
      coordinates: null,
      updatedAt: new Date(0).toISOString(),
      source: 'miss',
    })
    mockFetch(emptyProviderResponses)
    const events: GeocodeTraceEvent[] = []

    const result = await geocodeLocation('Nowhere Place', cache, undefined, event => events.push(event))

    expect(result).toBeNull()
    expect(events.map(event => event.source)).toContain('cache-expired')
    expect(getGeocodeStats()).toMatchObject({ cacheExpired: 1, networkRequests: 2 })
  })

  it('rejects a far network result instead of storing wrong coordinates', async () => {
    const cache = makeCacheWithCenter()
    const key = buildGeocodeCacheKey('World of Plants', 'Сингапур')
    const fetchMock = mockFetch((url) => {
      if (url.includes('photon.komoot.io'))
        return Response.json({ features: [{ geometry: { coordinates: HUNGARY } }] })
      return Response.json([])
    })
    const events: GeocodeTraceEvent[] = []

    const coords = await geocodeLocation('World of Plants', cache, 'Сингапур', event => events.push(event))

    expect(coords).toBeNull()
    expect(fetchMock.calls.length).toBe(2)
    expect(cache.get(key)?.coordinates).toBeNull()
    expect(events[0]?.source).toBe('network')
    expect(events.some(event => event.source === 'result-rejected')).toBe(true)
    expect(getGeocodeStats().resultsRejected).toBeGreaterThan(0)
  })

  it('caches definitive misses but never caches network failures', async () => {
    const fetchMock = mockFetch(emptyProviderResponses)
    const cache: GeoCache = new Map()
    const key = buildGeocodeCacheKey('Nowhere Place')

    const first = await geocodeLocation('Nowhere Place', cache)
    expect(first).toBeNull()
    expect(cache.get(key)?.coordinates).toBeNull()
    expect(getGeocodeStats()).toMatchObject({ networkRequests: 2, notFound: 1 })

    const second = await geocodeLocation('Nowhere Place', cache)
    expect(second).toBeNull()
    expect(fetchMock.calls).toHaveLength(2)
    expect(getGeocodeStats()).toMatchObject({ cacheNegativeHits: 1 })

    const failingCache: GeoCache = new Map()
    globalThis.fetch = (async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    const events: GeocodeTraceEvent[] = []
    const failed = await geocodeLocation('Nowhere Place', failingCache, undefined, event => events.push(event))
    expect(failed).toBeNull()
    expect(failingCache.has(key)).toBe(false)
    expect(events.map(event => event.source)).toEqual(['network', 'network-error'])
    expect(getGeocodeStats()).toMatchObject({ networkErrors: 1, networkRequests: 6, cacheNegativeHits: 1 })
  })

  it('reverse geocodes coordinates and caches the address', async () => {
    const cache: GeoCache = makeCacheWithCenter()
    const fetchMock = mockFetch(() => Response.json({
      features: [{
        properties: {
          name: 'Gardens by the Bay',
          city: 'Singapore',
          country: 'Singapore',
        },
      }],
    }))
    const events: GeocodeTraceEvent[] = []

    const address = await reverseGeocodeLocation(SINGAPORE, cache, event => events.push(event))
    expect(address).toBe('Gardens by the Bay, Singapore')
    expect(events.map(event => event.source)).toEqual(['network'])
    expect(events[0]?.kind).toBe('reverse')

    const cachedEvents: GeocodeTraceEvent[] = []
    const second = await reverseGeocodeLocation(SINGAPORE, cache, event => cachedEvents.push(event))
    expect(second).toBe(address)
    expect(fetchMock.calls).toHaveLength(1)
    expect(cachedEvents.map(event => event.source)).toEqual(['cache-hit'])
  })
})

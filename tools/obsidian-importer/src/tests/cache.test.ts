import type { GeoCache, GeocodeCacheEntry } from '../lib/geocode'
import type { ParsedDay } from '../types'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { clearCache, getCacheDir, getCacheStats, loadGeocodeCache, saveGeocodeCache } from '../lib/cache'
import { loadCityMappingManifest } from '../lib/city-mapping'
import { resolveActivityLocationContext, resolveDayLocationContext, resolveLocationLocationContext } from '../lib/day-context'
import { buildGeocodeCacheKey, CITY_CENTER_CACHE_PREFIX, resetGeocodeStats } from '../lib/geocode'
import { buildGeocodePlan } from '../lib/geocode-plan'
import { extractCoordinatesFromUrl, extractLocationsFromText } from '../parsers/location'

function entry(coordinates: [number, number] | null, source = 'test'): GeocodeCacheEntry {
  return { coordinates, updatedAt: new Date().toISOString(), source }
}

function withTempCacheDir(run: (directory: string) => void): void {
  const directory = mkdtempSync(join(tmpdir(), 'importer-cache-'))
  const previous = process.env.OBSIDIAN_IMPORTER_CACHE_DIR
  process.env.OBSIDIAN_IMPORTER_CACHE_DIR = directory
  try {
    run(directory)
  }
  finally {
    if (previous === undefined)
      delete process.env.OBSIDIAN_IMPORTER_CACHE_DIR
    else
      process.env.OBSIDIAN_IMPORTER_CACHE_DIR = previous
    rmSync(directory, { recursive: true, force: true })
  }
}

test('cache directory override, versioned save/load and stats/clear', () => {
  withTempCacheDir((directory) => {
    expect(getCacheDir()).toBe(directory)
    const cache: GeoCache = new Map([
      [buildGeocodeCacheKey('Gardens by the Bay', 'Сингапур'), entry([103.86496, 1.2811486], 'photon')],
      [`${CITY_CENTER_CACHE_PREFIX}сингапур`, entry([103.85, 1.29], 'derived')],
    ])
    saveGeocodeCache(cache)
    const file = join(directory, 'geocode-cache.json')
    expect(existsSync(file)).toBe(true)
    const loaded = loadGeocodeCache()
    expect(loaded.get(buildGeocodeCacheKey('Gardens by the Bay', 'Сингапур'))?.coordinates).toEqual([103.86496, 1.2811486])
    expect(loaded.get(buildGeocodeCacheKey('Gardens by the Bay', 'Сингапур'))?.source).toBe('photon')

    const stats = getCacheStats()
    const geocodeInfo = stats.find(item => item.kind === 'geocode')
    expect(geocodeInfo).toMatchObject({ exists: true, entries: 2 })

    const removed = clearCache('geocode')
    expect(removed[0]?.removed).toBe(true)
    expect(existsSync(file)).toBe(false)
  })
})

test('loads legacy flat cache format and expires old negative entries', () => {
  withTempCacheDir((directory) => {
    writeFileSync(join(directory, 'geocode-cache.json'), JSON.stringify({
      'Gardens by the Bay__Сингапур': [103.86496, 1.2811486],
      'Unknown Place__Сингапур': null,
    }))
    const loaded = loadGeocodeCache()
    const positive = loaded.get(buildGeocodeCacheKey('Gardens by the Bay', 'Сингапур'))
    const negative = loaded.get(buildGeocodeCacheKey('Unknown Place', 'Сингапур'))
    expect(positive?.coordinates).toEqual([103.86496, 1.2811486])
    expect(positive?.source).toBe('legacy')
    expect(negative?.coordinates).toBeNull()
    expect(Date.parse(negative!.updatedAt)).toBe(0)
  })
})

test('day location context uses frontmatter, day location and city fallback', () => {
  const baseDay = {
    rawContent: '',
    title: 'День в пути',
    fileName: '01 День.md',
  }
  expect(resolveDayLocationContext({ ...baseDay, base_city: 'Сингапур' }, ['Сингапур', 'Малакка'])).toEqual({
    locationContext: 'Сингапур',
    dayContextText: 'День в пути 01 День.md',
    routeCities: [],
    multiCity: false,
  })
  expect(resolveDayLocationContext({ ...baseDay, location: 'Куала-Лумпур → Малакка' }, ['Сингапур', 'Малакка'])).toMatchObject({
    locationContext: 'Малакка',
    dayContextText: 'Малакка Куала-Лумпур → Малакка День в пути 01 День.md',
  })
  expect(resolveDayLocationContext(baseDay, ['Сингапур'])).toMatchObject({ locationContext: 'Сингапур' })
})

test('transit days parse route cities and do not force base_city context', () => {
  const aliases = {
    moscow: 'Москва',
    москва: 'Москва',
    chengdu: 'Чэнду',
    чэнду: 'Чэнду',
  }
  const transitDay = {
    rawContent: '',
    title: 'Вылет через Чэнду',
    fileName: '00 Россия.md',
    base_city: 'Сингапур',
    frontmatter: { mode: 'transit' },
    location: 'Москва (Казанский вокзал) ➔ Шереметьево (терминал C) ➔ Чэнду (Тяньфу) ➔ Сингапур',
  }
  const dayContext = resolveDayLocationContext(transitDay, ['Сингапур', 'Джорджтаун'], aliases)
  expect(dayContext.multiCity).toBe(true)
  expect(dayContext.routeCities).toEqual(['Москва', 'Чэнду', 'Сингапур'])

  const knownCities = [...new Set(['Сингапур', 'Джорджтаун', ...dayContext.routeCities])]
  expect(resolveActivityLocationContext('Метро до Ховрино', dayContext.locationContext, knownCities, aliases, true)).toBeUndefined()
  expect(resolveActivityLocationContext('Перелёт Чэнду ➔ Сингапур', dayContext.locationContext, knownCities, aliases, true)).toBe('Сингапур')
  expect(resolveLocationLocationContext('аэропорт Тяньфу', 'Паспортный контроль', dayContext.locationContext, knownCities, aliases, true)).toBeUndefined()
})

test('transit route cities ignore POI waypoints and keep only known cities', () => {
  const aliases = { 'ipoh': 'Ипох', 'kl': 'Куала-Лумпур', 'kuala lumpur': 'Куала-Лумпур' }
  const day = {
    rawContent: '',
    title: 'Пещерный храм, поезд и заселение у станции Bangsar',
    fileName: '10 Куала-Лумпур.md',
    base_city: 'Куала-Лумпур',
    frontmatter: { mode: 'transit' },
    location: 'Ипох ➔ Sam Poh Tong ➔ Tasik Cermin ➔ Ipoh Station ➔ KL Sentral ➔ Bangsar',
  }
  const dayContext = resolveDayLocationContext(day, ['Сингапур', 'Джорджтаун', 'Ипох', 'Куала-Лумпур'], aliases)
  expect(dayContext.routeCities).toEqual(['Ипох', 'Куала-Лумпур'])
  const knownCities = [...new Set(['Сингапур', 'Джорджтаун', 'Ипох', 'Куала-Лумпур', ...dayContext.routeCities])]
  expect(resolveLocationLocationContext('Sam Poh Tong Temple Ipoh', 'Пещерный храм', dayContext.locationContext, knownCities, aliases, true)).toBe('Ипох')
})

test('city mapping manifest supports aliases and canonical labels', () => {
  const directory = mkdtempSync(join(tmpdir(), 'city-mapping-'))
  try {
    const manifestPath = join(directory, 'mapping.json')
    writeFileSync(manifestPath, JSON.stringify({
      version: 1,
      mappings: [
        { label: 'Сингапур', placeId: '00000000-0000-5000-8000-000000000001', aliases: ['Singapore'] },
      ],
    }))
    const manifest = loadCityMappingManifest(manifestPath)
    expect(manifest.mappings['Сингапур']).toBe('00000000-0000-5000-8000-000000000001')
    expect(manifest.aliases.singapore).toBe('Сингапур')
    expect(manifest.aliases.сингапур).toBe('Сингапур')
  }
  finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('non-map links titled like routes are not treated as locations', () => {
  const locations = extractLocationsFromText('* Линия 18. [Маршрут метро](https://example.com/schedule.pdf)')
  expect(locations).toHaveLength(0)
})

test('external trail links are not geocoded as map locations', () => {
  const locations = extractLocationsFromText('* _Хайкинг-трек_: [AllTrails: Titiwangsa Lake Garden](https://www.alltrails.com/trail/malaysia/taman-tasik-titiwangsa-titiwangsa-lake-garden)')
  expect(locations).toHaveLength(0)
})

test('route links keep coordinate endpoints without extra geocoding', () => {
  const locations = extractLocationsFromText('* _Маршрут на карте_: [KL Sentral → Отель](https://www.google.com/maps/dir/?api=1&origin=KL+Sentral&destination=3.12777,101.68019&travelmode=walking)')
  expect(locations).toHaveLength(2)
  expect(locations[0]).toMatchObject({ name: 'KL Sentral', pointType: 'start' })
  expect(locations[0]?.coordinates).toBeUndefined()
  expect(locations[1]).toMatchObject({ name: 'Отель', pointType: 'end', coordinates: [101.68019, 3.12777] })
})

test('search links with query= coordinates are parsed as coordinates', () => {
  expect(extractCoordinatesFromUrl('https://www.google.com/maps/search/?api=1&query=5.411945,100.332656')).toEqual([100.332656, 5.411945])
})

test('builds dry-run geocode plan without network', () => {
  resetGeocodeStats()
  const day = {
    dayNumber: 1,
    fileName: '01 Day.md',
    title: 'День',
    rawContent: `# День 01

* **09:00 - 10:00** — Прогулка:
    * _Ссылка на локацию_: [Google Maps: Gardens by the Bay](https://maps.google.com/?q=Gardens+by+the+Bay)
    * _Ссылка на локацию_: [Google Maps: Unknown Place](https://maps.google.com/?q=Unknown+Place)
    * _Ссылка на локацию_: [Google Maps: Координаты](https://maps.google.com/?q=25.0%2C121.0)
`,
    date: '2027-01-01',
    description: '',
    meta: [],
  } as unknown as ParsedDay
  const cache: GeoCache = new Map()
  cache.set(buildGeocodeCacheKey('Gardens by the Bay', 'Сингапур'), entry([103.86496, 1.2811486]))
  cache.set(buildGeocodeCacheKey('Unknown Place', 'Сингапур'), entry(null, 'miss'))
  const { summary } = buildGeocodePlan([day], cache, { geocode: true, cities: ['Сингапур'] })
  expect(summary.cache).toBe(1)
  expect(summary.cacheNegative).toBe(1)
  expect(summary.embedded).toBeGreaterThanOrEqual(1)
})

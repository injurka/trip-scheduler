import type { ImporterConfig } from '../types'
import type { GeocodeProviderName } from '../types/config'
import { process } from '#platform'
import { getConfig } from '../config/loader'

export type GeocodeCoords = [number, number]

export interface GeocodeCacheEntry {
  coordinates: GeocodeCoords | null
  updatedAt: string
  source: string
  accuracy?: string
  address?: string | null
}

export type GeoCache = Map<string, GeocodeCacheEntry>

export const CITY_CENTER_CACHE_PREFIX = '__city__::'
export const REVERSE_CACHE_PREFIX = '__reverse__::'
const DEFAULT_MAX_DISTANCE_KM = 1000

export interface GeocodeTraceEvent {
  query: string
  source: 'cache-hit' | 'cache-negative' | 'cache-expired' | 'cache-rejected' | 'network' | 'not-found' | 'network-error' | 'result-rejected'
  detail?: string
  kind?: 'forward' | 'reverse'
  provider?: GeocodeProviderName
}

export interface GeocodeStats {
  cacheHits: number
  cacheNegativeHits: number
  cacheExpired: number
  cacheRejected: number
  networkRequests: number
  networkErrors: number
  resultsRejected: number
  notFound: number
}

function createEmptyStats(): GeocodeStats {
  return {
    cacheHits: 0,
    cacheNegativeHits: 0,
    cacheExpired: 0,
    cacheRejected: 0,
    networkRequests: 0,
    networkErrors: 0,
    resultsRejected: 0,
    notFound: 0,
  }
}

const stats = createEmptyStats()
const unresolvedContexts = new Set<string>()
const inFlight = new Map<string, Promise<GeocodeCoords | null>>()
let nominatimLastAt = 0
let nominatimMutex: Promise<void> = Promise.resolve()

export function resetGeocodeStats(): void {
  Object.assign(stats, createEmptyStats())
  unresolvedContexts.clear()
  inFlight.clear()
  nominatimLastAt = 0
  nominatimMutex = Promise.resolve()
}

export function getGeocodeStats(): GeocodeStats {
  return { ...stats }
}

export function formatGeocodeStatsDetails(current: GeocodeStats = stats): string {
  const details = [
    `${current.cacheHits} из кеша`,
    `${current.networkRequests} сетевых запросов`,
  ]
  if (current.cacheNegativeHits > 0)
    details.push(`${current.cacheNegativeHits} промахов из кеша`)
  if (current.cacheExpired > 0)
    details.push(`${current.cacheExpired} просрочено`)
  if (current.cacheRejected > 0)
    details.push(`${current.cacheRejected} записей кеша отклонено`)
  if (current.resultsRejected > 0)
    details.push(`${current.resultsRejected} координат отклонено`)
  if (current.networkErrors > 0)
    details.push(`${current.networkErrors} сбоев сети`)
  if (current.notFound > 0)
    details.push(`${current.notFound} не найдено`)
  return details.join(', ')
}

export function cleanGeocodeQuery(locationQuery: string): string {
  return locationQuery
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\uFE00-\uFE0F\u200D]/gu, '')
    .replace(/^https?:\/\/\S+/, '')
    .replace(/<[^>]+>/g, '')
    .replace(/^(?:Yandex Maps|Google Maps|2GIS|OpenStreetMap|Карты Yandex|Карты Google|Карты|Maps|Map|точка старта|точка сбора|локация|место|адрес):\s*/i, '')
    .replace(/[[\]()*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeGeocodeKeyPart(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildGeocodeCacheKey(query: string, locationContext?: string): string {
  return `${normalizeGeocodeKeyPart(cleanGeocodeQuery(query))}__${normalizeGeocodeKeyPart(locationContext ?? '')}`
}

export function normalizeGeocodeCacheKey(key: string): string {
  if (key.startsWith(CITY_CENTER_CACHE_PREFIX))
    return `${CITY_CENTER_CACHE_PREFIX}${normalizeGeocodeKeyPart(key.slice(CITY_CENTER_CACHE_PREFIX.length))}`
  if (key.startsWith(REVERSE_CACHE_PREFIX))
    return `${REVERSE_CACHE_PREFIX}${key.slice(REVERSE_CACHE_PREFIX.length).replace(/\s+/g, '')}`

  const separator = key.lastIndexOf('__')
  if (separator === -1)
    return normalizeGeocodeKeyPart(key)

  return `${normalizeGeocodeKeyPart(key.slice(0, separator))}__${normalizeGeocodeKeyPart(key.slice(separator + 2))}`
}

export function isValidGeocodeCoords(coords: unknown): coords is GeocodeCoords {
  return Array.isArray(coords)
    && coords.length === 2
    && typeof coords[0] === 'number'
    && typeof coords[1] === 'number'
    && Number.isFinite(coords[0])
    && Number.isFinite(coords[1])
    && coords[0] >= -180
    && coords[0] <= 180
    && coords[1] >= -90
    && coords[1] <= 90
}

export function countGeocodeLocations(cache: GeoCache): number {
  let count = 0
  for (const [key, entry] of cache) {
    if (!key.startsWith(CITY_CENTER_CACHE_PREFIX) && !key.startsWith(REVERSE_CACHE_PREFIX) && entry.coordinates !== null)
      count++
  }
  return count
}

export function geocodeDistanceKm(a: GeocodeCoords, b: GeocodeCoords): number {
  const [lonA, latA] = a
  const [lonB, latB] = b
  const toRadians = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRadians(latB - latA)
  const dLon = toRadians(lonB - lonA)
  const s = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(latA)) * Math.cos(toRadians(latB)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, s)))
}

export function getGeocodeConcurrency(): number {
  const value = getConfig().geocoding?.concurrency
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 4
}

function makeEntry(
  coordinates: GeocodeCoords | null,
  source: string,
  meta: { accuracy?: string, address?: string | null } = {},
): GeocodeCacheEntry {
  const entry: GeocodeCacheEntry = {
    coordinates,
    updatedAt: new Date().toISOString(),
    source,
  }
  if (meta.accuracy)
    entry.accuracy = meta.accuracy
  if (meta.address !== undefined)
    entry.address = meta.address
  return entry
}

function isNegativeExpired(entry: GeocodeCacheEntry, cfg: ImporterConfig): boolean {
  const isNegative = entry.coordinates === null || entry.address === null
  if (!isNegative)
    return false
  const ttlDays = cfg.geocoding?.negativeCacheTtlDays
  if (typeof ttlDays !== 'number' || !Number.isFinite(ttlDays) || ttlDays <= 0)
    return false
  const updatedAt = Date.parse(entry.updatedAt)
  if (Number.isNaN(updatedAt))
    return false
  return Date.now() - updatedAt > ttlDays * 24 * 60 * 60 * 1000
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function getUserAgent(cfg: ImporterConfig): string {
  const base = cfg.geocoding?.userAgent?.trim() || 'TripScheduler-Importer/1.0'
  const contact = cfg.geocoding?.contactEmail?.trim() || process.env.NOMINATIM_CONTACT_EMAIL?.trim()
  if (contact && !base.includes(contact))
    return `${base} (${contact})`
  return base
}

function getProviderOrder(cfg: ImporterConfig): GeocodeProviderName[] {
  const order = cfg.geocoding?.providerOrder?.filter(provider => provider === 'photon' || provider === 'nominatim')
  return order && order.length > 0 ? order : ['photon', 'nominatim']
}

interface ProviderResult {
  coords: GeocodeCoords | null
  networkError: boolean
  provider: GeocodeProviderName
  accuracy?: string
  address?: string
}

function buildPhotonAddress(props: Record<string, unknown>): string | undefined {
  const street = [props.housenumber, props.street].filter(value => typeof value === 'string' && value.trim()).join(' ')
  const parts = [props.name, street, props.district, props.city, props.state, props.postcode, props.country]
  const unique: string[] = []
  for (const part of parts) {
    if (typeof part !== 'string')
      continue
    const trimmed = part.trim()
    if (trimmed && !unique.includes(trimmed))
      unique.push(trimmed)
  }
  return unique.length > 0 ? unique.join(', ') : undefined
}

export async function queryPhoton(query: string, cfg: ImporterConfig): Promise<ProviderResult> {
  if (remoteLookup) return remoteLookup('queryPhoton', query)
  stats.networkRequests++
  try {
    const url = new URL(cfg.geocoding.photonApiUrl || 'https://photon.komoot.io/api/')
    url.searchParams.set('q', query)
    url.searchParams.set('limit', '1')
    const res = await fetch(url.toString(), {
      headers: { 'User-Agent': getUserAgent(cfg) },
      signal: AbortSignal.timeout(cfg.geocoding?.photonTimeoutMs ?? 2500),
    })
    if (!res.ok)
      return { coords: null, networkError: true, provider: 'photon' }
    const data = (await res.json()) as { features?: Array<{ geometry?: { coordinates?: unknown }, properties?: Record<string, unknown> }> }
    const feature = data?.features?.[0]
    const raw = feature?.geometry?.coordinates
    if (!isValidGeocodeCoords(raw))
      return { coords: null, networkError: false, provider: 'photon' }
    const props = feature?.properties ?? {}
    const accuracy = typeof props.osm_value === 'string'
      ? props.osm_value
      : (typeof props.type === 'string' ? props.type : undefined)
    return {
      coords: [raw[0], raw[1]],
      networkError: false,
      provider: 'photon',
      accuracy,
      address: buildPhotonAddress(props),
    }
  }
  catch {
    return { coords: null, networkError: true, provider: 'photon' }
  }
}

async function withNominatimRateLimit<T>(cfg: ImporterConfig, task: () => Promise<T>): Promise<T> {
  const interval = cfg.geocoding?.nominatimMinIntervalMs
  if (typeof interval !== 'number' || !Number.isFinite(interval) || interval <= 0)
    return task()

  const previous = nominatimMutex
  let release!: () => void
  nominatimMutex = new Promise<void>((resolve) => {
    release = resolve
  })
  await previous
  try {
    const waitMs = nominatimLastAt + interval - Date.now()
    if (waitMs > 0)
      await sleep(waitMs)
    nominatimLastAt = Date.now()
    return await task()
  }
  finally {
    release()
  }
}

export async function queryNominatim(query: string, cfg: ImporterConfig): Promise<ProviderResult> {
  if (remoteLookup) return remoteLookup('queryNominatim', query)
  stats.networkRequests++
  return withNominatimRateLimit(cfg, async () => {
    try {
      const url = new URL(cfg.geocoding.nominatimSearchUrl || 'https://nominatim.openstreetmap.org/search')
      url.searchParams.set('format', 'json')
      url.searchParams.set('q', query)
      url.searchParams.set('limit', '1')
      const countryCode = cfg.geocoding?.countryCode?.trim().toLowerCase()
      if (countryCode)
        url.searchParams.set('countrycodes', countryCode)
      const res = await fetch(url.toString(), {
        headers: { 'User-Agent': getUserAgent(cfg) },
        signal: AbortSignal.timeout(cfg.geocoding?.nominatimTimeoutMs ?? 3000),
      })
      if (!res.ok)
        return { coords: null, networkError: true, provider: 'nominatim' }
      const data = (await res.json()) as Array<{ lon?: string, lat?: string, type?: string, display_name?: string }>
      if (Array.isArray(data) && data.length > 0) {
        const lon = Number.parseFloat(String(data[0].lon))
        const lat = Number.parseFloat(String(data[0].lat))
        if (isValidGeocodeCoords([lon, lat])) {
          return {
            coords: [lon, lat],
            networkError: false,
            provider: 'nominatim',
            accuracy: typeof data[0].type === 'string' ? data[0].type : undefined,
            address: typeof data[0].display_name === 'string' ? data[0].display_name : undefined,
          }
        }
        return { coords: null, networkError: false, provider: 'nominatim' }
      }
      return { coords: null, networkError: false, provider: 'nominatim' }
    }
    catch {
      return { coords: null, networkError: true, provider: 'nominatim' }
    }
  })
}

async function withRetries<T extends { networkError: boolean }>(
  task: () => Promise<T>,
  cfg: ImporterConfig,
): Promise<T> {
  const retries = typeof cfg.geocoding?.retries === 'number' && Number.isFinite(cfg.geocoding.retries)
    ? Math.max(0, Math.trunc(cfg.geocoding.retries))
    : 1
  let result = await task()
  for (let attempt = 0; attempt < retries && result.networkError; attempt++) {
    const delay = cfg.geocoding?.retryDelayMs
    if (typeof delay === 'number' && delay > 0)
      await sleep(delay)
    result = await task()
  }
  return result
}

function deriveCenterFromCache(context: string, geoCache: GeoCache): GeocodeCoords | null {
  const suffix = `__${context}`
  const lons: number[] = []
  const lats: number[] = []
  for (const [key, entry] of geoCache) {
    if (key.startsWith(CITY_CENTER_CACHE_PREFIX) || key.startsWith(REVERSE_CACHE_PREFIX) || !key.endsWith(suffix))
      continue
    const coords = entry.coordinates
    if (!coords || !isValidGeocodeCoords(coords))
      continue
    lons.push(coords[0])
    lats.push(coords[1])
  }
  if (lons.length < 3)
    return null

  lons.sort((a, b) => a - b)
  lats.sort((a, b) => a - b)
  const middle = Math.floor(lons.length / 2)
  return [lons[middle], lats[middle]]
}

async function resolveCityCenter(context: string, geoCache: GeoCache): Promise<GeocodeCoords | null> {
  const normalizedContext = normalizeGeocodeKeyPart(context)
  if (!normalizedContext)
    return null

  const cacheKey = `${CITY_CENTER_CACHE_PREFIX}${normalizedContext}`
  if (geoCache.has(cacheKey)) {
    const cached = geoCache.get(cacheKey)
    return cached && cached.coordinates && isValidGeocodeCoords(cached.coordinates) ? cached.coordinates : null
  }

  if (unresolvedContexts.has(normalizedContext))
    return null

  const derivedCenter = deriveCenterFromCache(normalizedContext, geoCache)
  if (derivedCenter) {
    geoCache.set(cacheKey, makeEntry(derivedCenter, 'derived'))
    return derivedCenter
  }

  const cfg = getConfig()
  let anyNetworkError = false
  for (const provider of getProviderOrder(cfg)) {
    const result = provider === 'photon'
      ? await withRetries(() => queryPhoton(context, cfg), cfg)
      : await withRetries(() => queryNominatim(context, cfg), cfg)
    if (result.networkError) {
      anyNetworkError = true
      continue
    }
    if (result.coords) {
      geoCache.set(cacheKey, makeEntry(result.coords, result.provider, {
        accuracy: result.accuracy,
        address: result.address,
      }))
      return result.coords
    }
  }

  if (anyNetworkError)
    stats.networkErrors++
  unresolvedContexts.add(normalizedContext)
  return null
}

async function validateCoordinates(
  coords: GeocodeCoords,
  locationContext: string | undefined,
  geoCache: GeoCache,
): Promise<{ ok: boolean, detail?: string }> {
  if (!locationContext || !normalizeGeocodeKeyPart(locationContext))
    return { ok: true }

  const cfg = getConfig()
  const configuredMaxDistanceKm = cfg.geocoding?.maxDistanceKm
  const maxDistanceKm = typeof configuredMaxDistanceKm === 'number' && Number.isFinite(configuredMaxDistanceKm)
    ? configuredMaxDistanceKm
    : DEFAULT_MAX_DISTANCE_KM
  if (maxDistanceKm <= 0)
    return { ok: true }

  const center = await resolveCityCenter(locationContext, geoCache)
  if (!center)
    return { ok: true }

  const distanceKm = geocodeDistanceKm(coords, center)
  if (distanceKm <= maxDistanceKm)
    return { ok: true }

  return {
    ok: false,
    detail: `${Math.round(distanceKm)} км от «${locationContext}» при лимите ${maxDistanceKm} км`,
  }
}

export type GeocodeCachePeekStatus = 'hit' | 'negative' | 'expired' | 'miss'

function findCacheAliasEntry(cleanQuery: string, locationContext: string | undefined, geoCache: GeoCache): GeocodeCacheEntry | undefined {
  const normalizedQuery = normalizeGeocodeKeyPart(cleanQuery)
  const queryTokens = normalizedQuery.split(' ').filter(Boolean)
  if (queryTokens.length < 3 || normalizedQuery.length < 12)
    return undefined
  const suffix = `__${normalizeGeocodeKeyPart(locationContext ?? '')}`
  for (const [key, entry] of geoCache) {
    if (key.startsWith(CITY_CENTER_CACHE_PREFIX) || key.startsWith(REVERSE_CACHE_PREFIX) || !key.endsWith(suffix))
      continue
    if (!entry.coordinates || !isValidGeocodeCoords(entry.coordinates))
      continue
    const part = key.slice(0, key.length - suffix.length)
    const partTokens = part.split(' ').filter(Boolean)
    if (partTokens.length < 3 || part.length < 12)
      continue
    if (normalizedQuery.startsWith(`${part} `) || part.startsWith(`${normalizedQuery} `))
      return entry
  }
  return undefined
}

export function peekGeocodeCache(
  locationQuery: string,
  geoCache: GeoCache,
  locationContext?: string,
): { status: GeocodeCachePeekStatus, coordinates?: GeocodeCoords } {
  const cleanQuery = cleanGeocodeQuery(locationQuery)
  if (!cleanQuery || cleanQuery.length < 2)
    return { status: 'miss' }

  const entry = geoCache.get(buildGeocodeCacheKey(cleanQuery, locationContext))
  if (!entry || entry.coordinates === null || entry.coordinates === undefined) {
    const aliasEntry = findCacheAliasEntry(cleanQuery, locationContext, geoCache)
    if (aliasEntry?.coordinates && isValidGeocodeCoords(aliasEntry.coordinates))
      return { status: 'hit', coordinates: aliasEntry.coordinates }
  }
  if (!entry)
    return { status: 'miss' }
  if (entry.coordinates === null || entry.coordinates === undefined)
    return { status: isNegativeExpired(entry, getConfig()) ? 'expired' : 'negative' }
  if (!isValidGeocodeCoords(entry.coordinates))
    return { status: 'miss' }
  return { status: 'hit', coordinates: entry.coordinates }
}

function buildQueryVariants(cleanQuery: string, contextText: string | undefined): string[] {
  const queryVariants: string[] = []
  const add = (value: string): void => {
    const trimmed = value.trim()
    if (trimmed && !queryVariants.includes(trimmed))
      queryVariants.push(trimmed)
  }
  const hasCyrillic = (value: string): boolean => /[а-яё]/i.test(value)
  const canAppendContext = contextText
    && !cleanQuery.toLocaleLowerCase().includes(contextText.toLocaleLowerCase())
    // Photon/Nominatim обычно не матчат кириллический город к латинскому запросу.
    && !(hasCyrillic(contextText) && !hasCyrillic(cleanQuery))
  if (canAppendContext)
    add(`${cleanQuery}, ${contextText}`)
  add(cleanQuery)

  // Аэропорты и вокзалы часто записаны как «Airport Terminal C» / «..., T1»,
  // а Nominatim/Photon знают их только без уточнения терминала.
  const simplified = cleanQuery
    .replace(/\s*[,–-]?\s*(?:Terminal|Terminals|Терминал|Терминалы)\s+[A-Za-zА-Яа-я0-9]+\b.*$/iu, '')
    .replace(/\s*[,–-]?\s*\bT\d+\b.*$/iu, '')
    .replace(/\s+(?:Departures|Arrivals|Вылеты|Прилёты)\b.*$/iu, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (simplified && simplified !== cleanQuery)
    add(simplified)

  return queryVariants
}

async function performNetworkLookup(
  cleanQuery: string,
  cacheKey: string,
  locationContext: string | undefined,
  geoCache: GeoCache,
  onTrace?: (event: GeocodeTraceEvent) => void,
): Promise<GeocodeCoords | null> {
  const cfg = getConfig()
  const queryVariants = buildQueryVariants(cleanQuery, locationContext?.trim())

  onTrace?.({ query: cleanQuery, source: 'network', kind: 'forward' })

  let anyNetworkError = false
  let anyProviderResponded = false
  let rejectedResult = false
  for (const variant of queryVariants) {
    for (const provider of getProviderOrder(cfg)) {
      const result = provider === 'photon'
        ? await withRetries(() => queryPhoton(variant, cfg), cfg)
        : await withRetries(() => queryNominatim(variant, cfg), cfg)
      if (result.networkError) {
        anyNetworkError = true
        continue
      }
      anyProviderResponded = true
      if (!result.coords)
        continue

      const validation = await validateCoordinates(result.coords, locationContext, geoCache)
      if (validation.ok) {
        geoCache.set(cacheKey, makeEntry(result.coords, result.provider, {
          accuracy: result.accuracy,
          address: result.address,
        }))
        return result.coords
      }

      stats.resultsRejected++
      rejectedResult = true
      onTrace?.({ query: cleanQuery, source: 'result-rejected', detail: validation.detail, kind: 'forward', provider })
    }
  }

  if (anyNetworkError)
    stats.networkErrors++
  if (anyNetworkError && !anyProviderResponded) {
    onTrace?.({ query: cleanQuery, source: 'network-error', kind: 'forward' })
    return null
  }

  // Если один провайдер был офлайн, а второй ответил пусто, не закрепляем
  // отрицательный результат: после восстановления провайдера запрос повторится.
  if (!anyNetworkError)
    geoCache.set(cacheKey, makeEntry(null, 'miss'))
  stats.notFound++
  if (!rejectedResult)
    onTrace?.({ query: cleanQuery, source: 'not-found', kind: 'forward' })
  return null
}

export async function geocodeLocation(
  locationQuery: string,
  geoCache: GeoCache,
  locationContext?: string,
  onTrace?: (event: GeocodeTraceEvent) => void,
): Promise<GeocodeCoords | null> {
  const cleanQuery = cleanGeocodeQuery(locationQuery)
  if (!cleanQuery || cleanQuery.length < 2)
    return null

  const cacheKey = buildGeocodeCacheKey(cleanQuery, locationContext)
  if (geoCache.has(cacheKey)) {
    const cached = geoCache.get(cacheKey)!
    if (cached.coordinates === null || cached.coordinates === undefined) {
      if (isNegativeExpired(cached, getConfig())) {
        stats.cacheExpired++
        geoCache.delete(cacheKey)
        onTrace?.({ query: cleanQuery, source: 'cache-expired', kind: 'forward' })
      }
      else {
        stats.cacheNegativeHits++
        onTrace?.({ query: cleanQuery, source: 'cache-negative', kind: 'forward' })
        return null
      }
    }
    else if (!isValidGeocodeCoords(cached.coordinates)) {
      geoCache.delete(cacheKey)
    }
    else {
      const validation = await validateCoordinates(cached.coordinates, locationContext, geoCache)
      if (validation.ok) {
        stats.cacheHits++
        onTrace?.({ query: cleanQuery, source: 'cache-hit', kind: 'forward' })
        return cached.coordinates
      }

      stats.cacheRejected++
      geoCache.delete(cacheKey)
      onTrace?.({ query: cleanQuery, source: 'cache-rejected', detail: validation.detail, kind: 'forward' })
    }
  }

  const aliasEntry = findCacheAliasEntry(cleanQuery, locationContext, geoCache)
  if (aliasEntry?.coordinates) {
    const validation = await validateCoordinates(aliasEntry.coordinates, locationContext, geoCache)
    if (validation.ok) {
      geoCache.set(cacheKey, { ...aliasEntry, updatedAt: new Date().toISOString(), source: 'alias' })
      stats.cacheHits++
      onTrace?.({ query: cleanQuery, source: 'cache-hit', kind: 'forward' })
      return aliasEntry.coordinates
    }
  }

  const pending = inFlight.get(cacheKey)
  if (pending)
    return pending

  const promise = performNetworkLookup(cleanQuery, cacheKey, locationContext, geoCache, onTrace)
  inFlight.set(cacheKey, promise)
  try {
    return await promise
  }
  finally {
    if (inFlight.get(cacheKey) === promise)
      inFlight.delete(cacheKey)
  }
}

interface ReverseResult {
  address: string | null
  networkError: boolean
  provider: GeocodeProviderName
}

export async function reversePhoton(coords: GeocodeCoords, cfg: ImporterConfig): Promise<ReverseResult> {
  if (remoteLookup) return remoteLookup('reversePhoton', coords)
  stats.networkRequests++
  try {
    const url = new URL(cfg.geocoding.photonReverseUrl || 'https://photon.komoot.io/reverse')
    url.searchParams.set('lon', String(coords[0]))
    url.searchParams.set('lat', String(coords[1]))
    url.searchParams.set('limit', '1')
    const res = await fetch(url.toString(), {
      headers: { 'User-Agent': getUserAgent(cfg) },
      signal: AbortSignal.timeout(cfg.geocoding?.photonTimeoutMs ?? 2500),
    })
    if (!res.ok)
      return { address: null, networkError: true, provider: 'photon' }
    const data = (await res.json()) as { features?: Array<{ properties?: Record<string, unknown> }> }
    const props = data?.features?.[0]?.properties
    return { address: props ? (buildPhotonAddress(props) ?? null) : null, networkError: false, provider: 'photon' }
  }
  catch {
    return { address: null, networkError: true, provider: 'photon' }
  }
}

export async function reverseNominatim(coords: GeocodeCoords, cfg: ImporterConfig): Promise<ReverseResult> {
  if (remoteLookup) return remoteLookup('reverseNominatim', coords)
  stats.networkRequests++
  return withNominatimRateLimit(cfg, async () => {
    try {
      const url = new URL(cfg.geocoding.nominatimReverseUrl || 'https://nominatim.openstreetmap.org/reverse')
      url.searchParams.set('format', 'json')
      url.searchParams.set('lat', String(coords[1]))
      url.searchParams.set('lon', String(coords[0]))
      const res = await fetch(url.toString(), {
        headers: { 'User-Agent': getUserAgent(cfg) },
        signal: AbortSignal.timeout(cfg.geocoding?.nominatimTimeoutMs ?? 3000),
      })
      if (!res.ok)
        return { address: null, networkError: true, provider: 'nominatim' }
      const data = (await res.json()) as { display_name?: string, name?: string }
      const address = typeof data?.display_name === 'string'
        ? data.display_name.trim()
        : (typeof data?.name === 'string' ? data.name.trim() : '')
      return { address: address || null, networkError: false, provider: 'nominatim' }
    }
    catch {
      return { address: null, networkError: true, provider: 'nominatim' }
    }
  })
}

export async function reverseGeocodeLocation(
  coords: GeocodeCoords,
  geoCache: GeoCache,
  onTrace?: (event: GeocodeTraceEvent) => void,
): Promise<string | null> {
  if (!isValidGeocodeCoords(coords))
    return null

  const label = `${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}`
  const cacheKey = `${REVERSE_CACHE_PREFIX}${coords[0].toFixed(5)},${coords[1].toFixed(5)}`
  const cfg = getConfig()
  const cached = geoCache.get(cacheKey)
  if (cached) {
    if (cached.address === null) {
      if (isNegativeExpired(cached, cfg)) {
        stats.cacheExpired++
        geoCache.delete(cacheKey)
        onTrace?.({ query: label, source: 'cache-expired', kind: 'reverse' })
      }
      else {
        stats.cacheNegativeHits++
        onTrace?.({ query: label, source: 'cache-negative', kind: 'reverse' })
        return null
      }
    }
    else if (typeof cached.address === 'string' && cached.address) {
      stats.cacheHits++
      onTrace?.({ query: label, source: 'cache-hit', kind: 'reverse' })
      return cached.address
    }
  }

  onTrace?.({ query: label, source: 'network', kind: 'reverse' })
  let anyNetworkError = false
  for (const provider of getProviderOrder(cfg)) {
    const result = provider === 'photon'
      ? await withRetries(() => reversePhoton(coords, cfg), cfg)
      : await withRetries(() => reverseNominatim(coords, cfg), cfg)
    if (result.networkError) {
      anyNetworkError = true
      continue
    }
    if (result.address) {
      geoCache.set(cacheKey, makeEntry(coords, `reverse-${result.provider}`, { address: result.address }))
      return result.address
    }
  }

  if (anyNetworkError) {
    stats.networkErrors++
    onTrace?.({ query: label, source: 'network-error', kind: 'reverse' })
    return null
  }

  geoCache.set(cacheKey, makeEntry(coords, 'reverse-miss', { address: null }))
  stats.notFound++
  onTrace?.({ query: label, source: 'not-found', kind: 'reverse' })
  return null
}

// Configured only inside the isolated browser worker.
type RemoteLookup = {
  (method: 'queryPhoton' | 'queryNominatim', value: string): Promise<ProviderResult>
  (method: 'reversePhoton' | 'reverseNominatim', value: GeocodeCoords): Promise<ReverseResult>
}
let remoteLookup: RemoteLookup | undefined
export function setRemoteLookup(lookup: RemoteLookup) { remoteLookup = lookup }

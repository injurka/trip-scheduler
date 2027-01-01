import type { MapTransfer } from './offline-map'
import type { OfflineMapCoverage, OfflineMapOptions } from './offline-map-options'
import type { TripWithDays } from '~/shared/types/models/trip'
import { onlineFetch } from '~/shared/lib/connectivity'
import { canonicalMapUrl } from './map-resource'
import { getOfflineAccountId, OFFLINE_CACHE_READY_URL } from './offline-cache'
import { planOfflineMap, storeMapResource } from './offline-map'
import { getOfflineMapStyle, getSelectedMapAreas, mapAreaRevision } from './offline-map-options'

export interface OfflineMapProgress {
  title: string
  areaIndex: number
  areaCount: number
  loaded: number
  total: number
  downloadedBytes: number
}

export function requireOfflineAccount(accountId: string) {
  if (getOfflineAccountId() !== accountId)
    throw new Error('Аккаунт изменился во время скачивания.')
}

function isQuotaError(error: unknown) {
  return error instanceof Error && error.name === 'QuotaExceededError'
}

interface MapDownload {
  cache: Cache
  accountId: string
  refreshed: Set<string>
  refresh: boolean
  transfer: MapTransfer
  signal: AbortSignal
}

async function saveMapResource(job: MapDownload, url: string): Promise<boolean> {
  const { cache, accountId, signal } = job
  signal.throwIfAborted()
  requireOfflineAccount(accountId)
  const cached = await cache.match(url)

  if (cached && (!job.refresh || job.refreshed.has(url)))
    return true

  try {
    const request = AbortSignal.any([signal, AbortSignal.timeout(30000)])
    const response = await onlineFetch(url, { cache: 'no-cache', mode: 'cors', signal: request })

    if (!response.ok)
      return false

    requireOfflineAccount(accountId)
    await storeMapResource(
      cache,
      url,
      response,
      cached,
      job.transfer,
      signal,
    )
    job.refreshed.add(url)

    return true
  }
  catch (error) {
    signal.throwIfAborted()
    requireOfflineAccount(accountId)

    if (isQuotaError(error))
      throw error

    return false
  }
}

async function downloadAreaResources(job: MapDownload, urls: string[], onProgress: (loaded: number) => void) {
  let loaded = 0
  let failed = 0

  for (let offset = 0; offset < urls.length; offset += 6) {
    // Settle every writer before checkpoints/deletion, including quota failures.
    const results = await Promise.allSettled(urls.slice(offset, offset + 6).map(url => saveMapResource(job, url)))

    for (const result of results) {
      if (result.status === 'rejected')
        throw result.reason

      if (result.value)
        loaded++
      else
        failed++
    }

    onProgress(loaded)
  }

  return failed
}

// Older versions stored three identical OSM mirrors. Clean up only when
// explicitly updating such a cache and its canonical copy already exists.
async function removeRedundantMirrors(job: MapDownload, urls: string[]) {
  const first = urls.find(url => url.startsWith('https://a.tile.openstreetmap.org/'))

  if (!first || !await job.cache.match(first.replace('https://a.', 'https://b.')))
    return

  const keys = new Set((await job.cache.keys()).map(request => request.url))

  for (const url of keys) {
    job.signal.throwIfAborted()
    const canonical = canonicalMapUrl(url)

    if (url === canonical || !keys.has(canonical))
      continue

    const old = await job.cache.match(url)

    if (old && await job.cache.delete(url))
      job.transfer.storedBytesDelta -= (await old.blob()).size
  }
}

function resolveMapSettings(options: OfflineMapOptions) {
  return { ...options, style: options.style ?? getOfflineMapStyle(), maxZoom: options.maxZoom ?? 15 }
}

/** Areas share one trip cache; every completed area is checkpointed independently. */
export async function downloadOfflineMapAreas(
  trip: TripWithDays,
  cacheName: string,
  accountId: string,
  options: OfflineMapOptions,
  onProgress: (progress: OfflineMapProgress) => void,
  onCheckpoint: (coverage: OfflineMapCoverage, delta: number) => Promise<void>,
  signal = new AbortController().signal,
) {
  signal.throwIfAborted()
  const areas = getSelectedMapAreas(trip, options)

  if (!areas.length)
    throw new Error('Выберите хотя бы одну область карты для скачивания.')

  const cache = await caches.open(cacheName)
  const settings = resolveMapSettings(options)
  const refreshed = new Set<string>()
  const refreshedMetadata = new Set<string>()
  let failedAreas = 0
  const transfer = { downloadedBytes: 0, storedBytesDelta: 0 }
  const job = {
    cache,
    accountId,
    refreshed,
    refresh: Boolean(options.refresh),
    transfer,
    signal,
  }

  for (const [index, area] of areas.entries()) {
    requireOfflineAccount(accountId)
    const report = (loaded: number, total: number) => onProgress({
      title: area.title,
      areaIndex: index,
      areaCount: areas.length,
      loaded,
      total,
      downloadedBytes: transfer.downloadedBytes,
    })
    report(0, 0)

    try {
      const urls = await planOfflineMap(
        area.trip,
        cacheName,
        settings,
        refreshedMetadata,
        signal,
        transfer,
      )

      if (index === 0 && settings.style === 'osm')
        await removeRedundantMirrors(job, urls)

      for (const url of refreshedMetadata)
        refreshed.add(url)

      const failed = await downloadAreaResources(job, urls, loaded => report(loaded, urls.length))
      signal.throwIfAborted()

      if (failed) {
        failedAreas++
        continue
      }

      requireOfflineAccount(accountId)
      await cache.put(OFFLINE_CACHE_READY_URL, Response.json({ savedAt: Date.now() }))
      await onCheckpoint({
        areaId: area.id,
        revision: mapAreaRevision(area, settings.style),
        title: area.title,
        maxZoom: settings.maxZoom,
        style: settings.style,
        terrain: Boolean(options.terrain),
        savedAt: Date.now(),
      }, transfer.storedBytesDelta)
    }
    catch (error) {
      signal.throwIfAborted()
      requireOfflineAccount(accountId)

      if (isQuotaError(error))
        throw new Error('Недостаточно места для карты. Скачанные участки сохранены. Освободите место или выберите меньшую детализацию и повторите загрузку.')

      failedAreas++
    }
  }

  return { failedAreas, completedAreas: areas.length - failedAreas, ...transfer }
}

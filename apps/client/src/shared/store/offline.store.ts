import type { OfflineMapCoverage, OfflineMapOptions } from '~/shared/lib/offline-map-options'
import type { TripDocumentResponse, TripNote } from '~/shared/services/api/model/types'
import type { FileCategory } from '~/shared/services/offline/offline-files'
import type { DayMetaInfo } from '~/shared/types/models/activity'
import type { Memory } from '~/shared/types/models/memory'
import type { TripMedia, TripSection, TripWithDays } from '~/shared/types/models/trip'
import { isRecord } from '@injurka/type-utils'
import { defineStore } from 'pinia'
import { toRaw } from 'vue'
import { useToast } from '~/shared/composables/use-toast'
import { isMobileApp } from '~/shared/lib/env'
import { getOfflineAccountId, getOfflineCachePrefix, OFFLINE_CACHE_READY_URL } from '~/shared/lib/offline-cache'
import { downloadOfflineMapAreas } from '~/shared/lib/offline-map-download'
import { coversMapArea, getOfflineMapAreas, getOfflineMapStyle } from '~/shared/lib/offline-map-options'
import { stripAuthTokenFromUrl } from '~/shared/lib/url'
import { normalizeTripWithDays } from '~/shared/services/api/lib/normalize-models'
import { categoryStatus, downloadTripFiles, fileRequests, preservePendingDocuments, pruneTripFiles, recoverTripFiles, retainTripFiles, updateFileTotals } from '~/shared/services/offline/offline-files'
import { isQuotaExceededError, OFFLINE_DB_VERSION, offlineStorageService } from '~/shared/services/offline/offline-storage.service'
import { recordDiagnostic } from '~/shared/services/telemetry/diagnostics'
import { withTripSessionRetry } from '~/shared/services/trpc/trip-session'
import { trpc } from '~/shared/services/trpc/trpc.service'
import { useAppSettingsStore } from './app-settings.store'

const downloadAbortControllers = new Map<string, AbortController>()

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

function recordStorageError(owner: string | null | undefined, operation: 'read' | 'write' | 'download', error: unknown) {
  if (!isAbortError(error)) {
    recordDiagnostic({
      name: 'offline.error',
      dbVersion: typeof indexedDB === 'undefined' ? undefined : OFFLINE_DB_VERSION,
      code: isQuotaExceededError(error) ? 'quota' : operation,
    }, owner)
  }
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted)
    throw new DOMException('Загрузка отменена пользователем.', 'AbortError')
}

type OfflinePlanPatch
  = | { sections: TripSection[] }
    | { markdownLibrary: NonNullable<TripWithDays['markdownLibrary']> }
    | { dayId: string, meta: DayMetaInfo[] }

export interface OfflineTripEntry {
  downloadedByUserId?: string
  cacheName?: string
  mapCacheName?: string
  mapPending?: boolean
  mapCoverage?: OfflineMapCoverage[]
  mapOptions?: OfflineMapOptions
  files?: Record<'media' | 'notes' | 'documents' | 'map', string[]> & { gallery?: string[] }
  fileSizes?: Record<string, number>
  staleFiles?: string[]
  pendingMetadata?: FileCategory[]
  extrasSyncedAt?: Partial<Record<FileCategory, number>>
  mapBytes?: number
  media?: TripMedia[]
  memories?: Memory[]
  sizeBytes?: number
  /** Version of the serialized trip payload, independent of IndexedDB schema version. */
  payloadSchemaVersion: number
  id: string
  title: string
  savedAt: number
  planSyncedAt?: number
  selectedExtras?: Omit<OfflineDownloadOptions, 'map'>
  /** Files and metadata only. Map retries track their own status in mapPending. */
  unavailableCount?: number
  imageCount: number
  data: TripWithDays
  notes?: TripNote[]
  documents?: TripDocumentResponse[]
  includesTiles?: boolean
}

export interface OfflineDownloadOptions {
  includeMedia?: boolean
  includeNotes?: boolean
  includeDocuments?: boolean
  includeMapTiles?: boolean
  map?: OfflineMapOptions
}

interface DownloadDetails {
  resume?: boolean
  gallery?: { urls: string[], memories: Memory[] }
}

type NormalizedOfflineDownloadOptions = DownloadDetails & Required<Omit<OfflineDownloadOptions, 'map'>> & Pick<OfflineDownloadOptions, 'map'>

export interface OfflineDownloadStatus {
  progress: number
  total: number
  loaded: number
  stage: 'fetching' | 'caching' | 'completed' | 'error'
  statusText: string
  tripTitle?: string
  incomplete?: boolean
}

export interface IOfflineState {
  savedTrips: Record<string, OfflineTripEntry>
  isDownloading: Record<string, boolean>
  isRemoving: Record<string, boolean>
  downloadProgress: Record<string, number>
  downloadStatus: Record<string, OfflineDownloadStatus>
  accountId: string | null
  isInitialized: boolean
  storageLoaded: boolean
  isProgressMinimized: boolean
  activeProgressTripId: string | null
}

function extractUrlsFromMarkdown(text: unknown): string[] {
  if (typeof text !== 'string' || !text)
    return []

  const urls: string[] = []
  const mdImgRegex = /!\[.*?\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g
  let match: RegExpExecArray | null

  // eslint-disable-next-line no-cond-assign
  while ((match = mdImgRegex.exec(text)) !== null) {
    if (match[1])
      urls.push(match[1])
  }

  const htmlImgRegex = /<img[^>]+src=["'](https?:\/\/[^"']+|\/[^"']+)["']/gi

  // eslint-disable-next-line no-cond-assign
  while ((match = htmlImgRegex.exec(text)) !== null) {
    if (match[1])
      urls.push(match[1])
  }

  return urls
}

function addOfflineUrl(urls: Set<string>, url: unknown) {
  if (typeof url !== 'string' || !url || url.startsWith('blob:') || url.startsWith('data:') || url.includes('/memories/'))
    return

  urls.add(url)
}

function addMarkdownUrls(urls: Set<string>, text: unknown) {
  extractUrlsFromMarkdown(text).forEach(url => addOfflineUrl(urls, url))
}

function collectDescriptionMediaUrls(trip: TripWithDays, urls: Set<string>) {
  addOfflineUrl(urls, trip.imageUrl)
  trip.participants?.forEach(participant => addOfflineUrl(urls, participant.avatarUrl))
  addMarkdownUrls(urls, trip.description)
  addMarkdownUrls(urls, trip.descriptionShort)
}

function collectNoteMediaUrls(notes: TripNote[], urls: Set<string>) {
  notes.forEach((note) => {
    note.images?.forEach((image) => {
      if (image.sources) {
        Object.entries(image.sources).forEach(([key, url]) => {
          if (key !== 'thumbhash')
            addOfflineUrl(urls, url)
        })
      }
    })

    addMarkdownUrls(urls, note.content)
  })
}

function collectDocumentSectionUrls(section: unknown, urls: Set<string>) {
  if (!isRecord(section))
    return

  const content = isRecord(section.content) ? section.content : {}

  if (section.type === 'documents' && Array.isArray(content.documents))
    content.documents.filter(isRecord).forEach(doc => addOfflineUrl(urls, doc.url))

  if (section.type === 'bookings' && Array.isArray(content.bookings)) {
    content.bookings.filter(isRecord).forEach((booking) => {
      addOfflineUrl(urls, booking.attachmentUrl)
      addOfflineUrl(urls, booking.ticketUrl)
      addOfflineUrl(urls, booking.fileUrl)

      if (isRecord(booking.data)) {
        for (const field of ['attachmentUrl', 'ticketUrl', 'fileUrl'])
          addOfflineUrl(urls, booking.data[field])
      }
    })
  }
}

function collectBookingMedia(content: Record<string, unknown>, urls: Set<string>) {
  if (!Array.isArray(content.bookings))
    return

  for (const booking of content.bookings.filter(isRecord)) {
    const data = isRecord(booking.data) ? booking.data : {}

    for (const field of ['photos', 'imageUrls']) {
      if (Array.isArray(data[field]))
        data[field].forEach(url => addOfflineUrl(urls, url))
    }
  }
}

function collectFinancesMedia(content: Record<string, unknown>, urls: Set<string>) {
  if (!Array.isArray(content.transactions))
    return

  for (const tx of content.transactions.filter(isRecord)) {
    if (Array.isArray(tx.photos))
      tx.photos.forEach(url => addOfflineUrl(urls, url))
  }
}

function collectMediaSectionUrls(section: unknown, urls: Set<string>) {
  if (!isRecord(section))
    return

  const content = isRecord(section.content) ? section.content : {}

  if (section.type === 'gallery' && Array.isArray(content.imageUrls))
    content.imageUrls.forEach((url: string) => addOfflineUrl(urls, url))

  collectBookingMedia(content, urls)
  collectFinancesMedia(content, urls)

  if (typeof content.markdown === 'string')
    addMarkdownUrls(urls, content.markdown)

  if (typeof content.text === 'string')
    addMarkdownUrls(urls, content.text)
}

function collectSectionUrls(
  section: unknown,
  includeMedia: boolean,
  includeDocuments: boolean,
  urls: Set<string>,
) {
  if (includeDocuments)
    collectDocumentSectionUrls(section, urls)

  if (includeMedia)
    collectMediaSectionUrls(section, urls)
}

function collectActivitySectionUrls(section: unknown, urls: Set<string>) {
  if (!isRecord(section))
    return

  const content = isRecord(section.content) ? section.content : {}

  if (section.type === 'gallery') {
    if (Array.isArray(section.imageUrls))
      section.imageUrls.forEach((url: string) => addOfflineUrl(urls, url))

    if (Array.isArray(content.imageUrls))
      content.imageUrls.forEach((url: string) => addOfflineUrl(urls, url))
  }

  if (section.type === 'geolocation' && Array.isArray(section.points)) {
    section.points.filter(isRecord).forEach((point) => {
      addOfflineUrl(urls, point.imageUrl)
      addOfflineUrl(urls, isRecord(point.style) ? point.style.iconUrl : undefined)
    })
  }

  if (section.type === 'description' && section.text)
    addMarkdownUrls(urls, section.text)
}

function collectTripDayUrls(trip: TripWithDays, urls: Set<string>) {
  trip.days?.forEach((day) => {
    addMarkdownUrls(urls, day.description)
    addMarkdownUrls(urls, day.note)

    day.activities?.forEach((activity) => {
      addMarkdownUrls(urls, activity.explanation)
      activity.sections?.forEach(section => collectActivitySectionUrls(section, urls))
    })
  })
}

function collectOfflineUrls(
  trip: TripWithDays,
  options: NormalizedOfflineDownloadOptions,
  notes: TripNote[],
  documents: TripDocumentResponse[],
): Set<string> {
  const urls = new Set<string>()

  if (options.includeMedia)
    collectDescriptionMediaUrls(trip, urls)

  if (options.includeNotes)
    collectNoteMediaUrls(notes, urls)

  if (options.includeDocuments)
    documents.forEach(document => addOfflineUrl(urls, document.url))

  trip.sections?.forEach(section => collectSectionUrls(
    section,
    options.includeMedia,
    options.includeDocuments,
    urls,
  ))

  if (options.includeMedia)
    collectTripDayUrls(trip, urls)

  return urls
}

async function fetchOfflineTrip(tripId: string, signal: AbortSignal) {
  try {
    const request = AbortSignal.any([signal, AbortSignal.timeout(30000)])
    const trip = await withTripSessionRetry(() => trpc.trip.getByIdWithDays.query({ tripId }, { signal: request }), request)

    if (trip?.id === tripId)
      return normalizeTripWithDays(trip)
  }
  catch {
    throwIfAborted(signal)
  }

  throw new Error('Не удалось обновить поездку. Сохранённая копия не изменилась.')
}

async function loadList<T>(request: () => Promise<unknown>): Promise<T[] | undefined> {
  try {
    const result = await request()

    if (Array.isArray(result))
      return result as T[]
  }
  catch {
    // The last good list remains usable. The category is marked for retry below.
  }
}

function selectedCategories(options: NormalizedOfflineDownloadOptions): FileCategory[] {
  const categories: FileCategory[] = []

  if (options.includeNotes)
    categories.push('notes')

  if (options.includeDocuments)
    categories.push('documents')

  if (options.includeMedia)
    categories.push('media')

  if (options.gallery)
    categories.push('gallery')

  return categories
}

function requestMetadata(tripId: string, options: NormalizedOfflineDownloadOptions, signal: AbortSignal) {
  const request = { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) }

  return Promise.all([
    options.includeNotes && loadList<TripNote>(() => trpc.note.getByTripId.query({ tripId }, request)),
    options.includeDocuments && loadList<TripDocumentResponse>(() => trpc.image.listDocuments.query({ tripId }, request)),
    options.includeMedia && loadList<TripMedia>(() => trpc.image.listByTrip.query({ tripId, placement: 'route' }, request)),
    options.includeMedia && loadList<Memory>(() => trpc.memory.getByTripId.query({ tripId }, request)),
  ])
}

async function fetchOfflineMetadata(entry: OfflineTripEntry, options: NormalizedOfflineDownloadOptions, signal: AbortSignal) {
  const [notes, documents, media, memories] = await requestMetadata(entry.id, options, signal)
  throwIfAborted(signal)

  if (notes)
    entry.notes = notes

  if (documents)
    entry.documents = documents

  if (media)
    entry.media = media

  if (memories)
    entry.memories = memories
  else if (options.gallery)
    entry.memories = JSON.parse(JSON.stringify(options.gallery.memories))

  const results = { notes, documents, media: media && memories, gallery: options.gallery }
  recordMetadataResults(entry, options, results)
}

function recordMetadataResults(entry: OfflineTripEntry, options: NormalizedOfflineDownloadOptions, results: Record<FileCategory, unknown>) {
  const pending = new Set(entry.pendingMetadata)
  const dates = { ...entry.extrasSyncedAt }

  for (const category of selectedCategories(options)) {
    if (results[category]) {
      pending.delete(category)
      dates[category] = Date.now()
    }
    else {
      pending.add(category)
    }
  }

  entry.pendingMetadata = [...pending]
  entry.extrasSyncedAt = dates
}

function normalizeDownloadOptions(options?: OfflineDownloadOptions, details?: DownloadDetails): NormalizedOfflineDownloadOptions {
  return {
    ...details,
    includeMedia: options?.includeMedia ?? true,
    includeNotes: options?.includeNotes ?? true,
    includeDocuments: options?.includeDocuments ?? true,
    includeMapTiles: options?.includeMapTiles ?? false,
    map: options?.map,
  }
}

function setInitialDownloadStatus(state: IOfflineState, tripId: string, source: TripWithDays | string) {
  state.isDownloading[tripId] = true
  state.downloadProgress[tripId] = 0
  state.downloadStatus[tripId] = {
    progress: 0,
    total: 0,
    loaded: 0,
    stage: 'fetching',
    statusText: 'Подготовка данных поездки…',
    tripTitle: typeof source === 'string' ? state.savedTrips[tripId]?.title : source.title,
  }
}

function setInitialCacheStatus(state: IOfflineState, tripId: string, totalCount: number) {
  state.downloadStatus[tripId] = {
    progress: 0,
    total: totalCount,
    loaded: 0,
    stage: 'caching',
    tripTitle: state.downloadStatus[tripId]?.tripTitle,
    statusText: totalCount ? `Сохранение файлов (0/${totalCount})…` : 'Сохранение данных…',
  }
}

function updateMediaCacheProgress(
  state: IOfflineState,
  tripId: string,
  totalCount: number,
  loaded: number,
  processed: number,
  maxProgress = 100,
) {
  const progress = Math.min(maxProgress, Math.round((processed / totalCount) * maxProgress))
  state.downloadProgress[tripId] = progress
  state.downloadStatus[tripId] = {
    progress,
    total: totalCount,
    loaded,
    stage: 'caching',
    tripTitle: state.downloadStatus[tripId]?.tripTitle,
    statusText: `Сохранено файлов ${loaded} из ${totalCount}`,
  }
}

function createOfflineTripEntry(
  trip: TripWithDays,
  current: OfflineTripEntry | undefined,
  accountId: string,
  options: NormalizedOfflineDownloadOptions,
): OfflineTripEntry {
  const savedAt = Date.now()

  return {
    ...current,
    payloadSchemaVersion: 2,
    downloadedByUserId: accountId,
    id: trip.id,
    title: trip.title,
    savedAt,
    planSyncedAt: options.gallery && current ? (current.planSyncedAt ?? current.savedAt) : savedAt,
    selectedExtras: (options.resume || options.gallery) && current
      ? current.selectedExtras
      : {
          includeMedia: options.includeMedia,
          includeNotes: options.includeNotes,
          includeDocuments: options.includeDocuments,
          includeMapTiles: options.includeMapTiles,
        },
    imageCount: current?.imageCount ?? 0,
    data: JSON.parse(JSON.stringify(trip)),
  }
}

function setOfflineSaveCompletion(
  state: IOfflineState,
  trip: TripWithDays,
  entry: OfflineTripEntry,
  mapFailures: number,
  toast: ReturnType<typeof useToast>,
) {
  state.downloadProgress[trip.id] = 100

  const totalCount = entry.files ? fileRequests(entry).size : entry.imageCount
  const totalFailures = (entry.unavailableCount ?? 0) + (mapFailures || Number(Boolean(entry.mapPending)))

  if (totalFailures > 0) {
    state.downloadStatus[trip.id] = {
      progress: 100,
      total: totalCount,
      loaded: entry.imageCount,
      stage: 'completed',
      incomplete: true,
      statusText: 'План сохранён. Часть данных ещё нужно загрузить.',
    }
    toast.warn('План сохранён. Остальное можно докачать в разделе «На устройстве».')

    return
  }

  state.downloadStatus[trip.id] = {
    progress: 100,
    total: totalCount,
    loaded: totalCount,
    stage: 'completed',
    statusText: 'Выбранные данные сохранены',
  }
  toast.success(`Путешествие "${trip.title}" сохранено офлайн!`)
}

async function removeTripCaches(entry: OfflineTripEntry) {
  if (typeof caches === 'undefined')
    return

  for (const name of [entry.cacheName, entry.mapCacheName]) {
    if (name)
      await caches.delete(name)
  }

  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event('offline-media-changed'))
}

function addMediaVariants(urls: Set<string>, media: TripMedia[]) {
  for (const item of media) {
    addOfflineUrl(urls, item.url)

    for (const [key, url] of Object.entries(item.variants ?? {})) {
      if (key !== 'thumbhash')
        addOfflineUrl(urls, url)
    }
  }
}

function requireSameAccount(accountId: string) {
  if (getOfflineAccountId() !== accountId)
    throw new Error('Аккаунт изменился во время скачивания.')
}

function selectCategoryFiles(
  enabled: boolean,
  urls: Iterable<string>,
  previous: OfflineTripEntry | undefined,
  category: 'media' | 'notes' | 'documents' | 'map',
) {
  return enabled ? [...urls] : previous?.files?.[category] ?? []
}

function prepareFileManifest(
  trip: TripWithDays,
  options: NormalizedOfflineDownloadOptions,
  previous: OfflineTripEntry | undefined,
  media: TripMedia[],
  notes: TripNote[],
  documents: TripDocumentResponse[],
) {
  const mediaUrls = collectOfflineUrls(
    trip,
    { includeMedia: true, includeNotes: false, includeDocuments: false, includeMapTiles: false },
    [],
    [],
  )
  addMediaVariants(mediaUrls, media)
  const noteUrls = new Set<string>()
  collectNoteMediaUrls(notes, noteUrls)
  const documentUrls = collectOfflineUrls(
    trip,
    { includeMedia: false, includeNotes: false, includeDocuments: true, includeMapTiles: false },
    [],
    documents,
  )

  return {
    media: selectCategoryFiles(
      options.includeMedia,
      mediaUrls,
      previous,
      'media',
    ),
    notes: selectCategoryFiles(
      options.includeNotes,
      noteUrls,
      previous,
      'notes',
    ),
    documents: selectCategoryFiles(
      options.includeDocuments,
      documentUrls,
      previous,
      'documents',
    ),
    map: previous?.files?.map ?? [],
    gallery: [...new Set([...(previous?.files?.gallery ?? []), ...(options.gallery?.urls ?? []).map(stripAuthTokenFromUrl)])],
  }
}

// A plan refresh can introduce new tickets and route photos independently
// of the document/photo lists. Surface missing links without auto-downloading
// large resources or removing the user's previously saved files.
function discoverPlanFiles(entry: OfflineTripEntry) {
  if (!entry.files)
    return

  const files = { ...entry.files }
  let changed = false

  for (const category of ['media', 'documents'] as const) {
    if (entry[category] === undefined)
      continue

    const urls = collectOfflineUrls(
      entry.data,
      { includeMedia: category === 'media', includeDocuments: category === 'documents', includeMapTiles: false, includeNotes: false },
      [],
      [],
    )
    const known = new Set(files[category])
    const added = [...urls].filter(url => !known.has(url))

    if (added.length) {
      files[category] = [...known, ...added]
      changed = true
    }
  }

  if (changed) {
    entry.files = files
    updateFileTotals(entry)
  }
}

interface OfflineDownloadSession {
  cacheName?: string
  committed: boolean
}

async function commitOfflineEntry(state: IOfflineState, entry: OfflineTripEntry, accountId: string) {
  requireSameAccount(accountId)
  await offlineStorageService.saveTrip(entry)
  requireSameAccount(accountId)

  if (!state.isRemoving[entry.id])
    state.savedTrips[entry.id] = { ...entry }
}

async function saveTripMapAreas(
  state: IOfflineState,
  entry: OfflineTripEntry,
  accountId: string,
  options: OfflineMapOptions,
  signal?: AbortSignal,
) {
  const mapBytes = entry.mapBytes ?? 0
  const sizeBytes = entry.sizeBytes ?? 0
  function updateSize(delta: number) {
    entry.mapBytes = Math.max(0, mapBytes + delta)
    entry.sizeBytes = Math.max(0, sizeBytes + delta)
  }

  const result = await downloadOfflineMapAreas(
    entry.data,
    entry.mapCacheName!,
    accountId,
    options,
    (part) => {
      throwIfAborted(signal)
      requireSameAccount(accountId)
      const fraction = part.total ? part.loaded / part.total : 0
      const progress = Math.round(10 + 89 * (part.areaIndex + fraction) / part.areaCount)
      state.downloadProgress[entry.id] = progress
      state.downloadStatus[entry.id] = {
        progress,
        total: part.total,
        loaded: part.loaded,
        stage: 'caching',
        statusText: `Карта: ${part.title} (${part.areaIndex + 1}/${part.areaCount}), ${part.loaded}/${part.total}. Скачано ${(part.downloadedBytes / 1024 / 1024).toFixed(1)} МБ`,
        tripTitle: entry.title,
      }
    },
    async (coverage, delta) => {
      throwIfAborted(signal)
      updateSize(delta)
      entry.mapCoverage = mergeMapCoverage(entry.mapCoverage, coverage)
      await commitOfflineEntry(state, entry, accountId)
    },
    signal,
  )

  throwIfAborted(signal)
  requireSameAccount(accountId)

  if (result.completedAreas > 0 && options.style)
    useAppSettingsStore().activeTileSource = options.style

  entry.mapPending = result.failedAreas > 0
  entry.includesTiles = result.completedAreas > 0 && result.failedAreas === 0
  updateSize(result.storedBytesDelta)
  await commitOfflineEntry(state, entry, accountId)

  return result.failedAreas
}

function mergeMapCoverage(coverage: OfflineMapCoverage[] = [], part: OfflineMapCoverage) {
  const same = (item: OfflineMapCoverage) => item.areaId === part.areaId && item.style === part.style && item.terrain === part.terrain
  const previous = coverage.find(same)
  const maxZoom = previous && previous.revision === part.revision ? Math.max(previous.maxZoom, part.maxZoom) : part.maxZoom

  return [...coverage.filter(item => !same(item)), { ...part, maxZoom }]
}

function matchesMapOptions(part: OfflineMapCoverage, options: OfflineMapOptions) {
  return (!options.style || part.style === options.style)
    && part.maxZoom >= (options.maxZoom ?? 15)
    && part.terrain === Boolean(options.terrain)
}

// Preserve usable tiles, but don't advertise coverage for an earlier itinerary.
// A legacy checkpoint without a revision can be rechecked without re-fetching its tiles.
function reconcileMapCoverage(entry: OfflineTripEntry) {
  if (!entry.mapCacheName && !entry.mapCoverage?.length)
    return

  const areas = getOfflineMapAreas(entry.data)
  const coverage = entry.mapCoverage ?? []
  const valid = coverage.filter(part => areas.some(area => coversMapArea(part, area)))
  const options = entry.mapOptions ?? {}
  const selected = options.areaIds
  const invalid = new Set(coverage.filter(part => !valid.includes(part)).map(part => part.areaId))
  const targets = areas.filter(area => !selected || selected.includes(area.id) || invalid.has(area.id))

  entry.mapCoverage = valid

  if (selected)
    entry.mapOptions = { ...options, areaIds: targets.map(area => area.id) }

  if (!targets.length) {
    entry.mapPending = false
    entry.includesTiles = false

    return
  }

  const missing = targets.some(area => !valid.some(part => part.areaId === area.id && matchesMapOptions(part, options)))
  entry.mapPending = missing || Boolean(entry.mapPending)
  entry.includesTiles = !entry.mapPending
}

function configureEntryMap(entry: OfflineTripEntry, accountId: string, options: NormalizedOfflineDownloadOptions) {
  if (!options.includeMapTiles)
    return

  entry.mapCacheName ??= `${getOfflineCachePrefix(accountId)}${entry.id}-map`
  entry.mapOptions = { ...options.map, style: options.map?.style ?? getOfflineMapStyle() }
  entry.mapPending = true
  entry.includesTiles = false
}

function shouldResumeCategory(previous: OfflineTripEntry | undefined, options: NormalizedOfflineDownloadOptions, category: FileCategory) {
  return options.resume || category === 'gallery' || (previous && categoryStatus(previous, category).incomplete)
}

function pendingRequests(entry: OfflineTripEntry, previous: OfflineTripEntry | undefined, options: NormalizedOfflineDownloadOptions) {
  const requests = new Map<string, string>()
  const gallery = new Set(options.gallery?.urls.map(stripAuthTokenFromUrl))
  const stale = new Set(entry.staleFiles)

  for (const category of selectedCategories(options)) {
    const resume = shouldResumeCategory(previous, options, category)

    for (const [key, raw] of fileRequests(entry, [category])) {
      if (category === 'gallery' && !gallery.has(raw))
        continue

      if (!resume || entry.fileSizes?.[key] === undefined || stale.has(key))
        requests.set(key, raw)
    }
  }

  return requests
}

async function checkpointPlan(
  state: IOfflineState,
  entry: OfflineTripEntry,
  options: NormalizedOfflineDownloadOptions,
  accountId: string,
) {
  if (options.gallery) {
    entry.memories = JSON.parse(JSON.stringify(options.gallery.memories))
    entry.files = {
      media: [],
      notes: [],
      documents: [],
      map: [],
      gallery: options.gallery.urls.map(stripAuthTokenFromUrl),
    }
  }

  entry.pendingMetadata = selectedCategories(options)
  entry.unavailableCount = entry.pendingMetadata.length
  await commitOfflineEntry(state, entry, accountId)
  const status = state.downloadStatus[entry.id]

  if (status)
    status.statusText = 'План сохранён. Проверяем вложения…'
}

function openFileCache(name?: string) {
  return name && typeof caches !== 'undefined' ? caches.open(name) : undefined
}

function needsStaging(entry: OfflineTripEntry, previous: OfflineTripEntry | undefined, requests: Map<string, string>) {
  if (!requests.size || !previous)
    return false

  if ([...requests.keys()].some(key => entry.fileSizes?.[key] !== undefined))
    return true

  // A replacement ticket may have a different URL. Keep the old manifest
  // reachable until the replacement has finished, including on cancellation.
  const next = fileRequests(entry)

  return [...fileRequests(previous).keys()].some(key => !next.has(key))
}

async function persistTripFiles(
  state: IOfflineState,
  entry: OfflineTripEntry,
  previous: OfflineTripEntry | undefined,
  options: NormalizedOfflineDownloadOptions,
  session: OfflineDownloadSession,
  signal: AbortSignal,
) {
  const accountId = entry.downloadedByUserId!
  const oldCache = await openFileCache(entry.cacheName)
  await recoverTripFiles(entry, oldCache)
  const requests = pendingRequests(entry, previous, options)

  if (typeof caches === 'undefined') {
    await commitOfflineEntry(state, entry, accountId)

    return
  }

  // Additions and retries are safe to write in place. Stage replacements until
  // the new snapshot commits so a failed refresh cannot destroy a usable file.
  const replacing = Boolean(oldCache) && needsStaging(entry, previous, requests)
  const reuse = oldCache && !replacing
  const name = reuse ? entry.cacheName! : `${getOfflineCachePrefix(accountId)}${entry.id}-${crypto.randomUUID()}`
  session.cacheName = name
  session.committed = Boolean(reuse)
  entry.cacheName = name
  throwIfAborted(signal)
  requireSameAccount(accountId)
  const cache = reuse ? oldCache : await caches.open(name)

  throwIfAborted(signal)
  requireSameAccount(accountId)

  if (!replacing) {
    // Reference the cache before starting any file transfer. After a process
    // restart keys in this cache establish which individual writes completed.
    await cache.put(OFFLINE_CACHE_READY_URL, Response.json({ savedAt: entry.savedAt }))
    throwIfAborted(signal)
    await commitOfflineEntry(state, entry, accountId)
    session.committed = true
  }

  setInitialCacheStatus(state, entry.id, requests.size)
  await downloadTripFiles(
    entry,
    cache,
    requests,
    signal,
    (saved, processed) => {
      updateMediaCacheProgress(
        state,
        entry.id,
        requests.size,
        saved,
        processed,
        options.includeMapTiles ? 10 : 100,
      )
    },
  )
  throwIfAborted(signal)
  requireSameAccount(accountId)

  if (replacing && oldCache) {
    preservePendingDocuments(entry, previous)
    await retainTripFiles(
      entry,
      oldCache,
      cache,
      signal,
    )
    throwIfAborted(signal)
    await cache.put(OFFLINE_CACHE_READY_URL, Response.json({ savedAt: entry.savedAt }))
  }

  throwIfAborted(signal)
  await commitOfflineEntry(state, entry, accountId)
  session.committed = true
  await pruneTripFiles(cache, entry)

  await finishFileCache(previous?.cacheName, name)
}

async function finishFileCache(previousName: string | undefined, name: string) {
  if (previousName && name !== previousName)
    await caches.delete(previousName).catch(() => false)

  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event('offline-media-changed'))
}

async function performOfflineDownload(
  state: IOfflineState,
  trip: TripWithDays,
  options: NormalizedOfflineDownloadOptions,
  accountId: string,
  session: OfflineDownloadSession,
  signal: AbortSignal,
) {
  const previous = toRaw(state.savedTrips[trip.id])
  const entry = createOfflineTripEntry(
    trip,
    previous,
    accountId,
    options,
  )
  reconcileMapCoverage(entry)
  configureEntryMap(entry, accountId, options)

  if (selectedCategories(options).length) {
    if (!previous) {
      await checkpointPlan(
        state,
        entry,
        options,
        accountId,
      )
    }

    throwIfAborted(signal)
    await fetchOfflineMetadata(entry, options, signal)
    requireSameAccount(accountId)
    entry.files = prepareFileManifest(
      trip,
      options,
      previous,
      entry.media ?? [],
      entry.notes ?? [],
      entry.documents ?? [],
    )
    await persistTripFiles(
      state,
      entry,
      previous,
      options,
      session,
      signal,
    )
  }
  else {
    // A plan-only refresh leaves existing attachments and their warnings intact.
    await commitOfflineEntry(state, entry, accountId)
  }

  throwIfAborted(signal)
  const mapFailures = options.includeMapTiles
    ? await saveTripMapAreas(
        state,
        entry,
        accountId,
        options.map ?? {},
        signal,
      )
    : 0
  throwIfAborted(signal)
  setOfflineSaveCompletion(
    state,
    trip,
    entry,
    mapFailures,
    useToast(),
  )
}

// Native WebViews have one writer. Only remove uncommitted stages left
// behind by a stopped process, never a ready or referenced account cache.
async function cleanupDownloadStages(state: IOfflineState, accountId: string, names: Set<string>) {
  const prefix = getOfflineCachePrefix(accountId)
  const referenced = new Set(Object.values(state.savedTrips).map(entry => entry.cacheName))

  for (const name of names) {
    if (accountId !== getOfflineAccountId() || Object.values(state.isDownloading).some(Boolean))
      break

    if (!name.startsWith(prefix) || !/-[a-f0-9-]{36}$/i.test(name) || referenced.has(name))
      continue

    const cache = await caches.open(name)

    if (!await cache.match(OFFLINE_CACHE_READY_URL))
      await caches.delete(name)
  }
}

function hasCompleteFileCache(entry: OfflineTripEntry, names: Set<string>) {
  return entry.fileSizes && !entry.unavailableCount && entry.cacheName && names.has(entry.cacheName)
}

async function checkTripCaches(
  state: IOfflineState,
  entry: OfflineTripEntry,
  names: Set<string>,
  startup: boolean,
) {
  if (entry.downloadedByUserId !== getOfflineAccountId() || state.isDownloading[entry.id] || state.isRemoving[entry.id])
    return

  if (entry.mapCacheName && !names.has(entry.mapCacheName)) {
    entry.includesTiles = false
    entry.mapCoverage = []
    reconcileMapCoverage(entry)
    entry.sizeBytes = Math.max(0, (entry.sizeBytes ?? 0) - (entry.mapBytes ?? 0))
    entry.mapBytes = 0
  }

  if (startup && hasCompleteFileCache(entry, names))
    return

  await restoreFileStatus(state, entry)
}

async function restoreFileStatus(state: IOfflineState, entry: OfflineTripEntry) {
  if (!entry.files || !entry.cacheName || typeof caches === 'undefined')
    return

  const snapshot = { ...toRaw(entry) }
  const cache = await caches.open(entry.cacheName)
  await recoverTripFiles(snapshot, cache)

  if (state.savedTrips[entry.id] !== entry || entry.downloadedByUserId !== getOfflineAccountId() || state.isRemoving[entry.id])
    return

  // Cache contents are authoritative on restart and after cancellation.
  // No need to rewrite the whole trip just to repair its in-memory counters.
  Object.assign(entry, {
    fileSizes: snapshot.fileSizes,
    staleFiles: snapshot.staleFiles,
    mapBytes: snapshot.mapBytes,
    imageCount: snapshot.imageCount,
    sizeBytes: snapshot.sizeBytes,
    unavailableCount: snapshot.unavailableCount,
  })
}

async function recoverInterruptedDownload(
  state: IOfflineState,
  tripId: string,
  accountId: string,
  cacheName?: string,
) {
  const entry = state.savedTrips[tripId]

  if (cacheName && entry?.cacheName === cacheName && getOfflineAccountId() === accountId && !state.isRemoving[tripId])
    await restoreFileStatus(state, entry)
}

async function handleOfflineDownloadError(
  state: IOfflineState,
  tripId: string,
  accountId: string,
  session: OfflineDownloadSession,
  signal: AbortSignal,
  error: unknown,
) {
  if (session.cacheName && typeof caches !== 'undefined' && !session.committed)
    await caches.delete(session.cacheName).catch(() => false)

  if (session.committed) {
    await recoverInterruptedDownload(
      state,
      tripId,
      accountId,
      session.cacheName,
    ).catch(() => {})
  }

  if (getOfflineAccountId() !== accountId || signal.aborted)
    return

  recordStorageError(accountId, 'download', error)
  showOfflineDownloadError(state, tripId, error)
}

function showOfflineDownloadError(state: IOfflineState, tripId: string, error: unknown) {
  if (isAbortError(error)) {
    delete state.downloadProgress[tripId]
    delete state.downloadStatus[tripId]
    useToast().info('Скачивание офлайн-пакета отменено.')

    return
  }

  const message = isQuotaExceededError(error)
    ? (error instanceof Error && /\p{Script=Cyrillic}/u.test(error.message)
        ? error.message
        : 'Недостаточно свободного места на устройстве для сохранения офлайн-пакета. Освободите память и попробуйте снова.')
    : (error instanceof Error ? error.message : 'Ошибка при сохранении оффлайн.')
  state.downloadStatus[tripId] = {
    progress: state.downloadProgress[tripId] || 0,
    total: 0,
    loaded: 0,
    stage: 'error',
    statusText: message,
    tripTitle: state.downloadStatus[tripId]?.tripTitle,
  }
  useToast().error(message)
}

function finishOfflineDownload(state: IOfflineState, tripId: string, accountId: string) {
  if (getOfflineAccountId() !== accountId)
    return

  const completedStatus = state.downloadStatus[tripId]
  state.isDownloading[tripId] = false
  setTimeout(() => {
    if (getOfflineAccountId() !== accountId || state.downloadStatus[tripId] !== completedStatus)
      return

    delete state.downloadProgress[tripId]
    delete state.downloadStatus[tripId]

    if (state.activeProgressTripId === tripId) {
      state.activeProgressTripId = null
      state.isProgressMinimized = false
    }
  }, 1200)
}

// Section requests and background plan refreshes can finish in any order.
// Merge against the most recent committed snapshot, one write per trip at a time.
const pendingWrites = new Map<string, Promise<void>>()

function updateSavedCopy(state: IOfflineState, tripId: string, update: (current: OfflineTripEntry) => OfflineTripEntry | undefined) {
  const owner = getOfflineAccountId()
  const entries = state.savedTrips
  const key = `${owner}:${tripId}`
  const canWrite = () => owner && owner === getOfflineAccountId() && entries === state.savedTrips
    && entries[tripId]?.downloadedByUserId === owner && !state.isRemoving[tripId] && !state.isDownloading[tripId]

  if (!canWrite())
    return

  const write = (pendingWrites.get(key) ?? Promise.resolve()).then(async () => {
    if (!canWrite())
      return

    const current = toRaw(entries[tripId])
    const next = update(current)

    if (!next)
      return

    if (next.data !== current.data) {
      reconcileMapCoverage(next)
      discoverPlanFiles(next)
    }

    await offlineStorageService.saveTrip(next)

    if (!canWrite() || toRaw(entries[tripId]) !== current)
      return

    entries[tripId] = next

    if (next.files !== current.files) {
      const cache = await openFileCache(next.cacheName)

      if (cache && canWrite() && toRaw(entries[tripId]) === next)
        await pruneTripFiles(cache, next)
    }
  }).catch((error) => {
    recordStorageError(owner, 'write', error)

    if (canWrite())
      useToast().warn('Данные обновлены на экране, но сохранить изменения на устройстве не удалось.')
  }).finally(() => {
    if (pendingWrites.get(key) === write)
      pendingWrites.delete(key)
  })
  pendingWrites.set(key, write)

  return write
}

export const useOfflineStore = defineStore('offline', {
  state: (): IOfflineState => ({
    savedTrips: {},
    accountId: getOfflineAccountId(),
    isDownloading: {},
    isRemoving: {},
    downloadProgress: {},
    downloadStatus: {},
    isInitialized: false,
    storageLoaded: false,
    isProgressMinimized: false,
    activeProgressTripId: null,
  }),

  getters: {
    isTripCached: state => (tripId: string): boolean => Boolean(state.savedTrips[tripId]),
    getSavedTripByRoute: state => (id: string): OfflineTripEntry | undefined => {
      if (!id || !state.accountId || state.accountId !== getOfflineAccountId())
        return

      const entry = state.savedTrips[id] ?? Object.values(state.savedTrips).find(item => item.data.shareSlug === id)

      if (entry?.downloadedByUserId === state.accountId && entry.data?.id === entry.id)
        return entry
    },
    getSavedTrip: state => (tripId: string) => state.savedTrips[tripId]?.data,
    getSavedTripNotes: state => (tripId: string) => state.savedTrips[tripId]?.notes ?? [],
    getSavedTripMedia: state => (tripId: string) => state.savedTrips[tripId]?.media ?? [],
    getSavedTripMemories: state => (tripId: string) => state.savedTrips[tripId]?.memories ?? [],
    getSavedTripDocuments: state => (tripId: string) => state.savedTrips[tripId]?.documents ?? [],
    sortedSavedTrips: (state) => {
      return Object.values(state.savedTrips).sort((a, b) => b.savedAt - a.savedAt)
    },
    getDownloadProgress: state => (tripId: string) => state.downloadProgress[tripId] || 0,
    getDownloadStatus: state => (tripId: string) => state.downloadStatus[tripId],
    isTripDownloading: state => (tripId: string) => !!state.isDownloading[tripId],
  },

  actions: {
    /**
     * Инициализация хранилища из IndexedDB (с прозрачной миграцией из localStorage)
     */
    async initStorage() {
      const accountId = getOfflineAccountId()

      if (this.accountId !== accountId) {
        this.resetForAccountChange()
        this.accountId = accountId
      }

      if (this.isInitialized)
        return

      try {
        const trips = await offlineStorageService.loadAllTrips(accountId)

        if (getOfflineAccountId() !== accountId || this.isInitialized)
          return

        const savedTrips = Object.fromEntries(Object.entries(trips).filter(([, entry]) => accountId && (entry.downloadedByUserId === accountId || (!entry.downloadedByUserId && entry.data.userId === accountId))).map(([id, entry]) => [id, {
          ...entry,
          downloadedByUserId: accountId ?? undefined,
          // Older snapshots contain only the legacy city labels. Keep them readable offline;
          // never try to resolve those labels against the network during hydration.
          payloadSchemaVersion: entry.payloadSchemaVersion ?? 1,
        }]))

        for (const entry of Object.values(savedTrips))
          reconcileMapCoverage(entry)

        this.savedTrips = savedTrips
        this.storageLoaded = true
      }
      catch (e) {
        recordStorageError(accountId, 'read', e)
        console.warn('[OfflineStore] Ошибка инициализации IndexedDB:', e)
      }
      finally {
        if (getOfflineAccountId() === accountId)
          this.isInitialized = true
      }
    },

    // Run after mounting. Reading attachment caches must not delay the first plan.
    async verifyOfflineFiles(cleanup = false) {
      const accountId = this.accountId

      if (!this.storageLoaded || !accountId || accountId !== getOfflineAccountId() || typeof caches === 'undefined')
        return

      try {
        const names = new Set(await caches.keys())

        if (cleanup && isMobileApp)
          await cleanupDownloadStages(this, accountId, names)

        for (const entry of this.sortedSavedTrips) {
          await checkTripCaches(
            this,
            entry,
            names,
            cleanup,
          )
        }
      }
      catch (error) {
        recordStorageError(accountId, 'read', error)
      }
    },

    openProgressDialog(tripId?: string) {
      this.isProgressMinimized = false

      if (tripId) {
        this.activeProgressTripId = tripId
      }
      else {
        const ids = Object.keys(this.isDownloading)
        const active = ids.find(id => this.isDownloading[id])

        if (active) {
          this.activeProgressTripId = active
        }
      }
    },

    minimizeProgressDialog() {
      this.isProgressMinimized = true
    },

    resetForAccountChange() {
      for (const id of Object.keys(this.isDownloading)) {
        downloadAbortControllers.get(id)?.abort()
        downloadAbortControllers.delete(id)
      }

      this.$reset()
    },

    cancelOfflineDownload(tripId?: string) {
      const targetId = tripId
        || this.activeProgressTripId
        || Object.keys(this.isDownloading).find(id => this.isDownloading[id])

      if (!targetId)
        return

      const controller = downloadAbortControllers.get(targetId)

      if (controller) {
        controller.abort()
        downloadAbortControllers.delete(targetId)
        useToast().info('Скачивание офлайн-пакета отменено.')
      }

      this.isDownloading[targetId] = false
      delete this.downloadProgress[targetId]
      delete this.downloadStatus[targetId]

      if (this.activeProgressTripId === targetId) {
        this.activeProgressTripId = null
        this.isProgressMinimized = false
      }
    },

    async refreshSavedPlan(previous: OfflineTripEntry, trip: TripWithDays) {
      if (previous.id !== trip.id || this.savedTrips[trip.id]?.data !== previous.data)
        return

      const snapshot = JSON.stringify(trip)

      if (snapshot === JSON.stringify(toRaw(previous.data)))
        return

      return updateSavedCopy(this, trip.id, (current) => {
        if (current.data !== toRaw(previous.data))
          return

        return {
          ...current,
          title: trip.title,
          data: JSON.parse(snapshot),
          planSyncedAt: Date.now(),
          payloadSchemaVersion: 2,
        }
      })
    },

    async syncSavedTripSections(tripId: string, sections: TripSection[]) {
      return this.syncSavedTripPlan(tripId, { sections })
    },

    async syncSavedTripPlan(tripId: string, patch: OfflinePlanPatch) {
      if (!this.getSavedTripByRoute(tripId))
        return

      const snapshot: OfflinePlanPatch = JSON.parse(JSON.stringify(patch))

      return updateSavedCopy(this, tripId, (entry) => {
        const changes = 'dayId' in snapshot
          ? { days: entry.data.days.map(day => day.id === snapshot.dayId ? { ...day, meta: snapshot.meta } : day) }
          : snapshot

        return { ...entry, data: { ...entry.data, ...changes } }
      })
    },

    // Refresh only lists already selected for offline use. New attachments are
    // listed as missing until the user chooses to download them.
    async syncSavedMetadata(tripId: string, patch: { notes: TripNote[] } | { documents: TripDocumentResponse[] } | { memories: Memory[] }) {
      const entry = this.getSavedTripByRoute(tripId)
      const field = 'notes' in patch ? 'notes' : 'documents' in patch ? 'documents' : 'memories'

      if (!entry || entry[field] === undefined)
        return

      const snapshot = JSON.parse(JSON.stringify(patch)) as typeof patch

      return updateSavedCopy(this, entry.id, (current) => {
        const next = { ...current, ...snapshot }
        const category = field === 'memories' ? 'gallery' : field
        const pending = current.pendingMetadata ?? []

        if (!pending.includes(category) && JSON.stringify(current[field]) === JSON.stringify(next[field]))
          return

        if (field === 'memories')
          return next

        next.extrasSyncedAt = { ...current.extrasSyncedAt, [category]: Date.now() }
        next.pendingMetadata = pending.filter(item => item !== category)
        next.files = prepareFileManifest(
          next.data,
          { includeMedia: false, includeNotes: field === 'notes', includeDocuments: field === 'documents', includeMapTiles: false },
          current,
          next.media ?? [],
          next.notes ?? [],
          next.documents ?? [],
        )
        preservePendingDocuments(next, current)
        updateFileTotals(next)

        return next
      })
    },

    async saveTripByIdForOffline(tripId: string, options?: OfflineDownloadOptions) {
      await this.saveTripForOffline(tripId, options)
    },

    async resumeOfflineDownload(tripId: string) {
      const entry = this.getSavedTripByRoute(tripId)

      if (!entry)
        return

      const incomplete = (category: FileCategory) => categoryStatus(entry, category).incomplete
      const gallery = incomplete('gallery') && entry.files?.gallery
        ? { urls: entry.files.gallery, memories: entry.memories ?? [] }
        : undefined
      await this.saveTripForOffline(tripId, {
        includeNotes: incomplete('notes'),
        includeDocuments: incomplete('documents'),
        includeMedia: incomplete('media'),
        includeMapTiles: Boolean(entry.mapPending),
        map: { ...entry.mapOptions, refresh: false },
      }, { resume: true, gallery })
    },

    async saveTripForOffline(source: TripWithDays | string, options?: OfflineDownloadOptions, details?: DownloadDetails) {
      const tripId = typeof source === 'string' ? source : source.id

      if (this.isDownloading[tripId]) {
        this.openProgressDialog(tripId)

        return
      }

      const accountId = getOfflineAccountId()

      if (!accountId) {
        useToast().error('Войдите в аккаунт для сохранения поездки.')

        return
      }

      await this.initStorage()
      await pendingWrites.get(`${accountId}:${tripId}`)

      if (this.isDownloading[tripId] || this.isRemoving[tripId] || getOfflineAccountId() !== accountId)
        return

      const session: OfflineDownloadSession = { committed: false }
      const abortController = new AbortController()
      const { signal } = abortController
      downloadAbortControllers.set(tripId, abortController)
      this.isProgressMinimized = false
      this.activeProgressTripId = tripId
      setInitialDownloadStatus(this, tripId, source)

      try {
        const trip = typeof source === 'string'
          ? await fetchOfflineTrip(tripId, signal)
          : source
        throwIfAborted(signal)
        requireSameAccount(accountId)
        await performOfflineDownload(
          this,
          trip,
          normalizeDownloadOptions(options, details),
          accountId,
          session,
          signal,
        )
      }
      catch (error) {
        await handleOfflineDownloadError(
          this,
          tripId,
          accountId,
          session,
          signal,
          error,
        )
      }
      finally {
        if (downloadAbortControllers.get(tripId) === abortController) {
          downloadAbortControllers.delete(tripId)
          finishOfflineDownload(this, tripId, accountId)
        }
      }
    },

    async removeOfflineTrip(tripId: string) {
      const entry = this.savedTrips[tripId]
      const pending = this.isRemoving
      const accountId = this.accountId

      if (!entry || pending[tripId] || !accountId || getOfflineAccountId() !== accountId)
        return

      pending[tripId] = true
      const toast = useToast()

      try {
        if (this.isDownloading[tripId])
          this.cancelOfflineDownload(tripId)

        await offlineStorageService.removeTrip(tripId, accountId)

        if (this.isRemoving === pending)
          delete this.savedTrips[tripId]

        await removeTripCaches(entry)
        toast.info('Путешествие удалено из памяти устройства.')
      }
      catch (e) {
        console.error('[Offline] Ошибка удаления сохранённого путешествия:', e)
        toast.error('Не удалось удалить путешествие из памяти устройства.')
      }
      finally {
        delete pending[tripId]
      }
    },

    async updateOfflineTrip(trip: TripWithDays, options?: OfflineDownloadOptions) {
      await this.saveTripByIdForOffline(trip.id, options)
    },
  },
})

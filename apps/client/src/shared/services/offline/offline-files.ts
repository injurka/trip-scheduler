import type { OfflineTripEntry } from '~/shared/store/offline.store'
import { onlineFetch } from '~/shared/lib/connectivity'
import { getOfflineAccountId, OFFLINE_CACHE_READY_URL } from '~/shared/lib/offline-cache'
import { resolveApiUrl, stripAuthTokenFromUrl } from '~/shared/lib/url'
import { isQuotaExceededError } from './offline-storage.service'

export const fileCategories = ['media', 'notes', 'documents', 'gallery'] as const
export type FileCategory = typeof fileCategories[number]

export function fileKey(raw: string) {
  const clean = stripAuthTokenFromUrl(resolveApiUrl(raw))

  return new URL(clean, globalThis.location?.href).href
}

export function fileRequests(entry: OfflineTripEntry, categories: readonly FileCategory[] = fileCategories) {
  const requests = new Map<string, string>()

  for (const category of categories) {
    for (const raw of entry.files?.[category] ?? [])
      requests.set(fileKey(raw), raw)
  }

  return requests
}

export function categoryStatus(entry: OfflineTripEntry, category: FileCategory) {
  const urls = fileRequests(entry, [category])
  const saved = [...urls.keys()].filter(key => entry.fileSizes?.[key] !== undefined).length
  const pending = Boolean(entry.pendingMetadata?.includes(category))
  const stale = Boolean(entry.staleFiles?.some(key => urls.has(key)))

  return {
    total: urls.size,
    saved,
    pending,
    stale,
    incomplete: pending || stale || saved < urls.size,
  }
}

// Documents can be reissued at another URL. Until the replacement is readable,
// keep the previous version of that same ticket and ask for a list refresh.
// Removed documents and unrelated new tickets never inherit an older file.
export function preservePendingDocuments(entry: OfflineTripEntry, previous?: OfflineTripEntry) {
  if (!entry.files || !entry.documents?.length || !previous?.documents?.length)
    return

  const old = new Map(previous.documents.map(doc => [doc.id, doc]))
  const fallback = new Map<string, string>()
  const sizes = { ...entry.fileSizes }
  entry.documents = entry.documents.map((doc) => {
    const copy = doc.id && old.get(doc.id)

    if (!copy || copy.url === doc.url || sizes[fileKey(doc.url)] !== undefined)
      return doc

    const key = fileKey(copy.url)
    const bytes = previous.fileSizes?.[key]

    if (bytes === undefined)
      return doc

    fallback.set(doc.url, copy.url)
    sizes[key] = bytes

    return copy
  })

  if (!fallback.size)
    return

  entry.files = { ...entry.files, documents: entry.files.documents.map(url => fallback.get(url) ?? url) }
  entry.fileSizes = sizes
  entry.pendingMetadata = [...new Set<FileCategory>([...entry.pendingMetadata ?? [], 'documents'])]
  entry.extrasSyncedAt = { ...entry.extrasSyncedAt, documents: previous.extrasSyncedAt?.documents }
}

export function updateFileTotals(entry: OfflineTripEntry) {
  const requests = fileRequests(entry)
  const sizes = Object.entries(entry.fileSizes ?? {}).filter(([key]) => requests.has(key))
  entry.fileSizes = Object.fromEntries(sizes)
  entry.staleFiles = entry.staleFiles?.filter(key => entry.fileSizes?.[key] !== undefined) ?? []
  entry.imageCount = sizes.length
  entry.sizeBytes = sizes.reduce((sum, [, bytes]) => sum + bytes, entry.mapBytes ?? 0)
  entry.unavailableCount = requests.size - sizes.length + entry.staleFiles.length + (entry.pendingMetadata?.length ?? 0)
}

async function responseSize(response: Response, preserve = false) {
  const value = response.headers.get('content-length')
  const bytes = value ? Number(value) : Number.NaN

  if (Number.isSafeInteger(bytes) && bytes >= 0)
    return bytes

  return (await (preserve ? response.clone() : response).blob()).size
}

async function readFileSizes(entry: OfflineTripEntry, cache: Cache) {
  const known = entry.fileSizes
  const sizes: Record<string, number> = {}
  const keys = new Set((await cache.keys()).map(request => request.url))

  for (const key of fileRequests(entry).keys()) {
    if (!keys.has(key))
      continue

    if (known?.[key] !== undefined) {
      sizes[key] = known[key]
      continue
    }

    const response = await cache.match(key)

    if (response)
      sizes[key] = await responseSize(response)
  }

  return sizes
}

/** A cache write survives even if Android kills the process before IndexedDB is updated. */
export async function recoverTripFiles(entry: OfflineTripEntry, cache?: Cache) {
  const known = entry.fileSizes
  const sizes = cache ? await readFileSizes(entry, cache) : {}

  if (entry.mapBytes === undefined && entry.mapCacheName) {
    const bytes = Object.values(known ?? sizes).reduce((sum, value) => sum + value, 0)
    entry.mapBytes = Math.max(0, (entry.sizeBytes ?? 0) - bytes)
  }

  entry.fileSizes = sizes
  updateFileTotals(entry)
}

/** Carry over only files not replaced by successful downloads. */
export async function retainTripFiles(
  entry: OfflineTripEntry,
  source: Cache,
  destination: Cache,
  signal: AbortSignal,
) {
  const written = new Set((await destination.keys()).map(request => request.url))

  for (const key of Object.keys(entry.fileSizes ?? {})) {
    signal.throwIfAborted()

    if (written.has(key))
      continue

    const response = await source.match(key)

    if (response)
      await destination.put(key, response)
    else
      delete entry.fileSizes![key]
  }

  updateFileTotals(entry)
}

export async function pruneTripFiles(cache: Cache, entry: OfflineTripEntry) {
  const keep = fileRequests(entry)

  for (const request of await cache.keys()) {
    if (request.url !== OFFLINE_CACHE_READY_URL && !keep.has(request.url))
      await cache.delete(request)
  }
}

async function downloadFile(
  cache: Cache,
  key: string,
  raw: string,
  accountId: string,
  signal: AbortSignal,
) {
  try {
    const request = AbortSignal.any([signal, AbortSignal.timeout(30000)])
    const response = await onlineFetch(resolveApiUrl(raw), { mode: 'cors', cache: 'no-cache', signal: request })

    if (response.status !== 200 || response.type === 'opaque')
      return null

    const bytes = await responseSize(response, true)
    signal.throwIfAborted()

    if (!bytes || getOfflineAccountId() !== accountId)
      return null

    await cache.put(key, response)

    return bytes
  }
  catch (error) {
    signal.throwIfAborted()

    if (isQuotaExceededError(error))
      throw error

    return null
  }
}

export async function downloadTripFiles(
  entry: OfflineTripEntry,
  cache: Cache,
  requests: Map<string, string>,
  signal: AbortSignal,
  progress: (saved: number, processed: number) => void,
) {
  const urls = [...requests]
  const sizes = { ...entry.fileSizes }
  const stale = new Set(entry.staleFiles)
  let saved = 0
  let processed = 0

  for (let i = 0; i < urls.length; i += 4) {
    signal.throwIfAborted()

    if (getOfflineAccountId() !== entry.downloadedByUserId)
      throw new Error('Аккаунт изменился во время скачивания.')

    const results = await Promise.allSettled(urls.slice(i, i + 4).map(async ([key, raw]) => {
      const bytes = await downloadFile(
        cache,
        key,
        raw,
        entry.downloadedByUserId!,
        signal,
      )
      signal.throwIfAborted()

      if (bytes !== null) {
        sizes[key] = bytes
        stale.delete(key)
        saved++
      }
      else if (sizes[key] !== undefined) {
        stale.add(key)
      }

      if (getOfflineAccountId() === entry.downloadedByUserId)
        progress(saved, ++processed)
    }))

    const failure = results.find(result => result.status === 'rejected')

    if (failure)
      throw failure.reason
  }

  entry.fileSizes = sizes
  entry.staleFiles = [...stale]
  updateFileTotals(entry)
}

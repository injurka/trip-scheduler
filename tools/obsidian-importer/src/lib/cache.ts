import type { ActivityPayload } from '../types'
import type { GeoCache, GeocodeCacheEntry } from './geocode'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { isValidGeocodeCoords, normalizeGeocodeCacheKey } from './geocode'
import { getErrorMessage, isRecord } from './value-guards'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DEFAULT_CACHE_DIR = resolve(__dirname, '../../.cache')
const CACHE_DIR_ENV = 'OBSIDIAN_IMPORTER_CACHE_DIR'

export const GEOCODE_CACHE_VERSION = 2

export function getCacheDir(): string {
  const override = process.env[CACHE_DIR_ENV]?.trim()
  return override ? resolve(override) : DEFAULT_CACHE_DIR
}

function getCacheFile(name: string): string {
  return join(getCacheDir(), name)
}

const GEOCODE_CACHE_FILE_NAME = 'geocode-cache.json'
const LLM_CACHE_FILE_NAME = 'llm-cache.json'
const IMAGE_CACHE_FILE_NAME = 'image-upload-cache.json'

export type CacheKind = 'geocode' | 'llm' | 'images'

export interface CacheStatsInfo {
  kind: CacheKind
  label: string
  path: string
  exists: boolean
  sizeBytes: number
  entries: number | null
}

const CACHE_FILES: Array<{ kind: CacheKind, label: string, fileName: string }> = [
  { kind: 'geocode', label: 'Геокодинг', fileName: GEOCODE_CACHE_FILE_NAME },
  { kind: 'llm', label: 'LLM', fileName: LLM_CACHE_FILE_NAME },
  { kind: 'images', label: 'Изображения', fileName: IMAGE_CACHE_FILE_NAME },
]

export const LLM_PROMPT_VERSION = 'v1'

export function computeDayLlmHash(content: string, modelName: string = 'default'): string {
  return createHash('sha256')
    .update(`${LLM_PROMPT_VERSION}::${modelName.trim()}::${content.trim()}`)
    .digest('hex')
}

export interface LlmCacheEntry {
  date: string
  model: string
  activities: ActivityPayload[]
}

function ensureCacheDir(): void {
  try {
    const cacheDir = getCacheDir()
    if (!existsSync(cacheDir)) {
      mkdirSync(cacheDir, { recursive: true })
    }
  }
  catch {
    // ignore filesystem errors
  }
}

function writeJsonAtomic(filePath: string, value: unknown): void {
  ensureCacheDir()
  const tempPath = `${filePath}.${process.pid}.tmp`
  writeFileSync(tempPath, JSON.stringify(value, null, 2), 'utf-8')
  renameSync(tempPath, filePath)
}

function countJsonEntries(filePath: string, geocode: boolean): number | null {
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf-8'))
    if (geocode && isRecord(parsed) && parsed.version === GEOCODE_CACHE_VERSION && isRecord(parsed.entries))
      return Object.keys(parsed.entries).length
    if (isRecord(parsed))
      return Object.keys(parsed).length
  }
  catch {
    // ignore unreadable cache
  }
  return null
}

export function getCacheStats(): CacheStatsInfo[] {
  return CACHE_FILES.map(({ kind, label, fileName }) => {
    const path = getCacheFile(fileName)
    const exists = existsSync(path)
    let sizeBytes = 0
    let entries: number | null = null
    if (exists) {
      try {
        sizeBytes = statSync(path).size
        entries = countJsonEntries(path, kind === 'geocode')
      }
      catch {
        // ignore stat errors
      }
    }
    return { kind, label, path, exists, sizeBytes, entries }
  })
}

export function clearCache(target: CacheKind | 'all'): Array<{ kind: CacheKind, path: string, removed: boolean }> {
  const results: Array<{ kind: CacheKind, path: string, removed: boolean }> = []
  for (const { kind, fileName } of CACHE_FILES) {
    if (target !== 'all' && target !== kind)
      continue
    const path = getCacheFile(fileName)
    let removed = false
    try {
      if (existsSync(path)) {
        unlinkSync(path)
        removed = true
      }
    }
    catch (err) {
      console.warn(`[Cache] Ошибка удаления кеша ${kind}: ${getErrorMessage(err)}`)
    }
    results.push({ kind, path, removed })
  }
  return results
}

function normalizeGeocodeEntry(raw: unknown, fallbackUpdatedAt: string): GeocodeCacheEntry | undefined {
  if (raw === null) {
    return { coordinates: null, updatedAt: fallbackUpdatedAt, source: 'legacy' }
  }
  if (isValidGeocodeCoords(raw)) {
    return { coordinates: [raw[0], raw[1]], updatedAt: fallbackUpdatedAt, source: 'legacy' }
  }
  if (!isRecord(raw))
    return undefined

  let coordinates: [number, number] | null
  if (raw.coordinates === null) {
    coordinates = null
  }
  else if (isValidGeocodeCoords(raw.coordinates)) {
    coordinates = [raw.coordinates[0], raw.coordinates[1]]
  }
  else {
    return undefined
  }

  const updatedAt = typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))
    ? raw.updatedAt
    : fallbackUpdatedAt
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source : 'legacy'
  const entry: GeocodeCacheEntry = { coordinates, updatedAt, source }
  if (typeof raw.accuracy === 'string' && raw.accuracy.trim())
    entry.accuracy = raw.accuracy
  if (raw.address === null || typeof raw.address === 'string')
    entry.address = raw.address
  return entry
}

export function loadGeocodeCache(): GeoCache {
  try {
    const geocodeCacheFile = getCacheFile(GEOCODE_CACHE_FILE_NAME)
    if (existsSync(geocodeCacheFile)) {
      const raw = readFileSync(geocodeCacheFile, 'utf-8')
      const parsed = JSON.parse(raw)
      const legacyUpdatedAt = new Date().toISOString()
      const cache: GeoCache = new Map()

      if (isRecord(parsed) && parsed.version === GEOCODE_CACHE_VERSION && isRecord(parsed.entries)) {
        for (const [rawKey, value] of Object.entries(parsed.entries)) {
          const entry = normalizeGeocodeEntry(value, legacyUpdatedAt)
          if (entry)
            cache.set(normalizeGeocodeCacheKey(rawKey), entry)
        }
        return cache
      }

      if (isRecord(parsed) && !Array.isArray(parsed)) {
        const expiredLegacyAt = new Date(0).toISOString()
        for (const [rawKey, value] of Object.entries(parsed)) {
          // Старые отрицательные записи не имели TTL — даём им истечь сразу,
          // чтобы после обновления импортер мог повторить поиск.
          const entry = normalizeGeocodeEntry(value, value === null ? expiredLegacyAt : legacyUpdatedAt)
          if (entry)
            cache.set(normalizeGeocodeCacheKey(rawKey), entry)
        }
        return cache
      }
    }
  }
  catch (err) {
    console.warn(`[Cache] Предупреждение: не удалось прочитать кеш геокодирования: ${getErrorMessage(err)}`)
  }
  return new Map()
}

export function saveGeocodeCache(cache: GeoCache): void {
  try {
    const entries = Object.fromEntries(cache)
    writeJsonAtomic(getCacheFile(GEOCODE_CACHE_FILE_NAME), {
      version: GEOCODE_CACHE_VERSION,
      entries,
    })
  }
  catch (err) {
    console.warn(`[Cache] Ошибка сохранения кеша геокодирования: ${getErrorMessage(err)}`)
  }
}

export function loadLlmCache(): Map<string, LlmCacheEntry> {
  try {
    const llmCacheFile = getCacheFile(LLM_CACHE_FILE_NAME)
    if (existsSync(llmCacheFile)) {
      const raw = readFileSync(llmCacheFile, 'utf-8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        const entries = Object.entries(parsed).filter(
          ([, v]) => isRecord(v) && Array.isArray(v.activities),
        ) as Array<[string, LlmCacheEntry]>
        return new Map(entries)
      }
    }
  }
  catch (err) {
    console.warn(`[Cache] Предупреждение: не удалось прочитать кеш ИИ: ${getErrorMessage(err)}`)
  }
  return new Map()
}

export function saveLlmCache(cache: Map<string, LlmCacheEntry>): void {
  try {
    writeJsonAtomic(getCacheFile(LLM_CACHE_FILE_NAME), Object.fromEntries(cache))
  }
  catch (err) {
    console.warn(`[Cache] Ошибка сохранения кеша ИИ: ${getErrorMessage(err)}`)
  }
}

export interface ImageCacheEntry {
  url: string
  size: number
  mtimeMs: number
  tripId: string
  uploadedAt: string
}

export function getImageCacheKey(tripId: string, filePath: string): string {
  return `${tripId}::${filePath}`
}

export function loadImageUploadCache(): Map<string, ImageCacheEntry> {
  try {
    const imageCacheFile = getCacheFile(IMAGE_CACHE_FILE_NAME)
    if (existsSync(imageCacheFile)) {
      const raw = readFileSync(imageCacheFile, 'utf-8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        const entries = Object.entries(parsed).filter(
          ([, v]) => isRecord(v) && typeof v.url === 'string' && typeof v.size === 'number' && typeof v.tripId === 'string',
        ) as Array<[string, ImageCacheEntry]>
        return new Map(entries)
      }
    }
  }
  catch (err) {
    console.warn(`[Cache] Предупреждение: не удалось прочитать кеш загрузки картинок: ${getErrorMessage(err)}`)
  }
  return new Map()
}

export function saveImageUploadCache(cache: Map<string, ImageCacheEntry>): void {
  try {
    writeJsonAtomic(getCacheFile(IMAGE_CACHE_FILE_NAME), Object.fromEntries(cache))
  }
  catch (err) {
    console.warn(`[Cache] Ошибка сохранения кеша картинок: ${getErrorMessage(err)}`)
  }
}

export function lookupImageCache(
  tripId: string,
  filePath: string,
  cache: Map<string, ImageCacheEntry>,
): string | null {
  try {
    if (!existsSync(filePath))
      return null
    const stat = statSync(filePath)
    const key = getImageCacheKey(tripId, filePath)
    const entry = cache.get(key)
    if (entry && entry.tripId === tripId && entry.size === stat.size && Math.abs(entry.mtimeMs - stat.mtimeMs) < 1000) {
      return entry.url
    }
  }
  catch {
    return null
  }
  return null
}

export function setImageCache(
  tripId: string,
  filePath: string,
  url: string,
  cache: Map<string, ImageCacheEntry>,
): void {
  try {
    if (!existsSync(filePath))
      return
    const stat = statSync(filePath)
    const key = getImageCacheKey(tripId, filePath)
    cache.set(key, {
      url,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      tripId,
      uploadedAt: new Date().toISOString(),
    })
  }
  catch {
    // ignore filesystem errors
  }
}

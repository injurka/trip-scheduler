import type {
  ActivityPayload,
  ActivitySection,
  Booking,
  BookingSectionContent,
  ImportPlan,
  ImportPlanDay,
  ImportPlanLlmStats,
  ImportPlanModules,
  ImportPlanTrip,
  ParsedTripData,
  TripSettings,
} from '../types'
import type { ImageCacheEntry } from './cache'
import type { UploadedDocumentLink } from './document-links'
import type { MetroActivityResolver } from './metro-resolver'
import type { ImportSectionContent } from './section-content'
import type { ImportTripSection, Transport } from './transport'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from '#platform'
import { dirname, join, resolve } from '#platform'
import { process } from '#platform'
import { DEFAULT_TRIP_SECTIONS } from '../config/constants'
import { getConfig } from '../config/loader'
import { isTripMediaRootDirName } from '../config/paths'
import { parseActivitiesFromMarkdown, stripFrontmatter } from '../parsers/activity'
import { parseObsidianTripFolder } from '../parsers/vault'
import { resolveAndUploadBookingPhotos } from './booking-media'
import {
  computeDayLlmHash,
  getCacheDir,
  loadGeocodeCache,
  loadImageUploadCache,
  loadLlmCache,
  saveGeocodeCache,
  saveImageUploadCache,
  saveLlmCache,
} from './cache'
import { pMap } from './concurrency'
import { resolveDayLocationContext } from './day-context'
import { findExistingDocument, getPrivateDocumentPaths, prepareDocumentFolders, resolveDocumentFolderId } from './document-import'
import { convertActivityDocumentLinks } from './document-links'
import { enrichActivityWithMediaAndLocation } from './enricher'
import { countGeocodeLocations, formatGeocodeStatsDetails, getGeocodeStats, resetGeocodeStats } from './geocode'
import { seedGeocodeCacheFromEmbedded } from './geocode-seed'
import { buildGpxIndex } from './gpx-indexer'
import { buildImageIndex } from './image-indexer'
import { batchUploadTripImages, resolveImageFromIndex, uploadSingleImage } from './image-uploader'
import { indexNoteImages, renderNoteImages } from './note-images'
import { generateActivitiesViaDirectLlm, mergeLlmActivitiesWithRawMarkdown } from './llm'
import { plural } from './plural'
import { mergeDocumentFolders, readDocumentFolders } from './section-content'
import { stableId } from './stable-id'
import { getErrorMessage, isRecord } from './value-guards'

export const IMPORT_PLAN_VERSION = 1

/**
 * Двухфазный импорт: `buildImportPlan` собирает всё путешествие без записи
 * в Trip Scheduler (LLM, геокодинг, секции, активности, медиа-ссылки),
 * `applyImportPlan` загружает готовый план на сервер без повторных LLM и
 * геокода. Один и тот же набор функций используют CLI-режимы
 * «полный импорт» (= prepare + apply), «только подготовить» и «загрузить план».
 *
 * @module
 */

export interface DayProgress {
  done: number
  title: string
  llm: ImportPlanLlmStats
}

export function resolveTripSettings(source: Partial<TripSettings>, overrides: Partial<TripSettings>): TripSettings {
  return {
    status: overrides.status ?? source.status ?? 'draft',
    visibility: overrides.visibility ?? source.visibility ?? 'private',
  }
}

export interface BuildImportPlanOptions extends Partial<TripSettings> {
  /** Уже распарсенное путешествие (CLI парсит его до подготовки). */
  tripData?: ParsedTripData
  startDate?: string
  modules?: Partial<ImportPlanModules>
  generateDay?: typeof generateActivitiesViaDirectLlm
  useLlm?: boolean
  cacheOnly?: boolean
  forceDays?: ReadonlySet<number>
  llmModel?: string
  geocode?: boolean
  uploadImages?: boolean
  cityAliases?: Record<string, string>
  cityIds?: string[]
  resolveMetro?: MetroActivityResolver
  onDay?: (progress: DayProgress) => void
  onLog?: (message: string) => void
}

interface BookingPhotosData {
  photos?: string[]
  imageUrls?: string[]
}

function normalizePhotoReference(raw: string): string {
  return raw.trim().replace(/^!*\[\[/, '').replace(/\]\]$/, '').split('|')[0].trim()
}

/**
 * Резолвит имена фото бронирований в локальные пути (или оставляет URL).
 * Загрузка происходит на этапе применения плана, поэтому здесь нет сети.
 */
function resolveBookingPhotosForPlan(
  content: BookingSectionContent,
  imageIndex: Map<string, string>,
): BookingSectionContent {
  const bookings = JSON.parse(JSON.stringify(content.bookings)) as Booking[]
  for (const booking of bookings) {
    const data = booking.data as BookingPhotosData & Record<string, unknown>
    const rawPhotos = data?.photos || data?.imageUrls || []
    if (!Array.isArray(rawPhotos) || rawPhotos.length === 0)
      continue

    const resolved: string[] = []
    for (const rawPhoto of rawPhotos) {
      if (typeof rawPhoto !== 'string')
        continue
      const photo = normalizePhotoReference(rawPhoto)
      if (!photo)
        continue
      let value: string
      if (/^https?:\/\//i.test(photo)) {
        value = photo
      }
      else {
        // Локальный файл резолвится в абсолютный путь и загружается на этапе применения
        value = resolveImageFromIndex(photo, imageIndex) ?? photo
      }
      if (!resolved.includes(value))
        resolved.push(value)
    }

    if (resolved.length > 0) {
      data.photos = resolved
      data.imageUrls = resolved
    }
  }
  return { ...content, bookings }
}

function countDayGalleryImages(day: ImportPlanDay): number {
  let count = 0
  for (const act of day.activities) {
    for (const section of act.sections ?? []) {
      if (section.type === 'gallery')
        count += (section.imageUrls?.length ?? 0) + (section.localImagePaths?.length ?? 0)
    }
  }
  return count
}

function countDayLocations(day: ImportPlanDay): number {
  let count = 0
  for (const act of day.activities) {
    for (const section of act.sections ?? []) {
      if (section.type === 'geolocation')
        count += section.points?.length ?? 0
    }
  }
  return count
}

function countBookingPhotos(content: BookingSectionContent | undefined): number {
  if (!content?.bookings)
    return 0
  let count = 0
  for (const booking of content.bookings) {
    const data = booking.data as BookingPhotosData
    count += (data.photos || data.imageUrls || []).length
  }
  return count
}

/**
 * Собирает план импорта без единой записи в Trip Scheduler.
 * Сеть используется только для чтения/расчётов: LLM-разметка (direct LLM или кеш),
 * геокодинг, справочники метро/городов (через переданный resolveMetro).
 */
export async function buildImportPlan(targetDir: string, options: BuildImportPlanOptions = {}): Promise<ImportPlan> {
  const log = options.onLog ?? (() => { })
  const modules: ImportPlanModules = {
    tripMeta: options.modules?.tripMeta ?? true,
    days: options.modules?.days ?? true,
    activities: options.modules?.activities ?? true,
    checklists: options.modules?.checklists ?? true,
    notes: options.modules?.notes ?? true,
    sections: options.modules?.sections ?? true,
    documents: options.modules?.documents ?? true,
  }
  const useLlm = options.useLlm !== false
  const geocode = options.geocode !== false
  const uploadImages = options.uploadImages !== false

  const tripData = options.tripData ?? parseObsidianTripFolder(targetDir, options.startDate)
  const privateDocumentPaths = getPrivateDocumentPaths(tripData.documents, tripData.coverImagePath)
  const imageIndex = buildImageIndex(targetDir, privateDocumentPaths)
  const gpxIndex = buildGpxIndex(targetDir)

  const bookingsContent = tripData.bookingsContent
    ? resolveBookingPhotosForPlan(tripData.bookingsContent, imageIndex)
    : undefined
  const createdBookings = bookingsContent?.bookings ?? []

  const geoCache = loadGeocodeCache()
  seedGeocodeCacheFromEmbedded(tripData.days, geoCache, tripData.cities, options.cityAliases)
  const llmCache = loadLlmCache()
  const uploadCache = new Map<string, string>()
  const llmStats = { fromCache: 0, generated: 0, fallback: 0 }

  resetGeocodeStats()

  if (modules.activities && modules.days) {
    const cachedLocationCount = countGeocodeLocations(geoCache)
    if (cachedLocationCount > 0)
      log(`📍 Загружен кеш геокодирования: ${cachedLocationCount} локаций`)
    if (llmCache.size > 0)
      log(`🤖 Загружен кеш ИИ распознавания: ${llmCache.size} дней`)
    if (imageIndex.size > 0)
      log(`📸 Проиндексировано локальных медиа-файлов: ${Math.round(imageIndex.size / 4)}`)
  }

  const days: ImportPlanDay[] = []

  for (const day of tripData.days) {
    options.onDay?.({ done: days.length, title: `День ${day.dayNumber} · ${day.title}`, llm: llmStats })
    const activities: ActivityPayload[] = []

    if (modules.activities) {
      log(`\n  [День ${day.dayNumber}] ${day.title}:`)

      const rawActivities = parseActivitiesFromMarkdown(day.rawContent)
      let activitiesToCreate: ActivityPayload[] = rawActivities

      if (useLlm) {
        let llmActivities: ActivityPayload[] | null = null
        const dayHash = computeDayLlmHash(day.rawContent, options.llmModel || 'default')

        if (llmCache.has(dayHash) && (options.cacheOnly || !options.forceDays?.has(day.dayNumber))) {
          llmActivities = llmCache.get(dayHash)!.activities
          llmStats.fromCache++
          log(`    ⚡ Использован кеш ИИ (контент не менялся, получено ${llmActivities.length} блоков, 0 токенов)`)
        }
        else if (options.cacheOnly) {
          llmStats.fallback++
        }
        else {
          const directLlmKey = process.env.AI_HUBMIX_KEY || process.env.OPENAI_API_KEY
          if (options.generateDay || directLlmKey) {
            try {
              const modelName = options.llmModel || getConfig().defaultModel
              log(`    🤖 Запрос к LLM (${modelName})...`)
              const directGenerated = await (options.generateDay ?? generateActivitiesViaDirectLlm)(day.rawContent, options.llmModel)
              if (directGenerated && directGenerated.length > 0) {
                llmActivities = directGenerated
                log(`    ✔ LLM вернул ${directGenerated.length} блоков`)
              }
              else {
                throw new Error('LLM не вернул распознанных активностей')
              }
            }
            catch (directErr) {
              log(`    ⚠ Ошибка прямого LLM: ${getErrorMessage(directErr)}`)
            }
          }
          else {
            log('    ⚠ Ключ AI_HUBMIX_KEY / OPENAI_API_KEY не задан: LLM пропущен (серверный LLM требует уже созданного дня)')
          }

          if (llmActivities && llmActivities.length > 0) {
            llmCache.set(dayHash, {
              date: new Date().toISOString(),
              model: options.llmModel || 'default',
              activities: llmActivities,
            })
            llmStats.generated++
            saveLlmCache(llmCache)
          }
          else {
            llmStats.fallback++
          }
        }

        if (llmActivities && llmActivities.length > 0) {
          activitiesToCreate = rawActivities.length > 0
            ? mergeLlmActivitiesWithRawMarkdown(llmActivities, rawActivities)
            : llmActivities
        }
        else {
          log('    ⚙️  Использую встроенный парсер таймлайна...')
        }
      }
      else {
        llmStats.fallback++
      }

      const dayLocation = resolveDayLocationContext(day, tripData.cities, options.cityAliases)
      const { locationContext, dayContextText, routeCities, multiCity } = dayLocation
      const dayKnownCities = multiCity ? [...new Set([...tripData.cities, ...routeCities])] : tripData.cities

      for (let actIdx = 0; actIdx < activitiesToCreate.length; actIdx++) {
        const act = activitiesToCreate[actIdx]
        try {
          const enriched = await enrichActivityWithMediaAndLocation(
            act,
            imageIndex,
            null,
            null,
            geoCache,
            uploadCache,
            {
              uploadImages: false,
              collectLocalImages: uploadImages,
              geocode,
              locationContext,
              cities: dayKnownCities,
              cityAliases: options.cityAliases,
              multiCity,
              metroCityContext: dayContextText,
              resolveMetro: options.resolveMetro,
              bookings: createdBookings,
              dayDate: day.date,
              gpxIndex,
              onProgress: msg => log(`      [${actIdx + 1}/${activitiesToCreate.length}] ${msg}`),
            },
          )
          activities.push(enriched)
        }
        catch (error) {
          log(`      ⚠ Ошибка обогащения активности «${act.title}»: ${getErrorMessage(error)}`)
          activities.push(act)
        }
      }

      // Сохраняем кеш после каждого дня, чтобы прерванная подготовка не потеряла геокоды
      saveGeocodeCache(geoCache)
    }

    days.push({
      dayNumber: day.dayNumber,
      date: day.date,
      title: day.title,
      description: day.description,
      meta: day.meta,
      note: stripFrontmatter(day.rawContent),
      activities,
    })
  }

  options.onDay?.({ done: days.length, title: 'Маршрут обработан', llm: llmStats })
  saveGeocodeCache(geoCache)

  const noteFolders = tripData.sectionFolders.filter(folder => !isTripMediaRootDirName(folder.folderName))

  const trip: ImportPlanTrip = {
    title: tripData.title,
    shareSlug: tripData.shareSlug,
    description: tripData.description,
    descriptionShort: tripData.descriptionShort,
    cities: tripData.cities,
    tags: tripData.tags,
    startDate: tripData.startDate,
    endDate: tripData.endDate,
    cover: tripData.cover,
    coverImagePath: tripData.coverImagePath,
    coverUrl: tripData.cover && /^https?:\/\//i.test(tripData.cover) ? tripData.cover : undefined,
    cityIds: options.cityIds,
    ...resolveTripSettings(tripData, options),
  }

  return {
    version: IMPORT_PLAN_VERSION,
    createdAt: new Date().toISOString(),
    sourceDir: targetDir,
    trip,
    modules,
    options: {
      useLlm,
      llmModel: options.llmModel,
      geocode,
      uploadImages,
    },
    sections: {
      bookings: bookingsContent && bookingsContent.bookings.length > 0 ? bookingsContent : undefined,
      checklist: tripData.checklistContent?.items?.length ? tripData.checklistContent : undefined,
      finances: tripData.financesContent?.transactions?.length ? tripData.financesContent : undefined,
      documentFolders: tripData.documentsContent?.folders || [],
    },
    days,
    notes: {
      folders: noteFolders.map(folder => ({
        folderName: folder.folderName,
        files: folder.files.map(file => ({ title: file.title, content: file.content })),
      })),
      rootNotes: tripData.rootNotes.map(note => ({ title: note.title, content: note.content })),
    },
    documents: tripData.documents || [],
    stats: {
      activities: days.reduce((acc, day) => acc + day.activities.length, 0),
      locations: days.reduce((acc, day) => acc + countDayLocations(day), 0),
      galleryImages: days.reduce((acc, day) => acc + countDayGalleryImages(day), 0),
      bookingPhotos: countBookingPhotos(bookingsContent),
      llm: llmStats,
      geocode: geocode ? getGeocodeStats() : undefined,
    },
  }
}

export interface ApplyActivityEvent {
  day: ImportPlanDay
  activity: ActivityPayload
  sections: ActivitySection[]
  action: 'created' | 'updated' | 'failed'
  error?: string
}

export type ImportStep = 'trip' | 'images' | 'sections' | 'days' | 'notes' | 'documents' | 'activities' | 'rollback'

export interface ApplyImportPlanOptions {
  signal?: AbortSignal
  resume?: boolean
  keepPartial?: () => boolean
  onCreated?: (id: string) => void
  onRolledBack?: (id: string) => void
  onStep?: (stage: ImportStep, done?: number, detail?: string) => void
  transport: Transport
  targetTripId?: string
  overwriteDays?: boolean
  startedAt?: string
  onLog?: (message: string) => void
  onProgress?: (stage: string, detail?: string) => void
  onActivity?: (event: ApplyActivityEvent) => void
}

export interface ApplyImportPlanResult {
  tripId: string
  tripTitle: string
  tripCreated: boolean
  daysCreated: number
  activitiesCreated: number
  activitiesUpdated: number
  activitiesFailed: number
  notesCreated: number
  sectionsCreated: number
  documentsUploaded: number
  coverUploaded: boolean
  imagesUploaded: number
  imagesCached: number
  imagesInActivities: number
  locationsOnMap: number
  errors: string[]
}

function noteImagePaths(plan: ImportPlan): Map<string, string> {
  if (!plan.options.uploadImages)
    return new Map()
  const notes = [
    ...(plan.modules.notes ? [...plan.notes.rootNotes, ...plan.notes.folders.flatMap(folder => folder.files)] : []),
    ...(plan.modules.days ? plan.days.map(day => ({ content: day.note })) : []),
  ]
  if (!notes.length)
    return new Map()
  const excluded = getPrivateDocumentPaths(plan.documents, plan.trip.coverImagePath)
  return indexNoteImages(notes, buildImageIndex(plan.sourceDir, excluded))
}

/**
 * Все локальные файлы-картинки, которые план отправит на сервер:
 * обложка, фото бронирований и галереи активностей и заметок.
 */
export function collectPlanImagePaths(plan: ImportPlan, notePaths = noteImagePaths(plan)): string[] {
  const result = new Set(notePaths.values())
  if (plan.trip.coverImagePath && existsSync(plan.trip.coverImagePath))
    result.add(plan.trip.coverImagePath)

  for (const booking of plan.sections.bookings?.bookings ?? []) {
    const data = booking.data as BookingPhotosData
    for (const photo of data.photos || data.imageUrls || []) {
      if (typeof photo === 'string' && !/^https?:\/\//i.test(photo) && existsSync(photo))
        result.add(photo)
    }
  }

  for (const day of plan.days) {
    for (const act of day.activities) {
      for (const section of act.sections ?? []) {
        if (section.type !== 'gallery')
          continue
        for (const localPath of section.localImagePaths ?? []) {
          if (existsSync(localPath))
            result.add(localPath)
        }
      }
    }
  }

  return [...result]
}

interface MaterializeSectionsContext {
  tripDir: string
  tripId: string
  uploadImages: boolean
  uploader: { uploadImage: (tripId: string, filePath: string, placement?: 'route' | 'memories' | 'notes' | 'documents') => Promise<string> } | null
  uploadCache: Map<string, string>
  persistentImageCache: Map<string, ImageCacheEntry>
  uploadedDocumentLinks: UploadedDocumentLink[]
  notify: (message: string) => void
}

/**
 * Превращает секции из плана в payload для API: загружает локальные фото
 * галерей (localImagePaths -> imageUrls) и подставляет ссылки на документы.
 */
async function materializeActivitySections(act: ActivityPayload, ctx: MaterializeSectionsContext): Promise<ActivitySection[]> {
  const sections: ActivitySection[] = []

  for (const section of act.sections ?? []) {
    if (section.type === 'gallery') {
      const imageUrls = [...(section.imageUrls ?? [])]
      const localImagePaths = section.localImagePaths ?? []
      if (localImagePaths.length > 0 && ctx.uploadImages && ctx.uploader && ctx.tripId) {
        const uploaded = await pMap(localImagePaths, async (localPath) => {
          try {
            return await uploadSingleImage(ctx.tripId, localPath, ctx.uploader!, ctx.uploadCache, ctx.persistentImageCache, 'route')
          }
          catch (error) {
            ctx.notify(`⚠ Ошибка загрузки фото: ${getErrorMessage(error)}`)
            return ''
          }
        }, 4)
        for (const url of uploaded) {
          if (url && !imageUrls.includes(url))
            imageUrls.push(url)
        }
      }
      const { localImagePaths: _localImagePaths, ...rest } = section
      if (imageUrls.length > 0)
        sections.push({ ...rest, imageUrls })
      continue
    }
    sections.push(section)
  }

  const renumbered = sections.map((section, index) => ({
    ...section,
    id: stableId('activity-section', act.startTime, section.type, index),
  }))

  return convertActivityDocumentLinks({ ...act, sections: renumbered }, ctx.tripDir, ctx.uploadedDocumentLinks) ?? []
}

/**
 * Применяет подготовленный план: только записи в Trip Scheduler, без LLM,
 * без геокодинга и без чтения вольта (кроме самих файлов медиа/документов).
 */
export async function applyImportPlan(plan: ImportPlan, options: ApplyImportPlanOptions): Promise<ApplyImportPlanResult> {
  const transport = options.transport
  const log = options.onLog ?? (() => { })
  const emitActivity = options.onActivity ?? (() => { })
  const step = options.onStep
  step?.('trip')
  const progress = options.onProgress
  const modules = plan.modules
  const uploadImages = plan.options.uploadImages
  const errors: string[] = []
  const recordError = (label: string, error: unknown): void => {
    const message = error instanceof Error ? error.message : String(error)
    errors.push(`${label}: ${message}`)
  }

  const result: ApplyImportPlanResult = {
    tripId: '',
    tripTitle: plan.trip.title,
    tripCreated: false,
    daysCreated: 0,
    activitiesCreated: 0,
    activitiesUpdated: 0,
    activitiesFailed: 0,
    notesCreated: 0,
    sectionsCreated: 0,
    documentsUploaded: 0,
    coverUploaded: false,
    imagesUploaded: 0,
    imagesCached: 0,
    imagesInActivities: 0,
    locationsOnMap: 0,
    errors,
  }

  const targetTripId = options.targetTripId
  const overwriteDays = options.overwriteDays ?? false

  let trip: { id: string, title: string, imageUrl?: string | null } | null = null

  try {
    options.signal?.throwIfAborted()
    // 1. Новое путешествие или подключение к существующему
    if (targetTripId) {
      log('🔗 Подключение к существующему путешествию...')
      if (transport.getTripById) {
        const existing = await transport.getTripById(targetTripId)
        if (!existing || (options.resume && existing.id !== targetTripId))
          throw new Error(`Путешествие с ID ${targetTripId} не найдено`)
        trip = { id: existing.id, title: existing.title, imageUrl: existing.imageUrl }
      }
      else {
        trip = { id: targetTripId, title: plan.trip.title }
      }
      log(`  ✔ Найдено путешествие: ${trip.title} (ID: ${trip.id})`)
    }
    else {
      log('🚀 Создание путешествия в Trip Scheduler...')
      const created = await transport.createTrip({
        title: plan.trip.title,
        shareSlug: plan.trip.shareSlug,
        description: plan.trip.description,
        startDate: plan.trip.startDate,
        endDate: plan.trip.endDate,
      })
      trip = { id: created.id, title: created.title }
      result.tripCreated = true
      log(`  ✔ Путешествие создано: ${trip.title} (ID: ${trip.id})`)
    }
    result.tripId = trip.id
    if (result.tripCreated)
      options.onCreated?.(trip.id)
    options.signal?.throwIfAborted()

    // 2. Обложка и метаданные
    let coverImageUrl: string | undefined = plan.trip.coverUrl
    if (uploadImages && plan.trip.coverImagePath && transport.uploadImage && (!targetTripId || !trip.imageUrl || overwriteDays)) {
      try {
        coverImageUrl = await transport.uploadImage(trip.id, plan.trip.coverImagePath, 'route')
        result.coverUploaded = true
        log('  ✔ Обложка путешествия загружена')
      }
      catch (error) {
        recordError('Загрузка обложки', error)
        log(`  ⚠ Ошибка загрузки обложки: ${getErrorMessage(error)}`)
      }
    }

    if (modules.tripMeta) {
      try {
        await transport.updateTrip(trip.id, {
          title: plan.trip.title,
          shareSlug: plan.trip.shareSlug,
          description: plan.trip.description,
          descriptionShort: plan.trip.descriptionShort,
          imageUrl: coverImageUrl,
          cityIds: plan.trip.cityIds,
          tags: plan.trip.tags,
          status: plan.trip.status,
          visibility: plan.trip.visibility,
          startDate: plan.trip.startDate,
          endDate: plan.trip.endDate,
        })
        log(`  ✔ Метаданные путешествия обновлены (города: ${plan.trip.cities.join(', ') || '—'}, теги: ${plan.trip.tags.join(', ')})`)
      }
      catch (error) {
        recordError('Обновление метаданных', error)
        log(`  ⚠ Ошибка обновления метаданных: ${getErrorMessage(error)}`)
      }
    }

    const persistentImageCache = loadImageUploadCache()
    const uploadCache = new Map<string, string>()
    const uploader = transport.uploadImage
      ? { uploadImage: transport.uploadImage.bind(transport) }
      : null

    // 3. Медиа: батч-загрузка всех локальных фото плана
    const notePaths = noteImagePaths(plan)
    const planImagePaths = collectPlanImagePaths(plan, notePaths)
    if (uploadImages && uploader && planImagePaths.length > 0) {
      step?.('images', 0)
      log(`📸 Синхронизация медиа файлов (${planImagePaths.length} фото)...`)
      try {
        const stats = await batchUploadTripImages(
          trip.id,
          planImagePaths,
          uploader,
          uploadCache,
          persistentImageCache,
          {
            uploadImages,
            onImage: (done, _total, name) => step?.('images', done, name),
            onProgress: msg => log(`  ${msg}`),
          },
        )
        result.imagesUploaded = stats.uploaded
        result.imagesCached = stats.cached
        if (stats.uploaded > 0)
          log(`  ✔ Загружено новых фото: ${stats.uploaded}${stats.cached > 0 ? ` (из кеша: ${stats.cached})` : ''}`)
        else if (stats.cached > 0)
          log(`  ✔ Все фото (${stats.cached}) подхвачены из кеша без повторной загрузки`)
      }
      catch (error) {
        recordError('Загрузка медиа', error)
        log(`  ⚠ Ошибка загрузки медиа: ${getErrorMessage(error)}`)
      }
    }

    // 4. Фото бронирований
    const bookings = plan.sections.bookings?.bookings ?? []
    if (bookings.length > 0 && uploader) {
      try {
        const photoIndex = new Map<string, string>()
        for (const localPath of planImagePaths)
          photoIndex.set(localPath, localPath)
        await resolveAndUploadBookingPhotos(bookings, photoIndex, uploader, trip.id, uploadCache, {
          uploadImages,
          onLog: msg => log(`  ${msg}`),
          persistentCache: persistentImageCache,
        })
      }
      catch (error) {
        recordError('Загрузка фото бронирований', error)
        log(`  ⚠ Ошибка загрузки фото бронирований: ${getErrorMessage(error)}`)
      }
    }

    // 5. Разделы-вкладки
    if (modules.sections) {
      step?.('sections', 0)
      progress?.('sections', 'Наполнение разделов-вкладок')
      log('📑 Наполнение разделов-вкладок путешествия...')

      let existingSections: ImportTripSection[] = []
      try {
        const details = await transport.getTripDetails(trip.id)
        if (Array.isArray(details?.sections))
          existingSections = details.sections
      }
      catch (error) {
        recordError('Получение разделов путешествия', error)
        throw error
      }

      for (const sec of DEFAULT_TRIP_SECTIONS) {
        options.signal?.throwIfAborted()
        try {
          const existingSec = existingSections.find(s => s.type === sec.type)
          let sectionContent: ImportSectionContent | undefined

          if (sec.type === 'bookings') {
            sectionContent = plan.sections.bookings && plan.sections.bookings.bookings.length > 0 ? plan.sections.bookings : undefined
          }
          else if (sec.type === 'checklist' && modules.checklists) {
            sectionContent = plan.sections.checklist && (plan.sections.checklist.items?.length ?? 0) > 0 ? plan.sections.checklist : undefined
          }
          else if (sec.type === 'finances') {
            sectionContent = plan.sections.finances?.transactions?.length ? plan.sections.finances : undefined
          }
          else if (sec.type === 'documents') {
            const existingFolders = readDocumentFolders(existingSec?.content)
            const newFolders = plan.sections.documentFolders || []
            sectionContent = { ...(isRecord(existingSec?.content) ? existingSec.content : {}), folders: mergeDocumentFolders(existingFolders, newFolders).folders }
          }

          if (existingSec) {
            const updatePayload: { title: string, icon: string | null, content?: unknown } = {
              title: sec.title,
              icon: sec.icon,
            }
            if (sectionContent !== undefined)
              updatePayload.content = sectionContent
            await transport.updateTripSection(existingSec.id, updatePayload)
          }
          else {
            await transport.createTripSection({
              tripId: trip.id,
              type: sec.type,
              title: sec.title,
              icon: sec.icon,
              content: sectionContent,
            })
          }
          result.sectionsCreated++

          if (sec.type === 'bookings' && sectionContent?.bookings?.length) {
            const sectionBookings = sectionContent.bookings
            const countByType = (type: string) => sectionBookings.filter(b => b.type === type).length
            const hotels = countByType('hotel')
            const flights = countByType('flight')
            const trains = countByType('train')
            const cars = countByType('car')
            const attractions = countByType('attraction')
            const others = countByType('other')
            const totalPhotos = sectionBookings.reduce((sum, b) => sum + ((b.data as BookingPhotosData).photos?.length || 0), 0)
            log(`  ✔ Раздел «${sec.title}» наполнен:${hotels > 0 ? ` 🏨 ${hotels} отелей` : ''}${flights > 0 ? ` ✈️ ${flights} рейсов` : ''}${trains > 0 ? ` 🚆 ${trains} поездов` : ''}${cars > 0 ? ` 🚗 ${cars} авто/трансферов` : ''}${attractions > 0 ? ` 🎟️ ${attractions} билетов/пропусков` : ''}${others > 0 ? ` 🧭 ${others} прочих переездов` : ''}${totalPhotos > 0 ? ` 📸 ${totalPhotos} фото` : ''}`)
          }
          else if (sec.type === 'checklist' && sectionContent?.items?.length) {
            log(`  ✔ Раздел «${sec.title}» наполнен: 📝 ${sectionContent.groups?.length || 0} групп (${sectionContent.items.length} пунктов)`)
          }
          else if (sec.type === 'documents' && sectionContent?.folders?.length) {
            log(`  ✔ Раздел «${sec.title}» наполнен: 📁 ${sectionContent.folders.length} папок`)
          }
          else {
            log(`  ✔ Раздел сохранен: ${sec.title}`)
          }
        }
        catch (error) {
          recordError(`Раздел «${sec.title}»`, error)
          log(`  ⚠ Раздел «${sec.title}»: ${getErrorMessage(error)}`)
        }
      }
    }

    // 6. Дни маршрута (без активностей — они создаются после документов)
    const dayIdMap = new Map<number, string>()
    let existingDays: Array<{
      id: string
      date: string
      title: string
      activities?: Array<{ id: string, title?: string, startTime?: string, sections?: Array<{ id: string, type: string }> }>
    }> = []

    if (modules.days) {
      step?.('days', 0)
      progress?.('days', `Создание дней маршрута (${plan.days.length})`)
      log(`📅 Создание дней маршрута (${plan.days.length} дн.)...`)

      try {
        existingDays = (await transport.getDaysByTripId(trip.id)) ?? []
        if (existingDays.length > 0 && (overwriteDays || !targetTripId)) {
          log('  🧹 Очистка старых дней и активностей...')
          const allActivitiesToDelete: string[] = []
          for (const exDay of existingDays) {
            for (const act of exDay.activities ?? []) {
              options.signal?.throwIfAborted()
              if (act.id)
                allActivitiesToDelete.push(act.id)
            }
          }

          const batchSize = getConfig().batchSize || 8
          if (transport.deleteActivity && allActivitiesToDelete.length > 0) {
            for (let b = 0; b < allActivitiesToDelete.length; b += batchSize) {
              const chunk = allActivitiesToDelete.slice(b, b + batchSize)
              const settled = await Promise.allSettled(chunk.map(id => transport.deleteActivity!(id)))
              for (const item of settled) {
                if (item.status === 'rejected')
                  throw item.reason
              }
            }
          }

          for (let b = 0; b < existingDays.length; b += batchSize) {
            const chunk = existingDays.slice(b, b + batchSize)
            const settled = await Promise.allSettled(chunk.map(d => transport.deleteDay(d.id)))
            for (const item of settled) {
              if (item.status === 'rejected')
                throw item.reason
            }
          }

          existingDays = (await transport.getDaysByTripId(trip.id)) ?? []
          log('  🧹 Готово!')
        }
      }
      catch (error) {
        recordError('Получение или очистка дней', error)
        throw error
      }

      for (const day of plan.days) {
        options.signal?.throwIfAborted()
        try {
          const existingDay = existingDays.find(d => d.date === day.date || (options.resume && d.date?.slice(0, 10) === day.date))
          let createdDay: { id: string, title: string }

          if (existingDay) {
            if (!options.resume) await transport.updateDay(existingDay.id, {
              title: day.title,
              description: day.description,
              date: day.date,
            })
            createdDay = { id: existingDay.id, title: day.title }
          }
          else {
            createdDay = await transport.createDay({
              tripId: trip.id,
              title: day.title,
              description: day.description,
              date: day.date,
            })
          }

          dayIdMap.set(day.dayNumber, createdDay.id)
          result.daysCreated++
          step?.('days', result.daysCreated, day.title)
          log(`  ✔ [День ${day.dayNumber}] ${day.title} (${day.date})`)

          if (day.meta.length > 0 || day.note) {
            try {
              await transport.updateDay(createdDay.id, {
                ...(day.meta.length && { meta: day.meta }),
                ...(day.note && { note: renderNoteImages(day.note, notePaths, uploadCache) }),
              })
              log(`    🏷️  Добавлено ${day.meta.length} ${plural(day.meta.length, 'инфо-блок', 'инфо-блока', 'инфо-блоков')} day.meta`)
            }
            catch (metaErr) {
              recordError(`day.meta дня ${day.dayNumber}`, metaErr)
              log(`    ⚠ Ошибка сохранения day.meta: ${getErrorMessage(metaErr)}`)
            }
          }
        }
        catch (error) {
          recordError(`День ${day.dayNumber}`, error)
          log(`  ❌ Ошибка создания дня ${day.dayNumber}: ${getErrorMessage(error)}`)
        }
      }
    }

    // 7. Заметки
    if (modules.notes && (plan.notes.folders.length > 0 || plan.notes.rootNotes.length > 0)) {
      step?.('notes', 0)
      progress?.('notes', 'Импорт структуры заметок')
      log('📝 Импорт структуры заметок и статей...')

      let existingNotes: Array<{ id: string, parentId?: string | null, type: string, title: string }> = []
      if (transport.getNotesByTripId) {
        try {
          existingNotes = await transport.getNotesByTripId(trip.id)
        }
        catch (error) {
          recordError('Получение существующих заметок', error)
          throw error
        }
      }

      for (const folder of plan.notes.folders) {
        options.signal?.throwIfAborted()
        try {
          const existingFolder = existingNotes.find(note => note.type === 'folder' && !note.parentId && note.title === folder.folderName)
          const folderRecord = existingFolder ?? await transport.createNote({ tripId: trip.id, type: 'folder', title: folder.folderName })
          log(`  📁 Папка: ${folder.folderName}`)

          for (const file of folder.files) {
            options.signal?.throwIfAborted()
            try {
              const existingNote = existingNotes.find(note => note.type === 'markdown' && note.parentId === folderRecord.id && note.title === file.title)
              const noteRecord = existingNote ?? await transport.createNote({ tripId: trip.id, parentId: folderRecord.id, type: 'markdown', title: file.title })
              await transport.updateNote(noteRecord.id, { title: file.title, content: renderNoteImages(file.content, notePaths, uploadCache) })
              result.notesCreated++
              step?.('notes', result.notesCreated, file.title)
              log(`    📄 ${file.title}`)
            }
            catch (fileErr) {
              recordError(`Файл ${file.title}`, fileErr)
              log(`    ⚠ Файл ${file.title}: ${getErrorMessage(fileErr)}`)
            }
          }
        }
        catch (folderErr) {
          recordError(`Папка ${folder.folderName}`, folderErr)
          log(`  ⚠ Папка ${folder.folderName}: ${getErrorMessage(folderErr)}`)
        }
      }

      for (const rootNote of plan.notes.rootNotes) {
        options.signal?.throwIfAborted()
        try {
          const existingNote = existingNotes.find(note => note.type === 'markdown' && !note.parentId && note.title === rootNote.title)
          const noteRecord = existingNote ?? await transport.createNote({ tripId: trip.id, type: 'markdown', title: rootNote.title })
          await transport.updateNote(noteRecord.id, { title: rootNote.title, content: renderNoteImages(rootNote.content, notePaths, uploadCache) })
          result.notesCreated++
          step?.('notes', result.notesCreated, rootNote.title)
          log(`  📄 Корневая заметка: ${rootNote.title}`)
        }
        catch (error) {
          recordError(`Заметка ${rootNote.title}`, error)
          log(`  ⚠ Заметка ${rootNote.title}: ${getErrorMessage(error)}`)
        }
      }
    }

    // 8. Личные документы
    const uploadedDocumentLinks: UploadedDocumentLink[] = []
    if (modules.documents && plan.documents.length > 0 && transport.uploadImage) {
      step?.('documents', 0)
      progress?.('documents', `Загрузка документов (${plan.documents.length} шт.)`)
      log(`📁 Загрузка документов (${plan.documents.length} шт.)...`)

      try {
        const folderMap = await prepareDocumentFolders(transport, trip.id, plan.sections.documentFolders || [])
        const existingDocs = transport.listDocuments ? await transport.listDocuments(trip.id) : []

        for (const doc of plan.documents) {
          options.signal?.throwIfAborted()
          step?.('documents', result.documentsUploaded, doc.fileName)
          try {
            const folderId = resolveDocumentFolderId(doc, folderMap)
            const alreadyUploaded = findExistingDocument(doc, folderId, plan.documents, existingDocs)
            const accessLabel = doc.access === 'private' ? 'личный/private' : 'публичный/public'

            if (alreadyUploaded) {
              const currentFolderId = alreadyUploaded.metadata?.folderId ?? null
              const currentCategory = alreadyUploaded.metadata?.category ?? null
              const currentAccess = alreadyUploaded.metadata?.access ?? null
              const currentTitle = alreadyUploaded.metadata?.title ?? null
              const needsUpdate = (
                currentFolderId !== folderId
                || (doc.access && currentAccess !== doc.access)
                || (doc.category && currentCategory !== doc.category)
                || (doc.title && currentTitle !== doc.title)
              )

              if (needsUpdate) {
                if (!transport.updateDocumentMeta)
                  throw new Error('Транспорт не поддерживает обновление метаданных документа')
                await transport.updateDocumentMeta(alreadyUploaded.id, {
                  folderId,
                  access: doc.access,
                  title: doc.title,
                  category: doc.category,
                })
                result.documentsUploaded++
                log(`  ✔ Обновлены метаданные документа: ${doc.fileName} (Папка: ${doc.folderPath.join(' / ') || 'Корень'}, Категория: ${doc.category}, Доступ: ${accessLabel})`)
              }
              else if (!overwriteDays) {
                log(`  ✔ Документ уже загружен: ${doc.fileName}`)
                result.documentsUploaded++
              }
              uploadedDocumentLinks.push({ filePath: doc.filePath, url: alreadyUploaded.url })
              continue
            }

            const uploadedUrl = await transport.uploadImage(trip.id, doc.filePath, 'documents', {
              access: doc.access,
              folderId,
              title: doc.title,
              category: doc.category,
            })
            if (!uploadedUrl)
              throw new Error('Сервер не вернул ссылку на загруженный документ')
            uploadedDocumentLinks.push({ filePath: doc.filePath, url: uploadedUrl })
            result.documentsUploaded++
            log(`  ✔ Загружен документ: ${doc.fileName} (Папка: ${doc.folderPath.join(' / ') || 'Корень'}, Категория: ${doc.category}, Доступ: ${accessLabel})`)
          }
          catch (docErr) {
            recordError(`Загрузка документа «${doc.fileName}»`, docErr)
            log(`  ⚠ Документ «${doc.fileName}»: ${getErrorMessage(docErr)}`)
          }
        }
      }
      catch (error) {
        recordError('Подготовка папок и документов', error)
        log(`  ⚠ Документы: ${getErrorMessage(error)}`)
      }
    }

    // 9. Активности из плана (без LLM и геокодинга)
    if (modules.activities && modules.days) {
      step?.('activities', 0)
      progress?.('activities', 'Добавление блоков активностей')
      log('🧩 Добавление блоков активностей из плана...')

      for (const day of plan.days) {
        options.signal?.throwIfAborted()
        const dayId = dayIdMap.get(day.dayNumber)
        if (!dayId)
          continue

        log(`\n  [День ${day.dayNumber}] ${day.title}:`)
        const existingDayRecord = existingDays.find(d => d.id === dayId)
        const existingActs = existingDayRecord?.activities || []
        const retainedExistingActivityIds = new Set<string>()

        for (const act of day.activities) {
          options.signal?.throwIfAborted()
          try {
            const sections = await materializeActivitySections(act, {
              tripDir: plan.sourceDir,
              tripId: trip.id,
              uploadImages,
              uploader,
              uploadCache,
              persistentImageCache,
              uploadedDocumentLinks,
              notify: msg => log(`      ${msg}`),
            })

            const expectedSectionIds = new Set(sections.map(section => section.id))
            const existingActivity = !overwriteDays
              ? existingActs.find(existing => !retainedExistingActivityIds.has(existing.id) && existing.sections?.some(section => expectedSectionIds.has(section.id)))
              ?? existingActs.find(existing => !retainedExistingActivityIds.has(existing.id) && existing.startTime === act.startTime && existing.title === act.title)
              : undefined

            const activityPayload = {
              dayId,
              title: act.title,
              startTime: act.startTime,
              endTime: act.endTime,
              tag: act.tag,
              sections,
            }

            if (existingActivity && transport.updateActivity) {
              if (!options.resume) await transport.updateActivity({ id: existingActivity.id, ...activityPayload })
              retainedExistingActivityIds.add(existingActivity.id)
              result.activitiesUpdated++
              emitActivity({ day, activity: act, sections, action: 'updated' })
            }
            else {
              await transport.createActivity(activityPayload)
              result.activitiesCreated++
              emitActivity({ day, activity: act, sections, action: 'created' })
            }

            for (const section of sections) {
              if (section.type === 'gallery')
                result.imagesInActivities += section.imageUrls?.length ?? 0
              else if (section.type === 'geolocation')
                result.locationsOnMap += section.points?.length ?? 0
            }
          }
          catch (actErr) {
            result.activitiesFailed++
            recordError(`Активность «${act.title}»`, actErr)
            emitActivity({ day, activity: act, sections: [], action: 'failed', error: getErrorMessage(actErr) })
          }
        }

        if (!options.resume && !overwriteDays && transport.deleteActivity) {
          for (const existing of existingActs) {
            const isImporterOwned = existing.sections?.some(
              (section, index) => section.id === stableId('activity-section', existing.startTime, section.type, index),
            )
            if (isImporterOwned && !retainedExistingActivityIds.has(existing.id)) {
              try {
                await transport.deleteActivity(existing.id)
                log(`    🗑 Удалена отсутствующая в vault активность: ${existing.title}`)
              }
              catch (error) {
                recordError(`Удаление устаревшей активности «${existing.title}»`, error)
              }
            }
          }
        }
      }
    }

    options.signal?.throwIfAborted()
    saveImageUploadCache(persistentImageCache)
    log(`Импорт «${plan.trip.title}» завершен: дней ${result.daysCreated}, активностей ${result.activitiesCreated}, заметок ${result.notesCreated}, документов ${result.documentsUploaded}`)
  }
  catch (error) {
    recordError('Применение плана', error)
  }

  if (errors.length > 0 && !options.keepPartial?.() && result.tripCreated && transport.deleteTrip && result.tripId) {
    try {
      step?.('rollback')
      await transport.deleteTrip(result.tripId)
      options.onRolledBack?.(result.tripId)
      log('  Созданное частично путешествие удалено.')
    }
    catch (cleanupError) {
      recordError('Удаление незавершенного путешествия', cleanupError)
    }
  }

  return result
}

export function getPlansDir(): string {
  return join(getCacheDir(), 'plans')
}

export function slugifyPlanName(value: string): string {
  const slug = value.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return slug || 'trip'
}

export function getDefaultPlanPath(trip: { shareSlug?: string, title: string }): string {
  const base = trip.shareSlug ? slugifyPlanName(trip.shareSlug) : slugifyPlanName(trip.title)
  return join(getPlansDir(), `${base}.plan.json`)
}

export function saveImportPlan(filePath: string, plan: ImportPlan): string {
  const target = resolve(filePath)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, JSON.stringify(plan, null, 2), 'utf-8')
  return target
}

export function loadImportPlan(filePath: string): ImportPlan {
  const target = resolve(filePath)
  if (!existsSync(target))
    throw new Error(`Файл подготовленного плана не найден: ${target}`)
  const parsed: unknown = JSON.parse(readFileSync(target, 'utf-8'))
  if (!isRecord(parsed) || parsed.version !== IMPORT_PLAN_VERSION || !isRecord(parsed.trip) || !Array.isArray(parsed.days))
    throw new Error(`Некорректный файл подготовленного плана: ${target}`)
  return parsed as unknown as ImportPlan
}

export interface ImportPlanFileInfo {
  path: string
  title: string
  createdAt: string
  days: number
  activities: number
}

export function listImportPlans(): ImportPlanFileInfo[] {
  const dir = getPlansDir()
  if (!existsSync(dir))
    return []
  const plans: ImportPlanFileInfo[] = []
  try {
    for (const entry of readdirSync(dir)) {
      if (!entry.endsWith('.plan.json'))
        continue
      const path = join(dir, entry)
      try {
        const plan = loadImportPlan(path)
        plans.push({
          path,
          title: plan.trip.title,
          createdAt: plan.createdAt,
          days: plan.days.length,
          activities: plan.stats?.activities ?? plan.days.reduce((acc, day) => acc + day.activities.length, 0),
        })
      }
      catch {
        // битый файл плана пропускаем
      }
    }
  }
  catch {
    return []
  }
  return plans.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function formatPlanStatsLines(plan: ImportPlan): string[] {
  const lines: string[] = []
  lines.push(`  • Название:        ${plan.trip.title}`)
  if (plan.trip.shareSlug)
    lines.push(`  • Ссылка:          ${plan.trip.shareSlug}`)
  lines.push(`  • Даты и срок:     ${plan.trip.startDate} ➔ ${plan.trip.endDate} (${plan.days.length} дн.)`)
  lines.push(`  • Города:          ${plan.trip.cities.join(', ') || '—'}`)
  lines.push(`  • Теги:            ${plan.trip.tags.join(', ') || '—'}`)
  lines.push(`  • Активности:      ${plan.stats.activities} (${plan.days.length} дн.) • локаций: ${plan.stats.locations} • фото в галереях: ${plan.stats.galleryImages} • фото броней: ${plan.stats.bookingPhotos}`)
  lines.push(`  • Бронирования:    ${plan.sections.bookings?.bookings?.length ?? 0} • документы: ${plan.documents.length} • заметок: ${plan.notes.folders.reduce((acc, folder) => acc + folder.files.length, 0) + plan.notes.rootNotes.length}`)
  lines.push(`  • LLM:             ${plan.stats.llm.fromCache} из кеша, ${plan.stats.llm.generated} через LLM, ${plan.stats.llm.fallback} встроенным парсером`)
  if (plan.options.geocode && plan.stats.geocode)
    lines.push(`  • Геокодинг:       ${formatGeocodeStatsDetails(plan.stats.geocode)}`)
  return lines
}

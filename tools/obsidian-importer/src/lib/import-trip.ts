import type { FinancesSectionContent } from '../types'
import type { UploadedDocumentLink } from './document-links'
import type { GeoCache } from './geocode'
import type { ImportSectionContent } from './section-content'
import type { ImportGeoPlace, ImportGeoResolution, ImportTripSection, Transport } from './transport'
import process from 'node:process'
import { indexNoteImages, renderNoteImages } from '@injurka/obsidian-importer-core/lib/note-images'
import { DEFAULT_TRIP_SECTIONS } from '../config/constants'
import { isTripMediaRootDirName } from '../config/paths'
import { parseActivitiesFromMarkdown, stripFrontmatter } from '../parsers/activity'
import { parseObsidianTripFolder } from '../parsers/vault'
import { resolveAndUploadBookingPhotos } from './booking-media'
import {
  computeDayLlmHash,
  loadGeocodeCache,
  loadImageUploadCache,
  loadLlmCache,
  saveGeocodeCache,
  saveImageUploadCache,
  saveLlmCache,
} from './cache'
import { resolveDayLocationContext } from './day-context'
import { findExistingDocument, getPrivateDocumentPaths, prepareDocumentFolders, resolveDocumentFolderId } from './document-import'
import { convertActivityDocumentLinks } from './document-links'
import { enrichActivityWithMediaAndLocation } from './enricher'
import { countGeocodeLocations, formatGeocodeStatsDetails, getGeocodeStats, resetGeocodeStats } from './geocode'
import { seedGeocodeCacheFromEmbedded } from './geocode-seed'
import { buildGpxIndex } from './gpx-indexer'
import { buildImageIndex } from './image-indexer'
import { batchUploadTripImages, collectTripImagePaths } from './image-uploader'
import { generateActivitiesViaDirectLlm, mergeLlmActivitiesWithRawMarkdown } from './llm'
import { createMetroActivityResolver } from './metro-resolver'
import { writeImportReport } from './report'
import { mergeDocumentFolders, readDocumentFolders } from './section-content'
import { getErrorMessage, isRecord } from './value-guards'

/**
 * Programmatic-ядро импорта: приводит папку Obsidian-вольта к данным Trip Scheduler
 * и прогоняет её через Transport (REST-клиент CLI или InProcessTransport сервера).
 * Вынесено из cli/importer.ts, чтобы один и тот же пайплайн можно было выполнять
 * без CLI (headless-импорт сгенерированных путешествий).
 *
 * @module
 */

export interface ImportCoreOptions {
  startDate?: string
  useLlm?: boolean
  llmModel?: string
  status?: 'planned' | 'draft' | 'completed'
  visibility?: 'private' | 'public'
  uploadImages?: boolean
  geocode?: boolean
  importTripMeta?: boolean
  importDays?: boolean
  importActivities?: boolean
  importChecklists?: boolean
  importNotes?: boolean
  importSections?: boolean
  importDocuments?: boolean
  cityMappings?: Record<string, string>
  cityAliases?: Record<string, string>
  reportPath?: string
  resolveCity?: (label: string, candidates: ImportGeoPlace[], status: ImportGeoResolution['status']) => Promise<string | undefined>
  onLog?: (message: string) => void
  onProgress?: (stage: string, detail?: string) => void
}

export class GeoCityNeedsInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GeoCityNeedsInputError'
  }
}

export async function resolveCityIds(
  labels: string[],
  transport: Pick<Transport, 'resolveCity' | 'getGeoPlacesByIds' | 'searchGeoPlaces'>,
  options: Pick<ImportCoreOptions, 'cityMappings' | 'resolveCity' | 'onLog'> = {},
): Promise<string[]> {
  if (labels.length === 0)
    return []

  if (!transport.resolveCity || !transport.getGeoPlacesByIds) {
    throw new Error('Транспорт не поддерживает разрешение городов. Обновите importer и сервер до версии с geo-каталогом.')
  }

  const labelsSet = new Set(labels)
  const staleMappings = Object.keys(options.cityMappings ?? {}).filter(label => !labelsSet.has(label))
  if (staleMappings.length > 0) {
    throw new Error(`Mapping-файл содержит подписи, которых нет в текущей поездке: ${staleMappings.join(', ')}.`)
  }

  const selected: ImportGeoPlace[] = []
  const selectedIds = new Set<string>()
  for (const rawLabel of labels) {
    const label = rawLabel.trim()
    if (!label)
      continue

    const mappedId = options.cityMappings?.[rawLabel]
    let place: ImportGeoPlace | undefined
    if (mappedId) {
      place = (await transport.getGeoPlacesByIds([mappedId]))[0]
      if (!place || place.retired) {
        throw new Error(`Mapping для «${rawLabel}» указывает на отсутствующий или retired ID: ${mappedId}`)
      }
      options.onLog?.(`Город «${rawLabel}» сопоставлен по mapping-файлу с «${place.name} · ${place.countryName}».`)
    }
    else {
      const resolution = await transport.resolveCity(label)
      if (resolution.status === 'resolved' && resolution.place) {
        place = resolution.place
      }
      else {
        let candidates = (resolution.candidates ?? []).map(candidate => candidate.place)
        if (candidates.length === 0 && transport.searchGeoPlaces)
          candidates = await transport.searchGeoPlaces(label)
        const chosenId = await options.resolveCity?.(rawLabel, candidates, resolution.status)
        if (!chosenId) {
          const candidateSummary = candidates.slice(0, 8).map(candidate => `${candidate.name} · ${candidate.countryName} [${candidate.id}]`).join('; ')
          throw new GeoCityNeedsInputError(`Город «${rawLabel}»: ${resolution.status} (${resolution.reason}). ${candidateSummary ? `Кандидаты: ${candidateSummary}.` : 'Нет подходящих результатов.'} Уточните выбор или добавьте точный ID в mapping-файл.`)
        }

        place = (await transport.getGeoPlacesByIds([chosenId]))[0]
        if (!place || place.retired || !candidates.some(candidate => candidate.id === chosenId)) {
          throw new Error(`Выбор для «${rawLabel}» не соответствует доступному кандидату каталога.`)
        }
      }
    }

    if (!place)
      throw new Error(`Не удалось разрешить город «${rawLabel}».`)
    if (selectedIds.has(place.id))
      throw new Error(`Несколько подписей поездки разрешились в одно место «${place.name} · ${place.countryName}». Удалите дубликат или уточните mapping.`)

    selectedIds.add(place.id)
    selected.push(place)
  }

  return selected.map(place => place.id)
}

export interface ImportCoreResult {
  tripId: string
  title: string
  daysCreated: number
  activitiesCreated: number
  notesCreated: number
  sectionsCreated: number
  documentsUploaded: number
}

function safeCall(fn: () => Promise<unknown>, log?: (message: string) => void, label = ''): Promise<void> {
  return fn().then(() => undefined).catch((err) => {
    log?.(`⚠ ${label}: ${getErrorMessage(err) || err}`)
    throw err
  })
}

export async function importTripFolderCore(
  targetDir: string,
  transport: Transport,
  options: ImportCoreOptions = {},
): Promise<ImportCoreResult> {
  const log = options.onLog
  const resolveMetro = createMetroActivityResolver(transport, log)
  const progress = options.onProgress
  const useLlm = options.useLlm !== false
  const uploadImages = options.uploadImages !== false
  const geocode = options.geocode !== false

  progress?.('parsing', 'Чтение и парсинг структуры Obsidian')
  const tripData = parseObsidianTripFolder(targetDir, options.startDate)
  const privateDocumentPaths = getPrivateDocumentPaths(tripData.documents, tripData.coverImagePath)

  log?.(`Найдено: ${tripData.title}, дней: ${tripData.days.length}, городов: ${tripData.cities.join(', ') || '—'}`)

  const importTripMeta = options.importTripMeta !== false
  const importDays = options.importDays !== false
  const importActivities = options.importActivities !== false
  const importChecklists = options.importChecklists !== false
  const importNotes = options.importNotes !== false
  const importSections = options.importSections !== false
  const importDocuments = options.importDocuments !== false
  const cityIds = importTripMeta
    ? await resolveCityIds(tripData.cities, transport, options)
    : undefined

  // 1. Create trip
  progress?.('trip', 'Создание путешествия')
  const createdTrip = await transport.createTrip({
    title: tripData.title,
    shareSlug: tripData.shareSlug,
    description: tripData.description,
    startDate: tripData.startDate,
    endDate: tripData.endDate,
  })

  let pendingGeocodeCache: GeoCache | undefined
  const startedAt = new Date().toISOString()
  let llmFromCache = 0
  let llmGenerated = 0
  let llmFallback = 0
  let imagesInActivities = 0

  try {
    let coverImageUrl = tripData.cover && /^https?:\/\//i.test(tripData.cover) ? tripData.cover : undefined
    if (uploadImages && tripData.coverImagePath && transport.uploadImage) {
      try {
        coverImageUrl = await transport.uploadImage(createdTrip.id, tripData.coverImagePath, 'route')
      }
      catch (err) {
        log?.(`⚠ Загрузка обложки: ${getErrorMessage(err) || err}`)
        throw err
      }
    }

    // Update trip metadata & cities
    if (importTripMeta) {
      await safeCall(async () => {
        await transport.updateTrip(createdTrip.id, {
          title: tripData.title,
          shareSlug: tripData.shareSlug,
          description: tripData.description,
          descriptionShort: tripData.descriptionShort,
          imageUrl: coverImageUrl,
          cityIds,
          tags: tripData.tags,
          status: options.status,
          visibility: options.visibility,
          startDate: tripData.startDate,
          endDate: tripData.endDate,
          budget: tripData.budget ?? tripData.financesContent?.settings?.totalBudget ?? null,
          currency: tripData.currency ?? tripData.financesContent?.settings?.mainCurrency ?? 'RUB',
        })
      }, log, 'Обновление метаданных')
    }

    const persistentImageCache = loadImageUploadCache()
    const uploadCache = new Map<string, string>()
    const imageIndex = uploadImages ? buildImageIndex(targetDir, privateDocumentPaths) : new Map<string, string>()
    const gpxIndex = buildGpxIndex(targetDir)

    const noteFolders = tripData.sectionFolders.filter(folder => !isTripMediaRootDirName(folder.folderName))
    const notePaths = indexNoteImages([
      ...(importNotes ? [...tripData.rootNotes, ...noteFolders.flatMap(folder => folder.files)] : []),
      ...(importDays ? tripData.days.map(day => ({ content: day.rawContent })) : []),
    ], imageIndex)

    // Pre-upload trip images concurrently with caching
    if (uploadImages && transport.uploadImage) {
      const uploader = { uploadImage: transport.uploadImage.bind(transport) }
      const tripImagePaths = [...new Set([...collectTripImagePaths(tripData, imageIndex), ...notePaths.values()])]
      await batchUploadTripImages(
        createdTrip.id,
        tripImagePaths,
        uploader,
        uploadCache,
        persistentImageCache,
        {
          uploadImages,
          onProgress: msg => log?.(msg),
        },
      )
    }

    if (tripData.bookingsContent?.bookings && tripData.bookingsContent.bookings.length > 0) {
      const uploader = transport.uploadImage ? { uploadImage: transport.uploadImage.bind(transport) } : null
      await resolveAndUploadBookingPhotos(
        tripData.bookingsContent.bookings,
        imageIndex,
        uploader,
        createdTrip.id,
        uploadCache,
        {
          uploadImages,
          onLog: msg => log?.(msg),
          persistentCache: persistentImageCache,
        },
      )
    }

    const createdBookings = tripData.bookingsContent?.bookings || []

    // 2. Sections
    let sectionsCreated = 0
    if (importSections) {
      progress?.('sections', 'Наполнение разделов-вкладок')
      let existingSections: ImportTripSection[] = []
      try {
        const details = await transport.getTripDetails(createdTrip.id)
        if (Array.isArray(details?.sections))
          existingSections = details.sections
      }
      catch (error) {
        log?.(`⚠ Получение разделов: ${error instanceof Error ? error.message : error}`)
        throw error
      }

      for (const sec of DEFAULT_TRIP_SECTIONS) {
        try {
          const existingSec = existingSections.find(s => s.type === sec.type)
          let sectionContent: ImportSectionContent | undefined

          if (sec.type === 'bookings') {
            sectionContent = tripData.bookingsContent && tripData.bookingsContent.bookings.length > 0 ? tripData.bookingsContent : undefined
          }
          else if (sec.type === 'checklist' && importChecklists) {
            sectionContent = tripData.checklistContent && tripData.checklistContent.items && tripData.checklistContent.items.length > 0 ? tripData.checklistContent : undefined
          }
          else if (sec.type === 'finances') {
            sectionContent = tripData.financesContent?.transactions?.length
              ? mergeFinancesContent((existingSec)?.content, tripData.financesContent)
              : undefined
          }
          else if (sec.type === 'documents') {
            const existingFolders = readDocumentFolders(existingSec?.content)
            const newFolders = tripData.documentsContent?.folders || []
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
              tripId: createdTrip.id,
              type: sec.type,
              title: sec.title,
              icon: sec.icon,
              content: sectionContent,
            })
          }
          sectionsCreated++
        }
        catch (err) {
          log?.(`⚠ Раздел «${sec.title}»: ${getErrorMessage(err)}`)
          throw err
        }
      }
    }

    // 3. Days
    const dayIdMap = new Map<number, string>()
    let activitiesCreated = 0
    let notesCreated = 0

    if (importDays) {
      progress?.('days', `Создание дней маршрута (${tripData.days.length})`)

      // Clean up initial placeholder days created automatically upon trip creation
      let existingDays: Array<{ id: string, date: string, title: string }> = []
      try {
        existingDays = await transport.getDaysByTripId(createdTrip.id)
        for (const exDay of existingDays) {
          await safeCall(() => transport.deleteDay(exDay.id), log, `Удаление плейсхолдера дня ${exDay.id}`)
        }
        if (existingDays.length > 0)
          existingDays = await transport.getDaysByTripId(createdTrip.id)
      }
      catch (error) {
        log?.(`⚠ Получение дней: ${error instanceof Error ? error.message : error}`)
        throw error
      }

      for (let i = 0; i < tripData.days.length; i++) {
        const day = tripData.days[i]
        try {
          let createdDay: { id: string, title: string }

          if (existingDays && existingDays.length > i && existingDays[i]?.id) {
            // Reuse remaining placeholder day if it couldn't be deleted
            const targetId = existingDays[i].id
            await transport.updateDay(targetId, {
              title: day.title,
              description: day.description,
              date: day.date,
            })
            createdDay = { id: targetId, title: day.title }
          }
          else {
            createdDay = await transport.createDay({
              tripId: createdTrip.id,
              title: day.title,
              description: day.description,
              date: day.date,
            })
          }

          dayIdMap.set(day.dayNumber, createdDay.id)

          const note = stripFrontmatter(day.rawContent)
          if (day.meta?.length || note) {
            await safeCall(() => transport.updateDay(createdDay.id, {
              ...(day.meta?.length && { meta: day.meta }),
              ...(note && { note: renderNoteImages(note, notePaths, uploadCache) }),
            }), log, `day.meta дня ${day.dayNumber}`)
          }
        }
        catch (err) {
          log?.(`⚠ День ${day.dayNumber}: ${getErrorMessage(err)}`)
          throw err
        }
      }
    }

    // 4. Notes
    if (importNotes && (noteFolders.length > 0 || tripData.rootNotes.length > 0)) {
      progress?.('notes', 'Импорт структуры заметок')

      for (const folder of noteFolders) {
        try {
          const folderRecord = await transport.createNote({
            tripId: createdTrip.id,
            type: 'folder',
            title: folder.folderName,
          })

          for (const file of folder.files) {
            try {
              const noteRecord = await transport.createNote({
                tripId: createdTrip.id,
                parentId: folderRecord.id,
                type: 'markdown',
                title: file.title,
              })

              await transport.updateNote(noteRecord.id, {
                title: file.title,
                content: renderNoteImages(file.content, notePaths, uploadCache),
              })
              notesCreated++
            }
            catch (fileErr) {
              log?.(`⚠ Файл ${file.title}: ${getErrorMessage(fileErr)}`)
              throw fileErr
            }
          }
        }
        catch (folderErr) {
          log?.(`⚠ Папка ${folder.folderName}: ${getErrorMessage(folderErr)}`)
          throw folderErr
        }
      }

      for (const rootNote of tripData.rootNotes) {
        try {
          const noteRecord = await transport.createNote({
            tripId: createdTrip.id,
            type: 'markdown',
            title: rootNote.title,
          })
          await transport.updateNote(noteRecord.id, {
            title: rootNote.title,
            content: renderNoteImages(rootNote.content, notePaths, uploadCache),
          })
          notesCreated++
        }
        catch (err) {
          log?.(`⚠ Заметка ${rootNote.title}: ${getErrorMessage(err)}`)
          throw err
        }
      }
    }

    // 5. Documents
    let documentsUploaded = 0
    const uploadedDocumentLinks: UploadedDocumentLink[] = []
    if (importDocuments && tripData.documents && tripData.documents.length > 0 && transport.uploadImage) {
      progress?.('documents', `Загрузка документов (${tripData.documents.length} шт.)`)
      log?.(`Загрузка документов (${tripData.documents.length} шт.)...`)

      const folderMap = await prepareDocumentFolders(transport, createdTrip.id, tripData.documentsContent?.folders || [])

      const existingDocs = transport.listDocuments ? await transport.listDocuments(createdTrip.id) : []

      for (const doc of tripData.documents) {
        try {
          const folderId = resolveDocumentFolderId(doc, folderMap)
          const alreadyUploaded = findExistingDocument(doc, folderId, tripData.documents!, existingDocs)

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
              documentsUploaded++
              const accessLabel = doc.access === 'private' ? 'личный/private' : 'публичный/public'
              log?.(`  ✔ Обновлены метаданные документа: ${doc.fileName} (Папка: ${doc.folderPath.join(' / ') || 'Корень'}, Категория: ${doc.category}, Доступ: ${accessLabel})`)
            }
            uploadedDocumentLinks.push({ filePath: doc.filePath, url: alreadyUploaded.url })
            continue
          }

          const uploadedUrl = await transport.uploadImage(createdTrip.id, doc.filePath, 'documents', {
            access: doc.access,
            folderId,
            title: doc.title,
            category: doc.category,
          })
          if (!uploadedUrl)
            throw new Error('Сервер не вернул ссылку на загруженный документ')
          uploadedDocumentLinks.push({ filePath: doc.filePath, url: uploadedUrl })
          documentsUploaded++
          const accessLabel = doc.access === 'private' ? 'личный/private' : 'публичный/public'
          log?.(`  ✔ Загружен документ: ${doc.fileName} (Папка: ${doc.folderPath.join(' / ') || 'Корень'}, Категория: ${doc.category}, Доступ: ${accessLabel})`)
        }
        catch (docErr) {
          log?.(`⚠ Ошибка загрузки документа «${doc.fileName}»: ${getErrorMessage(docErr) || docErr}`)
          throw docErr
        }
      }
    }

    // 6. Activities
    if (importActivities && importDays) {
      progress?.('activities', 'Генерация и добавление блоков активностей')
      resetGeocodeStats()

      const geoCache = loadGeocodeCache()
      pendingGeocodeCache = geoCache
      seedGeocodeCacheFromEmbedded(tripData.days, geoCache, tripData.cities, options.cityAliases)
      const llmCache = loadLlmCache()
      const cachedLocationCount = countGeocodeLocations(geoCache)
      if (cachedLocationCount > 0)
        log?.(`📍 Загружен кеш геокодирования: ${cachedLocationCount} локаций`)

      for (const day of tripData.days) {
        const dayId = dayIdMap.get(day.dayNumber)
        if (!dayId)
          continue

        const rawActivities = parseActivitiesFromMarkdown(day.rawContent)
        let activitiesToCreate = rawActivities

        if (useLlm) {
          let llmActivities: import('../types').ActivityPayload[] | null = null
          const dayHash = computeDayLlmHash(day.rawContent, options.llmModel || 'default')

          if (llmCache.has(dayHash)) {
            llmActivities = llmCache.get(dayHash)!.activities
            llmFromCache++
            log?.(`⚡ Использован кеш ИИ для дня ${day.dayNumber} (контент не менялся)`)
          }
          else {
            const directLlmKey = process.env.AI_HUBMIX_KEY || process.env.OPENAI_API_KEY
            if (directLlmKey) {
              try {
                const directGenerated = await generateActivitiesViaDirectLlm(day.rawContent, options.llmModel)
                if (directGenerated && directGenerated.length > 0) {
                  llmActivities = directGenerated
                }
                else {
                  throw new Error('LLM не вернул распознанных активностей')
                }
              }
              catch (directErr) {
                log?.(`Прямой LLM для дня ${day.dayNumber}: ${getErrorMessage(directErr)}, пробую серверный`)
              }
            }

            if (!llmActivities) {
              try {
                const generated = await transport.generateDayTemplate?.(dayId, {
                  prompt: 'Преобразуй этот план дня в структурированные блоки расписания (активности) с точным временем начала и конца, тегами и подробными секциями с описанием.',
                  currentActivities: [],
                  canvasNote: day.rawContent,
                })

                if (Array.isArray(generated) && generated.length > 0) {
                  llmActivities = generated
                }
                else {
                  throw new Error('Пустой ответ от сервера')
                }
              }
              catch (serverLlmErr) {
                log?.(`Серверный LLM для дня ${day.dayNumber}: ${getErrorMessage(serverLlmErr)}, использую встроенный парсер`)
              }
            }

            if (llmActivities && llmActivities.length > 0) {
              llmCache.set(dayHash, {
                date: new Date().toISOString(),
                model: options.llmModel || 'default',
                activities: llmActivities,
              })
              llmGenerated++
            }
            else {
              llmFallback++
            }
          }

          if (llmActivities && llmActivities.length > 0) {
            activitiesToCreate = rawActivities.length > 0
              ? mergeLlmActivitiesWithRawMarkdown(llmActivities, rawActivities)
              : llmActivities
          }
        }
        else {
          llmFallback++
        }

        const enrichedActivities: import('../types').ActivityPayload[] = []
        const dayLocation = resolveDayLocationContext(day, tripData.cities, options.cityAliases)
        const { locationContext, dayContextText, routeCities, multiCity } = dayLocation
        const dayKnownCities = multiCity ? [...new Set([...tripData.cities, ...routeCities])] : tripData.cities
        const uploader = transport.uploadImage
          ? { uploadImage: transport.uploadImage.bind(transport) }
          : null

        for (const act of activitiesToCreate) {
          try {
            const enriched = await enrichActivityWithMediaAndLocation(
              act,
              imageIndex,

              uploader,
              createdTrip.id,
              geoCache,
              uploadCache,
              {
                uploadImages,
                geocode,
                locationContext,
                cities: dayKnownCities,
                cityAliases: options.cityAliases,
                multiCity,
                metroCityContext: dayContextText,
                resolveMetro,
                bookings: createdBookings,
                dayDate: day.date,
                gpxIndex,
                onProgress: log,
                persistentImageCache,
              },
            )
            enrichedActivities.push(enriched)
          }
          catch (error) {
            if (uploadImages)
              throw error
            enrichedActivities.push(act)
          }
        }

        for (const act of enrichedActivities) {
          for (const section of act.sections ?? []) {
            if (section.type === 'gallery')
              imagesInActivities += section.imageUrls?.length ?? 0
          }
          try {
            await transport.createActivity({
              dayId,
              title: act.title,
              startTime: act.startTime,
              endTime: act.endTime,
              tag: act.tag,
              sections: convertActivityDocumentLinks(act, targetDir, uploadedDocumentLinks) || [],
            })
            activitiesCreated++
          }
          catch (actErr) {
            log?.(`⚠ Активность «${act.title}»: ${getErrorMessage(actErr)}`)
            throw actErr
          }
        }

        // Persist geocode cache after each day so an interrupted import doesn't lose lookups
        saveGeocodeCache(geoCache)
      }

      saveGeocodeCache(geoCache)
      saveLlmCache(llmCache)
      saveImageUploadCache(persistentImageCache)

      if (geocode)
        log?.(`📍 Геокодинг: ${formatGeocodeStatsDetails()}`)
      log?.(`🤖 LLM: ${llmFromCache} из кеша, ${llmGenerated} через LLM, ${llmFallback} встроенным парсером`)
      log?.(`📸 Изображения: ${imagesInActivities} в галереях активностей`)
    }

    log?.(`Импорт «${tripData.title}» завершен: дней ${dayIdMap.size}, активностей ${activitiesCreated}, заметок ${notesCreated}, документов ${documentsUploaded}`)

    if (options.reportPath) {
      writeImportReport(options.reportPath, {
        status: 'ok',
        startedAt,
        finishedAt: new Date().toISOString(),
        tripId: createdTrip.id,
        tripTitle: tripData.title,
        days: { total: tripData.days.length, created: dayIdMap.size, updated: 0 },
        activities: { total: activitiesCreated, created: activitiesCreated, updated: 0, failed: 0 },
        notes: notesCreated,
        images: { uploaded: 0, cached: 0, inActivities: imagesInActivities },
        documentsUploaded,
        geocode: geocode ? getGeocodeStats() : undefined,
        llm: { fromCache: llmFromCache, generated: llmGenerated, fallback: llmFallback },
        errors: [],
      })
    }

    return {
      tripId: createdTrip.id,
      title: tripData.title,
      daysCreated: dayIdMap.size,
      activitiesCreated,
      notesCreated,
      sectionsCreated,
      documentsUploaded,
    }
  }
  catch (error) {
    if (pendingGeocodeCache)
      saveGeocodeCache(pendingGeocodeCache)
    if (options.reportPath) {
      try {
        writeImportReport(options.reportPath, {
          status: 'failed',
          startedAt,
          finishedAt: new Date().toISOString(),
          tripId: createdTrip.id,
          tripTitle: tripData.title,
          geocode: options.geocode !== false ? getGeocodeStats() : undefined,
          errors: [getErrorMessage(error) || String(error)],
        })
      }
      catch {
        // ignore report errors
      }
    }
    if (transport.deleteTrip) {
      try {
        await transport.deleteTrip(createdTrip.id)
        log?.(`Удалено незавершенное путешествие ${createdTrip.id}`)
      }
      catch (cleanupError) {
        log?.(`⚠ Не удалось удалить незавершенное путешествие: ${getErrorMessage(cleanupError) || cleanupError}`)
      }
    }
    throw error
  }
}
function mergeFinancesContent(existing: unknown, incoming: FinancesSectionContent): FinancesSectionContent {
  const current = existing as Partial<FinancesSectionContent> | undefined
  if (!current?.transactions || !current?.categories)
    return incoming

  const incomingByKey = new Map(incoming.transactions.map(tx => [tx.sourceKey || tx.id, tx]))
  const transactions = current.transactions.flatMap((transaction) => {
    if (transaction.source !== 'imported')
      return [{ ...transaction, source: transaction.source || 'manual', status: transaction.status || 'paid' }]
    const key = transaction.sourceKey || transaction.id
    const replacement = incomingByKey.get(key)
    incomingByKey.delete(key)
    return replacement ? [replacement] : []
  })
  transactions.push(...incomingByKey.values())

  const categories = [...incoming.categories]
  for (const category of current.categories) {
    if (!categories.some(item => item.id === category.id))
      categories.push(category)
  }
  return { ...incoming, categories, transactions }
}

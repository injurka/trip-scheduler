import type { UploadedDocumentLink } from '../lib/document-links'
import type { ImportSectionContent } from '../lib/section-content'
import type { ImportDocument, ImportTripSection } from '../lib/transport'
import type { ActivityPayload, Booking } from '../types'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { colors } from '../config/colors'
import { loadEnvIfAvailable } from '../config/env'
import { loadImporterConfig } from '../config/loader'
import { isTripMediaRootDirName } from '../config/paths'
import { ApiClient } from '../lib/api-client'
import { resolveAndUploadBookingPhotos } from '../lib/booking-media'
import {
  computeDayLlmHash,
  loadGeocodeCache,
  loadImageUploadCache,
  loadLlmCache,
  saveGeocodeCache,
  saveImageUploadCache,
  saveLlmCache,
} from '../lib/cache'
import { convertActivityDocumentLinks } from '../lib/document-links'
import { enrichActivityWithMediaAndLocation } from '../lib/enricher'
import { buildGpxIndex } from '../lib/gpx-indexer'
import { buildImageIndex } from '../lib/image-indexer'
import { batchUploadTripImages, collectTripImagePaths } from '../lib/image-uploader'
import { resolveCityIds } from '../lib/import-trip'
import { generateActivitiesViaDirectLlm, mergeLlmActivitiesWithRawMarkdown } from '../lib/llm'
import { createMetroActivityResolver } from '../lib/metro-resolver'
import { plural } from '../lib/plural'
import { readDocumentFolders } from '../lib/section-content'
import { stableId } from '../lib/stable-id'
import { getErrorMessage } from '../lib/value-guards'
import { parseActivitiesFromMarkdown, stripFrontmatter } from '../parsers/activity'
import { parseObsidianTripFolder } from '../parsers/vault'
import {
  printValidationReport,
  resolveValidationScopeContext,
  validateObsidianVault,
} from '../validator'
import { parseCliArgs } from './args'
import {
  promptForContinueToImport,
  promptForCredentials,
  promptForExecutionMode,
  promptForGeoCity,
  promptForInteractiveOptions,
  promptForTargetDirectory,
  promptForTargetTrip,
} from './prompts'

export class ImportErrorsError extends Error {
  constructor(count: number) {
    super(`Импорт не завершен полностью: ${count} ошибок`)
    this.name = 'ImportErrorsError'
  }
}

function loadCityMapping(path?: string): Record<string, string> {
  if (!path)
    return {}

  const parsed = JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown, mappings?: unknown }
  if (parsed.version !== 1 || !Array.isArray(parsed.mappings)) {
    throw new Error('city mapping manifest должен содержать { "version": 1, "mappings": [{ "label", "placeId" }] }.')
  }

  const result: Record<string, string> = {}
  for (const entry of parsed.mappings) {
    if (!entry || typeof entry !== 'object' || !('label' in entry) || !('placeId' in entry))
      throw new Error('Каждое mapping должно содержать label и placeId.')
    const { label, placeId } = entry as { label: unknown, placeId: unknown }
    if (typeof label !== 'string' || !label.trim() || typeof placeId !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(placeId))
      throw new Error('Mapping требует непустой точный label и UUID placeId.')
    if (Object.hasOwn(result, label))
      throw new Error(`В city mapping manifest повторяется label «${label}».`)
    result[label] = placeId
  }
  return result
}

export async function runImport(): Promise<void> {
  loadEnvIfAvailable()
  const cliOptions = parseCliArgs()
  const appConfig = loadImporterConfig(cliOptions.configPath)
  const importErrors: string[] = []
  const recordError = (label: string, error: unknown): void => {
    const message = error instanceof Error ? error.message : String(error)
    importErrors.push(`${label}: ${message}`)
  }

  console.log(`\n${colors.bright}${colors.cyan}════════════════════════════════════════════════════════════════════${colors.reset}`)
  console.log(`${colors.bright}${colors.cyan}    🛫 Obsidian ➔ Trip Scheduler Import Tool (Advanced)${colors.reset}`)
  console.log(`${colors.bright}${colors.cyan}════════════════════════════════════════════════════════════════════${colors.reset}\n`)

  const targetDir = await promptForTargetDirectory(cliOptions.dir)

  let runValidation = cliOptions.validate

  if (!cliOptions.validate && !cliOptions.dryRun && !cliOptions.checkMetro && !cliOptions.nonInteractive) {
    const chosenMode = await promptForExecutionMode()
    if (chosenMode === 'validate') {
      runValidation = true
    }
    else if (chosenMode === 'dry-run') {
      cliOptions.dryRun = true
    }
  }

  if (runValidation) {
    const scopeContext = resolveValidationScopeContext(targetDir)
    const report = validateObsidianVault(scopeContext, cliOptions.startDate)
    printValidationReport(report)

    if (cliOptions.nonInteractive && cliOptions.validate) {
      process.exit(report.readinessSummary.canImport ? 0 : 1)
    }

    if (!report.readinessSummary.canImport) {
      console.log(`\n${colors.red}${colors.bright}⚠️  Внимание: в хранилище обнаружены критические ошибки!${colors.reset}`)
    }

    const shouldProceed = await promptForContinueToImport(report.readinessSummary.canImport)
    if (!shouldProceed) {
      console.log(`\n${colors.cyan}ℹ️  Валидация завершена. Вы можете исправить предупреждения в Obsidian и повторить запуск.${colors.reset}\n`)
      process.exit(0)
    }
  }

  console.log(`\n${colors.dim}📖 Чтение и парсинг структуры Obsidian...${colors.reset}`)
  let tripData
  try {
    tripData = parseObsidianTripFolder(targetDir, cliOptions.startDate)
  }
  catch (err) {
    console.error(`${colors.red}❌ Ошибка парсинга папки Obsidian: ${getErrorMessage(err)}${colors.reset}`)
    process.exit(1)
  }

  if (cliOptions.checkMetro) {
    if (cliOptions.dryRun)
      throw new Error('Используйте --check-metro отдельно от --dry-run: проверка метро читает API, dry-run работает без сети.')
    console.log(`Проверка метро: ${cliOptions.apiUrl} (только чтение, без авторизации и записи поездки).`)
    const metroApi = new ApiClient(cliOptions.apiUrl)
    const systems = await metroApi.listMetroSystems()
    const resolveMetro = createMetroActivityResolver({ listMetroSystems: async () => systems, getMetroSystemDetails: id => metroApi.getMetroSystemDetails(id) }, message => console.warn(message))
    let matched = 0
    let total = 0
    for (const day of tripData.days) {
      for (const activity of parseActivitiesFromMarkdown(day.rawContent)) {
        const result = await resolveMetro(activity, `${day.location || ''} ${day.title} ${day.fileName}`)
        for (const section of result.sections || []) {
          if (section.type !== 'metro')
            continue
          total++
          if (section.mode === 'city')
            matched++
          console.log(`День ${day.dayNumber} · ${activity.title}: ${section.mode === 'city' ? `по городу (${section.systemId})` : 'ручной ввод'}; ${section.rides.length} отрезков`)
        }
      }
    }
    console.log(`Метро: ${matched}/${total} блоков сопоставлено со справочником.`)
    return
  }

  const bookingsTotal = tripData.bookingsContent?.bookings?.length || 0
  const bookingsWithPhotos = (tripData.bookingsContent?.bookings || []).filter(b => (b.data.photos?.length ?? 0) > 0).length
  const totalPhotosCount = (tripData.bookingsContent?.bookings || []).reduce((sum: number, b) => sum + ((b.data)?.photos?.length || 0), 0)
  const financeTransactions = tripData.financesContent?.transactions || []
  const transactionsTotalRub = financeTransactions.reduce((sum, t) => sum + (t.amount || 0), 0)
  const transactionsCount = financeTransactions.length
  const declaredBudgetRub = tripData.financesContent?.settings?.totalBudget
  // Объявленный бюджет включает конверты категорий (например, дневное питание),
  // которые импортируются лимитами, а не транзакциями. Превью не должно
  // выдавать сумму транзакций за весь бюджет.
  const budgetRub = declaredBudgetRub && declaredBudgetRub > 0 ? declaredBudgetRub : transactionsTotalRub
  const budgetSummary = transactionsCount > 0
    ? `${transactionsCount} ${plural(transactionsCount, 'статья', 'статьи', 'статей')} на ~${budgetRub.toLocaleString('ru-RU')} ₽${budgetRub !== transactionsTotalRub ? ` (транзакции: ${transactionsTotalRub.toLocaleString('ru-RU')} ₽)` : ''}`
    : (budgetRub > 0 ? `бюджет на ~${budgetRub.toLocaleString('ru-RU')} ₽` : 'нет статей')

  console.log(`\n${colors.green}✔ Найдено в структуре Obsidian:${colors.reset}`)
  console.log(`  • Название:        ${colors.bright}${tripData.title}${colors.reset}`)
  if (tripData.shareSlug)
    console.log(`  • Ссылка:          ${colors.cyan}${tripData.shareSlug}${colors.reset}`)
  console.log(`  • Описание:        ${colors.cyan}${tripData.descriptionShort}${colors.reset}`)
  console.log(`  • Города:          ${tripData.cities.join(', ') || 'Не определены'}`)
  console.log(`  • Теги:            ${tripData.tags.join(', ') || '—'}`)
  console.log(`  • Даты:            ${tripData.startDate} ➔ ${tripData.endDate} (${tripData.days.length} дн.)`)
  console.log(`  • Дней маршрута:   ${tripData.days.length}`)
  console.log(`  • Корневых файлов: ${tripData.rootNotes.length}`)
  console.log(`  • Папок с файлами: ${tripData.sectionFolders.length} (${tripData.sectionFolders.reduce((acc, f) => acc + f.files.length, 0)} файлов)`)
  console.log(`  • Бронирований:    ${bookingsTotal}${totalPhotosCount > 0 ? ` (${totalPhotosCount} фото в ${bookingsWithPhotos} бронях)` : ''}`)
  console.log(`  • Смета и бюджет:  ${budgetSummary}`)
  console.log(`  • Задач чек-листа: ${tripData.checklistContent.items?.length || 0} (в ${tripData.checklistFilesCount} файлах)`)

  if (cliOptions.dryRun) {
    console.log(`\n${colors.yellow}🔍 [DRY-RUN] Режим предпросмотра включен. Запросы к API отправляться не будут.${colors.reset}`)
  }

  const {
    importTripMeta,
    importDays,
    importActivities,
    importChecklists,
    importNotes,
    importSections,
    importDocuments,
    useLlm,
    selectedModel,
  } = await promptForInteractiveOptions(cliOptions, tripData)

  const hasDirectLlmKey = !!(process.env.AI_HUBMIX_KEY || process.env.OPENAI_API_KEY)
  const checklistItemsCount = tripData.checklistContent.items?.length || 0
  const documentsCount = tripData.documents?.length || 0
  const metaBadgesCount = tripData.days.reduce((acc, day) => acc + day.meta.length, 0)
  const llmKeyWarning = importActivities && useLlm && !hasDirectLlmKey
    ? `⚠ Ключ AI_HUBMIX/OPENAI_API_KEY не задан: прямой вызов ${selectedModel} пропускается, будет серверный LLM или встроенный парсер.`
    : undefined

  if (cliOptions.dryRun) {
    console.log(`\n${colors.bright}Выбранные модули:${colors.reset}`)
    console.log(`  • Путешествие:    ${importTripMeta ? 'Да' : 'Нет'}`)
    console.log(`  • Дни маршрута:   ${importDays ? `Да (${tripData.days.length} дн., ${metaBadgesCount} ${plural(metaBadgesCount, 'инфо-блок', 'инфо-блока', 'инфо-блоков')} day.meta)` : 'Нет'}`)
    console.log(`  • Активности:     ${importActivities ? `Да (${useLlm ? `LLM: ${selectedModel}` : 'встроенный парсер'})` : 'Нет'}`)
    console.log(`  • Чек-листы:      ${importChecklists ? `Да (${checklistItemsCount} ${plural(checklistItemsCount, 'задача', 'задачи', 'задач')})` : 'Нет'}`)
    console.log(`  • Заметки:        ${importNotes ? `Да (${tripData.sectionFolders.length} ${plural(tripData.sectionFolders.length, 'папка', 'папки', 'папок')})` : 'Нет'}`)
    console.log(`  • Разделы:        ${importSections ? 'Да' : 'Нет'}`)
    console.log(`  • Документы:      ${importDocuments ? `Да (${documentsCount} ${plural(documentsCount, 'файл', 'файла', 'файлов')})` : 'Нет'}`)

    if (llmKeyWarning)
      console.log(`\n${colors.yellow}${llmKeyWarning}${colors.reset}`)

    if (tripData.documents && tripData.documents.length > 0) {
      console.log(`\n${colors.bright}📁 Документы поездки, которые будут загружены (${tripData.documents.length} шт.):${colors.reset}`)
      for (const doc of tripData.documents) {
        const folderStr = doc.folderName ? ` [Папка: ${doc.folderName}]` : ''
        const accessStr = doc.access === 'private' ? 'личный/private' : 'публичный/public'
        console.log(`  • ${doc.fileName}${folderStr} (Категория: ${doc.category}, Доступ: ${accessStr}, ${(doc.sizeBytes / 1024).toFixed(1)} КБ)`)
      }
    }

    if (tripData.days.length > 0) {
      console.log(`\n${colors.bright}📅 Дни маршрута и распарсенные инфо-блоки (day.meta):${colors.reset}`)
      for (const d of tripData.days) {
        console.log(`  [День ${d.dayNumber}: ${d.title}] (${d.meta.length} ${plural(d.meta.length, 'инфо-блок', 'инфо-блока', 'инфо-блоков')})`)
        for (const m of d.meta) {
          console.log(`    - 🏷️ ${m.title}${m.subtitle ? ` -> ${m.subtitle}` : ''}`)
        }
      }
    }

    if (tripData.checklistContent.tabs && tripData.checklistContent.tabs.length > 0) {
      console.log(`\n${colors.bright}📋 Чек-листы, которые будут загружены:${colors.reset}`)
      for (const tab of tripData.checklistContent.tabs) {
        const tabItems = tripData.checklistContent.items?.filter(i => i.type === tab.id) || []
        const tabGroups = tripData.checklistContent.groups?.filter(g => g.type === tab.id) || []
        console.log(`  [Вкладка: ${tab.name}] (${tabGroups.length} ${plural(tabGroups.length, 'группа', 'группы', 'групп')}, ${tabItems.length} ${plural(tabItems.length, 'задача', 'задачи', 'задач')})`)
      }
    }

    if (transactionsCount > 0) {
      console.log(`\n${colors.bright}💰 Статьи расходов к импорту (${transactionsCount} ${plural(transactionsCount, 'статья', 'статьи', 'статей')} на ~${transactionsTotalRub.toLocaleString('ru-RU')} ₽):${colors.reset}`)
      for (const t of financeTransactions.slice(0, 6)) {
        console.log(`  • [${t.amount.toLocaleString('ru-RU')} ₽] ${t.title}${t.notes ? ` (${t.notes})` : ''}`)
      }
      if (transactionsCount > 6) {
        const rest = transactionsCount - 6
        console.log(`  ${colors.dim}... и ещё ${rest} ${plural(rest, 'статья', 'статьи', 'статей')} расходов${colors.reset}`)
      }
      if (declaredBudgetRub && Math.abs(declaredBudgetRub - transactionsTotalRub) > 1) {
        console.log(`  ${colors.dim}Бюджет поездки по смете: ~${declaredBudgetRub.toLocaleString('ru-RU')} ₽. Расхождение ${Math.abs(declaredBudgetRub - transactionsTotalRub).toLocaleString('ru-RU')} ₽ — лимиты категорий (например, дневное питание), которые импортируются лимитом, а не транзакциями.${colors.reset}`)
      }
    }

    console.log(`\n${colors.green}✅ Предпросмотр завершен.${colors.reset}\n`)
    return
  }

  if (llmKeyWarning)
    console.log(`\n${colors.yellow}${llmKeyWarning}${colors.reset}`)

  const { email, password } = await promptForCredentials(cliOptions)
  const api = new ApiClient(cliOptions.apiUrl, {
    onWarning: message => console.warn(`${colors.yellow}${message}${colors.reset}`),
  })

  try {
    process.stdout.write(`\n${colors.dim}🔐 Авторизация на ${cliOptions.apiUrl}...${colors.reset} `)
    await api.signIn(email, password)
    process.stdout.write(`${colors.green}Успешно!${colors.reset}\n`)
  }
  catch (err) {
    console.error(`\n${colors.red}❌ Ошибка авторизации: ${getErrorMessage(err)}${colors.reset}`)
    process.exit(1)
  }

  const resolveMetro = createMetroActivityResolver(api, message => console.warn(`${colors.yellow}${message}${colors.reset}`))

  let cityIds: string[] | undefined
  if (importTripMeta) {
    try {
      const cityMappings = loadCityMapping(cliOptions.cityMappingPath)
      console.log(`\n${colors.dim}🌍 Сверка городов с каталогом...${colors.reset}`)
      cityIds = await resolveCityIds(tripData.cities, api, {
        cityMappings,
        resolveCity: cliOptions.nonInteractive ? undefined : promptForGeoCity,
        onLog: message => console.log(`  ${colors.dim}${message}${colors.reset}`),
      })
      console.log(`  ${colors.green}✔ Города сопоставлены: ${cityIds.length}${colors.reset}`)
    }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`\n${colors.red}❌ Города не сопоставлены; никаких изменений поездки ещё не сделано: ${message}${colors.reset}`)
      process.exit(1)
    }
  }

  // 1. Connect to existing trip or create a new trip
  let targetTripId = cliOptions.tripId
  let overwriteDays = cliOptions.daysOverwrite ?? false

  if (!targetTripId && !cliOptions.nonInteractive) {
    const targetSelection = await promptForTargetTrip(api, cliOptions.tripId, tripData.title)
    targetTripId = targetSelection.tripId
    overwriteDays = targetSelection.overwriteDays
  }

  let createdTrip: { id: string, title: string, startDate?: string, endDate?: string, imageUrl?: string | null }

  if (targetTripId) {
    console.log(`\n${colors.dim}🔗 Подключение к существующему путешествию...${colors.reset}`)
    try {
      const existingTrip = await api.getTripById(targetTripId)
      createdTrip = {
        id: existingTrip.id,
        title: existingTrip.title,
        startDate: existingTrip.startDate,
        endDate: existingTrip.endDate,
        imageUrl: existingTrip.imageUrl,
      }
      console.log(`  ${colors.green}✔ Найдено путешествие:${colors.reset} ${colors.bright}${createdTrip.title}${colors.reset} (ID: ${createdTrip.id})`)
    }
    catch (err) {
      console.error(`  ${colors.red}❌ Путешествие с ID ${targetTripId} не найдено: ${getErrorMessage(err)}${colors.reset}`)
      process.exit(1)
    }
  }
  else {
    console.log(`\n${colors.dim}🚀 Создание путешествия в Trip Scheduler...${colors.reset}`)
    try {
      createdTrip = await api.createTrip({
        title: tripData.title,
        shareSlug: tripData.shareSlug,
        description: tripData.description,
        startDate: tripData.startDate,
        endDate: tripData.endDate,
      })
      console.log(`  ${colors.green}✔ Путешествие создано:${colors.reset} ${colors.bright}${createdTrip.title}${colors.reset} (ID: ${createdTrip.id})`)
    }
    catch (err) {
      console.error(`  ${colors.red}❌ Ошибка создания поездки: ${getErrorMessage(err)}${colors.reset}`)
      process.exit(1)
    }
  }

  let coverImageUrl = tripData.cover && /^https?:\/\//i.test(tripData.cover) ? tripData.cover : undefined
  if (cliOptions.uploadImages && tripData.coverImagePath && (!targetTripId || !createdTrip.imageUrl || overwriteDays)) {
    try {
      coverImageUrl = await api.uploadImage(createdTrip.id, tripData.coverImagePath, 'route')
      console.log(`  ${colors.green}✔ Обложка путешествия загружена${colors.reset}`)
    }
    catch (err) {
      recordError('Загрузка обложки', err)
      console.warn(`  ${colors.yellow}⚠ Ошибка загрузки обложки: ${getErrorMessage(err)}${colors.reset}`)
    }
  }

  // Update Trip Metadata & Cities
  if (importTripMeta) {
    try {
      await api.updateTrip(createdTrip.id, {
        title: tripData.title,
        shareSlug: tripData.shareSlug,
        description: tripData.description,
        descriptionShort: tripData.descriptionShort,
        imageUrl: coverImageUrl,
        cityIds,
        tags: tripData.tags,
        status: cliOptions.status,
        visibility: cliOptions.visibility,
        startDate: tripData.startDate,
        endDate: tripData.endDate,
      })
      console.log(`  ${colors.green}✔ Метаданные путешествия обновлены${colors.reset} (города: ${tripData.cities.join(', ') || '—'}, теги: ${tripData.tags.join(', ')})`)
    }
    catch (err) {
      recordError('Обновление метаданных', err)
      console.warn(`  ${colors.yellow}⚠ Ошибка обновления метаданных: ${getErrorMessage(err)}${colors.reset}`)
      if (cityIds !== undefined) {
        if (!targetTripId) {
          try {
            await api.deleteTrip(createdTrip.id)
          }
          catch (cleanupError) {
            recordError('Удаление поездки после ошибки записи городов', cleanupError)
          }
        }
        throw err
      }
    }
  }

  // 2. Create / Update Trip Section Tabs (All 6 Standard Sections)
  const persistentImageCache = loadImageUploadCache()
  const uploadCache = new Map<string, string>()
  const imageIndex = buildImageIndex(targetDir)
  const gpxIndex = buildGpxIndex(targetDir)

  // Pre-upload trip images concurrently with caching
  if (cliOptions.uploadImages) {
    const tripImagePaths = collectTripImagePaths(tripData, imageIndex)
    if (tripImagePaths.length > 0) {
      console.log(`\n${colors.dim}📸 Синхронизация медиа файлов (${tripImagePaths.length} фото)...${colors.reset}`)
      const uploadStats = await batchUploadTripImages(
        createdTrip.id,
        tripImagePaths,
        api,
        uploadCache,
        persistentImageCache,
        {
          uploadImages: cliOptions.uploadImages,
          onProgress: msg => console.log(`  ${colors.dim}${msg}${colors.reset}`),
        },
      )
      if (uploadStats.uploaded > 0) {
        console.log(`  ${colors.green}✔ Загружено новых фото: ${uploadStats.uploaded}${uploadStats.cached > 0 ? ` (из кеша: ${uploadStats.cached})` : ''}${colors.reset}`)
      }
      else if (uploadStats.cached > 0) {
        console.log(`  ${colors.green}✔ Все фото (${uploadStats.cached}) подхвачены из кеша без повторной загрузки${colors.reset}`)
      }
    }
  }

  if (tripData.bookingsContent?.bookings && tripData.bookingsContent.bookings.length > 0) {
    await resolveAndUploadBookingPhotos(
      tripData.bookingsContent.bookings,
      imageIndex,
      api,
      createdTrip.id,
      uploadCache,
      {
        uploadImages: cliOptions.uploadImages,
        onLog: msg => console.log(`  ${colors.dim}${msg}${colors.reset}`),
        persistentCache: persistentImageCache,
      },
    )
  }

  const createdBookings: Booking[] = tripData.bookingsContent?.bookings || []

  if (importSections) {
    console.log(`\n${colors.dim}📑 Наполнение разделов-вкладок путешествия...${colors.reset}`)

    let existingSections: ImportTripSection[] = []
    try {
      const details = await api.getTripDetails(createdTrip.id)
      if (Array.isArray(details?.sections)) {
        existingSections = details.sections
      }
    }
    catch (error) {
      recordError('Получение разделов путешествия', error)
      throw error
    }

    for (const sec of appConfig.defaultSections) {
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
          sectionContent = tripData.financesContent?.transactions?.length ? tripData.financesContent : undefined
        }
        else if (sec.type === 'documents') {
          const existingFolders = readDocumentFolders(existingSec?.content)
          const newFolders = tripData.documentsContent?.folders || []
          const mergedFolders = [...existingFolders]
          for (const nf of newFolders) {
            if (!mergedFolders.some(ef => ef.name.trim().toLowerCase() === nf.name.trim().toLowerCase())) {
              mergedFolders.push(nf)
            }
          }
          sectionContent = { folders: mergedFolders }
        }

        if (existingSec) {
          const updatePayload: { title: string, icon: string | null, content?: unknown } = {
            title: sec.title,
            icon: sec.icon,
          }
          if (sectionContent !== undefined)
            updatePayload.content = sectionContent
          await api.updateTripSection(existingSec.id, updatePayload)
        }
        else {
          await api.createTripSection({
            tripId: createdTrip.id,
            type: sec.type,
            title: sec.title,
            icon: sec.icon,
            content: sectionContent,
          })
        }

        if (sec.type === 'bookings' && sectionContent?.bookings?.length) {
          const hotelsCount = sectionContent.bookings.filter(b => b.type === 'hotel').length
          const flightsCount = sectionContent.bookings.filter(b => b.type === 'flight').length
          const trainsCount = sectionContent.bookings.filter(b => b.type === 'train').length
          const carsCount = sectionContent.bookings.filter(b => b.type === 'car').length
          const attractionsCount = sectionContent.bookings.filter(b => b.type === 'attraction').length
          const othersCount = sectionContent.bookings.filter(b => b.type === 'other').length
          const totalBookingPhotos = sectionContent.bookings.reduce((sum: number, b) => sum + ((b.data)?.photos?.length || 0), 0)
          console.log(`  ${colors.green}✔ Раздел «${sec.title}» наполнен:${colors.reset} ${hotelsCount > 0 ? `🏨 ${hotelsCount} отелей ` : ''}${flightsCount > 0 ? `✈️ ${flightsCount} рейсов ` : ''}${trainsCount > 0 ? `🚆 ${trainsCount} поездов ` : ''}${carsCount > 0 ? `🚗 ${carsCount} авто/трансферов ` : ''}${attractionsCount > 0 ? `🎟️ ${attractionsCount} билетов/пропусков ` : ''}${othersCount > 0 ? `🧭 ${othersCount} прочих переездов ` : ''}${totalBookingPhotos > 0 ? `📸 ${totalBookingPhotos} фото` : ''}`)
        }
        else if (sec.type === 'checklist' && sectionContent?.items?.length) {
          const totalItems = sectionContent.items.length
          const totalGroups = sectionContent.groups?.length || 0
          console.log(`  ${colors.green}✔ Раздел «${sec.title}» наполнен:${colors.reset} 📝 ${totalGroups} групп (${totalItems} пунктов)`)
        }
        else if (sec.type === 'documents' && sectionContent?.folders?.length) {
          console.log(`  ${colors.green}✔ Раздел «${sec.title}» наполнен:${colors.reset} 📁 ${sectionContent.folders.length} папок`)
        }
        else {
          console.log(`  ${colors.green}✔ Раздел сохранен:${colors.reset} ${sec.title}`)
        }
      }
      catch (err) {
        recordError(`Раздел «${sec.title}»`, err)
        console.warn(`  ${colors.yellow}⚠ Раздел «${sec.title}»: ${getErrorMessage(err)}${colors.reset}`)
      }
    }
  }

  // 3. Create Days
  const dayIdMap = new Map<number, string>()
  let existingDays: Array<{ id: string, date: string, title: string, activities?: Array<{ id: string, title?: string, startTime?: string, sections?: Array<{ id: string, type: string }> }> }> = []

  if (importDays) {
    console.log(`\n${colors.dim}📅 Создание дней маршрута (${tripData.days.length} дн.)...${colors.reset}`)

    // Clean up days if overwriteDays is enabled or for clean initial trip setup
    try {
      existingDays = await api.getDaysByTripId(createdTrip.id)
      if (Array.isArray(existingDays) && existingDays.length > 0) {
        if (overwriteDays || !targetTripId) {
          process.stdout.write(`  ${colors.dim}🧹 Очистка старых дней и активностей...${colors.reset} `)
          // Batch delete activities in chunks of 10
          const allActivitiesToDelete: string[] = []
          for (const exDay of existingDays) {
            if (Array.isArray(exDay.activities)) {
              for (const act of exDay.activities) {
                if (act.id)
                  allActivitiesToDelete.push(act.id)
              }
            }
          }

          const BATCH_SIZE = appConfig.batchSize || 8
          for (let b = 0; b < allActivitiesToDelete.length; b += BATCH_SIZE) {
            const chunk = allActivitiesToDelete.slice(b, b + BATCH_SIZE)
            const results = await Promise.allSettled(chunk.map(id => api.deleteActivity(id)))
            for (const result of results) {
              if (result.status === 'rejected')
                throw result.reason
            }
          }

          // Batch delete days in chunks of 5
          for (let b = 0; b < existingDays.length; b += BATCH_SIZE) {
            const chunk = existingDays.slice(b, b + BATCH_SIZE)
            const results = await Promise.allSettled(chunk.map(d => api.deleteDay(d.id)))
            for (const result of results) {
              if (result.status === 'rejected')
                throw result.reason
            }
          }

          existingDays = await api.getDaysByTripId(createdTrip.id)
          process.stdout.write(`${colors.green}Готово!${colors.reset}\n`)
        }
      }
    }
    catch (error) {
      recordError('Получение или очистка дней', error)
      throw error
    }

    for (let i = 0; i < tripData.days.length; i++) {
      const day = tripData.days[i]
      try {
        let createdDay: { id: string, title: string }

        const existingDay = existingDays.find(d => d.date === day.date)

        if (existingDay) {
          // Обновляем существующий день с совпадающей датой
          const targetId = existingDay.id
          await api.updateDay(targetId, {
            title: day.title,
            description: day.description,
            date: day.date,
          })
          createdDay = { id: targetId, title: day.title }
        }
        else {
          createdDay = await api.createDay({
            tripId: createdTrip.id,
            title: day.title,
            description: day.description,
            date: day.date,
          })
        }

        dayIdMap.set(day.dayNumber, createdDay.id)
        console.log(`  ${colors.green}✔ [День ${day.dayNumber}]${colors.reset} ${day.title} (${day.date})`)

        if (day.meta && day.meta.length > 0) {
          try {
            await api.updateDay(createdDay.id, {
              meta: day.meta,
              note: stripFrontmatter(day.rawContent),
            })
            console.log(`    ${colors.cyan}🏷️  Добавлено ${day.meta.length} ${plural(day.meta.length, 'инфо-блок', 'инфо-блока', 'инфо-блоков')} day.meta${colors.reset}`)
          }
          catch (metaErr) {
            recordError(`day.meta дня ${day.dayNumber}`, metaErr)
            console.warn(`    ${colors.yellow}⚠ Ошибка сохранения day.meta: ${getErrorMessage(metaErr)}${colors.reset}`)
          }
        }
      }
      catch (err) {
        recordError(`День ${day.dayNumber}`, err)
        console.error(`  ${colors.red}❌ Ошибка создания дня ${day.dayNumber}: ${getErrorMessage(err)}${colors.reset}`)
      }
    }
  }

  // 4. Create Notes Hierarchy
  const noteFolders = tripData.sectionFolders.filter(folder => !isTripMediaRootDirName(folder.folderName))
  if (importNotes && (noteFolders.length > 0 || tripData.rootNotes.length > 0)) {
    console.log(`\n${colors.dim}📝 Импорт структуры заметок и статей...${colors.reset}`)
    let existingNotes: Array<{ id: string, parentId?: string | null, type: string, title: string }> = []
    try {
      existingNotes = await api.getNotesByTripId(createdTrip.id)
    }
    catch (error) {
      recordError('Получение существующих заметок', error)
      throw error
    }

    for (const folder of noteFolders) {
      try {
        const existingFolder = existingNotes.find(note => note.type === 'folder' && !note.parentId && note.title === folder.folderName)
        const folderRecord = existingFolder ?? await api.createNote({ tripId: createdTrip.id, type: 'folder', title: folder.folderName })
        console.log(`  ${colors.green}📁 Папка:${colors.reset} ${folder.folderName}`)

        for (const file of folder.files) {
          try {
            const existingNote = existingNotes.find(note => note.type === 'markdown' && note.parentId === folderRecord.id && note.title === file.title)
            const noteRecord = existingNote ?? await api.createNote({ tripId: createdTrip.id, parentId: folderRecord.id, type: 'markdown', title: file.title })

            await api.updateNote(noteRecord.id, {
              title: file.title,
              content: file.content,
            })
            console.log(`    ${colors.dim}📄 ${file.title}${colors.reset}`)
          }
          catch (fileErr) {
            recordError(`Файл ${file.title}`, fileErr)
            console.warn(`    ${colors.yellow}⚠ Файл ${file.title}: ${getErrorMessage(fileErr)}${colors.reset}`)
          }
        }
      }
      catch (folderErr) {
        recordError(`Папка ${folder.folderName}`, folderErr)
        console.warn(`  ${colors.yellow}⚠ Папка ${folder.folderName}: ${getErrorMessage(folderErr)}${colors.reset}`)
      }
    }

    if (tripData.rootNotes.length > 0) {
      for (const rootNote of tripData.rootNotes) {
        try {
          const existingNote = existingNotes.find(note => note.type === 'markdown' && !note.parentId && note.title === rootNote.title)
          const noteRecord = existingNote ?? await api.createNote({ tripId: createdTrip.id, type: 'markdown', title: rootNote.title })
          await api.updateNote(noteRecord.id, {
            title: rootNote.title,
            content: rootNote.content,
          })
          console.log(`  ${colors.green}📄 Корневая заметка:${colors.reset} ${rootNote.title}`)
        }
        catch (err) {
          recordError(`Заметка ${rootNote.title}`, err)
          console.warn(`  ${colors.yellow}⚠ Заметка ${rootNote.title}: ${getErrorMessage(err)}${colors.reset}`)
        }
      }
    }
  }

  // 5. Upload Personal Documents
  let totalDocumentsUploaded = 0
  const uploadedDocumentLinks: UploadedDocumentLink[] = []
  if (importDocuments && tripData.documents && tripData.documents.length > 0) {
    console.log(`\n${colors.dim}📁 Загрузка документов (${tripData.documents.length} шт.)...${colors.reset}`)

    let currentSectionFolders: Array<{ id: string, name: string }> = []
    try {
      const details = await api.getTripDetails(createdTrip.id)
      const docSec = details?.sections?.find(s => s.type === 'documents')
      currentSectionFolders = readDocumentFolders(docSec?.content)
    }
    catch {
      currentSectionFolders = []
    }

    const folderMap = new Map<string, string>()
    for (const f of currentSectionFolders) {
      if (f?.name && f?.id) {
        folderMap.set(f.name.trim().toLowerCase(), f.id)
      }
    }
    if (tripData.documentsContent?.folders) {
      for (const f of tripData.documentsContent.folders) {
        if (f?.name && f?.id && !folderMap.has(f.name.trim().toLowerCase())) {
          folderMap.set(f.name.trim().toLowerCase(), f.id)
        }
      }
    }

    let existingDocs: ImportDocument[] = []
    try {
      existingDocs = await api.listDocuments(createdTrip.id)
    }
    catch {
      existingDocs = []
    }

    for (const doc of tripData.documents) {
      try {
        const folderId = doc.folderName ? folderMap.get(doc.folderName.trim().toLowerCase()) || null : null
        const alreadyUploaded = existingDocs.find(d => d.originalName === doc.fileName && tripData.documents!.filter(item => item.fileName === doc.fileName).length === 1)

        if (alreadyUploaded) {
          uploadedDocumentLinks.push({ filePath: doc.filePath, url: alreadyUploaded.url })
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
            await api.updateDocumentMeta(alreadyUploaded.id, {
              folderId,
              access: doc.access,
              title: doc.title,
              category: doc.category,
            })
            totalDocumentsUploaded++
            const accessLabel = doc.access === 'private' ? 'личный/private' : 'публичный/public'
            console.log(`  ${colors.green}✔ Обновлены метаданные документа:${colors.reset} ${doc.fileName} ${colors.dim}(Папка: ${doc.folderName || 'Корень'}, Категория: ${doc.category}, Доступ: ${accessLabel})${colors.reset}`)
          }
          else if (!overwriteDays) {
            console.log(`  ${colors.dim}✔ Документ уже загружен:${colors.reset} ${doc.fileName}`)
            totalDocumentsUploaded++
          }
          continue
        }

        const uploadedUrl = await api.uploadImage(createdTrip.id, doc.filePath, 'documents', {
          access: doc.access,
          folderId,
          title: doc.title,
          category: doc.category,
        })
        uploadedDocumentLinks.push({ filePath: doc.filePath, url: uploadedUrl })
        totalDocumentsUploaded++
        const accessLabel = doc.access === 'private' ? 'личный/private' : 'публичный/public'
        console.log(`  ${colors.green}✔ Загружен документ:${colors.reset} ${doc.fileName} ${colors.dim}(Папка: ${doc.folderName || 'Корень'}, Категория: ${doc.category}, Доступ: ${accessLabel})${colors.reset}`)
      }
      catch (docErr) {
        recordError(`Загрузка документа «${doc.fileName}»`, docErr)
        console.warn(`  ${colors.yellow}⚠ Документ «${doc.fileName}»: ${getErrorMessage(docErr)}${colors.reset}`)
      }
    }
  }

  // 6. Generate & Create Activities (Blocks) for each day
  let totalActivitiesCreated = 0
  let totalImagesUploaded = 0
  let totalLocationsGeocoded = 0

  // Persistent caches (geocode + content-addressed LLM) and in-memory upload cache for the current run
  const geoCache = loadGeocodeCache()
  const llmCache = loadLlmCache()

  if (importActivities && importDays) {
    console.log(`\n${colors.dim}🧩 Генерация и добавление блоков активностей...${colors.reset}`)

    if (geoCache.size > 0) {
      console.log(`  ${colors.dim}📍 Загружен кеш геокодирования: ${geoCache.size} локаций${colors.reset}`)
    }
    if (llmCache.size > 0) {
      console.log(`  ${colors.dim}🤖 Загружен кеш ИИ распознавания: ${llmCache.size} дней${colors.reset}`)
    }

    if (imageIndex.size > 0) {
      console.log(`  ${colors.dim}📸 Проиндексировано локальных медиа-файлов: ${Math.round(imageIndex.size / 4)}${colors.reset}`)
    }

    for (const day of tripData.days) {
      const dayId = dayIdMap.get(day.dayNumber)
      if (!dayId)
        continue

      console.log(`\n${colors.bright}  [День ${day.dayNumber}] ${day.title}:${colors.reset}`)

      const rawActivities = parseActivitiesFromMarkdown(day.rawContent)
      let activitiesToCreate: ActivityPayload[] = []

      if (useLlm) {
        let llmActivities: ActivityPayload[] | null = null
        const dayHash = computeDayLlmHash(day.rawContent, selectedModel)

        if (llmCache.has(dayHash)) {
          const cachedEntry = llmCache.get(dayHash)!
          llmActivities = cachedEntry.activities
          console.log(`    ${colors.green}⚡ Использован кеш ИИ${colors.reset} ${colors.dim}(контент не менялся, получено ${llmActivities.length} блоков, 0 токенов)${colors.reset}`)
        }
        else {
          const directLlmKey = process.env.AI_HUBMIX_KEY || process.env.OPENAI_API_KEY
          if (directLlmKey) {
            try {
              process.stdout.write(`    ${colors.dim}🤖 Запрос к LLM (${colors.cyan}${selectedModel}${colors.dim})...${colors.reset} `)
              const directGenerated = await generateActivitiesViaDirectLlm(day.rawContent, selectedModel)
              if (directGenerated && directGenerated.length > 0) {
                llmActivities = directGenerated
                process.stdout.write(`${colors.green}OK (получено ${directGenerated.length} блоков)${colors.reset}\n`)
              }
              else {
                throw new Error('LLM не вернул распознанных активностей')
              }
            }
            catch (directErr) {
              process.stdout.write(`${colors.yellow}Ошибка прямого LLM: ${getErrorMessage(directErr)}. Пробую серверный LLM...${colors.reset}\n`)
              try {
                process.stdout.write(`    ${colors.dim}🤖 Запрос к LLM на сервере...${colors.reset} `)
                const generated = await api.generateDayTemplate(dayId, {
                  prompt: 'Преобразуй этот план дня в структурированные блоки расписания (активности) с точным временем начала и конца, тегами и подробными секциями с описанием.',
                  currentActivities: [],
                  canvasNote: day.rawContent,
                })

                if (Array.isArray(generated) && generated.length > 0) {
                  llmActivities = generated
                  process.stdout.write(`${colors.green}OK (получено ${generated.length} блоков)${colors.reset}\n`)
                }
                else {
                  throw new Error('Пустой ответ от сервера')
                }
              }
              catch (serverLlmErr) {
                process.stdout.write(`${colors.yellow}Серверный LLM: ${getErrorMessage(serverLlmErr)}. Использую встроенный парсер...${colors.reset}\n`)
              }
            }
          }
          else {
            try {
              process.stdout.write(`    ${colors.dim}🤖 Запрос к LLM на сервере...${colors.reset} `)
              const generated = await api.generateDayTemplate(dayId, {
                prompt: 'Преобразуй этот план дня в структурированные блоки расписания (активности) с точным временем начала и конца, тегами и подробными секциями с описанием.',
                currentActivities: [],
                canvasNote: day.rawContent,
              })

              if (Array.isArray(generated) && generated.length > 0) {
                llmActivities = generated
                process.stdout.write(`${colors.green}OK (получено ${generated.length} блоков)${colors.reset}\n`)
              }
              else {
                throw new Error('Пустой ответ от сервера')
              }
            }
            catch (serverLlmErr) {
              process.stdout.write(`${colors.yellow}Серверный LLM: ${getErrorMessage(serverLlmErr)}${colors.reset}\n`)
            }
          }

          if (llmActivities && llmActivities.length > 0) {
            llmCache.set(dayHash, {
              date: new Date().toISOString(),
              model: selectedModel,
              activities: llmActivities,
            })
          }
        }

        if (llmActivities && llmActivities.length > 0) {
          if (rawActivities.length > 0) {
            activitiesToCreate = mergeLlmActivitiesWithRawMarkdown(llmActivities, rawActivities)
          }
          else {
            activitiesToCreate = llmActivities
          }
        }
        else {
          process.stdout.write(`    ${colors.dim}⚙️  Использую встроенный парсер таймлайна...${colors.reset}\n`)
          activitiesToCreate = rawActivities
        }
      }
      else {
        activitiesToCreate = rawActivities
      }

      // Enrich activities with geolocations, uploaded image galleries, note callouts, and matched bookings
      const enrichedActivities: ActivityPayload[] = []
      // Extract location context for the day to ensure accurate geocoding across multi-city trips
      let locationContext = day.baseCity || day.frontmatter?.baseCity || day.frontmatter?.base_city
      const locMatch = day.rawContent.match(/>[ \t]*\*\*(?:Локация|Location):\*\*[ \t]*([^\n]+)/i)
      const dayLocation = day.location || (locMatch ? locMatch[1] : '')
      const arrowSegments = dayLocation.split(/\s*(?:→|->|➔|—|–)\s*/).map(s => s.trim()).filter(Boolean)
      const destinationPart = arrowSegments.length > 1 ? arrowSegments[arrowSegments.length - 1] : ''
      const dayContextText = `${destinationPart} ${dayLocation} ${day.title} ${day.fileName}`
      if (!locationContext) {
        for (const city of tripData.cities) {
          if (new RegExp(`(^|[^\\wа-яёА-ЯЁ])${city}(?![\\wа-яёА-ЯЁ])`, 'iu').test(dayContextText)) {
            locationContext = city
            break
          }
        }
      }
      if (!locationContext && tripData.cities.length > 0) {
        locationContext = tripData.cities[0]
      }

      for (let actIdx = 0; actIdx < activitiesToCreate.length; actIdx++) {
        const act = activitiesToCreate[actIdx]
        try {
          const enriched = await enrichActivityWithMediaAndLocation(
            act,
            imageIndex,
            api,
            createdTrip.id,
            geoCache,
            uploadCache,
            {
              uploadImages: cliOptions.uploadImages,
              geocode: cliOptions.geocode,
              locationContext,
              metroCityContext: dayContextText,
              resolveMetro,
              bookings: createdBookings,
              dayDate: day.date,
              gpxIndex,
              onProgress: (msg) => {
                console.log(`      ${colors.dim}[${actIdx + 1}/${activitiesToCreate.length}] ${msg}${colors.reset}`)
              },
              persistentImageCache,
            },
          )
          enrichedActivities.push(enriched)
        }
        catch (error) {
          recordError(`Обогащение активности «${act.title}»`, error)
          enrichedActivities.push(act)
        }
      }

      const existingDayRecord = existingDays.find(d => d.id === dayId)
      const existingActs = existingDayRecord?.activities || []
      const retainedExistingActivityIds = new Set<string>()

      for (const act of enrichedActivities) {
        try {
          const expectedSectionIds = new Set((act.sections ?? []).map(section => section.id))
          const existingActivity = !overwriteDays
            ? existingActs.find(existing => existing.sections?.some(section => expectedSectionIds.has(section.id)))
            ?? existingActs.find(existing => existing.startTime === act.startTime && existing.title === act.title)
            : undefined
          const activityPayload = {
            dayId,
            title: act.title,
            startTime: act.startTime,
            endTime: act.endTime,
            tag: act.tag,
            sections: convertActivityDocumentLinks(act, targetDir, uploadedDocumentLinks) || [],
          }
          if (existingActivity)
            await api.updateActivity({ id: existingActivity.id, ...activityPayload })
          else
            await api.createActivity(activityPayload)
          if (existingActivity)
            retainedExistingActivityIds.add(existingActivity.id)

          const descSections = act.sections?.filter(s => s.type === 'description') || []
          const attachedNotes = descSections.filter(s => s.isAttached)
          const noteBadge = attachedNotes.length > 0
            ? ` ${colors.magenta}[📌 +${attachedNotes.length} ${attachedNotes.length === 1 ? 'заметка' : 'заметки'}: ${attachedNotes.map(n => n.title || 'Заметка').join(', ')}]${colors.reset}`
            : (descSections.length > 1 ? ` ${colors.magenta}[📝 +${descSections.length - 1} заметка]${colors.reset}` : '')
          const gallerySection = act.sections?.find(s => s.type === 'gallery')
          const galleryBadge = gallerySection?.imageUrls?.length ? ` ${colors.cyan}[📸 ${gallerySection.imageUrls.length} фото]${colors.reset}` : ''
          const geoSection = act.sections?.find(s => s.type === 'geolocation')
          const geoBadge = geoSection?.points?.length ? ` ${colors.green}[📍 ${geoSection.points[0].address || 'Локация'}]${colors.reset}` : ''
          const bookingSection = act.sections?.find(s => s.type === 'booking')
          let bookingBadge = ''
          if (bookingSection?.bookingId) {
            const matchedBooking = createdBookings.find(b => b.id === bookingSection.bookingId)
            if (matchedBooking) {
              const bType = matchedBooking.type === 'hotel' ? 'Отель' : (matchedBooking.type === 'flight' ? 'Билет' : 'Поезд')
              bookingBadge = ` ${colors.blue}[🎫 ${bType}: ${matchedBooking.title}]${colors.reset}`
            }
          }

          totalActivitiesCreated++
          if (gallerySection?.imageUrls?.length) {
            totalImagesUploaded += gallerySection.imageUrls.length
          }
          if (geoSection?.points?.length) {
            totalLocationsGeocoded += geoSection.points.length
          }

          const metroSection = act.sections?.find(s => s.type === 'metro')
          const metroBadge = metroSection?.rides?.length ? ` ${colors.cyan}[🚇 ${metroSection.rides.length} ${metroSection.rides.length === 1 ? 'метро' : 'метро'}]${colors.reset}` : ''
          const busSection = act.sections?.find(s => s.type === 'bus')
          const busBadge = busSection?.rides?.length ? ` ${colors.yellow}[🚌 ${busSection.rides.length} ${busSection.rides.length === 1 ? 'автобус' : 'автобуса'}]${colors.reset}` : ''

          const action = existingActivity ? '↻' : '✔'
          console.log(`    ${colors.green}${action} [${act.startTime}–${act.endTime}]${colors.reset} [${act.tag}] ${act.title}${noteBadge}${bookingBadge}${metroBadge}${busBadge}${geoBadge}${galleryBadge}`)
        }
        catch (actErr) {
          recordError(`Активность «${act.title}»`, actErr)
          console.warn(`    ${colors.yellow}⚠ Активность «${act.title}»: ${getErrorMessage(actErr)}${colors.reset}`)
        }
      }

      if (!overwriteDays) {
        for (const existing of existingActs) {
          const isImporterOwned = existing.sections?.some(
            (section, index) => section.id === stableId('activity-section', existing.startTime, section.type, index),
          )
          if (isImporterOwned && !retainedExistingActivityIds.has(existing.id)) {
            try {
              await api.deleteActivity(existing.id)
              console.log(`    ${colors.dim}🗑 Удалена отсутствующая в vault активность: ${existing.title}${colors.reset}`)
            }
            catch (error) {
              recordError(`Удаление устаревшей активности «${existing.title}»`, error)
            }
          }
        }
      }
    }
  }

  // Persist caches to disk for future runs
  saveGeocodeCache(geoCache)
  saveLlmCache(llmCache)
  saveImageUploadCache(persistentImageCache)
  const savedMessages: string[] = []
  if (geoCache.size > 0)
    savedMessages.push(`${geoCache.size} локаций`)
  if (llmCache.size > 0)
    savedMessages.push(`${llmCache.size} дней ИИ`)
  if (persistentImageCache.size > 0)
    savedMessages.push(`${persistentImageCache.size} фото`)
  if (savedMessages.length > 0) {
    console.log(`\n${colors.dim}💾 Кеши сохранены: ${savedMessages.join(', ')}${colors.reset}`)
  }

  if (importErrors.length > 0) {
    if (!targetTripId) {
      try {
        await api.deleteTrip(createdTrip.id)
        console.error(`  ${colors.yellow}Созданное частично путешествие удалено.${colors.reset}`)
      }
      catch (cleanupError) {
        recordError('Удаление незавершенного путешествия', cleanupError)
      }
    }
    console.error(`\n${colors.bright}${colors.red}Импорт завершен с ошибками (${importErrors.length}):${colors.reset}`)
    for (const error of importErrors)
      console.error(`  ${colors.red}• ${error}${colors.reset}`)
    throw new ImportErrorsError(importErrors.length)
  }

  console.log(`\n${colors.bright}${colors.green}════════════════════════════════════════════════════════════════════${colors.reset}`)
  console.log(`${colors.bright}${colors.green}  ✨ Импорт путешествия успешно завершен!${colors.reset}`)
  console.log(`${colors.bright}${colors.green}════════════════════════════════════════════════════════════════════${colors.reset}`)
  if (importActivities) {
    console.log(`  📊 Создано активностей: ${colors.bright}${totalActivitiesCreated}${colors.reset}`)
    if (totalImagesUploaded > 0)
      console.log(`  📸 Загружено фото:       ${colors.cyan}${totalImagesUploaded}${colors.reset}`)
    if (totalLocationsGeocoded > 0)
      console.log(`  📍 Локаций на карте:     ${colors.green}${totalLocationsGeocoded}${colors.reset}`)
  }
  if (totalDocumentsUploaded > 0) {
    console.log(`  📁 Загружено документов: ${colors.green}${totalDocumentsUploaded}${colors.reset}`)
  }
  const clientUrl = cliOptions.apiUrl.includes('localhost')
    ? cliOptions.apiUrl.replace(/:\d+$/, ':5173')
    : cliOptions.apiUrl.replace('-api.', '.')

  console.log(`  🌐 Откройте путешествие:  ${colors.bright}${colors.cyan}${clientUrl}/trips/${createdTrip.id}${colors.reset}\n`)
}

import type { ActivityPayload, ActivitySection, Booking, CliOptions, ImportPlan, ImportPlanDay } from '../types'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { colors } from '../config/colors'
import { loadEnvIfAvailable } from '../config/env'
import { loadImporterConfig } from '../config/loader'
import { ApiClient } from '../lib/api-client'
import { clearCache, getCacheStats, loadGeocodeCache } from '../lib/cache'
import { loadCityMappingManifest } from '../lib/city-mapping'
import { formatGeocodeStatsDetails } from '../lib/geocode'
import { buildGeocodePlan } from '../lib/geocode-plan'
import { seedGeocodeCacheFromEmbedded } from '../lib/geocode-seed'
import {
  applyImportPlan,
  buildImportPlan,
  formatPlanStatsLines,
  getDefaultPlanPath,
  listImportPlans,
  loadImportPlan,
  resolveTripSettings,
  saveImportPlan,
} from '../lib/import-plan'
import { resolveCityIds } from '../lib/import-trip'
import { createMetroActivityResolver } from '../lib/metro-resolver'
import { plural } from '../lib/plural'
import { writeImportReport } from '../lib/report'
import { getErrorMessage } from '../lib/value-guards'
import { parseActivitiesFromMarkdown } from '../parsers/activity'
import { parseObsidianTripFolder } from '../parsers/vault'
import { browsePlan } from '../tui/itinerary'
import { withProgress } from '../tui/progress'
import { configureTui } from '../tui/screen'
import {
  printValidationReport,
  resolveValidationScopeContext,
  validateObsidianVault,
} from '../validator'
import { parseCliArgs } from './args'
import {
  promptForApplyPreparedPlan,
  promptForContinueToImport,
  promptForCredentials,
  promptForExecutionMode,
  promptForGeoCity,
  promptForInteractiveOptions,
  promptForPlanFile,
  promptForTargetDirectory,
  promptForTargetTrip,
} from './prompts'

export class ImportErrorsError extends Error {
  constructor(count: number) {
    super(`Импорт не завершен полностью: ${count} ошибок`)
    this.name = 'ImportErrorsError'
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} Б`
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(1)} КБ`
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`
}

function findActivitySection<T extends ActivitySection['type']>(act: ActivityPayload, type: T): Extract<ActivitySection, { type: T }> | undefined {
  return (act.sections ?? []).find((section): section is Extract<ActivitySection, { type: T }> => section.type === type)
}

function formatActivityBadges(act: ActivityPayload, bookings: Booking[]): string {
  const sections = act.sections ?? []
  const descSections = sections.filter(s => s.type === 'description')
  const attachedNotes = descSections.filter(s => s.isAttached)
  const noteBadge = attachedNotes.length > 0
    ? ` ${colors.magenta}[📌 +${attachedNotes.length} ${attachedNotes.length === 1 ? 'заметка' : 'заметки'}: ${attachedNotes.map(n => n.title || 'Заметка').join(', ')}]${colors.reset}`
    : (descSections.length > 1 ? ` ${colors.magenta}[📝 +${descSections.length - 1} заметка]${colors.reset}` : '')
  const gallerySection = findActivitySection(act, 'gallery')
  const photoCount = (gallerySection?.imageUrls?.length ?? 0) + (gallerySection?.localImagePaths?.length ?? 0)
  const galleryBadge = photoCount > 0 ? ` ${colors.cyan}[📸 ${photoCount} фото]${colors.reset}` : ''
  const geoSection = findActivitySection(act, 'geolocation')
  const geoBadge = geoSection?.points?.length ? ` ${colors.green}[📍 ${geoSection.points[0].address || 'Локация'}]${colors.reset}` : ''
  const bookingSection = findActivitySection(act, 'booking')
  let bookingBadge = ''
  if (bookingSection?.bookingId) {
    const matchedBooking = bookings.find(b => b.id === bookingSection.bookingId)
    if (matchedBooking) {
      const bType = matchedBooking.type === 'hotel' ? 'Отель' : (matchedBooking.type === 'flight' ? 'Билет' : 'Поезд')
      bookingBadge = ` ${colors.blue}[🎫 ${bType}: ${matchedBooking.title}]${colors.reset}`
    }
  }
  const metroSection = findActivitySection(act, 'metro')
  const metroBadge = metroSection?.rides?.length ? ` ${colors.cyan}[🚇 ${metroSection.rides.length} метро]${colors.reset}` : ''
  const busSection = findActivitySection(act, 'bus')
  const busBadge = busSection?.rides?.length ? ` ${colors.yellow}[🚌 ${busSection.rides.length} ${busSection.rides.length === 1 ? 'автобус' : 'автобуса'}]${colors.reset}` : ''
  return `${noteBadge}${bookingBadge}${metroBadge}${busBadge}${geoBadge}${galleryBadge}`
}

function countPlanDayPhotos(day: ImportPlanDay): number {
  let count = 0
  for (const act of day.activities) {
    for (const section of act.sections ?? []) {
      if (section.type === 'gallery')
        count += (section.imageUrls?.length ?? 0) + (section.localImagePaths?.length ?? 0)
    }
  }
  return count
}

function printPlanPreview(plan: ImportPlan, options: { detailed: boolean, savedPlanPath?: string }): void {
  console.log(`\n${colors.bright}${colors.cyan}════════════════════════════════════════════════════════════════════${colors.reset}`)
  console.log(`${colors.bright}${colors.cyan}    🧩 ПОДГОТОВЛЕННЫЙ ПЛАН ИМПОРТА (на сервер ничего не записано)${colors.reset}`)
  console.log(`${colors.bright}${colors.cyan}════════════════════════════════════════════════════════════════════${colors.reset}`)
  for (const line of formatPlanStatsLines(plan))
    console.log(line)

  const bookings = plan.sections.bookings?.bookings ?? []
  if (options.detailed && plan.days.length > 0) {
    console.log(`\n${colors.bright}📅 ПОСУТОЧНОЕ РАСПИСАНИЕ (${plan.days.length} дн.):${colors.reset}`)
    for (const day of plan.days) {
      const photos = countPlanDayPhotos(day)
      const metaLabel = day.meta.length > 0 ? ` • ${day.meta.length} инфо` : ''
      const photoLabel = photos > 0 ? ` • ${photos} фото` : ''
      console.log(`\n  ${colors.bright}[День ${day.dayNumber}] ${day.title}${colors.reset} ${colors.dim}(${day.activities.length} акт.${metaLabel}${photoLabel})${colors.reset}`)
      for (const act of day.activities)
        console.log(`    ${colors.green}✔${colors.reset} [${act.startTime}–${act.endTime}] [${act.tag}] ${act.title}${formatActivityBadges(act, bookings)}`)
    }
  }

  if (options.savedPlanPath) {
    console.log(`\n  💾 План сохранён: ${colors.cyan}${options.savedPlanPath}${colors.reset}`)
    console.log(`  ${colors.dim}Загрузить позже: bun run src/run.ts --apply --plan ${options.savedPlanPath}${colors.reset}`)
  }
  console.log('')
}

export async function runImport(): Promise<void> {
  loadEnvIfAvailable()
  const cliOptions = parseCliArgs()
  configureTui(!!(cliOptions.nonInteractive || cliOptions.plain))
  loadImporterConfig(cliOptions.configPath)

  if (cliOptions.prepare && cliOptions.apply)
    throw new Error('Опции --prepare и --apply взаимоисключающие: подготовка плана и его загрузка — разные шаги.')

  if (cliOptions.cacheStats) {
    console.log('Кеши импортера:')
    for (const info of getCacheStats()) {
      if (!info.exists) {
        console.log(`  • ${info.label}: нет файла (${info.path})`)
        continue
      }
      const entries = info.entries === null ? '' : `, записей: ${info.entries}`
      console.log(`  • ${info.label}: ${formatBytes(info.sizeBytes)}${entries} — ${info.path}`)
    }
    return
  }
  if (cliOptions.clearCache) {
    const results = clearCache(cliOptions.clearCache)
    for (const result of results)
      console.log(`  ${result.removed ? '✔ Удалён' : '• Нет файла'}: ${result.kind} (${result.path})`)
    return
  }

  const startedAt = new Date().toISOString()

  console.log(`\n${colors.bright}${colors.cyan}════════════════════════════════════════════════════════════════════${colors.reset}`)
  console.log(`${colors.bright}${colors.cyan}    🛫 Obsidian ➔ Trip Scheduler Import Tool (Advanced)${colors.reset}`)
  console.log(`${colors.bright}${colors.cyan}════════════════════════════════════════════════════════════════════${colors.reset}\n`)

  if (cliOptions.apply) {
    await runApplyFromPlan(cliOptions, startedAt)
    return
  }

  const targetDir = await promptForTargetDirectory(cliOptions.dir)

  let runValidation = cliOptions.validate
  let mode: 'import' | 'prepare' = cliOptions.prepare ? 'prepare' : 'import'

  if (!cliOptions.validate && !cliOptions.dryRun && !cliOptions.checkMetro && !cliOptions.nonInteractive && !cliOptions.prepare) {
    const chosenMode = await promptForExecutionMode()
    if (chosenMode === 'validate') {
      runValidation = true
    }
    else if (chosenMode === 'dry-run') {
      cliOptions.dryRun = true
    }
    else if (chosenMode === 'apply') {
      await runApplyFromPlan(cliOptions, startedAt)
      return
    }
    else if (chosenMode === 'prepare') {
      mode = 'prepare'
    }
    else {
      mode = 'import'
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
    const slug = tripData.shareSlug
    if (!cliOptions.cityMappingPath && slug && /^[a-z0-9_-]+$/i.test(slug)) {
      const mappingPath = resolve(import.meta.dir, '../../city-mappings', `${slug}.json`)
      if (existsSync(mappingPath)) {
        cliOptions.cityMappingPath = mappingPath
        console.log(`Используются соответствия городов из city-mappings/${slug}.json`)
      }
    }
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
    cacheOnly,
    force,
  } = await promptForInteractiveOptions(cliOptions, tripData, { prepareOnly: mode === 'prepare' })

  if (importTripMeta) {
    const { status, visibility } = resolveTripSettings(tripData, cliOptions)
    console.log(`  • Статус и видимость: ${status} · ${visibility}`)
  }

  const hasDirectLlmKey = !!(process.env.AI_HUBMIX_KEY || process.env.OPENAI_API_KEY)
  const checklistItemsCount = tripData.checklistContent.items?.length || 0
  const documentsCount = tripData.documents?.length || 0
  const metaBadgesCount = tripData.days.reduce((acc, day) => acc + day.meta.length, 0)
  const llmKeyWarning = importActivities && useLlm && !hasDirectLlmKey
    ? '⚠ Ключ AI_HUBMIX/OPENAI_API_KEY не задан: Для дней без кеша будет использован встроенный парсер.'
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
        const folderStr = doc.folderPath.length ? ` [Папка: ${doc.folderPath.join(' / ')}]` : ''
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

    if (importActivities) {
      const cityAliases = cliOptions.cityMappingPath ? loadCityMappingManifest(cliOptions.cityMappingPath).aliases : {}
      const dryRunCache = loadGeocodeCache()
      seedGeocodeCacheFromEmbedded(tripData.days, dryRunCache, tripData.cities, cityAliases)
      const { items, summary } = buildGeocodePlan(tripData.days, dryRunCache, {
        geocode: cliOptions.geocode,
        cities: tripData.cities,
        cityAliases,
      })
      console.log(`\n${colors.bright}📍 Отчёт по геокодингу (без сетевых запросов):${colors.reset}`)
      console.log(`  • Всего локаций:          ${summary.total}`)
      console.log(`  • Координаты из ссылок:   ${summary.embedded}`)
      console.log(`  • Возьмутся из кеша:      ${summary.cache}`)
      console.log(`  • Кешированные промахи:   ${summary.cacheNegative}`)
      console.log(`  • Потребуют сети:         ${summary.network + summary.networkExpired}${summary.networkExpired > 0 ? ` (из них просрочено: ${summary.networkExpired})` : ''}`)
      if (summary.disabled > 0)
        console.log(`  • Геокодинг отключён:     ${summary.disabled}`)
      if (summary.connect > 0)
        console.log(`  • Служебные connect:      ${summary.connect}`)
      const networkItems = items.filter(item => item.status === 'network' || item.status === 'network-expired')
      if (networkItems.length > 0) {
        console.log(`  ${colors.yellow}Уйдут в сеть (${networkItems.length}):${colors.reset}`)
        for (const item of networkItems.slice(0, 20))
          console.log(`    • [День ${item.dayNumber}] ${item.name}${item.context ? ` (${item.context})` : ''}`)
        if (networkItems.length > 20)
          console.log(`    ${colors.dim}... и ещё ${networkItems.length - 20}${colors.reset}`)
      }
      const missingItems = items.filter(item => item.status === 'cache-negative')
      if (missingItems.length > 0) {
        console.log(`  ${colors.dim}Нет координат по кешу (${missingItems.length}):${colors.reset}`)
        for (const item of missingItems.slice(0, 10))
          console.log(`    ${colors.dim}• [День ${item.dayNumber}] ${item.name}${item.context ? ` (${item.context})` : ''}${colors.reset}`)
        if (missingItems.length > 10)
          console.log(`    ${colors.dim}... и ещё ${missingItems.length - 10}${colors.reset}`)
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
  let cityAliases: Record<string, string> = {}
  if (importTripMeta) {
    try {
      const manifest = loadCityMappingManifest(cliOptions.cityMappingPath)
      cityAliases = manifest.aliases
      console.log(`\n${colors.dim}🌍 Сверка городов с каталогом...${colors.reset}`)
      cityIds = await resolveCityIds(tripData.cities, api, {
        cityMappings: manifest.mappings,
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
  else if (cliOptions.cityMappingPath) {
    cityAliases = loadCityMappingManifest(cliOptions.cityMappingPath).aliases
  }

  // Подготовка: LLM, геокодинг и сборка активностей — без записи в Trip Scheduler
  console.log(`\n${colors.dim}🧩 Подготовка импорта: LLM, геокодинг и сборка активностей (без записи на сервер)...${colors.reset}`)
  const plan = await withProgress(tripData.title, tripData.days.length, true, ({ onLog, onDay }) => buildImportPlan(targetDir, {
    tripData,
    modules: {
      tripMeta: importTripMeta,
      days: importDays,
      activities: importActivities,
      checklists: importChecklists,
      notes: importNotes,
      sections: importSections,
      documents: importDocuments,
    },
    useLlm,
    llmModel: selectedModel,
    cacheOnly,
    forceDays: force,
    geocode: cliOptions.geocode,
    uploadImages: cliOptions.uploadImages,
    status: cliOptions.status,
    visibility: cliOptions.visibility,
    cityAliases,
    cityIds,
    resolveMetro,
    onLog,
    onDay,
  }))

  let savedPlanPath: string | undefined
  try {
    savedPlanPath = saveImportPlan(cliOptions.planPath ? resolve(cliOptions.planPath) : getDefaultPlanPath(plan.trip), plan)
  }
  catch (error) {
    console.warn(`\n${colors.yellow}⚠ Не удалось сохранить подготовленный план: ${getErrorMessage(error)}${colors.reset}`)
  }

  const viewed = mode === 'prepare' && await browsePlan(plan, act => formatActivityBadges(act, plan.sections.bookings?.bookings ?? []))
  printPlanPreview(plan, { detailed: mode === 'prepare' && !viewed, savedPlanPath })

  if (mode === 'prepare') {
    if (cliOptions.nonInteractive)
      return
    const shouldApplyNow = await promptForApplyPreparedPlan(savedPlanPath ?? getDefaultPlanPath(plan.trip))
    if (!shouldApplyNow) {
      console.log(`\n${colors.cyan}ℹ️  План сохранён. Загрузка отложена: используйте --apply --plan <path>.${colors.reset}\n`)
      return
    }
  }

  await uploadPreparedPlan(plan, api, cliOptions, startedAt)
}

async function runApplyFromPlan(cliOptions: CliOptions, startedAt: string): Promise<void> {
  let planPath = cliOptions.planPath
  if (!planPath) {
    if (cliOptions.nonInteractive)
      throw new Error('Для режима --apply укажите --plan <path> с подготовленным планом импорта.')
    planPath = await promptForPlanFile(listImportPlans())
  }

  let plan: ImportPlan
  try {
    plan = loadImportPlan(planPath)
    Object.assign(plan.trip, resolveTripSettings(plan.trip, cliOptions))
  }
  catch (error) {
    console.error(`${colors.red}❌ ${getErrorMessage(error)}${colors.reset}`)
    process.exit(1)
  }

  console.log(`\n${colors.dim}📦 Загружен подготовленный план:${colors.reset} ${colors.bright}${plan.trip.title}${colors.reset} ${colors.dim}• ${plan.days.length} дн. • ${plan.stats.activities} акт. • создан ${plan.createdAt}${colors.reset}`)
  console.log(`  ${colors.dim}Файл: ${planPath}${colors.reset}`)
  if (plan.modules.tripMeta)
    console.log(`  • Статус и видимость: ${plan.trip.status} · ${plan.trip.visibility}`)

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

  if (plan.modules.tripMeta && plan.trip.cityIds === undefined) {
    try {
      const manifest = loadCityMappingManifest(cliOptions.cityMappingPath)
      console.log(`\n${colors.dim}🌍 Сверка городов с каталогом...${colors.reset}`)
      plan.trip.cityIds = await resolveCityIds(plan.trip.cities, api, {
        cityMappings: manifest.mappings,
        resolveCity: cliOptions.nonInteractive ? undefined : promptForGeoCity,
        onLog: message => console.log(`  ${colors.dim}${message}${colors.reset}`),
      })
      console.log(`  ${colors.green}✔ Города сопоставлены: ${plan.trip.cityIds.length}${colors.reset}`)
    }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`\n${colors.red}❌ Города не сопоставлены; загрузка не начата: ${message}${colors.reset}`)
      process.exit(1)
    }
  }

  await uploadPreparedPlan(plan, api, cliOptions, startedAt)
}

async function uploadPreparedPlan(plan: ImportPlan, api: ApiClient, cliOptions: CliOptions, startedAt: string): Promise<void> {
  let targetTripId = cliOptions.tripId
  let overwriteDays = cliOptions.daysOverwrite ?? false

  if (!targetTripId && !cliOptions.nonInteractive) {
    const targetSelection = await promptForTargetTrip(api, cliOptions.tripId, plan.trip.title)
    targetTripId = targetSelection.tripId
    overwriteDays = targetSelection.overwriteDays
  }

  const result = await withProgress(plan.trip.title, plan.stats.activities, false, ({ onLog, activity }) => applyImportPlan(plan, {
    transport: api,
    targetTripId,
    overwriteDays,
    onLog,
    onActivity: (event) => {
      activity(`День ${event.day.dayNumber} · ${event.activity.title}`, event.action === 'failed')
      const badges = formatActivityBadges({ ...event.activity, sections: event.sections }, plan.sections.bookings?.bookings ?? [])
      const action = event.action === 'updated' ? '↻' : event.action === 'created' ? '✔' : '⚠'
      const actionColor = event.action === 'failed' ? colors.yellow : colors.green
      const errorText = event.error ? ` ${colors.yellow}⚠ ${event.error}${colors.reset}` : ''
      onLog(`    ${actionColor}${action} [${event.activity.startTime}–${event.activity.endTime}]${colors.reset} [${event.activity.tag}] ${event.activity.title}${badges}${errorText}`)
    },
  }))

  if (cliOptions.reportPath) {
    try {
      const reportPath = writeImportReport(cliOptions.reportPath, {
        status: result.errors.length > 0 ? 'failed' : 'ok',
        startedAt,
        finishedAt: new Date().toISOString(),
        tripId: result.tripId || undefined,
        tripTitle: plan.trip.title,
        days: { total: plan.days.length, created: result.daysCreated, updated: 0 },
        activities: {
          total: result.activitiesCreated + result.activitiesUpdated + result.activitiesFailed,
          created: result.activitiesCreated,
          updated: result.activitiesUpdated,
          failed: result.activitiesFailed,
        },
        notes: result.notesCreated,
        images: { uploaded: result.imagesUploaded, cached: result.imagesCached, inActivities: result.imagesInActivities },
        documentsUploaded: result.documentsUploaded,
        locationsOnMap: result.locationsOnMap,
        geocode: plan.options.geocode ? plan.stats.geocode : undefined,
        llm: plan.stats.llm,
        errors: [...result.errors],
      })
      console.log(`  📝 Отчёт импорта сохранён: ${reportPath}`)
    }
    catch (reportErr) {
      console.warn(`  ${colors.yellow}⚠ Не удалось сохранить отчёт импорта: ${getErrorMessage(reportErr)}${colors.reset}`)
    }
  }

  if (result.errors.length > 0) {
    console.error(`\n${colors.bright}${colors.red}Импорт завершен с ошибками (${result.errors.length}):${colors.reset}`)
    for (const error of result.errors)
      console.error(`  ${colors.red}• ${error}${colors.reset}`)
    throw new ImportErrorsError(result.errors.length)
  }

  console.log(`\n${colors.bright}${colors.green}════════════════════════════════════════════════════════════════════${colors.reset}`)
  console.log(`${colors.bright}${colors.green}  ✨ Импорт путешествия успешно завершен!${colors.reset}`)
  console.log(`${colors.bright}${colors.green}════════════════════════════════════════════════════════════════════${colors.reset}`)
  if (plan.modules.activities) {
    console.log(`  📊 Создано активностей: ${colors.bright}${result.activitiesCreated}${colors.reset}${result.activitiesUpdated > 0 ? ` (обновлено: ${colors.cyan}${result.activitiesUpdated}${colors.reset}${result.activitiesFailed > 0 ? `, ошибок: ${colors.red}${result.activitiesFailed}${colors.reset}` : ''})` : ''}`)
    if (result.imagesInActivities > 0)
      console.log(`  📸 Изображения:          ${colors.cyan}${result.imagesInActivities}${colors.reset} в галереях активностей${result.imagesUploaded > 0 || result.imagesCached > 0 ? ` (загружено: ${result.imagesUploaded}, из кеша: ${result.imagesCached})` : ''}`)
    if (result.locationsOnMap > 0)
      console.log(`  📍 Локаций на карте:     ${colors.green}${result.locationsOnMap}${colors.reset}`)
    if (plan.options.geocode && plan.stats.geocode)
      console.log(`  📍 Геокодинг:            ${formatGeocodeStatsDetails(plan.stats.geocode)}`)
    console.log(`  🤖 LLM:                  ${plan.stats.llm.fromCache} из кеша, ${plan.stats.llm.generated} через LLM, ${plan.stats.llm.fallback} встроенным парсером`)
  }
  if (result.documentsUploaded > 0) {
    console.log(`  📁 Загружено документов: ${colors.green}${result.documentsUploaded}${colors.reset}`)
  }
  const clientUrl = cliOptions.apiUrl.includes('localhost')
    ? cliOptions.apiUrl.replace(/:\d+$/, ':5173')
    : cliOptions.apiUrl.replace('-api.', '.')

  console.log(`  🌐 Откройте путешествие:  ${colors.bright}${colors.cyan}${clientUrl}/trips/${result.tripId}${colors.reset}\n`)
}

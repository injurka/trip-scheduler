import type { Booking } from '../types'
import type {
  DayValidationSummary,
  UnparsedActivityCandidate,
  ValidatedActivitySummary,
  ValidationIssue,
  ValidationReport,
  ValidationScopeContext,
} from './types'
import { existsSync, readdirSync, readFileSync, statSync } from '#platform'
import { basename, isAbsolute, join, relative, resolve } from '#platform'
import { buildImageIndex } from '../lib/image-indexer'
import { normalizeIframeLineBreaks, parseActivitiesFromMarkdown } from '../parsers/activity'
import { parseObsidianBookings } from '../parsers/booking'
import { parseObsidianChecklists } from '../parsers/checklist'
import { parseDayMetaFromMarkdown } from '../parsers/day-meta'
import { parseObsidianDocuments } from '../parsers/document'
import { parseObsidianFinances } from '../parsers/finances'
import { extractLocationsFromText } from '../parsers/location'
import {
  extractCities,
  extractDayDescription,
  extractDayTitle,
  extractDetailedDescription,
  extractShortDescription,
  extractTags,
  parseDayFrontmatter,
  parseTripFrontmatter,
} from '../parsers/vault'

/**
 * Основной движок глубокой валидации и диагностики Obsidian Travel Vault.
 */
export function validateObsidianVault(context: ValidationScopeContext, startDateStr?: string): ValidationReport {
  const issues: ValidationIssue[] = []
  const tripRoot = context.tripRootPath

  // 1. Построение индекса медиа-файлов
  const imageIndex = buildImageIndex(tripRoot)

  // 2. Валидация корневого файла и структуры хаба
  let rootNoteContent = ''
  let extractedTitle = basename(tripRoot).replace(/^[–—\-]+\s*/, '').trim()
  let descriptionShort = ''
  let detailedDescription = ''

  const rootEntries = readdirSync(tripRoot, { withFileTypes: true })
  const rootMdFiles = rootEntries.filter(e => e.isFile() && e.name.endsWith('.md'))

  // Ищем корневой хаб-файл (<Название>.md)
  let hubFile = rootMdFiles.find((f) => {
    const base = f.name.replace(/\.md$/, '').toLowerCase()
    return base === extractedTitle.toLowerCase() || base.includes(extractedTitle.toLowerCase())
  })

  if (!hubFile && rootMdFiles.length > 0) {
    hubFile = rootMdFiles[0]
  }

  if (hubFile) {
    const hubPath = join(tripRoot, hubFile.name)
    rootNoteContent = readFileSync(hubPath, 'utf-8')

    // Проверяем H1 заголовок
    const titleMatch = rootNoteContent.match(/^#\s*(?:Концепция маршрута:\s*)?[«"']?([^»"'\n(]+)[»"']?/m)
    if (titleMatch && titleMatch[1].trim()) {
      extractedTitle = titleMatch[1].trim()
    }
    else {
      issues.push({
        severity: 'warning',
        category: 'hub',
        file: hubFile.name,
        message: 'В корневом файле не найден заголовок первого уровня `# <Название>`.',
        recommendation: `Добавьте строку \`# ${extractedTitle}\` в начало файла.`,
      })
    }

    // Проверяем краткое описание
    const hasShortSection = /(?:^|\n)##\s*(?:[\p{Emoji}\p{Symbol}\p{Punctuation}\s]*)(?:Краткое\s+описание|Summary|Short\s+Description)/iu.test(rootNoteContent)
    if (!hasShortSection) {
      issues.push({
        severity: 'warning',
        category: 'hub',
        file: hubFile.name,
        message: 'Раздел «## 📝 Краткое описание» отсутствует.',
        recommendation: 'Добавьте раздел `## 📝 Краткое описание` с 2–4 емкими предложениями об экспедиции для карточки в веб-интерфейсе.',
      })
    }

    descriptionShort = extractShortDescription(rootNoteContent, [])
    detailedDescription = extractDetailedDescription(rootNoteContent, extractedTitle)

    const cover = parseTripFrontmatter(rootNoteContent).cover
    if (cover && !/^https?:\/\//i.test(cover)) {
      const coverPath = isAbsolute(cover) ? resolve(cover) : resolve(tripRoot, cover)
      const relativeCoverPath = relative(tripRoot, coverPath)
      if (relativeCoverPath.startsWith('..') || isAbsolute(relativeCoverPath) || !existsSync(coverPath)) {
        issues.push({
          severity: 'warning',
          category: 'media',
          file: hubFile.name,
          message: `Локальная обложка не найдена или находится вне папки путешествия: ${cover}.`,
          recommendation: 'Укажите существующий vault-relative путь внутри папки путешествия или HTTPS URL.',
        })
      }
    }
  }
  else {
    issues.push({
      severity: 'warning',
      category: 'hub',
      message: `В корне папки не найден мастер-файл путешествия (${extractedTitle}.md).`,
      recommendation: `Создайте файл ${extractedTitle}.md с концепцией тура и разделом «## 📝 Краткое описание».`,
    })
  }

  // 3. Поиск папки маршрутного плана (02 - Маршрутный план)
  let daysDirPath = ''
  const planDirNames = ['02 - Маршрутный план', 'Маршрутный план', '02 - Plan', 'Plan', 'Days', '02 - Дни']

  for (const name of planDirNames) {
    const checkPath = join(tripRoot, name)
    if (existsSync(checkPath) && statSync(checkPath).isDirectory()) {
      daysDirPath = checkPath
      break
    }
  }

  // Если корень сам является папкой с днями
  if (!daysDirPath) {
    const directDayFiles = rootEntries.filter(e => e.isFile() && /^(?:\d{1,2}|day|день)/i.test(e.name) && e.name.endsWith('.md'))
    if (directDayFiles.length > 0) {
      daysDirPath = tripRoot
    }
  }

  // Если дней все еще нет, ищем в подпапках
  if (!daysDirPath) {
    for (const entry of rootEntries) {
      if (entry.isDirectory()) {
        const subDirPath = join(tripRoot, entry.name)
        try {
          const subFiles = readdirSync(subDirPath)
          if (subFiles.some(f => /^(?:\d{1,2}|day|день)/i.test(f) && f.endsWith('.md'))) {
            daysDirPath = subDirPath
            break
          }
        }
        catch {
          // ignore
        }
      }
    }
  }

  if (!daysDirPath) {
    issues.push({
      severity: 'error',
      category: 'structure',
      message: 'Папка с дневными планами маршрута («02 - Маршрутный план») не найдена!',
      recommendation: 'Создайте папку `02 - Маршрутный план` и поместите в нее файлы `01 ...md`, `02 ...md`.',
    })
  }

  // 4. Валидация дней маршрута
  const daySummaries: DayValidationSummary[] = []
  const frontmatter = parseTripFrontmatter(rootNoteContent)
  if (frontmatter.slug && (
    frontmatter.slug.length < 3
    || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(frontmatter.slug)
    || /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(frontmatter.slug)
  )) {
    issues.push({
      severity: 'error',
      category: 'hub',
      file: hubFile?.name,
      message: `Некорректный slug в frontmatter: ${frontmatter.slug}.`,
      recommendation: 'Используйте от 3 до 80 символов: латинские строчные буквы и цифры, слова разделяйте дефисом (например, `taiwan-2026`).',
    })
  }
  if (frontmatter.slug && frontmatter.slug.length > 80) {
    issues.push({
      severity: 'error',
      category: 'hub',
      file: hubFile?.name,
      message: 'Slug в frontmatter длиннее 80 символов.',
      recommendation: 'Сократите slug до 80 символов.',
    })
  }
  let explicitStartDate = startDateStr || frontmatter.startDate

  if (!explicitStartDate) {
    const flightsFile = join(tripRoot, '03 - Бронирования', 'Авиаперелеты.md')
    if (existsSync(flightsFile)) {
      const flightContent = readFileSync(flightsFile, 'utf-8')
      const flightDateMatch = flightContent.match(/(?:отправления|вылет|даты[^\n]*полета)[^\n]*?(\d{4}-\d{2}-\d{2})/i)
        || flightContent.match(/(\d{4}-\d{2}-\d{2})/i)
      if (flightDateMatch) {
        explicitStartDate = flightDateMatch[1]
      }
    }
  }

  const startDate = explicitStartDate ? new Date(explicitStartDate) : new Date()

  if (daysDirPath) {
    const dayFiles = readdirSync(daysDirPath).filter(f => f.endsWith('.md'))
    const dayNumberSet = new Set<number>()

    for (const fileName of dayFiles) {
      const filePath = join(daysDirPath, fileName)
      const content = readFileSync(filePath, 'utf-8')
      const fileNameWithoutExt = fileName.replace(/\.md$/, '')

      if (fileNameWithoutExt === 'Маршрутный план' || fileNameWithoutExt.toLowerCase() === 'plan') {
        continue
      }

      const dayFm = parseDayFrontmatter(content)
      const dayNumberMatch = fileName.match(/^(?:0*(\d{1,2})|[дd](\d{1,2})|day\s*(\d{1,2}))/i)
      const dayNumber = dayFm.day ?? (
        dayNumberMatch
          ? Number.parseInt(dayNumberMatch[1] || dayNumberMatch[2] || dayNumberMatch[3], 10)
          : (daySummaries.length + 1)
      )

      // Проверка дубликатов номеров дней
      if (dayNumberSet.has(dayNumber)) {
        issues.push({
          severity: 'warning',
          category: 'days',
          file: fileName,
          message: `Дубликат номера дня: День ${dayNumber} уже встречался в другом файле.`,
          recommendation: 'Проверьте нумерацию файлов в папке `02 - Маршрутный план`.',
        })
      }
      dayNumberSet.add(dayNumber)

      const title = dayFm.title || extractDayTitle(fileNameWithoutExt, dayNumber)
      const dayDescription = extractDayDescription(content, dayFm)
      const rawContent = normalizeIframeLineBreaks(content)

      let dateStr: string
      if (dayFm.date) {
        dateStr = dayFm.date
      }
      else {
        const dayDate = new Date(startDate)
        dayDate.setDate(dayDate.getDate() + (dayNumber - 1))
        dateStr = dayDate.toISOString().split('T')[0]
      }

      const dayMeta = parseDayMetaFromMarkdown(rawContent)
      const activities = parseActivitiesFromMarkdown(rawContent)

      // Проверка шапки дня
      const dayIssues: ValidationIssue[] = []
      const minuteOfDay = (clock: string) => {
        const [hours, minutes] = clock.split(':').map(Number)
        return hours * 60 + minutes
      }
      const timeline = activities.map((activity) => {
        const start = minuteOfDay(activity.startTime)
        let end = minuteOfDay(activity.endTime)
        if (end < start)
          end += 24 * 60
        return { activity, start, end }
      }).sort((a, b) => a.start - b.start)
      for (let i = 0; i < timeline.length; i++) {
        for (let j = i + 1; j < timeline.length && timeline[j].start < timeline[i].end; j++) {
          const first = timeline[i].activity
          const second = timeline[j].activity
          dayIssues.push({
            severity: 'warning',
            category: 'timeline',
            file: fileName,
            message: `Пересечение активностей: ${first.startTime}–${first.endTime} «${first.title}» и ${second.startTime}–${second.endTime} «${second.title}».`,
            recommendation: 'Проверьте исходные таймкоды. Импортер сохраняет указанное расписание и не исправляет его автоматически.',
          })
        }
      }
      const hasFmHighlight = Boolean(dayFm.highlight || dayFm.description)
      const hasPhase = hasFmHighlight || />[ \t]*\*\*(?:Фаза тура|Фаза|Phase):\*\*/i.test(content)
      const hasHighlight = hasFmHighlight || />[ \t]*\*\*(?:Ключевой хайлайт|Хайлайт дня|Хайлайты|Хайлайт|Highlight):\*\*/i.test(content)

      if (!hasPhase && !hasHighlight) {
        if (!dayDescription) {
          dayIssues.push({
            severity: 'warning',
            category: 'days',
            file: fileName,
            message: 'В свойствах дня (frontmatter) или в шапке отсутствуют параметры описания (`highlight`/`description`), описание дня не сформировано.',
            recommendation: 'Добавьте в frontmatter свойство `highlight: ...` (или в цитату шапки `> **Ключевой хайлайт:** ...`) для заполнения описания дня в расписании.',
          })
        }
        else {
          dayIssues.push({
            severity: 'info',
            category: 'days',
            file: fileName,
            message: 'В свойствах дня не используются стандартные свойства frontmatter (`highlight`) или теги `> **Ключевой хайлайт:**` (использован резервный источник описания).',
            recommendation: 'Для соответствия стандарту оформите свойства дня через frontmatter (`highlight: ...`) или цитату `> **Ключевой хайлайт:** ...`.',
          })
        }
      }

      // Проверка структуры активностей и поиск нераспознанных кандидатов
      const unparsedCandidates: UnparsedActivityCandidate[] = []
      const lines = content.split('\n')

      // Находим границу секции финансов
      let finIndex = lines.length
      for (let i = 0; i < lines.length; i++) {
        if (/^##\s*(?:💰\s*)?Финансовые затраты/i.test(lines[i])) {
          finIndex = i
          break
        }
      }

      const officialTimeRegex = /^[*-]\s*\*\*(\d{1,2}:\d{2})\+?\s*(?:[-–—]\s*(\d{1,2}:\d{2}))?\+?\*\*\s*(?:[-–—:]\s*)?(.*)$/
      const looseTimePattern = /^\s*(?:[*-]\s*)?(?:\*\*)?(\d{1,2}[:.]\d{2})\s*(?:[-–—]\s*(\d{1,2}[:.]\d{2}))?(?:\*\*)?\s*(?:[-–—:]\s*)?(.*)$/

      for (let lineIdx = 0; lineIdx < finIndex; lineIdx++) {
        const line = lines[lineIdx]
        const trimmed = line.trim()

        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('>') || trimmed.startsWith('|') || trimmed.startsWith('---')) {
          continue
        }

        // Если строка похожа на активность со временем, но не распознается официальным парсером
        if (looseTimePattern.test(line) && !officialTimeRegex.test(line)) {
          let reason = 'Нестандартный формат строки активности'
          let fix = '* **09:30 - 11:30** — Название активности:'

          if (/^\s+[*-]/.test(line) && /\*\*\d{1,2}[:.]\d{2}/.test(trimmed)) {
            reason = 'Строка активности имеет отступ (вложена в подпункты предыдущей активности)'
            fix = trimmed.trim()
          }
          else if (!/^[*-]/.test(trimmed)) {
            reason = 'Отсутствует маркер списка (* или -) в начале строки'
            fix = `* ${trimmed}`
          }
          else if (/\d{1,2}\.\d{2}/.test(trimmed)) {
            reason = 'Вместо двоеточия в часах/минутах использована точка (09.30 вместо 09:30)'
            fix = trimmed.replace(/(\d{1,2})\.(\d{2})/g, '$1:$2')
          }
          else if (!/\*\*\d{1,2}:\d{2}/.test(trimmed)) {
            reason = 'Время активности не выделено полужирным шрифтом (**HH:MM**)'
            const timeCleaned = trimmed.replace(/\*+(\d{1,2}:\d{2})\*+/g, '$1')
            const rangeMatch = timeCleaned.match(/(\d{1,2}:\d{2}(?:\s*[-–—]\s*\d{1,2}:\d{2})?)/)
            if (rangeMatch) {
              fix = timeCleaned.replace(rangeMatch[1], `**${rangeMatch[1]}**`)
            }
            else {
              fix = trimmed.replace(/(\d{1,2}:\d{2})/g, '**$1**')
            }
          }

          unparsedCandidates.push({
            line: lineIdx + 1,
            rawLine: trimmed,
            reason,
            suggestedFix: fix,
          })

          dayIssues.push({
            severity: 'warning',
            category: 'timeline',
            file: fileName,
            line: lineIdx + 1,
            rawText: trimmed,
            message: `Строка таймлайна будет пропущена парсером: ${reason}`,
            recommendation: `Исправьте формат строки на: \`${fix}\``,
          })
        }
      }

      // Проверка ссылок на изображения в дне
      const imagesReferenced: string[] = []
      const missingImages: string[] = []

      const wikilinkMatches = content.matchAll(/!\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)
      for (const m of wikilinkMatches) {
        const imgName = basename(m[1].trim())
        if (/\.(png|jpg|jpeg|webp|gif|heic|heif|svg)$/i.test(imgName)) {
          if (!imagesReferenced.includes(imgName)) {
            imagesReferenced.push(imgName)
            if (!imageIndex.get(imgName) && !imageIndex.get(imgName.toLowerCase())) {
              missingImages.push(imgName)
            }
          }
        }
      }

      const mdImgMatches = content.matchAll(/!\[[^\]]*\]\(([^)]+\.(?:png|jpg|jpeg|webp|gif|heic|heif|svg))\)/gi)
      for (const m of mdImgMatches) {
        const imagePath = m[1].trim()
        if (/^(?:https?:)?\/\//i.test(imagePath))
          continue
        const imgName = basename(imagePath)
        if (!imagesReferenced.includes(imgName)) {
          imagesReferenced.push(imgName)
          if (!imageIndex.get(imgName) && !imageIndex.get(imgName.toLowerCase())) {
            missingImages.push(imgName)
          }
        }
      }

      if (missingImages.length > 0) {
        dayIssues.push({
          severity: 'warning',
          category: 'media',
          file: fileName,
          message: `В заметке упомянуты файлы изображений, которых нет в папке вложений \`00 - Файлы и документы\`: ${missingImages.join(', ')}`,
          recommendation: 'Поместите файлы фото в папку `00 - Файлы и документы` или в legacy-папку `_`, либо проверьте правильность их имен.',
        })
      }

      // Проверка интерактивных Google Maps iframe
      const iframes = content.match(/<iframe\b[^>]*>.*?<\/iframe>/gi) || []
      let hasIframe = false
      for (const iframe of iframes) {
        hasIframe = true
        if (!iframe.includes('loading="lazy"')) {
          dayIssues.push({
            severity: 'info',
            category: 'locations',
            file: fileName,
            message: 'В теге <iframe> отсутствует атрибут loading="lazy".',
            recommendation: 'Добавьте loading="lazy" для плавной загрузки карты.',
          })
        }
        if (!iframe.includes('width: 100%') && !iframe.includes('min-width: 100%')) {
          dayIssues.push({
            severity: 'info',
            category: 'locations',
            file: fileName,
            message: 'В стилях <iframe> не задана адаптивная ширина (style="width: 100%; min-width: 100%; height: 350px...").',
            recommendation: 'Используйте стандартный стиль для адаптивности карты в мобильном и десктопном клиенте.',
          })
        }
      }

      // Проверка блока суточных финансов
      const hasFinances = /^##\s*(?:💰\s*)?Финансовые затраты/im.test(content)
      let financesTotal: string | undefined
      if (hasFinances) {
        const totalMatch = content.match(/(?:\*\*Итого[^*]*\*\*|Итого[^:\n]*):?\s*(?:около\s*)?`?([~≈]?[\d\s]+(?:[–—\-][\d\s]*)?(?:₽|RUB|TWD|\$|EUR))`?/i)
        if (totalMatch) {
          financesTotal = totalMatch[1].trim()
        }
      }
      else {
        dayIssues.push({
          severity: 'info',
          category: 'finances',
          file: fileName,
          message: 'Отсутствует итоговый блок «## 💰 Финансовые затраты на день (на 1 чел)».',
          recommendation: 'Добавьте блок суточных затрат в конце заметки для отображения сводки в бейджах.',
        })
      }

      // Анализ распознанных активностей
      const validatedActivities: ValidatedActivitySummary[] = activities.map((act) => {
        const descSections = act.sections?.filter(s => s.type === 'description') || []
        const actText = descSections.map(s => s.text).join('\n')
        const locs = extractLocationsFromText(actText)
        const actIframes = actText.match(/<iframe\b[^>]*>/gi) || []

        const actImages: string[] = []
        const actImgMatches = actText.matchAll(/!\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)
        for (const m of actImgMatches) {
          actImages.push(basename(m[1].trim()))
        }

        return {
          startTime: act.startTime,
          endTime: act.endTime,
          title: act.title,
          tag: act.tag,
          hasLocations: locs.length > 0,
          hasIframe: actIframes.length > 0,
          imagesCount: actImages.length,
          notesCount: descSections.filter(s => s.isAttached).length,
        }
      })

      for (const activity of activities) {
        const [startHours, startMinutes] = activity.startTime.split(':').map(Number)
        const [endHours, endMinutes] = activity.endTime.split(':').map(Number)
        if (endHours * 60 + endMinutes < startHours * 60 + startMinutes) {
          dayIssues.push({
            severity: 'info',
            category: 'timeline',
            file: fileName,
            message: `Активность «${activity.title}» заканчивается после полуночи (${activity.startTime}–${activity.endTime}); конец будет интерпретирован как следующий день.`,
          })
        }
      }

      issues.push(...dayIssues)

      daySummaries.push({
        dayNumber,
        fileName,
        filePath,
        title,
        description: dayDescription,
        date: dateStr,
        metaCount: dayMeta.length,
        activitiesCount: activities.length,
        activities: validatedActivities,
        unparsedCandidates,
        imagesReferenced,
        missingImages,
        locationsCount: extractLocationsFromText(content).length,
        hasIframe,
        hasFinances,
        financesTotal,
        issues: dayIssues,
      })
    }
  }

  daySummaries.sort((a, b) => a.dayNumber - b.dayNumber)

  // Проверка последовательности номеров дней (пропуски)
  if (daySummaries.length > 1 && context.scope !== 'single-day') {
    for (let i = 0; i < daySummaries.length - 1; i++) {
      const current = daySummaries[i].dayNumber
      const next = daySummaries[i + 1].dayNumber
      if (next !== current + 1) {
        issues.push({
          severity: 'warning',
          category: 'days',
          message: `Нарушена последовательность дней: после Дня ${current} идет День ${next} (пропущен День ${current + 1}).`,
          recommendation: 'Убедитесь, что все дни маршрута пронумерованы по порядку без пропусков.',
        })
      }
    }
  }

  let finalDays = daySummaries
  if (context.scope === 'single-day' && context.targetFileName) {
    const targetDay = daySummaries.find(d => d.fileName === context.targetFileName)
    if (targetDay) {
      finalDays = [targetDay]
    }
  }

  // 5. Валидация бронирований (03 - Бронирования/*)
  const tripEndDate = frontmatter.endDate ? new Date(frontmatter.endDate) : new Date(startDate)
  if (!frontmatter.endDate) {
    tripEndDate.setDate(tripEndDate.getDate() + Math.max(0, daySummaries.length - 1))
  }
  // Конец маршрута нужен парсеру: без него даты «5 янв» в обратных рейсах разрешаются от старта поездки.
  const bookingsData = parseObsidianBookings(tripRoot, startDate.toISOString().split('T')[0], tripEndDate.toISOString().split('T')[0])
  const hotelsCount = bookingsData.bookings.filter(b => b.type === 'hotel').length
  const flightsCount = bookingsData.bookings.filter(b => b.type === 'flight').length
  const trainsCount = bookingsData.bookings.filter(b => b.type === 'train').length
  const carsCount = bookingsData.bookings.filter(b => b.type === 'car').length
  const attractionsCount = bookingsData.bookings.filter(b => b.type === 'attraction').length
  const othersCount = bookingsData.bookings.filter(b => b.type === 'other').length
  // Ground transport can start the evening before the first itinerary day.
  const earliestAllowedBookingDate = new Date(startDate)
  earliestAllowedBookingDate.setDate(earliestAllowedBookingDate.getDate() - 1)
  const latestAllowedBookingDate = new Date(tripEndDate)
  latestAllowedBookingDate.setDate(latestAllowedBookingDate.getDate() + 1)

  const bookingDates = (booking: Booking): string[] => {
    if (booking.type === 'flight')
      return booking.data.segments.flatMap(segment => [segment.departureDateTime, segment.arrivalDateTime]).filter((value): value is string => !!value)
    if (booking.type === 'hotel')
      return [booking.data.checkInDate, booking.data.checkOutDate].filter((value): value is string => !!value)
    if (booking.type === 'train')
      return [booking.data.departureDateTime, booking.data.arrivalDateTime].filter((value): value is string => !!value)
    if (booking.type === 'car')
      return [booking.data.pickupDateTime, booking.data.dropoffDateTime].filter((value): value is string => !!value)
    if (booking.type === 'other')
      return [booking.data.startDateTime, booking.data.endDateTime].filter((value): value is string => !!value)
    return [booking.data.dateTime].filter((value): value is string => !!value)
  }

  for (const booking of bookingsData.bookings) {
    for (const value of bookingDates(booking)) {
      const date = new Date(value.slice(0, 10))
      if (Number.isNaN(date.getTime()) || date < earliestAllowedBookingDate || date > latestAllowedBookingDate) {
        issues.push({
          severity: 'error',
          category: 'bookings',
          message: `Бронирование «${booking.title}» содержит дату вне маршрута: ${value}.`,
          recommendation: 'Проверьте, что столбец «Дата» распознается как календарная дата, а «День» — как номер дня поездки.',
        })
      }
    }
  }
  // Записи разделов «Авто»/«Другое» без пометки типа (kind) — их не отличить визуально
  const untaggedTransport = bookingsData.bookings.filter(
    (b): b is Extract<Booking, { type: 'car' | 'other' }> => (b.type === 'car' || b.type === 'other') && !b.data.kind,
  ).length

  const bookingDirNames = ['03 - Бронирования', '03 - Bookings', '01 - Бронирования', 'Бронирования']
  const hasBookingsDir = bookingDirNames.some(d => existsSync(join(tripRoot, d)))

  if (!hasBookingsDir) {
    issues.push({
      severity: 'info',
      category: 'bookings',
      message: 'Папка «03 - Бронирования» не найдена (отели, рейсы и поезда не будут созданы).',
      recommendation: 'Создайте папку `03 - Бронирования` с файлами `Отели.md`, `Авиаперелеты.md` и `Транспорт.md`.',
    })
  }
  else {
    if (hotelsCount === 0) {
      issues.push({
        severity: 'warning',
        category: 'bookings',
        message: 'В папке бронирований не найдено ни одного распарсенного отеля (проверьте таблицу в Отели.md).',
        recommendation: 'Оформите сводную таблицу в `Отели.md` с колонками `| Ночи | Локация | Отель ... |`.',
      })
    }

    if (untaggedTransport > 0) {
      issues.push({
        severity: 'info',
        category: 'bookings',
        message: `${untaggedTransport} записей в разделах «Авто»/«Другое» без пометки типа (kind${othersCount > 0 ? `, всего в «Другое» — ${othersCount}` : ''}).`,
        recommendation: 'Уточните способ перемещения в колонке «Транспорт» (такси, трансфер, аренда, паром, электровелосипед и т.п.) — пометка проставится автоматически.',
      })
    }
  }

  // 6. Валидация финансов (04 - Финансы/Финансы.md)
  let financesFilePath: string | undefined
  const financeCandidates = [
    join(tripRoot, '04 - Финансы', 'Финансы.md'),
    join(tripRoot, '04 - Финансы', 'Бюджет.md'),
    join(tripRoot, 'Финансы.md'),
  ]
  for (const c of financeCandidates) {
    if (existsSync(c)) {
      financesFilePath = c
      break
    }
  }

  const financesData = parseObsidianFinances(financesFilePath, tripRoot, startDate.toISOString().split('T')[0])
  const categoryLimitsTotal = financesData.categories.reduce((sum, c) => sum + (c.budgetLimit || 0), 0)
  const totalFinancesRub = categoryLimitsTotal > 0
    ? categoryLimitsTotal
    : financesData.transactions.reduce((sum, t) => sum + t.amount, 0)

  if (!financesFilePath) {
    issues.push({
      severity: 'info',
      category: 'finances',
      message: 'Файл сметы «04 - Финансы/Финансы.md» не найден.',
      recommendation: 'Создайте `04 - Финансы/Финансы.md` со сводной таблицей расходов по категориям (✈️, 🚄, 🏨, 🍜, 🎟️, 🎁).',
    })
  }
  else {
    // Use the same amount parser as the import, including currency fractions.
    const declaredTotal = financesData.settings.totalBudget
    if (declaredTotal && Math.abs(declaredTotal - totalFinancesRub) > 1) {
      issues.push({
        severity: 'error',
        category: 'finances',
        message: `Сумма распознанных статей (${totalFinancesRub.toLocaleString('ru-RU')} ₽) не совпадает с объявленным бюджетом (${declaredTotal.toLocaleString('ru-RU')} ₽).`,
        recommendation: 'Не смешивайте детальные статьи, подытоги и сводную таблицу; оставьте один авторитетный уровень бюджета.',
      })
    }

    const usedCategories = new Set([
      ...financesData.transactions.map(transaction => transaction.categoryId),
      ...financesData.categories.filter(c => (c.budgetLimit || 0) > 0).map(c => c.id),
    ])
    const expectedCategories = ['cat-flights', 'cat-transport', 'cat-housing', 'cat-food', 'cat-entertainment', 'cat-shopping']
    const missingCategories = expectedCategories.filter(category => !usedCategories.has(category))
    if (missingCategories.length > 0) {
      issues.push({
        severity: 'warning',
        category: 'finances',
        message: `Не распознаны обязательные категории бюджета: ${missingCategories.join(', ')}.`,
        recommendation: 'Проверьте заголовки категорий и строки сводного бюджета.',
      })
    }
  }

  // 7. Валидация чек-листов (06 - Чек лист/*)
  const checklistFiles: string[] = []
  const checklistDirNames = ['06 - Чек лист', '06 - Чек-лист', '06 - Checklist', 'Чек лист', 'Checklist']
  for (const name of checklistDirNames) {
    const p = join(tripRoot, name)
    if (existsSync(p) && statSync(p).isDirectory()) {
      const files = readdirSync(p).filter(f => f.endsWith('.md'))
      for (const f of files) {
        checklistFiles.push(join(p, f))
      }
      break
    }
  }

  const checklistData = parseObsidianChecklists(checklistFiles)
  const totalTasks = checklistData.items?.length || 0
  const tasksWithCost = checklistData.items?.filter(i => !!i.cost).length || 0
  const tasksWithLocation = checklistData.items?.filter(i => !!i.location).length || 0
  const tasksWithLink = checklistData.items?.filter(i => !!i.link).length || 0

  if (checklistFiles.length === 0) {
    issues.push({
      severity: 'info',
      category: 'checklists',
      message: 'Папка чек-листов «06 - Чек лист» не найдена.',
      recommendation: 'Создайте `06 - Чек лист` с файлами `Чек-лист подготовки и сборов.md` и `Что попробовать и купить (Must-Try & Must-Buy).md`.',
    })
  }

  // 8. Города и теги
  const mainText = rootNoteContent || ''
  const cities = extractCities(mainText, daySummaries)
  const tags = extractTags(mainText)

  if (cities.length === 0) {
    issues.push({
      severity: 'warning',
      category: 'hub',
      message: 'Не удалось определить список ключевых городов маршрута.',
      recommendation: 'Укажите названия городов в именах дневных файлов (например, `01 Тайбэй...`) или в тексте концепции.',
    })
  }

  // 9. Расчет итогового индекса совместимости (Score)
  let score = 100

  // Критические ошибки
  const errorCount = issues.filter(i => i.severity === 'error').length
  score -= errorCount * 25

  // Предупреждения по таймлайну (пропущенные строки активностей)
  const timelineWarningCount = issues.filter(i => i.severity === 'warning' && i.category === 'timeline').length
  score -= timelineWarningCount * 5

  // Предупреждения по структуре/хабу
  const hubWarningCount = issues.filter(i => i.severity === 'warning' && i.category === 'hub').length
  score -= hubWarningCount * 4

  const semanticWarningCount = issues.filter(i => i.severity === 'warning' && ['bookings', 'finances', 'days'].includes(i.category)).length
  score -= semanticWarningCount * 6

  // Отсутствующие изображения
  const missingImgTotal = daySummaries.reduce((sum, d) => sum + d.missingImages.length, 0)
  score -= Math.min(15, missingImgTotal * 2)

  // Отсутствие городов или описания
  if (!descriptionShort)
    score -= 5
  if (cities.length === 0)
    score -= 5
  if (daySummaries.length === 0)
    score -= 30

  score = Math.max(0, Math.min(100, Math.round(score)))

  let status: ValidationReport['status'] = 'excellent'
  if (errorCount > 0 || score < 50) {
    status = 'critical'
  }
  else if (score < 75) {
    status = 'needs-attention'
  }
  else if (score < 90) {
    status = 'good'
  }

  return {
    context,
    tripTitle: extractedTitle,
    descriptionShort,
    description: detailedDescription,
    cities,
    tags,
    dates: {
      startDate: startDate.toISOString().split('T')[0],
      endDate: tripEndDate.toISOString().split('T')[0],
      durationDays: daySummaries.length,
    },
    days: finalDays,
    totalActivities: finalDays.reduce((sum, d) => sum + d.activitiesCount, 0),
    totalImagesReferenced: finalDays.reduce((sum, d) => sum + d.imagesReferenced.length, 0),
    totalImagesMissing: finalDays.reduce((sum, d) => sum + d.missingImages.length, 0),
    totalLocations: finalDays.reduce((sum, d) => sum + d.locationsCount, 0),
    bookingsSummary: {
      hotelsCount,
      flightsCount,
      trainsCount,
      carsCount,
      attractionsCount,
      othersCount,
      totalBookings: bookingsData.bookings.length,
    },
    financesSummary: {
      categoriesCount: financesData.categories.length,
      transactionsCount: financesData.transactions.length,
      totalRub: totalFinancesRub,
    },
    checklistsSummary: {
      tabsCount: checklistData.tabs?.length || 0,
      groupsCount: checklistData.groups?.length || 0,
      tasksCount: totalTasks,
      tasksWithCost,
      tasksWithLocation,
      tasksWithLink,
    },
    notesSummary: {
      foldersCount: rootEntries.filter(e => e.isDirectory() && !e.name.startsWith('.')).length,
      filesCount: rootMdFiles.length,
    },
    documentsSummary: {
      documentsCount: parseObsidianDocuments(tripRoot).documents.length,
      foldersCount: parseObsidianDocuments(tripRoot).documentsContent.folders.length,
    },
    issues,
    score,
    status,
    readinessSummary: {
      canImport: errorCount === 0 && daySummaries.length > 0,
      tripMetaReady: !!extractedTitle && cities.length > 0,
      daysReady: daySummaries.length > 0,
      activitiesReady: daySummaries.some(d => d.activitiesCount > 0),
      bookingsReady: bookingsData.bookings.length > 0,
      financesReady: financesData.transactions.length > 0,
      checklistsReady: totalTasks > 0,
    },
  }
}

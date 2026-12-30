import type { DayFrontmatter, ParsedDay, ParsedNoteFile, ParsedNoteFolder, ParsedTripData, TripSettings } from '../types'
import { existsSync, readdirSync, readFileSync, statSync } from '#platform'
import { basename, isAbsolute, join, relative, resolve } from '#platform'
import { isTripMediaRootDirName } from '../config/paths'
import { discoverVaultFolders, normalizeFsPath } from '../lib/vault-locator'
import { resolveValidationScopeContext } from '../validator/path-resolver'
import { normalizeIframeLineBreaks } from './activity'
import { parseObsidianBookings } from './booking'
import { parseObsidianChecklists } from './checklist'
import { parseDayMetaFromMarkdown } from './day-meta'
import { parseObsidianDocuments } from './document'
import { parseObsidianFinances } from './finances'

export function normalizeVaultPath(rawPath: string): string {
  return normalizeFsPath(rawPath)
}

/**
 * Обнаруживает папки путешествий в известных Obsidian-вольтах через общий
 * vault-locator (реестр obsidian.json + маркеры .obsidian, без хардкода путей).
 * Возвращает пути к подпапкам-путешествиям внутри Travel-директорий.
 */
export function discoverObsidianTravelFolders(): string[] {
  const discovered: string[] = []

  for (const location of discoverVaultFolders('Travel')) {
    try {
      const entries = readdirSync(location.path, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          discovered.push(join(location.path, entry.name))
        }
      }
    }
    catch {
      // ignore unreadable travel dir
    }
  }

  return discovered
}

export function cleanMarkdownFormatting(text: string): string {
  return text
    .replace(/^[\s\uFE00-\uFE0F\u{1F300}-\u{1F9FF}\u2600-\u26FF\u2700-\u27BF]+/u, '')
    .replace(/!\[\[[^\]]+\]\]/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/\\([*_[\]()])/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface TripFrontmatter extends Partial<TripSettings> {
  slug?: string
  cover?: string
  descriptionShort?: string
  tags?: string[]
  cities?: string[]
  startDate?: string
  endDate?: string
}

function unquoteYamlScalar(value: string): string {
  const trimmed = value.trim()
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith('\'') && trimmed.endsWith('\'')))
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/''/g, '\'')
  return trimmed
}

function parseYamlArray(value: string): string[] {
  const trimmed = value.trim()
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']'))
    return []
  const items: string[] = []
  let current = ''
  let quote: '"' | '\'' | null = null
  for (const char of trimmed.slice(1, -1)) {
    if ((char === '"' || char === '\'') && (!quote || quote === char)) {
      quote = quote === char ? null : char
      current += char
    }
    else if (char === ',' && !quote) {
      items.push(unquoteYamlScalar(current))
      current = ''
    }
    else {
      current += char
    }
  }
  items.push(unquoteYamlScalar(current))
  return items.map(item => item.trim()).filter(Boolean)
}

/** Parses the small, explicit frontmatter schema supported by trip master notes. */
export function parseTripFrontmatter(markdown: string): TripFrontmatter {
  const match = markdown.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)
  if (!match)
    return {}

  const result: TripFrontmatter = {}
  const lines = match[1].split(/\r?\n/)
  for (let index = 0; index < lines.length; index++) {
    const keyMatch = lines[index].match(/^([A-Za-z][\w-]*):\s*(.*)$/)
    if (!keyMatch)
      continue

    const key = keyMatch[1]
    const rawValue = keyMatch[2]
    if (key === 'status') {
      const value = unquoteYamlScalar(rawValue)
      if (value === 'planned' || value === 'draft' || value === 'completed')
        result.status = value
      continue
    }

    if (key === 'visibility') {
      const value = unquoteYamlScalar(rawValue)
      if (value === 'private' || value === 'public')
        result.visibility = value
      continue
    }

    if (key === 'slug') {
      const value = unquoteYamlScalar(rawValue)
      if (value)
        result.slug = value
      continue
    }

    if (key === 'cover' || key === 'imageUrl') {
      const value = unquoteYamlScalar(rawValue)
      if (value)
        result.cover = value
      continue
    }

    if (key === 'descriptionShort') {
      if (/^[>|][-+]?\s*$/.test(rawValue)) {
        const parts: string[] = []
        while (index + 1 < lines.length && /^\s+/.test(lines[index + 1]))
          parts.push(lines[++index].trim())
        result.descriptionShort = parts.join(' ').trim()
      }
      else {
        result.descriptionShort = unquoteYamlScalar(rawValue)
      }
      continue
    }

    if (key === 'tags' || key === 'cities') {
      const values = parseYamlArray(rawValue)
      while (index + 1 < lines.length) {
        const listMatch = lines[index + 1].match(/^\s+-\s+(.+)$/)
        if (!listMatch)
          break
        values.push(unquoteYamlScalar(listMatch[1]))
        index++
      }
      result[key] = values.filter(Boolean)
      continue
    }

    if (key === 'startDate' || key === 'start_date') {
      const value = unquoteYamlScalar(rawValue)
      if (value)
        result.startDate = value
      continue
    }

    if (key === 'endDate' || key === 'end_date') {
      const value = unquoteYamlScalar(rawValue)
      if (value)
        result.endDate = value
      continue
    }
  }
  return result
}

/** Parses YAML frontmatter properties from day itinerary notes (02 - Маршрутный план/*). */
export function parseDayFrontmatter(markdown: string): DayFrontmatter {
  const match = markdown.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)
  if (!match)
    return {}

  const result: DayFrontmatter = {}
  const lines = match[1].split(/\r?\n/)
  for (let index = 0; index < lines.length; index++) {
    const keyMatch = lines[index].match(/^([A-Za-z][\w-]*):\s*(.*)$/)
    if (!keyMatch)
      continue

    const key = keyMatch[1]
    const rawValue = keyMatch[2]

    if (key === 'day') {
      const val = Number.parseInt(unquoteYamlScalar(rawValue), 10)
      if (!Number.isNaN(val))
        result.day = val
      continue
    }

    if (key === 'date') {
      const val = unquoteYamlScalar(rawValue)
      if (val)
        result.date = val
      continue
    }

    if (key === 'weekday') {
      const val = unquoteYamlScalar(rawValue)
      if (val)
        result.weekday = val
      continue
    }

    if (key === 'title') {
      const val = unquoteYamlScalar(rawValue)
      if (val)
        result.title = val
      continue
    }

    if (key === 'location') {
      const val = unquoteYamlScalar(rawValue)
      if (val)
        result.location = val
      continue
    }

    if (key === 'phase') {
      if (/^[>|][-+]?\s*$/.test(rawValue)) {
        const parts: string[] = []
        while (index + 1 < lines.length && /^\s+/.test(lines[index + 1]))
          parts.push(lines[++index].trim())
        result.phase = parts.join(' ').trim()
      }
      else {
        result.phase = unquoteYamlScalar(rawValue)
      }
      continue
    }

    if (key === 'accommodation' || key === 'hotel') {
      const val = unquoteYamlScalar(rawValue)
      if (val) {
        result.accommodation = val
        result.hotel = val
      }
      continue
    }

    if (key === 'highlight' || key === 'description') {
      if (/^[>|][-+]?\s*$/.test(rawValue)) {
        const parts: string[] = []
        while (index + 1 < lines.length && /^\s+/.test(lines[index + 1]))
          parts.push(lines[++index].trim())
        result[key] = parts.join(' ').trim()
      }
      else {
        result[key] = unquoteYamlScalar(rawValue)
      }
      continue
    }

    if (key === 'tags') {
      const values = parseYamlArray(rawValue)
      while (index + 1 < lines.length) {
        const listMatch = lines[index + 1].match(/^\s+-\s+(.+)$/)
        if (!listMatch)
          break
        values.push(unquoteYamlScalar(listMatch[1]))
        index++
      }
      result.tags = values.filter(Boolean)
      continue
    }

    if (key === 'is_ready' || key === 'isReady' || key === 'ready') {
      const val = unquoteYamlScalar(rawValue).toLowerCase()
      result.is_ready = val === 'true' || val === 'yes' || val === '1'
      result.isReady = result.is_ready
      continue
    }

    if (key === 'base_city' || key === 'baseCity') {
      const val = unquoteYamlScalar(rawValue)
      if (val) {
        result.baseCity = val
        result.base_city = val
      }
      continue
    }

    if (key === 'mode') {
      const val = unquoteYamlScalar(rawValue)
      if (val)
        result.mode = val
      continue
    }
  }

  return result
}

function resolveCoverImage(cover: string | undefined, tripRoot: string): { cover?: string, coverImagePath?: string } {
  if (!cover)
    return {}
  const cleaned = cover.replace(/^!?'?\[\[/, '').replace(/\]\]'?$/, '').split('|')[0].trim()
  if (/^https?:\/\//i.test(cleaned))
    return { cover: cleaned }

  const candidate = isAbsolute(cleaned) ? resolve(cleaned) : resolve(tripRoot, cleaned)
  const relativePath = relative(tripRoot, candidate)
  if (relativePath.startsWith('..') || isAbsolute(relativePath) || !existsSync(candidate))
    return { cover: cleaned }
  return { cover: cleaned, coverImagePath: candidate }
}

export function extractDayTitle(fileNameWithoutExt: string, dayNumber: number): string {
  // Ищем первое вхождение эмодзи / пиктограммы
  const emojiMatch = fileNameWithoutExt.match(/\p{Extended_Pictographic}/u)
  if (emojiMatch && emojiMatch.index !== undefined) {
    const fromEmoji = fileNameWithoutExt.slice(emojiMatch.index).trim()
    if (fromEmoji) {
      return fromEmoji
    }
  }

  // Fallback, если эмодзи в названии файла нет: убираем префиксы вроде "01 ", "День 1 - " и т.д.
  const fallbackTitle = fileNameWithoutExt
    .replace(/^(?:\d{1,2}|day\s*\d{1,2}|день\s*\d{1,2})\s*[-–—:]?\s*/i, '')
    .trim()

  return fallbackTitle || `День ${dayNumber}`
}

export function extractDayDescription(content: string, frontmatter?: DayFrontmatter): string {
  if (!content)
    return ''

  const fm = frontmatter ?? parseDayFrontmatter(content)
  let description = ''

  const rawPhaseFm = fm.phase ? cleanMarkdownFormatting(fm.phase) : ''
  const rawHighlightFm = (fm.highlight || fm.description)
    ? cleanMarkdownFormatting(fm.highlight || fm.description || '')
    : ''

  if (rawPhaseFm && rawHighlightFm) {
    const cleanPhase = rawPhaseFm.replace(/[.;,]+$/, '')
    const cleanHighlight = rawHighlightFm.replace(/[.;,]+$/, '')
    description = `${cleanPhase}. ${cleanHighlight}.`
  }
  else if (rawPhaseFm) {
    description = rawPhaseFm.endsWith('.') ? rawPhaseFm : `${rawPhaseFm}.`
  }
  else if (rawHighlightFm) {
    description = rawHighlightFm.endsWith('.') ? rawHighlightFm : `${rawHighlightFm}.`
  }
  else {
    const phaseMatch = content.match(/>[ \t]*\*\*(?:Фаза тура|Фаза|Phase):\*\*[ \t]*([^\n]+)/i)
    const highlightMatch = content.match(/>[ \t]*\*\*(?:Ключевой хайлайт|Хайлайт дня|Хайлайты|Хайлайт|Highlight):\*\*[ \t]*([^\n]+)/i)

    const rawPhase = phaseMatch ? cleanMarkdownFormatting(phaseMatch[1]) : ''
    const rawHighlight = highlightMatch ? cleanMarkdownFormatting(highlightMatch[1]) : ''

    if (rawPhase && rawHighlight) {
      const cleanPhase = rawPhase.replace(/[.;,]+$/, '')
      const cleanHighlight = rawHighlight.replace(/[.;,]+$/, '')
      description = `${cleanPhase}. ${cleanHighlight}.`
    }
    else if (rawPhase) {
      description = rawPhase.endsWith('.') ? rawPhase : `${rawPhase}.`
    }
    else if (rawHighlight) {
      description = rawHighlight.endsWith('.') ? rawHighlight : `${rawHighlight}.`
    }
    else {
      // Fallback 1: Explicit expectation / description section
      const expectMatch = content.match(/##\s*(?:\S[^\n]*)?(?:Чего ожидать от дня|Описание дня|Обзор дня|Хайлайты дня)\s*\n([^#\n]+)/i)
      if (expectMatch && expectMatch[1].trim()) {
        const cleaned = cleanMarkdownFormatting(expectMatch[1])
        if (cleaned)
          description = cleaned
      }

      if (!description) {
        // Fallback 2: Title parenthesized subtitle, e.g. # 🗓️ День 01: Четверг (🛬 Перелет за Полярный круг...)
        const titleSubMatch = content.match(/^#[ \t]*(?:🗓️[ \t]*)?День\s*\d+[^(\n]*\(([^)]+)\)/im)
          || content.match(/^##[ \t]*Маршрут:[ \t]*([^\n]+)/im)
        if (titleSubMatch && (titleSubMatch[1] || titleSubMatch[2])) {
          const candidate = cleanMarkdownFormatting(titleSubMatch[1] || titleSubMatch[2])
          if (candidate && candidate.length > 10) {
            description = candidate.endsWith('.') ? candidate : `${candidate}.`
          }
        }
      }

      if (!description) {
        // Fallback 3: First regular paragraph
        const firstPara = content
          .split('\n')
          .map(l => l.trim())
          .find(l => l && !l.startsWith('#') && !l.startsWith('>') && !l.startsWith('-') && !l.startsWith('*') && !l.startsWith('---'))
        if (firstPara) {
          description = cleanMarkdownFormatting(firstPara).slice(0, 250)
        }
      }
    }
  }

  if (fm.is_ready === false || fm.isReady === false) {
    if (description) {
      return `${description} (⏳ Не готов)`
    }
    return '(⏳ Не готов)'
  }

  return description
}

export function parseObsidianTripFolder(tripPath: string, startDateStr?: string): ParsedTripData {
  const context = resolveValidationScopeContext(tripPath)
  const resolvedPath = context.tripRootPath
  if (!existsSync(resolvedPath)) {
    throw new Error(`Папка путешествия не найдена: ${resolvedPath}`)
  }

  const folderName = basename(resolvedPath).replace(/^--\s*/, '').trim()
  const entries = readdirSync(resolvedPath, { withFileTypes: true })

  let conceptContent = ''
  let summaryContent = ''
  let extractedTitle = folderName
  const rootNotes: ParsedNoteFile[] = []

  // 1. Scan root directory files
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.md')) {
      const filePath = join(resolvedPath, entry.name)
      const content = readFileSync(filePath, 'utf-8')
      const fileNameWithoutExt = entry.name.replace(/\.md$/, '')

      const rawContent = normalizeIframeLineBreaks(content)
      if (entry.name.toLowerCase().includes(folderName.toLowerCase()) || fileNameWithoutExt === folderName) {
        if (!conceptContent) {
          conceptContent = rawContent
        }
      }

      rootNotes.push({
        title: fileNameWithoutExt,
        fileName: entry.name,
        filePath,
        content: rawContent,
      })
    }
  }

  if (!conceptContent) {
    const likelyHub = rootNotes.find(note => /^#\s+.+/m.test(note.content) && /(?:Краткое\s+описание|descriptionShort:)/i.test(note.content))
      ?? (rootNotes.length === 1 ? rootNotes[0] : undefined)
    conceptContent = likelyHub?.content ?? ''
  }

  // 2. Discover day files in "02 - Маршрутный план" or subdirectories
  const planDirNames = ['02 - Маршрутный план', 'Маршрутный план', '02 - Plan', 'Plan', 'Days', '02 - Дни']
  let daysDirPath = ''

  for (const name of planDirNames) {
    const checkPath = join(resolvedPath, name)
    if (existsSync(checkPath) && statSync(checkPath).isDirectory()) {
      daysDirPath = checkPath
      break
    }
  }

  if (!daysDirPath) {
    if (entries.some(e => e.isFile() && /^(?:\d{1,2}|day|день)/i.test(e.name) && e.name.endsWith('.md'))) {
      daysDirPath = resolvedPath
    }
  }

  if (!daysDirPath && context.resolvedPath !== resolvedPath && existsSync(context.resolvedPath) && statSync(context.resolvedPath).isDirectory()) {
    const subEntries = readdirSync(context.resolvedPath, { withFileTypes: true })
    if (subEntries.some(e => e.isFile() && /^(?:\d{1,2}|day|день)/i.test(e.name) && e.name.endsWith('.md'))) {
      daysDirPath = context.resolvedPath
    }
  }

  if (!daysDirPath) {
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const subDirPath = join(resolvedPath, entry.name)
        const subFiles = readdirSync(subDirPath)
        if (subFiles.some(f => /^(?:\d{1,2}|day|день)/i.test(f) && f.endsWith('.md'))) {
          daysDirPath = subDirPath
          break
        }
      }
    }
  }

  const mainText = conceptContent || summaryContent || ''
  const frontmatter = parseTripFrontmatter(mainText)
  let explicitStartDate = startDateStr || frontmatter.startDate

  if (!explicitStartDate) {
    const flightsFile = join(resolvedPath, '03 - Бронирования', 'Авиаперелеты.md')
    if (existsSync(flightsFile)) {
      const flightContent = readFileSync(flightsFile, 'utf-8')
      const flightDateMatch = flightContent.match(/(?:отправления|вылет|даты[^\n]*полета)[^\n]*?(\d{4}-\d{2}-\d{2})/i)
        || flightContent.match(/(\d{4}-\d{2}-\d{2})/i)
      if (flightDateMatch) {
        explicitStartDate = flightDateMatch[1]
      }
    }
  }

  const parsedDays: ParsedDay[] = []
  const startDate = explicitStartDate ? new Date(explicitStartDate) : new Date()

  if (daysDirPath) {
    const dayFiles = readdirSync(daysDirPath).filter(f => f.endsWith('.md'))

    for (const fileName of dayFiles) {
      const filePath = join(daysDirPath, fileName)
      const content = readFileSync(filePath, 'utf-8')
      const fileNameWithoutExt = fileName.replace(/\.md$/, '')

      if (fileNameWithoutExt === 'Маршрутный план' || fileNameWithoutExt.toLowerCase() === 'plan') {
        summaryContent = content
        continue
      }

      const dayFrontmatter = parseDayFrontmatter(content)
      const dayNumberMatch = fileName.match(/^(?:0*(\d{1,2})|[дd](\d{1,2})|day\s*(\d{1,2}))/i)
      const fallbackDayNumber = dayNumberMatch
        ? Number.parseInt(dayNumberMatch[1] || dayNumberMatch[2] || dayNumberMatch[3], 10)
        : 0
      const dayNumber = dayFrontmatter.day ?? fallbackDayNumber
      if (!dayNumber)
        continue

      const title = dayFrontmatter.title || extractDayTitle(fileNameWithoutExt, dayNumber)
      const dayDescription = extractDayDescription(content, dayFrontmatter)

      let dateStr: string
      if (dayFrontmatter.date) {
        dateStr = dayFrontmatter.date
      }
      else {
        const dayDate = new Date(startDate)
        dayDate.setDate(dayDate.getDate() + (dayNumber - 1))
        dateStr = dayDate.toISOString().split('T')[0]
      }

      const rawContent = normalizeIframeLineBreaks(content)
      const dayMeta = parseDayMetaFromMarkdown(rawContent)

      parsedDays.push({
        dayNumber,
        fileName,
        filePath,
        title,
        description: dayDescription,
        rawContent,
        date: dateStr,
        meta: dayMeta,
        location: dayFrontmatter.location,
        accommodation: dayFrontmatter.accommodation || dayFrontmatter.hotel,
        phase: dayFrontmatter.phase,
        highlight: dayFrontmatter.highlight,
        tags: dayFrontmatter.tags,
        is_ready: dayFrontmatter.is_ready,
        isReady: dayFrontmatter.isReady,
        base_city: dayFrontmatter.base_city || dayFrontmatter.baseCity,
        baseCity: dayFrontmatter.baseCity || dayFrontmatter.base_city,
        frontmatter: Object.keys(dayFrontmatter).length > 0 ? dayFrontmatter : undefined,
      })
    }
  }

  parsedDays.sort((a, b) => a.dayNumber - b.dayNumber)

  // 3. Scan Section Folders
  const sectionFolders: ParsedNoteFolder[] = []
  const checklistFiles: string[] = []
  let financesFilePath: string | undefined

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (entry.name === basename(daysDirPath) || entry.name.startsWith('.') || isTripMediaRootDirName(entry.name) || entry.name === 'attachments') {
        continue
      }

      const folderPath = join(resolvedPath, entry.name)
      const filesInFolder = readdirSync(folderPath).filter(f => f.endsWith('.md'))
      const folderNotes: ParsedNoteFile[] = []

      for (const fileName of filesInFolder) {
        const filePath = join(folderPath, fileName)
        const content = readFileSync(filePath, 'utf-8')
        const rawContent = normalizeIframeLineBreaks(content)
        folderNotes.push({
          title: fileName.replace(/\.md$/, ''),
          fileName,
          filePath,
          content: rawContent,
        })

        if (/06|чек|checklist|сборы|must-try|must-buy/i.test(entry.name) || /чек|checklist|сборы|must-try|must-buy/i.test(fileName)) {
          checklistFiles.push(filePath)
        }

        if (/04|финанс|finance|budget|бюджет/i.test(entry.name) || /финанс|finance|budget|бюджет/i.test(fileName)) {
          financesFilePath = filePath
        }
      }

      sectionFolders.push({
        folderName: entry.name,
        folderPath,
        files: folderNotes,
      })
    }
  }

  sectionFolders.sort((a, b) => a.folderName.localeCompare(b.folderName, undefined, { numeric: true }))

  // 4. Parse Checklists, Finances & Bookings into Rich Structures
  const checklistContent = parseObsidianChecklists(checklistFiles)
  const financesContent = parseObsidianFinances(financesFilePath, resolvedPath, startDate.toISOString().split('T')[0])

  // 5. Extract title, short description, cities, tags from concept/summary
  const titleMatch = mainText.match(/^#\s*(?:Концепция маршрута:\s*)?[«"']?([^»"'\n(]+)[»"']?/m)
  if (titleMatch && titleMatch[1].trim()) {
    extractedTitle = titleMatch[1].trim()
  }

  const cities = frontmatter.cities?.length ? frontmatter.cities : extractCities(mainText, parsedDays)
  const tags = frontmatter.tags?.length ? frontmatter.tags : extractTags(mainText)
  const descriptionShort = frontmatter.descriptionShort || extractShortDescription(mainText, parsedDays, cities)
  const description = extractDetailedDescription(mainText, extractedTitle)
  const coverData = resolveCoverImage(frontmatter.cover, resolvedPath)

  const lastDayDate = new Date(startDate)
  lastDayDate.setDate(lastDayDate.getDate() + Math.max(0, parsedDays.length - 1))
  const endDateStr = frontmatter.endDate || lastDayDate.toISOString().split('T')[0]

  const bookingsContent = parseObsidianBookings(resolvedPath, startDate.toISOString().split('T')[0], endDateStr)
  const { documents, documentsContent } = parseObsidianDocuments(resolvedPath)

  return {
    title: extractedTitle,
    shareSlug: frontmatter.slug,
    status: frontmatter.status,
    visibility: frontmatter.visibility,
    description,
    descriptionShort,
    ...coverData,
    cities,
    tags,
    startDate: startDate.toISOString().split('T')[0],
    endDate: endDateStr,
    days: parsedDays,
    sectionFolders,
    rootNotes,
    checklistContent,
    checklistFilesCount: checklistFiles.length,
    financesContent,
    budget: financesContent.settings.totalBudget,
    currency: financesContent.settings.mainCurrency,
    bookingsContent,
    documents,
    documentsContent,
  }
}

export function extractCities(mainText: string, parsedDays: Array<Pick<ParsedDay, 'fileName'>> = []): string[] {
  const explicitCities = parseTripFrontmatter(mainText).cities
  if (explicitCities?.length)
    return explicitCities

  const citiesMap = new Map<string, string>()

  const knownCities = [
    'Куала-Лумпур',
    'Тайбэй',
    'Цзюфэнь',
    'Пинси',
    'Тайчжун',
    'Жиюэтань',
    'Тайнань',
    'Гаосюн',
    'Хуалянь',
    'Тароко',
    'Цзяоси',
    'Сингапур',
    'Сеул',
    'Пусан',
    'Чеджу',
    'Кёнджу',
    'Шанхай',
    'Пекин',
    'Чжанцзяцзе',
    'Гуанчжоу',
    'Гонконг',
    'Токио',
    'Киото',
    'Осака',
    'Нара',
    'Хаконэ',
    'Камакура',
    'Хиросима',
    'Миядзима',
    'Химэдзи',
    'Бангкок',
    'Пхукет',
    'Самуи',
    'Чиангмай',
    'Ханой',
    'Дананг',
    'Хошимин',
    'Сапа',
    'Нячанг',
    'Катманду',
    'Покхара',
    'Лима',
    'Куско',
    'Бали',
    'Убуд',
    'Мурманск',
    'Териберка',
    'Саамская деревня',
    'Горно-Алтайск',
    'Чемал',
    'Артыбаш',
    'Акташ',
    'Манжерок',
    'Усть-Сема',
    'Ороктой',
  ]

  for (const city of knownCities) {
    const regex = new RegExp(`(^|[^\\wа-яёА-ЯЁ])${city}(?![\\wа-яёА-ЯЁ])`, 'iu')
    if (regex.test(mainText)) {
      citiesMap.set(city.toLowerCase(), city)
    }
  }

  for (const day of parsedDays) {
    const cleanName = day.fileName.replace(/\.md$/, '')
    const match = cleanName.match(/^\d{1,2}\s+([A-Za-zА-Яа-яЁё0-9\-\s]+?)(?:\s*\(|\s*[\u{1F300}-\u{1FAFF}]|\s*—|\s*[-–]\s*|\s*$)/u)
    if (match) {
      const candidate = match[1].trim()
      if (candidate.length >= 3 && candidate.length <= 30 && !/^(?:день|day|фаза|этап|вылет|прилет)/i.test(candidate)) {
        const knownMatch = knownCities.find(c => c.toLowerCase() === candidate.toLowerCase())
        const normalized = knownMatch || (candidate.charAt(0).toUpperCase() + candidate.slice(1))
        citiesMap.set(normalized.toLowerCase(), normalized)
      }
    }
  }

  // Remove incomplete prefixes if a longer known compound exists (e.g. remove "Горно" if "Горно-Алтайск" exists)
  const resultCities = Array.from(citiesMap.values())
  const filtered = resultCities.filter((c) => {
    return !resultCities.some(other => other !== c && other.toLowerCase().startsWith(`${c.toLowerCase()}-`))
  })

  return filtered.slice(0, 10)
}

export function extractTags(mainText: string): string[] {
  const explicitTags = parseTripFrontmatter(mainText).tags
  if (explicitTags?.length)
    return explicitTags

  const tagsSet = new Set<string>()

  // Macro-regions and countries with word boundaries
  if (/(?:^|[^а-яёa-z0-9])малайзи[ияею]/i.test(mainText))
    tagsSet.add('Малайзия')
  if (/(?:^|[^а-яёa-z0-9])тайван[ьеяю]/i.test(mainText))
    tagsSet.add('Тайвань')
  if (/(?:^|[^а-яёa-z0-9])сингапур/i.test(mainText))
    tagsSet.add('Сингапур')
  if (/(?:^|[^а-яёa-z0-9])(?:южн[а-яё]+\s+)?коре[еяюий](?:ск[а-яё]*)?(?![а-яёa-z0-9])/i.test(mainText) && !/(?:^|[^а-яёa-z0-9])(?:по)?коренн/i.test(mainText)) {
    tagsSet.add('Корея')
  }
  if (/(?:^|[^а-яёa-z0-9])кита[еяюий](?:ск[а-яё]*)?(?![а-яёa-z0-9])/i.test(mainText))
    tagsSet.add('Китай')
  if (/(?:^|[^а-яёa-z0-9])япони[ияею]/i.test(mainText))
    tagsSet.add('Япония')
  if (/(?:^|[^а-яёa-z0-9])та[ий]ланд/i.test(mainText))
    tagsSet.add('Таиланд')
  if (/(?:^|[^а-яёa-z0-9])вьетнам/i.test(mainText))
    tagsSet.add('Вьетнам')
  if (/(?:^|[^а-яёa-z0-9])индонези[ияею]/i.test(mainText))
    tagsSet.add('Индонезия')
  if (/(?:^|[^а-яёa-z0-9])непал/i.test(mainText))
    tagsSet.add('Непал')
  if (/(?:^|[^а-яёa-z0-9])перу(?![а-яёa-z0-9])/i.test(mainText))
    tagsSet.add('Перу')
  if (/(?:^|[^а-яёa-z0-9])(?:росси[ияею]|российск|мурманск|териберк|алта[йие]|байкал|камчатк|карели)(?![а-яёa-z0-9])/i.test(mainText))
    tagsSet.add('Россия')
  if (/(?:^|[^а-яёa-z0-9])(?:арктик[аеиу]|заполяр[ьея]|полярн[а-яё]+|мурманск|териберк|хибин)/i.test(mainText)) {
    tagsSet.add('Север')
    tagsSet.add('Арктика')
  }
  if (/(?:^|[^а-яёa-z0-9])(?:ази[яеию]|азиатск)(?![а-яёa-z0-9])/i.test(mainText))
    tagsSet.add('Азия')

  // Thematic tags
  if (/(?:^|[^а-яёa-z0-9])(?:природ[аеы]|гор[ыае]|озер[ао]|ущель[ея]|водопад|море|океан|тундр[аеы]|тайг[аеы]|вулкан)/i.test(mainText))
    tagsSet.add('Природа')
  if (/(?:^|[^а-яёa-z0-9])(?:мегаполис|небоскреб|метрополитен)/i.test(mainText))
    tagsSet.add('Мегаполисы')
  if (/(?:^|[^а-яёa-z0-9])(?:культур[аеы]|храм[а-яё]*|музе[йи]|традици[ий]|саам|этно)/i.test(mainText))
    tagsSet.add('Культура')
  if (/(?:^|[^а-яёa-z0-9])(?:гастро|кухн[яеи]|ресторан|деликатес|стритфуд|еж[ией]|краб)/i.test(mainText))
    tagsSet.add('Гастрономия')
  tagsSet.add('Путешествие')

  return Array.from(tagsSet)
}

export function extractShortDescription(mainText: string, parsedDays: ParsedDay[] = [], cities: string[] = []): string {
  if (!mainText)
    return ''

  const explicitDescription = parseTripFrontmatter(mainText).descriptionShort
  if (explicitDescription)
    return explicitDescription

  // 1. Explicit "## Краткое описание" / "## 📝 Краткое описание" section
  const shortSectionMatch = mainText.match(
    /(?:^|\n)##\s*(?:[\p{Emoji}\p{Symbol}\p{Punctuation}\s]*)(?:Краткое\s+описание(?: путешествия| маршрута| тура| экспедиции)?|Короткое\s+описание|Обзор(?: путешествия| маршрута| тура)?|Summary|Short\s+Description)[^\n]*\n([\s\S]*?)(?=\n\s*(?:##|---|```|$))/iu,
  )

  if (shortSectionMatch && shortSectionMatch[1].trim()) {
    const rawSection = shortSectionMatch[1].trim()
    const cleaned = cleanMarkdownFormatting(rawSection)
      .replace(/^[-\*]\s+/gm, '')
      .replace(/\n+/g, ' ')
      .trim()
    if (cleaned.length > 5) {
      return cleaned
    }
  }

  // 2. Search for markdown blockquote containing concept / description / idea
  const quoteBlockMatch = mainText.match(/(?:^|\n)(>\s*\*\*(?:Концепция(?:\s+(?:путешествия|маршрута|тура|экспедиции))?|Описание(?:\s+(?:маршрута|путешествия))?|Идея(?:\s+(?:маршрута|путешествия))?|О\s+(?:маршруте|путешествии)|Главное|Маршрут):\*\*[\s\S]*?)(?=\n\s*(?:```|---|##|\n(?![>]))|$)/i)

  if (quoteBlockMatch) {
    const rawQuote = quoteBlockMatch[1]
    const rawLines = rawQuote.split('\n').map(l => l.replace(/^>\s*/, '').trim()).filter(Boolean)

    const introMatch = rawLines[0].match(/^\*\*(?:Концепция(?:\s+(?:путешествия|маршрута|тура|экспедиции))?|Описание(?:\s+(?:маршрута|путешествия))?|Идея(?:\s+(?:маршрута|путешествия))?|О\s+(?:маршруте|путешествии)|Главное|Маршрут):\*\*\s*(.*)/i)
    let firstLine = introMatch ? introMatch[1] : rawLines[0]
    firstLine = cleanMarkdownFormatting(firstLine)

    let fullIntro = firstLine
    let lineIdx = 1
    while (lineIdx < rawLines.length && !/^\d+\./.test(rawLines[lineIdx])) {
      fullIntro += ` ${cleanMarkdownFormatting(rawLines[lineIdx])}`
      lineIdx++
    }
    fullIntro = fullIntro.trim()

    const introWords = fullIntro.split(/\s+/).length
    if (introWords >= 18 && /[.!?]$/.test(fullIntro)) {
      return fullIntro
    }

    const subItems: string[] = []
    for (; lineIdx < rawLines.length; lineIdx++) {
      const line = rawLines[lineIdx]
      if (!/^\d+\./.test(line))
        continue

      const boldMatches = Array.from(line.matchAll(/\*\*([^*]+)\*\*/g)).map(m => m[1].trim())

      let itemTitle = ''
      if (boldMatches.length >= 2 && /^(?:Фаза|Этап|День)/i.test(boldMatches[0])) {
        itemTitle = cleanMarkdownFormatting(boldMatches[1])
      }
      else if (boldMatches.length >= 1) {
        let t = boldMatches[0]
        t = t.replace(/^(?:День|Фаза|Этап)[^—–\-:]*[-—–:]\s*/i, '')
        itemTitle = cleanMarkdownFormatting(t)
      }

      if (itemTitle) {
        itemTitle = itemTitle.replace(/[:.]+$/, '').replace(/\s*\([^)]*\)$/, '').trim()
        if (itemTitle.length >= 3 && itemTitle.length <= 70) {
          subItems.push(itemTitle)
        }
      }
    }

    const cleanIntroBase = fullIntro.replace(/[:.]+$/, '').trim()

    if (subItems.length > 0) {
      const summaryItems = subItems.slice(0, 4).join(', ')
      return `${cleanIntroBase}: ${summaryItems}.`
    }

    if (parsedDays && parsedDays.length > 0) {
      const dayHighlights = parsedDays
        .map(d => cleanMarkdownFormatting(d.title).replace(/^День\s*\d+\s*[-—:]?\s*/i, '').replace(/^[^\w\sа-яёА-ЯЁ]+\s*/, '').trim())
        .filter(t => t.length > 3)
        .slice(0, 4)

      if (dayHighlights.length > 0) {
        return `${cleanIntroBase}. В программе: ${dayHighlights.join(', ')}.`
      }
    }

    if (introWords >= 10) {
      return `${cleanIntroBase}.`
    }
  }

  // 3. First meaningful paragraph if no quote block
  const paragraphs = mainText
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(p => p && !p.startsWith('#') && !p.startsWith('```') && !p.startsWith('---') && !p.startsWith('>'))

  for (const p of paragraphs) {
    const cleanP = cleanMarkdownFormatting(p)
      .replace(/^[-\*]\s+/gm, '')
      .replace(/\n+/g, ' ')
      .trim()

    const words = cleanP.split(/\s+/)
    if (words.length >= 10 && words.length <= 60 && !cleanP.startsWith('|')) {
      return cleanP.length > 250 ? `${cleanP.slice(0, 247)}...` : cleanP
    }
  }

  // 4. Fallback (15-30 words)
  const durationStr = parsedDays.length > 0 ? `${parsedDays.length}-дневное` : 'Увлекательное'
  const citiesStr = cities.length > 0 ? cities.slice(0, 4).join(', ') : 'региону'
  const highlights = parsedDays
    .map(d => cleanMarkdownFormatting(d.title).replace(/^День\s*\d+\s*[-—:]?\s*/i, '').replace(/^[^\w\sа-яёА-ЯЁ]+\s*/, '').trim())
    .filter(t => t.length > 3)
    .slice(0, 4)

  if (highlights.length > 0) {
    return `Насыщенное ${durationStr} путешествие: ${citiesStr}. Ключевые локации маршрута: ${highlights.join(', ')}.`
  }

  return `Насыщенное ${durationStr} путешествие по направлению ${citiesStr} с детально спланированным маршрутом, активностями и рекомендациями.`
}

export function extractDetailedDescription(mainText: string, defaultTitle: string = ''): string {
  if (!mainText)
    return defaultTitle ? `# ${defaultTitle}` : ''

  // 1. Explicit "## Подробная концепция путешествия" / "## 📖 Подробная концепция путешествия" / "## Подробная концепция" / "## Подробное описание" section
  const detailedMatch = mainText.match(
    /(?:^|\n)##\s*(?:[\p{Emoji}\p{Symbol}\p{Punctuation}\s]*)(?:Подробная\s+концепция(?: путешествия| маршрута| тура| экспедиции)?|Детальная\s+концепция(?: путешествия| маршрута| тура| экспедиции)?|Подробное\s+описание(?: путешествия| маршрута| тура| экспедиции)?|Детальное\s+описание(?: путешествия| маршрута| тура| экспедиции)?|Концепция\s+путешествия|Концепция\s+маршрута|Концепция\s+тура|Detailed\s+Concept|Detailed\s+Description)[^\n]*\n([\s\S]*?)(?=(?:\n\s*---|\n\s*##\s*(?:[\p{Emoji}\p{Symbol}\p{Punctuation}\s]*)(?:Ключевые|Разделы|Параметры|Бронирования|Финансы)|$))/iu,
  )

  if (detailedMatch && detailedMatch[1].trim()) {
    const raw = detailedMatch[1].trim()
    return raw
      .replace(/!\[\[[^\]]+\]\]/g, '')
      .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
  }

  // 2. Legacy blockquote format: > **Концепция путешествия:** ...
  const quoteBlockMatch = mainText.match(
    /(?:^|\n)(>\s*\*\*(?:Концепция(?:\s+(?:путешествия|маршрута|тура|экспедиции))?|Описание(?:\s+(?:маршрута|путешествия))?|Идея(?:\s+(?:маршрута|путешествия))?|О\s+(?:маршруте|путешествии)|Главное|Маршрут):\*\*[\s\S]*?)(?=\n\s*(?:```|---|##|\n(?![>]))|$)/i,
  )

  if (quoteBlockMatch && quoteBlockMatch[1].trim()) {
    const unquoted = quoteBlockMatch[1]
      .split('\n')
      .map(l => l.replace(/^>\s?/, ''))
      .join('\n')
      .trim()
    if (unquoted.length > 0) {
      return unquoted
        .replace(/!\[\[[^\]]+\]\]/g, '')
        .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    }
  }

  return mainText
    .replace(/!\[\[[^\]]+\]\]/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
}

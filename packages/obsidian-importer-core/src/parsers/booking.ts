/* eslint-disable no-misleading-character-class */
import type { Booking, BookingSectionContent, CarKind, FlightSegment, HotelData, OtherKind } from '../types'
import { existsSync, join, readdirSync, readFileSync, statSync } from '#platform'
import { stableId } from '../lib/stable-id'
import { classifyTransportText } from '../lib/transport-classifier'
import { extractGalleryBlocks } from './gallery'
import { extractCoordinatesFromUrl } from './location'

/**
 * Месяцы для парсинга текстовых дат (например, "29 окт", "21 нояб")
 */
const MONTHS_MAP: Record<string, number> = {
  янв: 0,
  фев: 1,
  мар: 2,
  апр: 3,
  мая: 4,
  май: 4,
  июн: 5,
  июл: 6,
  авг: 7,
  сен: 8,
  окт: 9,
  ноя: 10,
  дек: 11,
}

function parseDateSnippet(snippet: string, fallbackDate: Date): string {
  const m = snippet.match(/(\d{1,2})\s*([а-яё]+)/i)
  if (m) {
    const day = Number.parseInt(m[1], 10)
    const monthStr = m[2].toLowerCase().slice(0, 3)
    const month = MONTHS_MAP[monthStr] ?? fallbackDate.getMonth()
    // Год берём ближайший к опорной дате: «5 янв» при поездке 31 декабря — это следующий год,
    // «31 дек» при поездке 1 января — предыдущий. Иначе даты через Новый год уезжают на год назад.
    const fallbackYear = fallbackDate.getFullYear()
    const candidates = [fallbackYear - 1, fallbackYear, fallbackYear + 1]
      .map((year) => {
        const date = new Date(year, month, day, 12, 0, 0)
        return {
          iso: date.toISOString().split('T')[0],
          distance: Math.abs(date.getTime() - fallbackDate.getTime()),
        }
      })
      .sort((a, b) => a.distance - b.distance)
    return candidates[0].iso
  }
  return fallbackDate.toISOString().split('T')[0]
}

function shiftIsoDate(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().split('T')[0]
}

interface ParsedTimeRange {
  startTime: string
  endTime?: string
}

function parseTimeRange(value: string): ParsedTimeRange | undefined {
  // Only an adjacent range is an arrival; later clocks can refer to another service.
  const match = value.match(/^\s*(?:около\s+|~)?(\d{1,2}:\d{2})(?:\s*[-–—]\s*(\d{1,2}:\d{2}))?/i)
  if (!match)
    return undefined
  const normalize = (clock?: string): string | undefined => {
    if (!clock)
      return undefined
    const [hour, minute] = clock.split(':').map(Number)
    if (hour > 23 || minute > 59)
      return undefined
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  }
  const startTime = normalize(match[1])
  if (!startTime)
    return undefined
  return { startTime, endTime: normalize(match[2]) }
}

function toIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0')
  const m = String(month + 1).padStart(2, '0')
  const d = String(day).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export interface ExtractedDateRange {
  checkInDate: string
  checkOutDate: string
}

export function extractDateRangesFromText(text: string, fallbackDate: Date): ExtractedDateRange[] {
  const results: ExtractedDateRange[] = []
  const fallbackYear = fallbackDate.getFullYear()

  // 1. ISO формат: YYYY-MM-DD – YYYY-MM-DD
  const isoRegex = /(\d{4}-\d{2}-\d{2})\s*(?:[-–—]|по)\s*(\d{4}-\d{2}-\d{2})/g
  for (const m of text.matchAll(isoRegex)) {
    results.push({ checkInDate: m[1], checkOutDate: m[2] })
  }
  if (results.length > 0)
    return results

  // 2. Числовой формат: DD.MM[.YYYY] – DD.MM[.YYYY]
  const numRegex = /(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\s*(?:[-–—]|по)\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?/g
  for (const m of text.matchAll(numRegex)) {
    const startDay = Number.parseInt(m[1], 10)
    const startMonth = Number.parseInt(m[2], 10) - 1
    const startYear = m[3] ? Number.parseInt(m[3].length === 2 ? `20${m[3]}` : m[3], 10) : fallbackYear

    const endDay = Number.parseInt(m[4], 10)
    const endMonth = Number.parseInt(m[5], 10) - 1
    let endYear = m[6] ? Number.parseInt(m[6].length === 2 ? `20${m[6]}` : m[6], 10) : startYear
    if (!m[6] && endMonth < startMonth)
      endYear++

    results.push({
      checkInDate: toIsoDate(startYear, startMonth, startDay),
      checkOutDate: toIsoDate(endYear, endMonth, endDay),
    })
  }
  if (results.length > 0)
    return results

  // 3. Текстовый формат с русскими месяцами:
  // "30 окт – 03 ноя", "12–14 ноя", "12 ноя – 14 ноя"
  const textDateRegex = /(\d{1,2})(?:\s*([а-яё]+))?\s*(?:[-–—]|по)\s*(\d{1,2})\s*([а-яё]+)(?:\s*(\d{4}))?/gi
  for (const m of text.matchAll(textDateRegex)) {
    const startDay = Number.parseInt(m[1], 10)
    const endDay = Number.parseInt(m[3], 10)
    const endMonthStr = m[4].toLowerCase().slice(0, 3)
    const startMonthStr = m[2] ? m[2].toLowerCase().slice(0, 3) : endMonthStr

    const startMonth = MONTHS_MAP[startMonthStr]
    const endMonth = MONTHS_MAP[endMonthStr]

    if (startMonth !== undefined && endMonth !== undefined) {
      let startYear = m[5] ? Number.parseInt(m[5], 10) : fallbackYear
      let endYear = startYear
      if (endMonth < startMonth) {
        endYear++
      }
      else if (startMonth < fallbackDate.getMonth() && fallbackDate.getMonth() >= 10 && startMonth <= 2) {
        startYear++
        endYear++
      }

      results.push({
        checkInDate: toIsoDate(startYear, startMonth, startDay),
        checkOutDate: toIsoDate(endYear, endMonth, endDay),
      })
    }
  }

  return results
}

function inferTimezone(airportOrCity?: string, fallback = '+03:00'): string {
  if (!airportOrCity)
    return fallback
  const norm = airportOrCity.toUpperCase()
  if (/SVO|DME|VKO|LED|КАЗАНСКАЯ|МОСКВА|ПИТЕР|САНКТ|МУРМАНСК|MMK/i.test(norm))
    return '+03:00'
  if (/\bDOHA?\b|ДОХА/i.test(norm))
    return '+03:00'
  if (/\b(?:VVO|VLADIVOSTOK|KNEVICHI)\b|ВЛАДИВОСТОК|КНЕВИЧ/i.test(norm))
    return '+10:00'
  // Коды аэропортов не должны совпадать с частью названия города (например, Helsinki).
  if (/\b(?:SIN|PEN|KUL|KLIA[12]?)\b/i.test(norm))
    return '+08:00'
  if (/SINGAPORE|CHANGI|PENANG|BAYAN LEPAS|GEORGE ?TOWN|BUTTERWORTH|IPOH|KUALA LUMPUR|KL SENTRAL|СИНГАПУР|ЧАНГИ|ПЕНАНГ|ДЖОРДЖТАУН|БАТТЕРВОРТ|ИПОХ|КУАЛА[- ]ЛУМПУР/i.test(norm))
    return '+08:00'
  if (/ULV|УЛЬЯНОВСК|SAMARA|KUF/i.test(norm))
    return '+04:00'
  if (/CHIAYI|TAINAN|FENQIHU|XIAOLIUQIU|DONGGANG|CHONGDE|HUALIEN|JIAOXI|TPE|CAN|TFU|CSX|CKG|HGH|PEK|PVG|SHA|ТАЙБЭЙ|ЦЗЯОСИ|ИЛАНЬ|ХУАЛЯНЬ|BANQIAO|TAICHUNG|ТАЙЧЖУН|SUN MOON|ШУЙШЭ|АЛИШАН|ФЭНЬЦИХУ|ШИЧЖОУ|ЦЗЯИ|ТАЙНАНЬ|ГАОСЮН|KAOHSIUNG|ZUOYING|СЯОЛЮЦЮ|ДУНГАН|ЦИЦЗИНЬ|TAOYUAN|ТАОЮАНЬ|ГУАНЧЖОУ|КИТАЙ|ТАЙВАНЬ|ШАНХАЙ|ПЕКИН|ЧАНША|ЧУНЦИН|ЧЭНДУ/i.test(norm))
    return '+08:00'
  if (/NRT|HND|KIX|ТОКИО|ОСАКА|ЯПОНИЯ/i.test(norm))
    return '+09:00'
  if (/ICN|GMP|СЕУЛ|КОРЕЯ/i.test(norm))
    return '+09:00'
  if (/DPS|БАЛИ|ИНДОНЕЗИЯ/i.test(norm))
    return '+08:00'
  if (/BKK|HKT|ТАИЛАНД|ПХУКЕТ|БАНГКОК/i.test(norm))
    return '+07:00'
  return fallback
}

/**
 * Удаляет эмодзи и пиктограммы из строки, оставляя только текст.
 */
function removeEmoji(str: string): string {
  if (!str)
    return ''
  return str
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, '')
    .replace(/\u200D/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Формирует заголовок для записи об отеле.
 * Возвращает только название отеля без локации и дат.
 */
function makeHotelTitle(hotelName: string): string {
  return hotelName || 'Отель'
}

function extractHotelLocation(value: string): { lat: number, lon: number } | undefined {
  const urlMatch = value.match(/\[[^\]]*\]\((https?:\/\/[^)]+)\)/)
  const coordinates = extractCoordinatesFromUrl(urlMatch?.[1] || value)
  if (!coordinates)
    return undefined

  const [lon, lat] = coordinates
  return { lat, lon }
}

/**
 * Формирует чистый заголовок перелёта вида «Город1 - Город2»
 * из заголовка секции или массива сегментов.
 */
function makeFlightTitle(raw: string, isOutbound: boolean, isInbound: boolean, segments?: FlightSegment[]): string {
  // Приоритет — использовать города из распарсенных сегментов
  if (segments && segments.length > 0) {
    const first = segments[0]
    const last = segments[segments.length - 1]
    if (first.departureCity && last.arrivalCity) {
      return `${first.departureCity} - ${last.arrivalCity}`
    }
  }

  if (!raw)
    return isOutbound ? 'Рейс ТУДА' : (isInbound ? 'Рейс ОБРАТНО' : 'Авиаперелет')

  // Заменяем стрелки на " - " до удаления символов
  let clean = raw.replace(/\s*(?:➔|->|—|–)\s*/g, ' - ')

  // Убираем коды аэропортов в скобках: (SVO), (MMK), (SVO-B)
  clean = clean.replace(/\s*\([A-Z0-9]{3}(?:-[A-Z0-9]+)?\)/gi, '')

  // Убираем emoji и markdown
  clean = removeEmoji(clean)
  clean = clean.replace(/[*_`#\\]/g, '')

  // Нормализуем разделитель
  clean = clean.replace(/\s*-\s*/g, ' - ').replace(/\s+/g, ' ').trim()

  return clean || (isOutbound ? 'Рейс ТУДА' : (isInbound ? 'Рейс ОБРАТНО' : 'Авиаперелет'))
}

const IMAGE_EXTENSION_REGEX = /\.(png|jpg|jpeg|webp|gif|heic|heif|svg)(?:[?#]|$)/i

/**
 * Извлекает ссылки на фотографии (Obsidian wikilinks ![[...]], markdown ![](), direct URLs)
 * из блока текста или строк Markdown.
 */
export function extractPhotosFromText(text: string): string[] {
  if (!text)
    return []

  const photos: string[] = []
  const addPhoto = (raw: string): void => {
    let clean = raw.trim()
    clean = clean.replace(/^!*\[\[/, '').replace(/\]\]$/, '').split('|')[0].trim()
    clean = clean.replace(/^!*\[[^\]]*\]\(/, '').replace(/\)$/, '').trim()
    clean = clean.replace(/^[`'"]+|[`'"]+$/g, '')

    if (!clean)
      return

    if (/^https?:\/\//i.test(clean)) {
      if (!photos.includes(clean))
        photos.push(clean)
    }
    else if (IMAGE_EXTENSION_REGEX.test(clean)) {
      if (!photos.includes(clean))
        photos.push(clean)
    }
  }

  // 0. Блоки ```gallery (единый формат для дневных заметок и карточек отелей)
  for (const gallery of extractGalleryBlocks(text).galleries) {
    for (const image of gallery.images)
      addPhoto(image)
  }

  // 1. Коллауты картинок: > [!INFO]- Картинки / > [!INFO]- Фото / > [!INFO]- 📸 Фото отеля
  const calloutRegex = />\s*\[!(?:INFO|NOTE|TIP)\]-?\s*[^\n]*?(?:Картинки|Изображения|Фото(?:графии)?|Photos?|Images?|Галерея)[^\n]*[\s\S]*?(?=\n[\t \r]*\n\s*[^\s>]|\n\s*##|\n\s*###|\n\s*---|\n\s*\*\s*\*\*|$)/gi
  for (const calloutMatch of text.matchAll(calloutRegex)) {
    const callout = calloutMatch[0]
    const wikilinkRegex = /!\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g
    for (const m of callout.matchAll(wikilinkRegex)) {
      addPhoto(m[1])
    }
    const mdImageRegex = /!\[[^\]]*\]\(([^)]+)\)/g
    for (const m of callout.matchAll(mdImageRegex)) {
      addPhoto(m[1])
    }
  }

  // 2. Строка с маркером фото: * *Фото:* ![[...]], ![[...]] или ссылки
  const photoBulletRegex = /\*\s*\*(?:Фото(?:графии)?|Галерея|Photos?|Images?):\*\s*([^\n]+)/gi
  for (const bMatch of text.matchAll(photoBulletRegex)) {
    const line = bMatch[1]
    const wikilinkRegex = /!?\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g
    for (const m of line.matchAll(wikilinkRegex)) {
      addPhoto(m[1])
    }
    const mdRegex = /!?\[[^\]]*\]\(([^)]+)\)/g
    for (const m of line.matchAll(mdRegex)) {
      addPhoto(m[1])
    }
    const tokens = line.split(/[,\s]+/)
    for (const token of tokens) {
      if (token.includes('://') || IMAGE_EXTENSION_REGEX.test(token)) {
        addPhoto(token)
      }
    }
  }

  // 3. Общие wikilinks картинок в тексте
  const generalWikilink = /!\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g
  for (const m of text.matchAll(generalWikilink)) {
    addPhoto(m[1])
  }

  // 4. Общие markdown картинки в тексте
  const generalMdImage = /!\[[^\]]*\]\(([^)]+)\)/g
  for (const m of text.matchAll(generalMdImage)) {
    addPhoto(m[1])
  }

  return photos
}

export function normalizeHotelKey(name: string): string {
  if (!name)
    return ''
  return removeEmoji(name)
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[_`*\\#]/g, '')
    .replace(/[^a-zа-яё0-9]/gi, '')
    .trim()
}

function findInHotelMap<T>(map: Map<string, T>, targetName: string): T | undefined {
  const targetKey = normalizeHotelKey(targetName)
  if (!targetKey)
    return undefined
  if (map.has(targetKey))
    return map.get(targetKey)

  for (const [k, v] of map) {
    if (k && (k.includes(targetKey) || targetKey.includes(k))) {
      return v
    }
  }
  return undefined
}

type PlannedHotelCheckIn = Pick<HotelData, 'plannedCheckInDate' | 'checkInTime'>

function parsePlannedHotelCheckIns(block: string): PlannedHotelCheckIn[] {
  const pattern = /^\s*[*+-] +(?:\*\*|\*)Планируемое заселение:(?:\*\*|\*) +`?(\d{4}-\d{2}-\d{2})(?:[ T]((?:[01]\d|2[0-3]):[0-5]\d))?`? *\r?$/gim

  return Array.from(block.matchAll(pattern)).flatMap(([, date, time]) => {
    const parsed = new Date(`${date}T00:00:00Z`)
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date)
      ? [{ plannedCheckInDate: date, ...(time ? { checkInTime: time } : {}) }]
      : []
  })
}

function findPlannedHotelCheckIn(checkIns: PlannedHotelCheckIn[], from: string, to: string): PlannedHotelCheckIn | undefined {
  return checkIns.find(({ plannedCheckInDate: date }) => date && date >= from && (date < to || date === from))
}

/**
 * Парсер отелей из файла Отели.md
 */
export function parseHotelsMarkdown(content: string, startDateStr: string): Booking[] {
  const startDate = new Date(startDateStr)
  const bookings: Booking[] = []

  // 1. Ищем детали отелей по подсекциям (каталогу)
  const detailSections = content.split(/\n(?=###?\s+)/)
  const featuresMap = new Map<string, string>()
  const photosMap = new Map<string, string[]>()
  const checkInsByHotel = new Map<string, PlannedHotelCheckIn[]>()

  for (const sec of detailSections) {
    // Галерея основного отеля может находиться в конце секции после документов
    // и альтернатив. Нулевой отступ отличает её от вложенных галерей альтернатив.
    const primaryLineMatch = sec.match(/^\*\s*\*\*(?:✅\s*)?(?:Забронировано|№1[^*]*):\*\*\s*([^\n]+)/m)
    if (primaryLineMatch) {
      const primaryNameMatch = primaryLineMatch[1].match(/\[([^\]]+)\](?:\([^)]+\))?/) || primaryLineMatch[1].match(/\*\*([^*]+)\*\*/)
      const primaryName = primaryNameMatch?.[1]?.replace(/[*_`\\]/g, '').trim()
      const primaryCallouts = Array.from(sec.matchAll(/^>\s*\[!(?:INFO|NOTE|TIP)\]-?\s*(?:Картинки|Изображения|Фото(?:графии)?|Photos?|Images?|Галерея)[^\n]*\n((?:>[^\n]*(?:\n|$))*)/gim))
      if (primaryName && primaryCallouts.length > 0) {
        const key = normalizeHotelKey(primaryName)
        const photos = primaryCallouts.flatMap(match => extractPhotosFromText(match[0]))
        if (key && photos.length > 0)
          photosMap.set(key, Array.from(new Set(photos)))
      }
    }

    const hotelBlocks = sec.split(/\n(?=^\*\s*\*\*(?:[^*]+?)(?:\*\*:|:\*\*)|^####?\s*)/m)

    for (const block of hotelBlocks) {
      const hotelLineMatch = block.match(/^\*\s*\*\*(?:[^*]+?)(?:\*\*:|:\*\*)\s*([^\n]+)/m)
        || block.match(/\*\s*\*\*(?:[^*]+)\*\*:\s*([^\n]+)/i)
        || block.match(/####?\s*\d*\.?\s*(?:🏆|🎨|🌲|🌊)?\s*([^\n]+)/i)

      let rawName = ''
      if (hotelLineMatch) {
        const afterPrefix = hotelLineMatch[1]
        const linkInLine = afterPrefix.match(/\[([^\]]+)\](?:\([^)]+\))?/)
        const boldInLine = afterPrefix.match(/\*\*([^*]+)\*\*/)
        if (linkInLine) {
          rawName = linkInLine[1]
        }
        else if (boldInLine) {
          rawName = boldInLine[1]
        }
        else {
          rawName = afterPrefix.split(/\s+[—–\-]\s+|\s*[—–]\s*/)[0]
        }
      }
      else {
        const generalLink = block.match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/)
        const generalBold = block.match(/\*\*([^*]+)\*\*/)
        if (generalLink) {
          rawName = generalLink[1]
        }
        else if (generalBold) {
          rawName = generalBold[1]
        }
      }

      if (rawName) {
        rawName = rawName.replace(/[*_`\\]/g, '').trim()
        const key = normalizeHotelKey(rawName)
        if (key) {
          const checkIns = parsePlannedHotelCheckIns(block)
          if (checkIns.length > 0)
            checkInsByHotel.set(key, [...(checkInsByHotel.get(key) || []), ...checkIns])

          const featuresMatch = block.match(/\*\s*\*(?:Особенности|Инфраструктура и удобства|Инфраструктура|Сервис и особенности):\*\s*([^\n]+)/i)
            || block.match(/\*\s*\*\*Инфраструктура[^*]*\*\*:\s*([^\n]+)/i)

          if (featuresMatch) {
            featuresMap.set(key, featuresMatch[1].trim())
          }

          const blockPhotos = extractPhotosFromText(block)
          if (blockPhotos.length > 0) {
            const existing = photosMap.get(key) || []
            photosMap.set(key, Array.from(new Set([...existing, ...blockPhotos])))
          }
        }
      }
    }
  }

  // 2. Парсим таблицу отелей
  const lines = content.split('\n')

  // Динамические индексы столбцов — определяем по строке заголовка таблицы
  let colNights = 0
  let colLocation = 1
  let colHotel = 2
  let colFeatures = -1
  let colHotelLocation = -1
  let colPhotos = -1
  let headerDetected = false

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|'))
      continue

    // Строка разделителя
    if (trimmed.includes('---'))
      continue

    const cols = trimmed.slice(1, -1).split('|').map(c => c.trim())

    // Пытаемся распознать строку заголовка таблицы
    if (!headerDetected && /ночи|локаци|отел|итого|цена/i.test(trimmed)) {
      // Определяем индексы по ключевым словам в заголовках
      const lc = cols.map(c => c.toLowerCase())
      const findIdx = (patterns: RegExp[]): number => {
        for (const p of patterns) {
          const idx = lc.findIndex(c => p.test(c))
          if (idx !== -1)
            return idx
        }
        return -1
      }

      const iNights = findIdx([/ночи|ночь|дни/])
      const iLocation = findIdx([/локаци|город/])
      const iHotelLocation = findIdx([/локаци.*отел|отел.*локаци|координат|карта/])
      const iHotel = findIdx([/отел/])
      const iFeatures = findIdx([/особен|инфра|удобства|оценка/])
      const iPhotos = findIdx([/фото|галере|photo|image/])

      if (iNights !== -1)
        colNights = iNights
      if (iLocation !== -1)
        colLocation = iLocation
      if (iHotelLocation !== -1)
        colHotelLocation = iHotelLocation
      if (iHotel !== -1)
        colHotel = iHotel
      colFeatures = iFeatures
      if (iPhotos !== -1)
        colPhotos = iPhotos

      headerDetected = true
      continue
    }

    // Пропускаем строки заголовков и прочие нежелательные строки
    if (/ночи|локация|отель|итого|стоимость \/ ночь/i.test(trimmed))
      continue

    if (cols.length >= 4) {
      const nightsCol = cols[colNights]?.replace(/[*_`]/g, '').trim() ?? ''
      const rawLocationCol = cols[colLocation] ?? ''
      const hotelLocationCol = colHotelLocation === -1 ? '' : (cols[colHotelLocation] ?? '')
      const hotelCol = cols[colHotel] ?? ''
      const featuresCol = colFeatures === -1 ? '' : (cols[colFeatures]?.replace(/[*_`]/g, '').trim() ?? '')

      let hotelName = hotelCol.replace(/[_`]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim()
      let sourceUrl: string | undefined
      const linkMatch = hotelCol.match(/\[([^\]]+)\]\(([^)]+)\)/)
      if (linkMatch) {
        hotelName = linkMatch[1].replace(/[_`\\]/g, '').trim()
        sourceUrl = linkMatch[2].trim()
      }

      // Убираем пометки оплаты вида *(оплачено)* или (оплачено)
      hotelName = hotelName.replace(/\*\(оплачено\)\*/gi, '').replace(/\(оплачено\)/gi, '').trim()

      // Убираем эмодзи из имени отеля
      hotelName = removeEmoji(hotelName).trim()

      // Если отель основной или единственный в строке
      if (hotelName && !/опция|альтернатива/i.test(nightsCol)) {
        // Проверяем наличие явных дат в столбце локации или во всей строке
        const extractedDates = extractDateRangesFromText(rawLocationCol, startDate)
        if (extractedDates.length === 0) {
          const fallbackDates = extractDateRangesFromText(line, startDate)
          if (fallbackDates.length > 0)
            extractedDates.push(...fallbackDates)
        }

        // Поддержка нескольких периодов проживания в одной строке (например, "14–15, 17–18" или "15–16, 18–19")
        const subRanges = nightsCol.split(',').map(s => s.trim()).filter(Boolean)
        const parsedRanges: Array<{ start: number, end: number }> = []

        for (const sub of subRanges) {
          const rangeMatch = sub.match(/(\d{1,2})\s*[-–—]\s*(\d{1,2})/)
          if (rangeMatch) {
            parsedRanges.push({
              start: Number.parseInt(rangeMatch[1], 10),
              end: Number.parseInt(rangeMatch[2], 10),
            })
          }
          else {
            const singleMatch = sub.match(/(\d{1,2})/)
            if (singleMatch) {
              const num = Number.parseInt(singleMatch[1], 10)
              parsedRanges.push({ start: num, end: num })
            }
          }
        }

        if (parsedRanges.length === 0 && extractedDates.length > 0) {
          for (let i = 0; i < extractedDates.length; i++) {
            parsedRanges.push({ start: 1, end: 1 })
          }
        }
        else if (parsedRanges.length === 0) {
          parsedRanges.push({ start: 1, end: 1 })
        }

        for (let rIdx = 0; rIdx < parsedRanges.length; rIdx++) {
          let checkInDate: string
          let checkOutDate: string

          if (extractedDates[rIdx]) {
            checkInDate = extractedDates[rIdx].checkInDate
            checkOutDate = extractedDates[rIdx].checkOutDate
          }
          else if (extractedDates.length === 1 && parsedRanges.length === 1) {
            checkInDate = extractedDates[0].checkInDate
            checkOutDate = extractedDates[0].checkOutDate
          }
          else {
            const { start: startDayNum, end: endDayNum } = parsedRanges[rIdx]

            const inDate = new Date(startDate)
            inDate.setDate(inDate.getDate() + (startDayNum - 1))
            checkInDate = inDate.toISOString().split('T')[0]

            const outDate = new Date(startDate)
            outDate.setDate(outDate.getDate() + endDayNum)
            checkOutDate = outDate.toISOString().split('T')[0]
          }

          const features = findInHotelMap(featuresMap, hotelName) || featuresCol || ''
          const catalogPhotos = findInHotelMap(photosMap, hotelName) || []
          const tablePhotos = colPhotos !== -1 ? extractPhotosFromText(cols[colPhotos] || '') : []
          const rowPhotos = extractPhotosFromText(line)
          const allPhotos = Array.from(new Set([...catalogPhotos, ...tablePhotos, ...rowPhotos]))

          const notes = features.trim()

          // Чистим локацию: убираем эмодзи, разметку, даты в скобках типа "(30 окт – 03 ноя)" или "(12–14 ноя, 15–17 ноя)"
          const cleanLocation = removeEmoji(rawLocationCol)
            .replace(/[*_`]/g, '')
            .replace(/\(\s*\d{1,2}(?:\s*[а-яё]+|\.\d{2})?[^)]*[-–—][^)]*\)/gi, '') // убираем диапазоны дат
            .replace(/\(\s*\d{1,2}\s*[а-яё]+[^)]*\)/gi, '') // убираем одиночные даты
            .replace(/\s+/g, ' ')
            .trim()

          const baseTitle = makeHotelTitle(hotelName)
          const stayTitle = parsedRanges.length > 1 ? `${baseTitle} (${rIdx + 1}-й заезд)` : baseTitle

          bookings.push({
            id: stableId('booking-hotel', hotelName, checkInDate, checkOutDate),
            type: 'hotel',
            icon: 'mdi:hotel',
            title: stayTitle,
            data: {
              hotelName,
              address: cleanLocation || undefined,
              location: extractHotelLocation(hotelLocationCol),
              checkInDate,
              checkOutDate,
              ...findPlannedHotelCheckIn(checkInsByHotel.get(normalizeHotelKey(hotelName)) || [], checkInDate, checkOutDate),
              notes: notes || undefined,
              sourceUrl,
              photos: allPhotos.length > 0 ? allPhotos : undefined,
              imageUrls: allPhotos.length > 0 ? allPhotos : undefined,
            },
          })
        }
      }
    }
  }

  // 3. Fallback: Если таблицы нет, парсим из списков каталога
  if (bookings.length === 0) {
    for (const sec of detailSections) {
      const linkMatch = sec.match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/)
      const nameMatch = sec.match(/####?\s*\d*\.?\s*(?:🏆|🎨|🌲|🌊)?\s*([^\n(\]]+)/i)
      if (linkMatch || nameMatch) {
        let hotelName = (linkMatch ? linkMatch[1] : nameMatch![1]).replace(/[*_`\\]/g, '').trim()
        hotelName = hotelName.replace(/\*\(оплачено\)\*/gi, '').replace(/\(оплачено\)/gi, '').trim()
        hotelName = removeEmoji(hotelName).trim()

        const sourceUrl = linkMatch ? linkMatch[2].trim() : undefined
        const locMatch = sec.match(/\*\s*\*(?:Локация|Адрес):\*\s*([^\n]+)/i)
        const notesMatch = sec.match(/\*\s*\*(?:Инфраструктура|Особенности):\*\s*([^\n]+)/i)

        const address = locMatch ? locMatch[1].replace(/[*_`]/g, '').trim() : undefined
        const notes = notesMatch ? notesMatch[1].trim() : ''

        const headerLine = sec.split('\n')[0] || ''
        const secDates = extractDateRangesFromText(headerLine, startDate)
        const checkInDate = secDates[0]?.checkInDate ?? startDateStr
        const checkOutDate = secDates[0]?.checkOutDate ?? startDateStr
        const secPhotos = extractPhotosFromText(sec)

        bookings.push({
          id: stableId('booking-hotel', hotelName, checkInDate, checkOutDate),
          type: 'hotel',
          icon: 'mdi:hotel',
          title: `Отель: ${hotelName}`,
          data: {
            hotelName,
            address,
            checkInDate,
            checkOutDate,
            ...findPlannedHotelCheckIn(checkInsByHotel.get(normalizeHotelKey(hotelName)) || [], checkInDate, checkOutDate),
            notes: notes || undefined,
            sourceUrl,
            photos: secPhotos.length > 0 ? secPhotos : undefined,
            imageUrls: secPhotos.length > 0 ? secPhotos : undefined,
          },
        })
      }
    }
  }

  return bookings
}

/**
 * Разбирает маршрут строки перелёта на остановки: «Москва (SVO C) ➔ Чэнду ➔ Сингапур (SIN T2)».
 * Строка может описывать перелёт с пересадкой целиком — промежуточные города не должны теряться.
 */
interface FlightRouteStop {
  city: string
  airport?: string
  terminal?: string
}

function parseFlightRouteStops(routeCol: string): FlightRouteStop[] {
  return routeCol
    .replace(/[*_`]/g, '')
    .split('➔')
    .map(part => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^([^(]+?)\s*(?:\(([^)]*)\))?$/)
      if (!match)
        return { city: part }
      const city = match[1].trim()
      const airportSpec = match[2]?.trim()
      if (!airportSpec)
        return { city }
      const [airport, terminal] = airportSpec.split(/[-\s]+/).filter(Boolean)
      return { city, airport, terminal }
    })
}

/**
 * Парсер авиаперелетов из файла Авиаперелеты.md
 */
export function parseFlightsMarkdown(content: string, startDateStr: string, endDateStr?: string): Booking[] {
  const startDate = new Date(startDateStr)
  const endDate = endDateStr ? new Date(endDateStr) : new Date(startDate)
  const bookings: Booking[] = []

  // Общая ссылка на покупку билетов и общие примечания
  let sourceUrl: string | undefined
  const linkMatch = content.match(/\[[^\]]*(?:Trip\.com|Авиасейлс|Билет|Купить|Бронирован)[^\]]*\]\((https?:\/\/[^)]+)\)/i)
    || content.match(/\(?(https?:\/\/[^\s\)]+trip\.com[^\s\)]*)\)?/i)
  if (linkMatch) {
    sourceUrl = linkMatch[1].trim()
  }

  let generalNotes = ''
  const priceMatch = content.match(/Стоимость:[^\n*]+`?([^\n`*]+)`?/i)
  if (priceMatch) {
    generalNotes = `Стоимость: ${priceMatch[1].trim()}`
  }

  // Разделяем на секции перелетов
  const flightSections = content.split(/\n(?=##\s*(?:🛫|✈️)?\s*\d*\.?\s*Перелет)/i)

  for (const fSec of flightSections) {
    const isOutbound = /ТУДА|Москва\s*➔|вылет|отправлен/i.test(fSec) && !/ОБРАТНО/i.test(fSec)
    const isInbound = /ОБРАТНО|➔\s*Москва|возвращен/i.test(fSec)

    // Извлекаем сырой заголовок маршрута из заголовка секции (после «Перелет ...:»)
    const titleMatch = fSec.match(/##\s*[^\n]*(?:Перелет|Рейс)[^\n:]*:\s*([^\n]+)/i)
    const rawRouteTitle = titleMatch ? titleMatch[1].trim() : ''

    const segments: FlightSegment[] = []
    const viaRouteLabels: string[] = []
    const lines = fSec.split('\n')

    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed.startsWith('|') && trimmed.endsWith('|') && !trimmed.includes('---') && !/сегмент|рейс|отправление/i.test(trimmed)) {
        const cols = trimmed.slice(1, -1).split('|').map(c => c.trim())
        if (cols.length >= 4 && !/пересадка|стыковка/i.test(cols[0])) {
          const routeCol = cols[0]
          const flightCol = cols[1]
          const depCol = cols[2]
          const arrCol = cols[3]

          const routeStops = parseFlightRouteStops(routeCol)
          if (routeStops.length >= 2) {
            const departureStop = routeStops[0]
            const arrivalStop = routeStops[routeStops.length - 1]
            const departureCity = departureStop.city
            const departureAirport = departureStop.airport || 'SVO'
            const terminalDeparture = departureStop.terminal

            const arrivalCity = arrivalStop.city
            const arrivalAirport = arrivalStop.airport || 'TPE'
            const terminalArrival = arrivalStop.terminal

            const viaCities = routeStops.slice(1, -1).map(stop => stop.city)
            if (viaCities.length > 0)
              viaRouteLabels.push(`Маршрут: ${routeStops.map(stop => stop.city).join(' ➔ ')}`)

            const fnMatch = flightCol.match(/([A-Z0-9]{2}\s*\d{1,4})/i)
            const flightNumber = fnMatch ? fnMatch[1].trim() : ''
            const aircraftMatch = flightCol.match(/`?([A-Za-z0-9\s\-]+(?:A3\d\d|Boeing\s*\d\d\d|Airbus|Сухой|SSJ|Embraer)[^`<]*)`?/i)
            const aircraft = aircraftMatch ? aircraftMatch[1].trim() : ''

            const depTimeMatch = depCol.match(/(\d{1,2}:\d{2})/)
            const depTime = depTimeMatch ? depTimeMatch[1] : '12:00'
            const depDateStr = parseDateSnippet(depCol, isOutbound ? startDate : endDate)

            const arrTimeMatch = arrCol.match(/(\d{1,2}:\d{2})/)
            const arrTime = arrTimeMatch ? arrTimeMatch[1] : '14:00'
            const arrDateStr = parseDateSnippet(arrCol, isOutbound ? startDate : endDate)

            const departureTimeZone = inferTimezone(departureStop.airport || departureCity)
            const arrivalTimeZone = inferTimezone(arrivalStop.airport || arrivalCity)

            const seatMatch = trimmed.match(/(?:мест[оа]|seat[s]?):\s*([A-Za-z0-9,\s]+?)(?:\||<br|\n|$)/i)
            const seat = seatMatch ? seatMatch[1].trim() : undefined

            segments.push({
              departureCity,
              arrivalCity,
              departureAirport,
              arrivalAirport,
              terminalDeparture: terminalDeparture || undefined,
              terminalArrival: terminalArrival || undefined,
              flightNumber: flightNumber || undefined,
              airline: flightNumber.startsWith('CZ') ? 'China Southern Airlines' : (flightNumber.startsWith('SU') ? 'Аэрофлот' : undefined),
              aircraft: aircraft || undefined,
              seat: seat || undefined,
              departureDateTime: `${depDateStr}T${depTime}:00`,
              arrivalDateTime: `${arrDateStr}T${arrTime}:00`,
              departureTimeZone,
              arrivalTimeZone,
            })
          }
        }
      }
    }

    if (segments.length > 0) {
      const flightPhotos = extractPhotosFromText(fSec)
      const notes = [generalNotes, viaRouteLabels[0]].filter(Boolean).join('. ')
      bookings.push({
        id: stableId('booking-flight', segments[0]?.departureDateTime, segments.at(-1)?.arrivalDateTime, makeFlightTitle(rawRouteTitle, isOutbound, isInbound, segments)),
        type: 'flight',
        icon: 'mdi:airplane',
        title: makeFlightTitle(rawRouteTitle, isOutbound, isInbound, segments),
        data: {
          bookingReference: '',
          sourceUrl: sourceUrl || undefined,
          notes: notes || undefined,
          segments,
          photos: flightPhotos.length > 0 ? flightPhotos : undefined,
          imageUrls: flightPhotos.length > 0 ? flightPhotos : undefined,
        },
      })
    }
  }

  // 4. Fallback: Если структурированных сегментов в таблице не найдено (как в кратких перелетах Мурманска)
  if (bookings.length === 0) {
    const routeMatch = content.match(/Маршрут:[^\n`*]+`?([A-Z\s/]+➔[A-Z\s/]+)`?/i)
      || content.match(/Москва\s*➔\s*([^\n(\]]+)/i)

    const routeText = routeMatch ? routeMatch[0].replace(/[*_`]/g, '').trim() : 'Москва ➔ Регион'
    const cleanTitle = makeFlightTitle(routeText, true, false)

    bookings.push({
      id: stableId('booking-flight', startDateStr, cleanTitle),
      type: 'flight',
      icon: 'mdi:airplane',
      title: cleanTitle,
      data: {
        bookingReference: '',
        sourceUrl: sourceUrl || undefined,
        notes: generalNotes || undefined,
        segments: [
          {
            departureCity: 'Москва',
            departureAirport: 'SVO',
            arrivalCity: 'Пункт назначения',
            departureDateTime: `${startDateStr}T10:00:00`,
            arrivalDateTime: `${startDateStr}T12:40:00`,
            departureTimeZone: '+03:00',
            arrivalTimeZone: '+03:00',
          },
        ],
      },
    })
  }

  return bookings
}

/**
 * Парсер поездов, трансферов и экскурсий из файла Транспорт.md / Поезда.md
 */
export function parseTransportMarkdown(content: string, startDateStr: string): Booking[] {
  const startDate = new Date(startDateStr)
  const bookings: Booking[] = []
  const lines = content.split('\n')
  const localTimezone = content.match(/^>[ \t]*\*\*Часовой пояс:\*\*[ \t]*UTC([+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))\b/im)?.[1]
  const defaultTimezone = localTimezone ?? (/тайван|taiwan|тайбэй|taipei|tpe/i.test(content) ? '+08:00' : '+03:00')

  // Собираем ссылки из текста советов в конце файла
  const urlMap = new Map<string, string>()
  const links = content.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g)
  for (const l of links) {
    const text = l[1].toLowerCase()
    const url = l[2]
    urlMap.set(text, url)
    if (url.includes('rosatomflot'))
      urlMap.set('ленин', url)
    if (url.includes('oopt-murman'))
      urlMap.set('оопт', url)
    if (url.includes('sam-syit'))
      urlMap.set('саам', url)
  }

  /**
   * Определяет тип, иконку и пометку («тег») по тексту в колонке «Транспорт».
   *
   * Раздел `car` («Авто») — только автомобильный транспорт (такси, трансфер,
   * аренда, личное авто, авто с водителем, автобус). Раздел `other` («Другое») —
   * паромы, катера, канатные дороги, электровелосипеды и прочие перемещения,
   * которые не являются ни автомобилем, ни поездом.
   */
  function classifyTransport(transportText: string, segmentText: string): { type: 'train' | 'car' | 'other', icon: string, kind?: CarKind | OtherKind } {
    const { type, icon, kind } = classifyTransportText(transportText, segmentText)
    return { type, icon, kind }
  }

  /**
   * Извлекает маршрут «A ➔ B» из сегмента или генерирует осмысленное название.
   * Никогда не возвращает дату или пустую строку.
   */
  function extractRouteTitle(segmentCol: string, transportCol: string): { title: string, from: string, to: string } {
    // Ищем стрелочный маршрут A ➔ B (может быть несколько точек через ➔)
    const arrowMatch = segmentCol.match(/(.+?)\s*(?:➔|→|->)\s*(.+)/)
    if (arrowMatch) {
      // Берём первую и последнюю точки если несколько ➔
      const parts = segmentCol.split(/\s*(?:➔|→|->)\s*/)
      const to = parts[parts.length - 1].trim()
      const fromClean = parts[0].trim()
      return { title: parts.join(' ➔ '), from: fromClean, to }
    }

    // Ищем паттерн «Аэропорт / Вокзал / Порт» в тексте сегмента
    const locationParts = segmentCol.split(/[(),;]+/).map(s => s.trim()).filter(s => s.length > 3)
    if (locationParts.length >= 2) {
      const from = locationParts[0]
      const to = locationParts[1]
      return { title: `${from} ➔ ${to}`, from, to }
    }

    // Попытка извлечь имя из колонки транспорта
    const transportClean = removeEmoji(transportCol).replace(/[*_`]/g, '').replace(/\([^)]*\)/g, '').trim()
    if (transportClean && transportClean.length > 4)
      return { title: transportClean, from: '', to: '' }

    // Финальный fallback — хоть что-то осмысленное
    const segClean = removeEmoji(segmentCol).replace(/[*_`]/g, '').replace(/\d{1,2}\s*[а-яё]+\s*(?:\([^)]*\))?/gi, '').trim()
    return { title: segClean || 'Трансфер', from: '', to: '' }
  }

  let ignoreTable = false
  let ignoredTableStarted = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed === '<!-- bookings:ignore -->') {
      ignoreTable = true
      continue
    }
    if (ignoreTable) {
      if (trimmed.startsWith('|')) {
        ignoredTableStarted = true
        continue
      }
      if (!trimmed && !ignoredTableStarted)
        continue
      ignoreTable = false
      ignoredTableStarted = false
    }
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && !trimmed.includes('---')) {
      const cols = trimmed.slice(1, -1).split('|').map(c => c.trim())
      const firstCell = removeEmoji(cols[0] ?? '').replace(/[*_`.]/g, '').trim()
      if (/^(?:дата(?:\s*день)?|день|сегмент|маршрут)$/i.test(firstCell))
        continue

      // Формат графика: | День | Дата/День | Сегмент | Транспорт | Время в пути | Способ бронирования |
      if (cols.length >= 5 && /^(?:\d{1,2}\b|Пре-сегмент\s*\()/i.test(firstCell)) {
        const dayCol = cols[0].replace(/[*_`]/g, '').trim()
        // Гибко определяем, какая колонка что содержит:
        // col[1] может быть "дата/день недели" или сразу сегмент (если 5 колонок)
        // Если col[1] выглядит как дата — col[2] это сегмент, col[3] транспорт, col[4] время, col[5] оплата
        // Если col[1] не дата — col[1] это сегмент, col[2] транспорт, col[3] время, col[4] оплата
        let segmentCol: string
        let transportCol: string
        let durationCol: string
        let paymentCol: string

        const col1LooksLikeDate = /^\d{1,2}\s*[а-яё]+\s*(?:\([^)]*\))?$/i.test(cols[1].replace(/[*_`]/g, '').trim())

        if (col1LooksLikeDate && cols.length >= 6) {
          // формат с отдельной колонкой даты
          segmentCol = cols[2].replace(/[*_`]/g, '').trim()
          transportCol = cols[3].replace(/[*_`]/g, '').trim()
          durationCol = cols[4].replace(/[*_`]/g, '').trim()
          paymentCol = cols.slice(5).join('; ').replace(/[*_`]/g, '').trim()
        }
        else {
          // стандартный формат (дата вместе с номером дня, или её нет)
          segmentCol = cols[1].replace(/[*_`]/g, '').trim()
          transportCol = cols[2].replace(/[*_`]/g, '').trim()
          durationCol = cols[3].replace(/[*_`]/g, '').trim()
          paymentCol = cols.slice(4).join('; ').replace(/[*_`]/g, '').trim()
        }

        // Если сегмент по-прежнему похож на дату — пробуем следующую колонку
        if (/^\d{1,2}\s*[а-яё]+\s*(?:\([^)]*\))?$/i.test(segmentCol) && cols.length > 5) {
          segmentCol = cols[2].replace(/[*_`]/g, '').trim()
          transportCol = cols[3].replace(/[*_`]/g, '').trim()
          durationCol = cols[4].replace(/[*_`]/g, '').trim()
          paymentCol = cols.slice(5).join('; ').replace(/[*_`]/g, '').trim()
        }

        const dateSource = col1LooksLikeDate ? cols[1].replace(/[*_`]/g, '').trim() : dayCol
        const dateStr = /[а-яё]/i.test(dateSource)
          ? (extractDateRangesFromText(dateSource, startDate)[0]?.checkInDate ?? parseDateSnippet(dateSource, startDate))
          : (() => {
              const dayNum = Number.parseInt(dayCol, 10) || 1
              const eventDate = new Date(startDate)
              eventDate.setDate(eventDate.getDate() + (dayNum - 1))
              return eventDate.toISOString().split('T')[0]
            })()
        const plannedTimingMatch = durationCol.match(/(?:^|;)\s*план:\s*(.+)$/i)
        const plannedTiming = plannedTimingMatch?.[1].trim()
        const schedule = plannedTimingMatch ? durationCol.slice(0, plannedTimingMatch.index).trim() : durationCol
        const timeRange = parseTimeRange(schedule)
        const departureTime = timeRange?.startTime
        const arrivalTime = timeRange?.endTime
        const explicitDates = extractDateRangesFromText(dateSource, startDate)[0]
        const arrivalDateStr = explicitDates?.checkOutDate ?? (arrivalTime && departureTime && arrivalTime < departureTime
          ? shiftIsoDate(dateStr, 1)
          : dateStr)
        // A date without a clock preserves the timeline day without inventing a departure.
        const departureDateTime = departureTime ? `${dateStr}T${departureTime}:00` : dateStr
        const arrivalDateTime = arrivalTime ? `${arrivalDateStr}T${arrivalTime}:00` : undefined

        // Пропускаем авиаперелеты (они парсятся отдельно из Авиаперелеты.md)
        if (/✈|авиа|самолет|flight/i.test(transportCol) || /авиаперелет/i.test(segmentCol) || /авиабилет/i.test(paymentCol))
          continue

        // Пропускаем короткие внутригородские поездки (такси не к аэропорту)
        if (/яндекс\s*go|городское\s*такси/i.test(transportCol) && !/аэропорт/i.test(segmentCol))
          continue

        // Пропускаем передвижения внутри острова (без ➔ и слишком короткие описания)
        if (!segmentCol || segmentCol.length < 5)
          continue

        let sourceUrl: string | undefined
        for (const [key, url] of urlMap.entries()) {
          if (segmentCol.toLowerCase().includes(key) || transportCol.toLowerCase().includes(key) || paymentCol.toLowerCase().includes(key)) {
            sourceUrl = url
            break
          }
        }
        if (!sourceUrl) {
          const directUrlMatch = paymentCol.match(/([a-z0-9\-]+\.(?:ru|com|org|net|tw)\/\S+)/i)
            || paymentCol.match(/(?:https?:\/\/)([a-z0-9\-.]+\.[a-z]{2,})/i)
          if (directUrlMatch) {
            sourceUrl = directUrlMatch[0].startsWith('http') ? directUrlMatch[0] : `https://${directUrlMatch[1]}`
          }
        }

        const notes = [
          transportCol,
          schedule ? `Время в пути: ${schedule}` : '',
          paymentCol,
        ].filter(Boolean).join('. ')

        const transportPhotos = extractPhotosFromText(line)

        // Экскурсия / билет / пропуск
        if (/экскурси|билет|пропуск|эко-сбор|музей|сеанс/i.test(segmentCol)
          || /экскурси|музей|билет/i.test(transportCol)) {
          const cleanTitle = removeEmoji(segmentCol).replace(/[*_`]/g, '').replace(/^[^а-яёa-z0-9]+/i, '').trim()
          bookings.push({
            id: stableId('booking-attraction', dateStr, cleanTitle),
            type: 'attraction',
            icon: 'mdi:ticket-confirmation-outline',
            title: cleanTitle,
            data: {
              attractionName: cleanTitle,
              dateTime: departureDateTime,
              notes,
              sourceUrl,
              photos: transportPhotos.length > 0 ? transportPhotos : undefined,
              imageUrls: transportPhotos.length > 0 ? transportPhotos : undefined,
            },
          })
          continue
        }

        // Обычный транспорт — определяем тип, пометку и генерируем осмысленный тайтл
        const { type, icon, kind } = classifyTransport(transportCol, segmentCol)
        // Пешие переходы описываются в маршруте дня и не являются бронированиями.
        if (kind === 'pedestrian')
          continue
        const { title, from, to } = extractRouteTitle(segmentCol, transportCol)

        if (type === 'car') {
          bookings.push({
            id: stableId('booking-car', dateStr, title, transportCol),
            type: 'car',
            icon,
            title,
            data: {
              kind: kind as CarKind | undefined,
              company: removeEmoji(transportCol).replace(/[*_`]/g, '').trim() || undefined,
              pickupLocation: from || undefined,
              dropoffLocation: to || undefined,
              pickupDateTime: departureDateTime,
              ...(plannedTiming ? { plannedTiming } : {}),
              dropoffDateTime: arrivalDateTime,
              pickupTimeZone: inferTimezone(from, defaultTimezone),
              dropoffTimeZone: inferTimezone(to, defaultTimezone),
              notes,
              sourceUrl,
              photos: transportPhotos.length > 0 ? transportPhotos : undefined,
              imageUrls: transportPhotos.length > 0 ? transportPhotos : undefined,
            },
          })
        }
        else if (type === 'other') {
          // Паромы, катера, канатные дороги, электровелосипеды и прочие переезды:
          // это не «Авто» и не «Поезд», поэтому они идут в раздел «Другое»
          const transportName = removeEmoji(transportCol).replace(/[*_`]/g, '').trim()
          bookings.push({
            id: stableId('booking-other', dateStr, title, transportCol),
            type: 'other',
            icon,
            title,
            data: {
              kind: kind as OtherKind | undefined,
              name: transportName || title,
              startLocation: from || undefined,
              endLocation: to || undefined,
              startDateTime: departureDateTime,
              ...(plannedTiming ? { plannedTiming } : {}),
              endDateTime: arrivalDateTime,
              startTimeZone: inferTimezone(from, defaultTimezone),
              endTimeZone: inferTimezone(to, defaultTimezone),
              notes,
              sourceUrl,
              photos: transportPhotos.length > 0 ? transportPhotos : undefined,
              imageUrls: transportPhotos.length > 0 ? transportPhotos : undefined,
            },
          })
        }
        else {
          bookings.push({
            id: stableId('booking-train', dateStr, title, transportCol),
            type: 'train',
            icon,
            title,
            data: {
              trainNumber: transportCol.match(/№\s*([\w-]+)/)?.[1]
                || paymentCol.match(/номер\s+поезда\s*:?\s*№?\s*([\w-]+)/i)?.[1],
              carriage: paymentCol.match(/вагон\s*(\d+)/i)?.[1],
              seat: paymentCol.match(/место\s*(\d+[A-Z]?)/i)?.[1],
              bookingReference: paymentCol.match(/(?:номер\s+(?:бронирования|заказа)|booking\s+(?:reference|code)|заказ)\s*:?\s*`?([^;,.`]+)/i)?.[1].trim(),
              departureStation: from || undefined,
              arrivalStation: to || undefined,
              departureDateTime,
              arrivalDateTime,
              departureTimeZone: inferTimezone(from, defaultTimezone),
              arrivalTimeZone: inferTimezone(to, defaultTimezone),
              notes,
              sourceUrl,
              photos: transportPhotos.length > 0 ? transportPhotos : undefined,
              imageUrls: transportPhotos.length > 0 ? transportPhotos : undefined,
            },
          })
        }
      }
      // Стандартный формат поездов: | Маршрут | Тип | Отправление | Прибытие | Оплата |
      else if (cols.length >= 4) {
        const routeCol = cols[0].replace(/[*_`]/g, '').trim()
        const trainCol = cols[1].replace(/[*_`]/g, '').trim()
        const depTimeCol = cols[2].replace(/[*_`]/g, '').trim()
        const arrTimeCol = cols[3].replace(/[*_`]/g, '').trim()
        const notesCol = cols.length >= 5 ? cols.slice(4).join('; ').replace(/[*_`]/g, '').trim() : ''

        const stationsMatch = routeCol.match(/([^\s➔]+)\s*➔\s*([^\s➔]+)/)
        if (stationsMatch && /^\d{1,2}:\d{2}$/.test(depTimeCol) && /^\d{1,2}:\d{2}$/.test(arrTimeCol)) {
          const departureStation = stationsMatch[1].trim()
          const arrivalStation = stationsMatch[2].trim()

          bookings.push({
            id: stableId('booking-train', startDateStr, departureStation, arrivalStation, depTimeCol),
            type: 'train',
            icon: 'mdi:train',
            title: `${departureStation} ➔ ${arrivalStation}`,
            data: {
              departureStation,
              arrivalStation,
              departureDateTime: `${startDateStr}T${depTimeCol.length === 5 ? depTimeCol : '12:00'}:00`,
              arrivalDateTime: `${startDateStr}T${arrTimeCol.length === 5 ? arrTimeCol : '14:00'}:00`,
              departureTimeZone: inferTimezone(departureStation),
              arrivalTimeZone: inferTimezone(arrivalStation),
              trainNumber: trainCol || undefined,
              notes: notesCol || undefined,
            },
          })
        }
      }
    }
  }

  return bookings
}

/**
 * Сканирует папку хранилища путешествия и парсит все файлы бронирований
 */
export function parseObsidianBookings(tripPath: string, startDateStr: string, endDateStr?: string): BookingSectionContent {
  const bookings: Booking[] = []

  const bookingDirNames = ['03 - Бронирования', '03 - Bookings', '01 - Бронирования', 'Бронирования', 'Bookings']
  let bookingDirPath = ''

  for (const name of bookingDirNames) {
    const checkPath = join(tripPath, name)
    if (existsSync(checkPath) && statSync(checkPath).isDirectory()) {
      bookingDirPath = checkPath
      break
    }
  }

  if (bookingDirPath) {
    const files = readdirSync(bookingDirPath).filter(f => f.endsWith('.md'))

    for (const file of files) {
      const filePath = join(bookingDirPath, file)
      const content = readFileSync(filePath, 'utf-8')

      if (/отел|гостиниц|проживан|hotel/i.test(file)) {
        const hotels = parseHotelsMarkdown(content, startDateStr)
        bookings.push(...hotels)
      }
      else if (/авиа|перелет|рейс|flight/i.test(file)) {
        const flights = parseFlightsMarkdown(content, startDateStr, endDateStr)
        bookings.push(...flights)
      }
      else if (/транспорт|поезд|паром|авто|машина|аренда|прокат|train|transport|car/i.test(file)) {
        const transportItems = parseTransportMarkdown(content, startDateStr)
        bookings.push(...transportItems)
      }
    }
  }

  return {
    bookings,
  }
}

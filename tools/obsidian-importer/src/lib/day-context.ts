import type { ParsedDay } from '../types'
import { normalizeGeocodeKeyPart } from './geocode'

export type CityAliases = Record<string, string>

export interface DayLocationContext {
  /** Город дня для привязки геокодинга (base_city, локация дня или первый город поездки). */
  locationContext?: string
  /** Текст дня для распознавания города в блоках метро. */
  dayContextText: string
  /** Города/точки из стрелочного маршрута дня (для транзитных дней). */
  routeCities: string[]
  /** Транзитный/переездной день: контекст определяется по активности/локации, а не по base_city. */
  multiCity: boolean
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function buildCityCandidates(cities: string[], aliases?: CityAliases): Array<{ city: string, name: string }> {
  const candidates: Array<{ city: string, name: string }> = []
  const seen = new Set<string>()
  const add = (city: string, name: string): void => {
    const trimmed = name.trim()
    if (!trimmed)
      return
    const key = `${normalizeGeocodeKeyPart(city)}::${normalizeGeocodeKeyPart(trimmed)}`
    if (seen.has(key))
      return
    seen.add(key)
    candidates.push({ city, name: trimmed })
  }
  for (const city of cities) {
    add(city, city)
    for (const [alias, canonical] of Object.entries(aliases ?? {})) {
      if (canonical === city)
        add(city, alias)
    }
  }
  return candidates
}

export function canonicalizeCityName(value: string | undefined, cities: string[], aliases?: CityAliases): string | undefined {
  if (!value)
    return value
  const normalized = normalizeGeocodeKeyPart(value)
  if (!normalized)
    return value
  for (const city of cities) {
    if (normalizeGeocodeKeyPart(city) === normalized)
      return city
  }
  for (const [alias, canonical] of Object.entries(aliases ?? {})) {
    if (normalizeGeocodeKeyPart(alias) === normalized)
      return canonical
  }
  return value
}

export function findCityInText(text: string, cities: string[], aliases?: CityAliases): string | undefined {
  if (!text)
    return undefined
  for (const { city, name } of buildCityCandidates(cities, aliases)) {
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'iu')
    if (pattern.test(text))
      return city
  }
  return undefined
}

function findKnownCity(value: string, cities: string[], aliases?: CityAliases): string | undefined {
  const normalized = normalizeGeocodeKeyPart(value)
  if (!normalized)
    return undefined
  for (const city of cities) {
    if (normalizeGeocodeKeyPart(city) === normalized)
      return city
  }
  for (const [alias, canonical] of Object.entries(aliases ?? {})) {
    if (normalizeGeocodeKeyPart(alias) === normalized || normalizeGeocodeKeyPart(canonical) === normalized)
      return canonical
  }
  return undefined
}

function parseRouteCities(dayLocation: string, cities: string[], aliases?: CityAliases): string[] {
  const segments = dayLocation.split(/\s*(?:→|->|➔|—|–)\s*/).map(part => part.trim()).filter(Boolean)
  const routeCities: string[] = []
  for (const segment of segments) {
    const clean = segment.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim()
    if (!clean)
      continue
    const firstToken = clean.split(' ')[0] ?? ''
    // Стрелочный маршрут может перечислять не только города, но и POI
    // («Ипох ➔ Sam Poh Tong ➔ Ipoh Station ➔ KL Sentral»). В контекст
    // берём только известные города/алиасы, иначе центр города станет «Sam».
    const city = findKnownCity(clean, cities, aliases) ?? findKnownCity(firstToken, cities, aliases)
    if (!city)
      continue
    if (!routeCities.includes(city))
      routeCities.push(city)
  }
  return routeCities
}

export function resolveDayLocationContext(
  day: Pick<ParsedDay, 'baseCity' | 'base_city' | 'frontmatter' | 'rawContent' | 'location' | 'title' | 'fileName'>,
  cities: string[],
  aliases?: CityAliases,
): DayLocationContext {
  const dayLocation = (() => {
    const locMatch = day.rawContent.match(/>[ \t]*\*\*(?:Локация|Location):\*\*[ \t]*([^\n]+)/i)
    return day.location || (locMatch ? locMatch[1] : '')
  })()
  const arrowSegments = dayLocation.split(/\s*(?:→|->|➔|—|–)\s*/).map(s => s.trim()).filter(Boolean)
  const destinationPart = arrowSegments.length > 1 ? arrowSegments[arrowSegments.length - 1] : ''
  const dayContextText = [destinationPart, dayLocation, day.title, day.fileName].filter(Boolean).join(' ')
  const routeCities = parseRouteCities(dayLocation, cities, aliases)
  const mode = day.frontmatter?.mode
  // В транзитных/переездных днях base_city часто указывает на пункт назначения или
  // место ночёвки; утренние точки могут быть в другом городе (Москва, Чэнду, Доха).
  const multiCity = mode === 'transit' || mode === 'travel'

  let locationContext = canonicalizeCityName(
    day.baseCity || day.base_city || day.frontmatter?.baseCity || day.frontmatter?.base_city,
    cities,
    aliases,
  )
  if (!locationContext)
    locationContext = findCityInText(dayContextText, cities, aliases)
  if (!locationContext && cities.length > 0)
    locationContext = cities[0]
  return { locationContext, dayContextText, routeCities, multiCity }
}

export function resolveActivityLocationContext(
  activityText: string,
  fallbackContext: string | undefined,
  cities: string[],
  aliases?: CityAliases,
  multiCity = false,
): string | undefined {
  const found = findCityInText(activityText, cities, aliases)
  if (found)
    return found
  if (multiCity)
    return undefined
  return canonicalizeCityName(fallbackContext, cities, aliases) ?? fallbackContext
}

export function resolveLocationLocationContext(
  locationText: string,
  activityText: string,
  fallbackContext: string | undefined,
  cities: string[],
  aliases?: CityAliases,
  multiCity = false,
): string | undefined {
  return findCityInText(locationText, cities, aliases)
    ?? resolveActivityLocationContext(activityText, fallbackContext, cities, aliases, multiCity)
}

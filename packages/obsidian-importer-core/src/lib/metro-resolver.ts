import type { ActivityPayload, ActivitySectionMetro, MetroRide } from '../types'

export interface MetroCatalogSystem {
  id: string
  city: string
  country?: string
}
export interface MetroCatalogStation {
  id: string
  name: string
}
export interface MetroCatalogLine {
  id: string
  name: string
  lineNumber: string | null
  color: string
  isCircular?: boolean
  stations: MetroCatalogStation[]
}
export interface MetroCatalogDetails {
  id: string
  city: string
  lines: MetroCatalogLine[]
}
export interface MetroCatalogSource {
  listMetroSystems: () => Promise<MetroCatalogSystem[]>
  getMetroSystemDetails: (systemId: string) => Promise<MetroCatalogDetails>
}
export type MetroActivityResolver = (activity: ActivityPayload, cityContext?: string) => Promise<ActivityPayload>

function normalize(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}
const letterCodePattern = /\b[A-Z]{1,3}[- ‐‑–]?\d{1,3}[A-Z]?\b/gi

function codes(value: string): string[] {
  const text = value.normalize('NFKC').toUpperCase()
  const letterCodes = [...text.matchAll(letterCodePattern)].map(match => match[0].replace(/[^A-Z\d]/g, ''))
  const numericCodes = [...text.matchAll(/(?:^|\()(\d{3}[A-Z]?)(?=$|[\s)])/g)].map(match => match[1])
  return [...new Set([...letterCodes, ...numericCodes])]
}
function stationNameMatches(input: string, station: MetroCatalogStation): boolean {
  const removeCodes = (text: string) => normalize(text.normalize('NFKC').replace(letterCodePattern, '').replace(/\b\d{3}[A-Z]?\b/gi, ''))
  const expected = removeCodes(input)
  return !!expected && station.name.split(/[·|]/).some(alias => removeCodes(alias) === expected)
}
function stationMatches(input: string, station: MetroCatalogStation): boolean {
  const inputCodes = codes(input)
  if (inputCodes.length)
    return inputCodes.length === 1 && codes(station.name).includes(inputCodes[0]!)
  return stationNameMatches(input, station)
}
function endpointIndices(input: string, line: MetroCatalogLine): number[] {
  const matches = line.stations.flatMap((station, index) => stationMatches(input, station) ? [index] : [])
  const names = line.stations.flatMap((station, index) => stationNameMatches(input, station) ? [index] : [])
  // A known station name contradicting its written code must never select another station.
  if (codes(input).length && names.length === 1 && !matches.includes(names[0]!))
    return []
  return matches
}
function normalizeLine(name: string): string {
  return normalize(name).replace(/\bline\b|линия/gu, '').replace(/\s+/g, ' ').trim()
}
const kualaLumpurLineNumbers = new Map([
  ['ag', '3'],
  ['agl', '3'],
  ['sp', '4'],
  ['spl', '4'],
  ['kj', '5'],
  ['kjl', '5'],
  ['mr', '8'],
  ['mrl', '8'],
  ['kg', '9'],
  ['kgl', '9'],
  ['sa', '11'],
  ['sal', '11'],
  ['py', '12'],
  ['pyl', '12'],
])
function matchRide(ride: MetroRide, system: MetroCatalogDetails): MetroRide | null {
  const inputCode = normalize(ride.lineNumber || '')
  const lineCode = system.id === 'my-kuala-lumpur' ? kualaLumpurLineNumbers.get(inputCode) ?? inputCode : inputCode
  const lines = system.lines.filter(line => lineCode
    ? normalize(line.lineNumber || '') === lineCode
    : normalizeLine(line.name) === normalizeLine(ride.lineName))
  const candidates = lines.flatMap((line) => {
    const starts = endpointIndices(ride.startStation, line)
    const ends = endpointIndices(ride.endStation, line)
    if (starts.length !== 1 || ends.length !== 1 || starts[0] === ends[0])
      return []
    const start = starts[0]!
    const end = ends[0]!
    const terminus = line.stations[end > start ? line.stations.length - 1 : 0]!
    let pathStations = line.stations.slice(Math.min(start, end), Math.max(start, end) + 1)
    if (end < start)
      pathStations.reverse()
    if (line.isCircular) {
      const forward = (end - start + line.stations.length) % line.stations.length
      const backward = line.stations.length - forward
      const step = forward <= backward ? 1 : -1
      // Only accept an explicit loop when the catalog order and stop count
      // agree with the planned direction. Other rings may use a different order.
      if (ride.direction.trim()) {
        const direction = step === 1 ? 'anticlockwise loop' : 'clockwise loop'
        if (line.id !== 'sg-singapore-line-cc' || normalize(ride.direction) !== direction || ride.stops !== Math.min(forward, backward))
          return []
      }
      pathStations = Array.from({ length: Math.min(forward, backward) + 1 }, (_, index) => line.stations[(start + step * index + line.stations.length) % line.stations.length]!)
    }
    const path = pathStations.map(s => s.id).join('|')
    return [{ line, start, end, terminus, pathStations, signature: `${path}|${terminus.id}` }]
  })
  if (!candidates.length)
    return null
  // A known terminus disambiguates shared track on branched lines.
  const directed = ride.direction ? candidates.filter(candidate => stationMatches(ride.direction, candidate.terminus)) : []
  const matches = directed.length ? directed : candidates
  if (new Set(matches.map(match => match.signature)).size !== 1)
    return null
  const { line, start, end, terminus, pathStations } = matches[0]!
  return {
    ...ride,
    lineId: line.id,
    lineName: line.name,
    lineNumber: line.lineNumber,
    lineColor: line.color,
    startStationId: line.stations[start]!.id,
    startStation: line.stations[start]!.name,
    endStationId: line.stations[end]!.id,
    endStation: line.stations[end]!.name,
    stops: pathStations.length - 1,
    direction: line.isCircular ? `по кольцу через ст. «${pathStations[1]!.name}»` : `в сторону ст. «${terminus.name}»`,
  }
}

const cityAliases = [
  ['гаосюн', 'kaohsiung', '高雄'],
  ['тайчжун', 'taichung', '台中', '臺中'],
  ['тайбэй', 'тайбей', 'taipei', '台北', '臺北'],
  ['сингапур', 'singapore', 'singapura', '新加坡'],
  ['куала-лумпур', 'kuala lumpur', '吉隆坡'],
  ['саппоро', 'sapporo', '札幌', '札幌市'],
  ['сэндай', 'сендай', 'sendai', '仙台', '仙台市'],
  ['токио', 'tokyo', 'tōkyō', '東京', '東京都'],
  ['сайтама', 'сайтама-сити', 'saitama', 'さいたま', 'さいたま市', 'кавагути', 'kawaguchi', '川口', '川口市'],
  ['иокогама', 'йокогама', 'yokohama', '横浜', '横浜市'],
  ['нагоя', 'nagoya', '名古屋', '名古屋市'],
  ['киото', 'kyoto', 'kyōto', '京都', '京都市'],
  ['осака', 'osaka', 'ōsaka', '大阪', '大阪市'],
  ['кобе', 'kobe', 'kōbe', '神戸', '神戸市'],
  ['хиросима', 'hiroshima', '広島', '広島市'],
  ['фукуока', 'fukuoka', '福岡', '福岡市'],
]

function cityMatches(city: string, context: string): boolean {
  const name = normalize(city)
  const aliases = cityAliases.find(aliases => aliases.some(alias => normalize(alias) === name)) || [name]
  const text = ` ${normalize(context)} `
  return aliases.some(alias => text.includes(` ${normalize(alias)} `))
}

/** One cache per import run; no network work until a free-form metro block is encountered. */
export function createMetroActivityResolver(source: Partial<MetroCatalogSource>, onWarning?: (message: string) => void): MetroActivityResolver {
  let systemsPromise: Promise<MetroCatalogSystem[]> | undefined
  const details = new Map<string, Promise<MetroCatalogDetails>>()
  let catalogFailureReported = false
  return async (activity, cityContext) => {
    if (!activity.sections?.some(section => section.type === 'metro' && section.mode !== 'city' && section.rides.length))
      return activity
    if (!source.listMetroSystems || !source.getMetroSystemDetails)
      return activity
    try {
      const systems = await (systemsPromise ??= source.listMetroSystems().catch((error) => {
        systemsPromise = undefined
        throw error
      }))
      const citySystems = cityContext ? systems.filter(system => cityMatches(system.city, cityContext)) : []
      // An explicit city context must match: do not apply another city's station codes.
      const candidates = cityContext ? citySystems : systems
      const catalogs = await Promise.all(candidates.map((system) => {
        if (!details.has(system.id)) {
          details.set(system.id, source.getMetroSystemDetails!(system.id).catch((error) => {
            details.delete(system.id)
            throw error
          }))
        }
        return details.get(system.id)!
      }))
      const sections = activity.sections.map((section) => {
        if (section.type !== 'metro' || section.mode === 'city' || !section.rides.length)
          return section
        const matches = catalogs.flatMap((catalog) => {
          const rides = section.rides.map(ride => matchRide(ride, catalog))
          return rides.every((ride): ride is MetroRide => ride !== null)
            ? [{ ...section, mode: 'city' as const, systemId: catalog.id, rides } satisfies ActivitySectionMetro]
            : []
        })
        if (matches.length === 1)
          return matches[0]!
        onWarning?.(`Метро «${activity.title}»: ручной ввод сохранён — ${matches.length > 1 ? 'город определяется неоднозначно' : candidates.length ? 'линия или станции не найдены однозначно' : 'город отсутствует в справочнике'}.`)
        return section
      })
      return { ...activity, sections }
    }
    catch {
      if (!catalogFailureReported) {
        onWarning?.('Справочник метро недоступен. Блоки метро сохранены с ручным вводом.')
        catalogFailureReported = true
      }
      return activity
    }
  }
}

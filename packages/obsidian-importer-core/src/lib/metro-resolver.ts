import type { ActivityPayload, ActivitySectionMetro, MetroRide } from '../types'
import { getCircularMetroPath } from '@injurka/trip-contract/metro-route'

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
const letterCodePattern = /\b[A-Z]{1,3}[- ‐‑–]?\d{1,3}(?:[-‐‑–]\d|[A-Z])?\b/gi
// Codes can be a list at an interchange (119 / 219), or a branch stop (211-4).
// Don't treat numbers inside names such as Euljiro 3-ga as station codes.
const numericCodePattern = /(?:^|[(/])\s*(\d{1,3}(?:[-‐‑–]\d|[A-Z])?)(?=$|[\s)/])/gi

function codes(value: string): string[] {
  const text = value.normalize('NFKC').toUpperCase()
  const letterCodes = [...text.matchAll(letterCodePattern)].map(match => match[0].replace(/[^A-Z\d]/g, ''))
  const numericCodes = [...text.matchAll(numericCodePattern)].map(match => match[1]!.replace(/[‐‑–]/g, '-'))
  return [...new Set([...letterCodes, ...numericCodes])]
}
function stationLabel(text: string, korean: boolean): string {
  const label = normalize(text.normalize('NFKC').replace(letterCodePattern, '').replace(numericCodePattern, ''))
  return korean ? label.replace(/(?:역| station)$/, '').replace(/\binternational\b/g, 'intl').replaceAll(' ', '') : label
}
function stationNameMatches(input: string, station: MetroCatalogStation): boolean {
  const korean = station.id.startsWith('kr-')
  const expected = stationLabel(input, korean)
  return !!expected && station.name.split(/[·|]/).some(alias => stationLabel(alias, korean) === expected)
}
function stationMatches(input: string, station: MetroCatalogStation): boolean {
  const inputCodes = codes(input)
  if (inputCodes.length) {
    if (inputCodes.length !== 1 || !codes(station.name).includes(inputCodes[0]!))
      return false
    // Seoul and Busan reuse the same numbers, including on the same line.
    if (station.id.startsWith('kr-') && stationLabel(input, true))
      return stationNameMatches(input, station)
    return true
  }
  return stationNameMatches(input, station)
}
function endpointIndices(input: string, line: MetroCatalogLine): number[] {
  const matches = line.stations.flatMap((station, index) => stationMatches(input, station) ? [index] : [])
  if (!matches.length || !codes(input).length || line.id.startsWith('kr-'))
    return matches
  const names = line.stations.flatMap((station, index) => stationNameMatches(input, station) ? [index] : [])
  // A known station name contradicting its written code must never select another station.
  if (names.length === 1 && !matches.includes(names[0]!))
    return []
  return matches
}
function matchesNextStation(direction: string, line: MetroCatalogLine, next: MetroCatalogStation): boolean {
  const matches = endpointIndices(direction, line)
  return matches.length === 1 && line.stations[matches[0]!]!.id === next.id
}
function normalizeLine(name: string): string {
  return normalize(name).replace(/\bline\b|линия/gu, '').replace(/\s+/g, ' ').trim()
}
function followsDirection(via: string[], stations: MetroCatalogStation[]): boolean {
  let next = 0
  for (const station of stations) {
    if (stationMatches(via[next]!, station))
      next++
    if (next === via.length)
      return true
  }
  return false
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
const lineAliases = new Map([
  ['my-kuala-lumpur', kualaLumpurLineNumbers],
  ['kr-seoul', new Map([['a', 'arex'], ['sb', 'k'], ['suin bundang', 'k'], ['gtxa', 'gtx a']])],
  ['kr-incheon', new Map([['i1', '1'], ['i2', '2']])],
  ['kr-busan', new Map([['bglrt', 'bgl'], ['bglr', 'bgl'], ['donghae', 'dh']])],
])
function matchRide(ride: MetroRide, system: MetroCatalogDetails): MetroRide | null {
  const inputCode = normalize(ride.lineNumber || '')
  const lineCode = lineAliases.get(system.id)?.get(inputCode) ?? inputCode
  const lineName = normalizeLine(ride.lineName)
  const lines = system.lines.filter((line) => {
    if (lineCode)
      return normalize(line.lineNumber || '') === lineCode
    return normalizeLine(line.name) === lineName
      || (system.id === 'kr-seoul' && normalizeLine(line.name.split('·')[0]!) === lineName)
  })
  const waypoints = ride.direction.split(/\s*(?:→|->)\s*/)
  const via = system.id === 'kr-seoul' && waypoints.length > 1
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
      const { stations, step } = getCircularMetroPath(line, start, end)
      // The map draws this same arc. A single station must be the next stop,
      // not a later stop or the neighbour on the opposite arc.
      if (ride.direction.trim()) {
        const matchesDirection = line.id === 'sg-singapore-line-cc'
          ? normalize(ride.direction) === (step === 1 ? 'anticlockwise loop' : 'clockwise loop')
          : waypoints.length === 1
            ? matchesNextStation(ride.direction, line, stations[1]!)
            : via && followsDirection(waypoints, stations.slice(1))
        if (!matchesDirection || ride.stops !== stations.length - 1)
          return []
      }
      pathStations = stations
    }
    else if (via) {
      // The last waypoint may be beyond the exit, e.g. Gangdong on Line 5.
      const onward = end > start ? line.stations.slice(start + 1) : line.stations.slice(0, start).reverse()
      if (!followsDirection(waypoints, onward))
        return []
    }
    const path = pathStations.map(s => s.id).join('|')
    // On shared track in Seoul several trains can cover the same requested segment.
    const shared = system.id === 'kr-seoul' && (via || !ride.direction.trim())
    return [{ line, start, end, terminus, pathStations, signature: shared ? path : `${path}|${terminus.id}` }]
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

const incheonAliases = ['инчхон', 'инчон', 'incheon', 'inchon', '인천', '인천시', '인천광역시']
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
  incheonAliases,
  [
    'сеул', 'seoul', '서울', '서울시', '서울특별시',
    'кимпхо', 'кимпо', 'gimpo', '김포', '김포시', 'йонин', 'ёнин', 'yongin', '용인', '용인시',
    'ыйджонбу', 'uijeongbu', '의정부', '의정부시', 'сувон', 'suwon', '수원', '수원시',
    'соннам', 'seongnam', '성남', '성남시', 'коян', 'goyang', '고양', '고양시',
    'пучхон', 'bucheon', '부천', '부천시', 'ансан', 'ansan', '안산', '안산시',
    'пхаджу', 'paju', '파주', '파주시', 'чунчхон', 'чхунчхон', 'chuncheon', '춘천', '춘천시',
    'чхонан', 'cheonan', '천안', '천안시', 'асан', 'asan', '아산', '아산시',
    'анян', 'anyang', '안양', '안양시', 'кванмён', 'gwangmyeong', '광명', '광명시',
    'пхёнтхэк', 'pyeongtaek', '평택', '평택시', 'осан', 'osan', '오산', '오산시',
    'кунпхо', 'gunpo', '군포', '군포시', 'ичхон', 'icheon', '이천', '이천시',
    'квачхон', 'gwacheon', '과천', '과천시', 'кури', 'guri', '구리', '구리시',
    'намянджу', 'namyangju', '남양주', '남양주시', 'янджу', 'yangju', '양주', '양주시',
    'ханам', 'hanam', '하남', '하남시', 'ёджу', 'yeoju', '여주', '여주시',
    'хвасон', 'hwaseong', '화성', '화성시', 'сихын', 'siheung', '시흥', '시흥시',
    'ыйван', 'uiwang', '의왕', '의왕시', 'тондучхон', 'dongducheon', '동두천', '동두천시',
    'капхён', 'gapyeong', '가평', '가평군', 'янпхён', 'yangpyeong', '양평', '양평군',
    'ёнчхон', 'yeoncheon', '연천', '연천군', 'gyeonggi gwangju', '경기광주',
  ],
  [
    'пусан', 'бусан', 'busan', 'pusan', '부산', '부산시', '부산광역시',
    'кимхэ', 'gimhae', '김해', '김해시', 'янсан', 'yangsan', '양산', '양산시',
    'ульсан', 'ulsan', '울산', '울산시', '울산광역시', 'киджан', 'gijang', '기장', '기장군',
  ],
  [
    'тэгу', 'тегу', 'daegu', 'taegu', '대구', '대구시', '대구광역시',
    'кёнсан', 'gyeongsan', '경산', '경산시', 'куми', 'gumi', '구미', '구미시', 'чилгок', 'chilgok', '칠곡', '칠곡군',
  ],
  ['тэджон', 'теджон', 'тэчжон', 'daejeon', 'taejon', '대전', '대전시', '대전광역시'],
  ['кванджу', 'кванчжу', 'gwangju', 'kwangju', '광주', '광주광역시'],
]

const aliasesByCity = new Map<string, string[]>()
for (const group of cityAliases) {
  const aliases = group.map(normalize)
  for (const alias of aliases)
    aliasesByCity.set(alias, aliases)
}

function cityMatches(system: MetroCatalogSystem, text: string): boolean {
  const name = normalize(system.city)
  const aliases = aliasesByCity.get(name) ?? [name]
  const mentioned = (alias: string) => text.includes(` ${alias} `)
  // AREX and Seoul lines 1, 7 and Suin–Bundang also serve Incheon.
  return aliases.some(mentioned) || (system.id === 'kr-seoul' && incheonAliases.some(mentioned))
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
      // An explicit city context must match: do not apply another city's station codes.
      const context = cityContext && ` ${normalize(cityContext)} `
      const candidates = context ? systems.filter(system => cityMatches(system, context)) : systems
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

import type { Row } from './journey'
import type { Coordinate, MapPoint } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { TripCityRef } from '~/shared/types/models/geo-place'
import { localClock } from '~/components/03.domain/trip-info/lib/schedule'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'
import { line, metres } from './journey'
import { ordered } from './segments'

export function todayPlan(rows: Row[], now: Date) {
  const ms = now.getTime()
  const dates = new Map<string, string>()
  const today = rows.filter((r) => {
    if (!r.day.date)
      return false

    if (!dates.has(r.zone))
      dates.set(r.zone, localClock(now, r.zone).date)

    return r.day.date.slice(0, 10) === dates.get(r.zone) || (r.start <= ms && r.end > ms)
  }).sort((a, b) => a.start - b.start)
  const pending = today.filter(r => r.activity.status === 'none')
  const current = pending.find(r => r.start <= ms && r.end > ms)
  const next = pending.find(r => r.start > ms)

  return { today, current, next }
}

function closestCity(coordinates: [number, number], catalog: TripCityRef[]) {
  let nearest
  let min = 65000

  for (const city of catalog) {
    const d = metres(coordinates, [city.longitude, city.latitude])

    if (d < min) {
      nearest = city
      min = d
    }
  }

  return nearest
}
function fallbackName(address: string | undefined, title: string) {
  const name = address?.split(' · ')[0] || title
  const city = name.split('-')[0]!

  return city.length >= 4 && title.includes(city) ? city : name
}
interface Visit {
  id: string
  placeId: string
  name: string
  first: number
  last: number
  point: Coordinate
  points: MapPoint[]
  transfers: string[]
}
interface VisitPoint {
  row: Row
  rowIndex: number
  point: MapPoint
  aliases: MapPoint[]
  leg?: { start: MapPoint, end: MapPoint }
}

function visitPoints(row: Row, rowIndex: number): VisitPoint[] {
  const items = ordered(row)
  const checkpoints = new Map<string, VisitPoint[]>()

  for (const item of items) {
    if ('coordinates' in item)
      continue

    const points = item.points.filter(p => p.type !== 'connect' && p.stationRole !== 'stop' && isValidCoordinate(p.coordinates))
    const start = points[0]
    const end = points.at(-1)
    const leg = start && end && start !== end && (item.isFlight || item.isMetro || item.transportMode === 'transit') ? { start, end } : undefined
    checkpoints.set(item.id, points.map(point => ({
      row,
      rowIndex,
      point,
      aliases: [],
      leg,
    })))
  }

  const routePoints = [...checkpoints.values()].flat()

  return items.flatMap((item) => {
    if (!('coordinates' in item))
      return checkpoints.get(item.id) ?? []

    if (!isValidCoordinate(item.coordinates))
      return []

    // Imported activities can describe the arrival both as a pin and in the
    // route. Keep the pin at its checkpoint in travel order.
    let nearest: VisitPoint | undefined
    let distance = 250

    for (const candidate of routePoints) {
      const gap = metres(item.coordinates, candidate.point.coordinates)

      if (gap < distance) {
        nearest = candidate
        distance = gap
      }
    }

    if (!nearest)
      return [{ row, rowIndex, point: item, aliases: [] }]

    nearest.aliases.push(item)

    return []
  })
}
function landmarkName(points: MapPoint[]) {
  return points.find(p => p.address && !/^(?:Начало трека|Конец трека|Локация на карте)$/iu.test(p.address))?.address
}

function identifyPlace(
  points: MapPoint[],
  catalog: TripCityRef[],
  places: Map<string, { name: string, point: Coordinate }>,
  title: string,
) {
  const p = points[0]!
  const city = closestCity(p.coordinates, catalog)
  const nearby = [...places.entries()].find(([, place]) => metres(place.point, p.coordinates) < 35000)
  const placeId = city?.id ?? nearby?.[0] ?? p.id
  const place = places.get(placeId) ?? { name: city?.name || fallbackName(landmarkName(points), title), point: p.coordinates }
  places.set(placeId, place)

  return { placeId, ...place }
}

function isTransferActivity(row: Row) {
  return row.activity.tag === 'transport'
    || /пересадк|стыковк|переход\s+на(?:\s|$)|\b(?:transfer|connection|layover)\b/iu.test(row.activity.title)
}

function connectsAtStation(rows: Row[], arrival: VisitPoint, next: VisitPoint) {
  return next.row.number === arrival.row.number
    && next.row.start - arrival.row.end <= 2 * 60 * 60 * 1000
    && metres(arrival.point.coordinates, next.point.coordinates) <= 750
    && rows.slice(arrival.rowIndex + 1, next.rowIndex).every(isTransferActivity)
}

function isReturnJourney(
  origin: Coordinate,
  hub: Coordinate,
  destination: Coordinate,
  catalog: TripCityRef[],
) {
  if (metres(origin, destination) < 3000)
    return true

  const originCity = closestCity(origin, catalog)

  return originCity && closestCity(hub, catalog)?.id !== originCity.id
    && closestCity(destination, catalog)?.id === originCity.id
}

function transferDeparture(
  rows: Row[],
  points: VisitPoint[],
  index: number,
  catalog: TripCityRef[],
) {
  const arrival = points[index]!

  if (arrival.leg?.end !== arrival.point)
    return undefined

  for (let i = index + 1; i < points.length; i++) {
    const next = points[i]!

    if (!connectsAtStation(rows, arrival, next))
      return undefined

    if (next.leg?.start === next.point) {
      const backToOrigin = isReturnJourney(
        arrival.leg.start.coordinates,
        arrival.point.coordinates,
        next.leg.end.coordinates,
        catalog,
      )

      return backToOrigin ? undefined : i
    }

    // Allow station pins and short links in an explicitly scheduled transfer.
    if (next.leg || !isTransferActivity(next.row))
      return undefined
  }
}

function* overviewPath(rows: Row[], catalog: TripCityRef[]) {
  const points = rows.flatMap(visitPoints)

  for (let i = 0; i < points.length; i++) {
    const { row, point, aliases, leg } = points[i]!
    const departure = transferDeparture(
      rows,
      points,
      i,
      catalog,
    )

    if (departure !== undefined) {
      yield { row, points: points.slice(i, departure + 1).flatMap(step => [step.point, ...step.aliases]), kind: 'transfer' }
      i = departure
      continue
    }

    const intermediateTransfer = leg && point.stationRole === 'transfer' && point !== leg.start && point !== leg.end
    const kind = intermediateTransfer ? 'transfer' : leg ? 'travel' : 'visit'
    yield { row, points: [point, ...aliases], kind }
  }
}

function transferName(points: MapPoint[], catalog: TripCityRef[]) {
  return landmarkName(points) ?? closestCity(points[0]!.coordinates, catalog)?.name
}

function addLocalTransfer(
  visit: Visit | undefined,
  points: MapPoint[],
  day: number,
  catalog: TripCityRef[],
) {
  if (visit && day <= visit.last + 1 && points.every(p => closestCity(p.coordinates, catalog)?.id === visit.placeId)) {
    visit.last = day
    visit.points.push(...points)
  }
}

export function overviewStops(rows: Row[], cities: TripCityRef[]) {
  const visits: Visit[] = []
  const catalog = cities.filter(c => isValidCoordinate([c.longitude, c.latitude]))
  const places = new Map<string, { name: string, point: Coordinate }>()
  const transfers = new Set<string>()
  let day: number | undefined

  for (const { row, points, kind } of overviewPath(rows, catalog)) {
    if (day !== row.number) {
      transfers.clear()
      day = row.number
    }

    const previous = visits.at(-1)

    if (kind === 'transfer') {
      const name = transferName(points, catalog)

      if (name)
        transfers.add(name)

      addLocalTransfer(
        previous,
        points,
        row.number,
        catalog,
      )
      continue
    }

    const place = identifyPlace(
      points,
      catalog,
      places,
      row.day.title,
    )

    if (previous?.placeId === place.placeId && row.number <= previous.last + 1) {
      previous.last = row.number
      previous.points.push(...points)
    }
    else {
      visits.push({
        ...place,
        id: `${place.placeId}:${visits.length}`,
        first: row.number,
        last: row.number,
        points,
        transfers: [...transfers].filter(name => name !== previous?.name && name !== place.name),
      })
      transfers.clear()
    }

    if (kind === 'visit')
      transfers.clear()
  }

  return visits
}

export function overviewLines(rows: Row[]) {
  return rows.flatMap(r => r.routes.filter((t) => {
    const path = line(t)

    return t.isFlight || (!t.isMetro && path.length > 1 && metres(path[0], path[path.length - 1]) >= 35000)
  }))
}

export interface Pin { x: number, y: number, ids: string[], icon: string, label: string, color: string, city?: string }
export function clusterPins(input: Pin[], radius: number) {
  const groups: Pin[] = []
  const cells = new Map<string, Pin[]>()

  for (const pin of input) {
    const x = Math.floor(pin.x / radius)
    const y = Math.floor(pin.y / radius)
    let group

    for (let dx = -1; dx <= 1 && !group; dx++) {
      for (let dy = -1; dy <= 1 && !group; dy++)
        group = cells.get(`${x + dx}/${y + dy}`)?.find(g => Math.hypot(g.x - pin.x, g.y - pin.y) < radius)
    }

    if (group) {
      group.ids.push(...pin.ids)
    }
    else {
      const key = `${x}/${y}`
      cells.set(key, [...cells.get(key) ?? [], pin])
      groups.push(pin)
    }
  }

  return groups
}

export function placeLabels(stops: { x: number, y: number, name: string, id: string }[], width: number, height: number) {
  const labels: typeof stops = []

  for (const stop of stops) {
    if (stop.x < 0 || stop.x > width || stop.y < 0 || stop.y > height)
      continue

    const x = Math.min(width - 62, Math.max(62, stop.x))

    for (const offset of [0, 62]) {
      const y = stop.y + offset

      if (y < 40 || y > height || labels.some(l => Math.abs(l.x - x) < 124 && Math.abs(l.y - y) < 34))
        continue

      labels.push({ ...stop, x, y })
      break
    }
  }

  return labels
}

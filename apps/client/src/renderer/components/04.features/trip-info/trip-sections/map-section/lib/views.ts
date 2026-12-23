import type { Row } from './journey'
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
  point: [number, number]
  points: ReturnType<typeof visitPoints>
}
function visitPoints(row: Row) {
  return ordered(row).flatMap(item => 'coordinates' in item ? [item] : item.points.filter(p => p.type !== 'connect' && p.stationRole !== 'stop')).filter(p => isValidCoordinate(p.coordinates))
}
function identifyPlace(
  p: ReturnType<typeof visitPoints>[number],
  catalog: TripCityRef[],
  places: Map<string, { name: string, point: [number, number] }>,
  title: string,
) {
  const city = closestCity(p.coordinates, catalog)
  const nearby = [...places.entries()].find(([, place]) => metres(place.point, p.coordinates) < 35000)
  const placeId = city?.id ?? nearby?.[0] ?? p.id
  const place = places.get(placeId) ?? { name: city?.name || fallbackName(p.address, title), point: p.coordinates }
  places.set(placeId, place)

  return { placeId, ...place }
}
export function overviewStops(rows: Row[], cities: TripCityRef[]) {
  const visits: Visit[] = []
  const catalog = cities.filter(c => isValidCoordinate([c.longitude, c.latitude]))
  const places = new Map<string, { name: string, point: [number, number] }>()

  for (const row of rows) {
    for (const p of visitPoints(row)) {
      const place = identifyPlace(
        p,
        catalog,
        places,
        row.day.title,
      )
      const { placeId } = place
      const previous = visits.at(-1)

      if (previous?.placeId === placeId && row.number <= previous.last + 1) {
        previous.last = row.number
        previous.points.push(p)
        continue
      }

      visits.push({
        ...place,
        id: `${placeId}:${visits.length}`,
        first: row.number,
        last: row.number,
        points: [p],
      })
    }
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

import type { Coordinate, MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { Activity } from '~/shared/types/models/activity'
import { visibleTravelSections } from '~/components/03.domain/trip-info/lib/metro-geolocation'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'

export interface Ride { activity: Activity, sectionId?: string, route: MapRoute, minutes: number | null }
type Segment = MapPoint | MapRoute
const radians = Math.PI / 180

export function metres(a: Coordinate, b: Coordinate) {
  const h = Math.sin((b[1] - a[1]) * radians / 2) ** 2 + Math.cos(a[1] * radians) * Math.cos(b[1] * radians) * Math.sin((b[0] - a[0]) * radians / 2) ** 2

  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)))
}

function arc(a: Coordinate, b: Coordinate): Coordinate[] {
  const angle = metres(a, b) / 6371000
  const bearing = Math.atan2(Math.sin((b[0] - a[0]) * radians) * Math.cos(b[1] * radians), Math.cos(a[1] * radians) * Math.sin(b[1] * radians) - Math.sin(a[1] * radians) * Math.cos(b[1] * radians) * Math.cos((b[0] - a[0]) * radians))
  const lat = a[1] * radians
  const steps = Math.max(12, Math.ceil(angle * 90))
  const points = [a]

  for (let i = 1; i < steps; i++) {
    const d = angle * i / steps
    const y = Math.asin(Math.max(-1, Math.min(1, Math.sin(lat) * Math.cos(d) + Math.cos(lat) * Math.sin(d) * Math.cos(bearing))))
    const x = Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(lat), Math.cos(d) - Math.sin(lat) * Math.sin(y))
    points.push([((a[0] + x / radians + 540) % 360) - 180, y / radians])
  }

  return [...points, b]
}

function flight(activity: Activity, points: MapPoint[]): MapRoute | undefined {
  if (points.length !== 2 || !/перел[её]т|рейс\s*\p{L}{1,3}\s*\d|\bflight\b|✈|\b[a-z]{2}\s?\d{2,4}\b.*[→➔]/iu.test(activity.title))
    return

  const [a, b] = points
  const distance = metres(a.coordinates, b.coordinates)

  if (distance < 50000)
    return

  return {
    id: `flight:${activity.id}`,
    title: [a.address, b.address].filter(Boolean).join(' → ') || activity.title,
    isVisible: true,
    isFlight: true,
    transportMode: 'transit',
    color: '#6441cf',
    distance,
    geometry: arc(a.coordinates, b.coordinates),
    points,
  }
}

function edge(item: Segment, end: boolean) {
  return 'coordinates' in item ? item.coordinates : item.points.at(end ? -1 : 0)?.coordinates
}

function gap(a: Segment, b: Segment) {
  const from = edge(a, true)
  const to = edge(b, false)

  return from && to && isValidCoordinate(from) && isValidCoordinate(to) ? metres(from, to) : Infinity
}

export function segments(activity: Activity, rides: Ride[], kinds?: ReadonlyMap<string, MapRoute['transitKind']>) {
  const items: Segment[] = []
  const remaining = new Set(rides)
  function addRide(ride: Ride) {
    items.push({ ...ride.route, duration: ride.minutes ? ride.minutes * 60 : undefined })
    remaining.delete(ride)
  }

  for (const section of visibleTravelSections(activity.sections)) {
    if (section.type === 'metro') {
      rides.filter(r => r.sectionId === section.id).forEach(addRide)
    }

    if (section.type === 'geolocation') {
      items.push(...section.points.filter(p => isValidCoordinate(p.coordinates)), ...section.routes.filter(r => r.isVisible !== false).map(route =>
        kinds?.has(route.id) ? { ...route, transitKind: kinds.get(route.id) } : route))
    }
  }

  remaining.forEach(addRide)
  const points = items.filter((s): s is MapPoint => 'coordinates' in s)
  const air = items.length === points.length && flight(activity, points)

  if (air)
    return { points: [] as MapPoint[], routes: [air], order: [air.id] }

  connectMetro(items)

  return { points, routes: items.filter((s): s is MapRoute => 'points' in s), order: items.map(s => s.id) }
}

export function ordered(row: { points: MapPoint[], routes: MapRoute[], order: string[] }) {
  const byId = new Map([...row.points, ...row.routes].map(item => [item.id, item]))

  return row.order.map(id => byId.get(id)).filter((item): item is Segment => !!item)
}

function connectMetro(items: Segment[]) {
  // Imported walks may be grouped before the metro block. Move only a
  // clearly connected egress walk, keeping transfers and ambiguous ties stable.
  for (let i = 1; i < items.length; i++) {
    const ride = items[i]

    if (!('points' in ride && ride.isMetro))
      continue

    let last = i

    while (last + 1 < items.length && (items[last + 1] as MapRoute).isMetro)
      last++

    const before = items[i - 1]

    if (gap(items[last], before) < 350 && gap(before, ride) > 700) {
      items.splice(i - 1, 1)
      items.splice(last, 0, before)
    }

    i = last
  }
}

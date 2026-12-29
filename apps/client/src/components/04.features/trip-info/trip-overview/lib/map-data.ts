import type { MetroSystemDetails } from '~/components/03.domain/metro/lib/metro-route'
import type { ActivitySectionGeolocation, Coordinate, MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { TransportLeg, TransportStop } from '~/components/03.domain/trip-info/lib/transport-leg'
import type { AirportLookup } from '~/shared/services/geo/airports'
import type { Activity, ActivitySections, Day } from '~/shared/types/models/activity'
import type { Trip } from '~/shared/types/models/trip'
import { metroMapRoutes } from '~/components/03.domain/metro/lib/metro-map-routes'
import { visibleTravelSections } from '~/components/03.domain/trip-info/lib/metro-geolocation'
import { getRoutingInput, resolveRoadGeometries, usableGeometry } from '~/components/03.domain/trip-info/lib/road-routes'
import { isAppOnline } from '~/shared/lib/connectivity'
import { loadAirportLookup } from '~/shared/services/geo/airports'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'

interface Details {
  details?: string
  photo?: string
}

export type ExportPoint = MapPoint & Details & { activityTag?: string, title?: string }
export type ExportRoute = MapRoute & Details

export interface MapGroup {
  title: string
  points: ExportPoint[]
  routes: ExportRoute[]
  missing: string[]
}

export interface MapExportOptions {
  tripId?: string
  signal: AbortSignal
  progress: (text: string, count?: { done: number, total: number }) => void
}

type Systems = Map<string, MetroSystemDetails>

async function loadMetro(days: Day[], signal: AbortSignal) {
  const systems: Systems = new Map()
  const ids = new Set(days.flatMap(day => day.activities.flatMap(activity =>
    (activity.sections ?? []).flatMap(s => s.type === 'metro' && s.mode === 'city' && s.systemId ? [s.systemId] : []))))

  if (ids.size && isAppOnline()) {
    const { metroService } = await import('~/shared/services/database/metro.service')
    await Promise.all([...ids].map(async (id) => {
      const system = await metroService.getDetails(id, AbortSignal.any([signal, AbortSignal.timeout(15000)])).catch(() => null)

      if (system)
        systems.set(id, system)
    }))
  }

  signal.throwIfAborted()

  return systems
}

function group(title: string): MapGroup {
  return { title, points: [], routes: [], missing: [] }
}

function collectDay(day: Day, index: number, systems: Systems) {
  const result = group([`День ${index + 1}`, day.date, day.title].filter(Boolean).join(' · '))
  const legs: TransportLeg[] = []

  for (const activity of day.activities) {
    collectActivity(
      activity,
      systems,
      result,
      legs,
    )
  }

  return { result, legs }
}

function collectActivity(
  activity: Activity,
  systems: Systems,
  result: MapGroup,
  legs: TransportLeg[],
) {
  const sections = activity.sections ?? []
  const time = [activity.startTime, activity.endTime].filter(Boolean).join('–')
  const details = [time, activity.title].filter(Boolean).join(' · ')
  const photo = sections.find(s => s.type === 'gallery')?.imageUrls?.[0]
  const metro = sections.flatMap(s => s.type === 'metro' ? [s] : [])
  const rides = metro.flatMap((section) => {
    const system = section.systemId && systems.get(section.systemId)

    return system ? metroMapRoutes(section, system) : []
  })

  for (const { route } of rides) {
    result.routes.push({ ...route, details, photo })

    for (const point of route.points.filter(p => p.stationRole !== 'stop'))
      result.points.push({ ...point, details: `${details} · ${route.title}`, activityTag: 'transport' })
  }

  const complete = rides.length === metro.reduce((sum, s) => sum + s.rides.length, 0)
  // Keep legacy transit links when the corresponding metro geometry was unavailable.
  const visible = complete ? visibleTravelSections(sections) : sections

  for (const section of visible) {
    if (section.type === 'geolocation') {
      addGeolocation(
        result,
        section,
        activity,
        { details, photo },
      )
    }
  }

  addTransit(visible, legs, new Set(rides.map(r => r.route.id)))
}

function addGeolocation(
  result: MapGroup,
  section: ActivitySectionGeolocation,
  activity: Activity,
  info: Details,
) {
  for (const point of section.points ?? [])
    result.points.push({ ...point, ...info, title: section.title || activity.title, activityTag: activity.tag })

  for (const route of section.routes ?? []) {
    const legacy = route.transportMode === 'car' && route.points.some(p => /[?&]travelmode=transit\b|!3e3\b/.test(p.externalUrl ?? ''))
    result.routes.push({ ...route, transportMode: legacy ? 'transit' : route.transportMode, ...info })
  }
}

function addTransit(sections: ActivitySections, legs: TransportLeg[], resolved: Set<string>) {
  for (const section of sections) {
    if (section.type === 'bus') {
      for (const ride of section.rides) {
        legs.push({
          id: ride.id,
          label: ride.code || 'Автобус',
          mode: 'transit',
          color: ride.color,
          from: { name: ride.from },
          to: { name: ride.to },
        })
      }
    }

    if (section.type === 'metro') {
      for (const ride of section.rides) {
        const id = `metro:${section.id}:${ride.id}`

        if (!resolved.has(id)) {
          legs.push({
            id,
            label: ride.lineName || 'Метро',
            mode: 'transit',
            color: ride.lineColor,
            from: { name: ride.startStation },
            to: { name: ride.endStation },
          })
        }
      }
    }
  }
}

function key(name: string) {
  return name.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\b(?:bus|station|mrt)\b/g, ' ').replace(/[^\p{L}\d]+/gu, ' ').trim()
}

function matchStop(name: string, positions: Map<string, Coordinate | null>) {
  const normalized = key(name)

  if (!normalized || positions.has(normalized))
    return positions.get(normalized)

  // Geocoders often append a city. Only accept an unambiguous multi-word match.
  const words = normalized.split(' ').sort()

  if (words.length < 2)
    return

  const candidates = new Map<string, Coordinate>()

  for (const [label, point] of positions) {
    const prefix = label.split(' ').slice(0, words.length).sort()

    if (point && prefix.join(' ') === words.join(' '))
      candidates.set(String(point), point)
  }

  return candidates.size === 1 ? [...candidates.values()][0] : undefined
}

function knownStops(group: MapGroup) {
  const positions = new Map<string, Coordinate | null>()

  for (const point of [...group.points, ...group.routes.flatMap(route => route.points)]) {
    if (!isValidCoordinate(point.coordinates))
      continue

    for (const label of [point.address, point.comment]) {
      if (!label)
        continue

      const name = key(label)
      const prev = positions.get(name)
      positions.set(name, prev !== undefined && String(prev) !== String(point.coordinates) ? null : point.coordinates)
    }
  }

  return positions
}

async function addLegs(
  entries: ReturnType<typeof collectDay>[],
  days: Day[],
  legs: TransportLeg[],
  cities: Trip['cityRefs'],
) {
  const extra = group('Другие переезды')
  const needsAirport = (stop: TransportStop) => stop.airport && !isValidCoordinate(stop.coordinates)
  const findAirport = legs.some(leg => needsAirport(leg.from) || needsAirport(leg.to))
    ? await loadAirportLookup()
    : undefined
  const groups = [...entries, { result: extra, legs: [] as TransportLeg[] }]

  for (const leg of legs) {
    const index = days.findIndex(day => day.date && day.date === leg.date?.slice(0, 10))
    groups[index >= 0 ? index : entries.length]!.legs.push(leg)
  }

  for (const { result, legs } of groups) {
    const stops = knownStops(result)
    const locate = (stop: TransportStop) => findStop(
      stop,
      findAirport,
      stops,
      cities,
    )

    for (const leg of legs)
      addTransport(result, leg, locate)
  }

  return groups.map(entry => entry.result)
}

function findStop(
  stop: TransportStop,
  findAirport: AirportLookup | undefined,
  stops: Map<string, Coordinate | null>,
  cities: Trip['cityRefs'],
): Coordinate | undefined {
  if (isValidCoordinate(stop.coordinates))
    return stop.coordinates

  const airport = findAirport?.(stop.airport)

  if (airport)
    return airport

  const local = matchStop(stop.name, stops)

  if (local)
    return local

  const matches = cities?.filter(c => key(c.name) === key(stop.city || stop.name))
  const city = matches?.length === 1 && matches[0]

  return city ? [city.longitude, city.latitude] : undefined
}

function addTransport(result: MapGroup, leg: TransportLeg, locate: (stop: TransportStop) => Coordinate | undefined) {
  const start = locate(leg.from)
  const end = locate(leg.to)
  const title = [leg.label, [leg.from.name, leg.to.name].filter(Boolean).join(' → ')].filter(Boolean).join(' · ')

  if (!start || !end || String(start) === String(end)) {
    result.missing.push(title)

    return
  }

  if (result.routes.some(r => String(r.points[0]?.coordinates) === String(start) && String(r.points.at(-1)?.coordinates) === String(end)))
    return

  // City centres are useful for a diagram, never for turn-by-turn routing.
  const mode = isValidCoordinate(leg.from.coordinates) && isValidCoordinate(leg.to.coordinates) ? leg.mode : 'transit'
  result.routes.push({
    id: leg.id,
    title,
    isVisible: true,
    transportMode: mode,
    color: leg.color,
    details: leg.date?.slice(0, 16).replace('T', ' '),
    points: [
      { id: `${leg.id}:start`, coordinates: start, type: 'start', address: leg.from.name },
      { id: `${leg.id}:end`, coordinates: end, type: 'end', address: leg.to.name },
    ],
  })
}

export async function prepareMapGroups(
  days: Day[],
  legs: TransportLeg[],
  cities: Trip['cityRefs'],
  { signal, progress, tripId }: MapExportOptions,
  systems?: Systems,
) {
  signal.throwIfAborted()
  progress('Подготовка маршрутов')
  const networks = systems ?? await loadMetro(days, signal)
  const groups = await addLegs(
    days.map((day, i) => collectDay(day, i, networks)),
    days,
    legs,
    cities,
  )
  signal.throwIfAborted()

  return resolveGroups(groups, { signal, progress, tripId })
}

function isTransitDiagram(route: MapRoute, path: Coordinate[]) {
  return route.transportMode === 'transit' && !route.isMetro
    && path.length === route.points.length && path.every((pt, i) => String(pt) === String(route.points[i]?.coordinates))
}

export async function resolveGroups(groups: MapGroup[], { signal, progress, tripId }: MapExportOptions) {
  signal.throwIfAborted()
  const inputs = new Map(groups.flatMap(g => g.routes.map(route => [route, getRoutingInput(route)] as const)))
  const pending = new Map([...inputs.values()].flatMap(input => input ? [[input.key, input] as const] : []))
  const geometries = new Map<string, Coordinate[]>()
  await resolveRoadGeometries(
    pending,
    geometries,
    signal,
    isAppOnline() ? 'cache-first' : 'sync-only',
    (done, total) => {
      if (total)
        progress('Построение маршрутов', { done, total })
    },
    undefined,
    undefined,
    tripId,
  )
  signal.throwIfAborted()

  for (const group of groups) {
    group.points = group.points.filter(p => isValidCoordinate(p.coordinates))
    group.routes = group.routes.flatMap((route) => {
      const input = inputs.get(route)
      const road = input && geometries.get(input.key)
      const path = road || route.geometry

      if (usableGeometry(path)) {
        return [{ ...route, geometry: path, isDirect: road ? false : isTransitDiagram(route, path) || route.isDirect }]
      }

      const coords = route.points.map(p => p.coordinates)

      if (usableGeometry(coords))
        return [{ ...route, geometry: coords, isDirect: true }]

      group.missing.push(route.title || 'Маршрут')

      return []
    })
  }

  return groups
}

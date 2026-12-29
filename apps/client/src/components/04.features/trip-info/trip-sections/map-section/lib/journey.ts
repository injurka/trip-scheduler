import type { Ride } from './segments'
import type { Coordinate, MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { Activity, Day } from '~/shared/types/models/activity'
import type { TripCityRef } from '~/shared/types/models/geo-place'
import tzLookup from 'tz-lookup'
import { getRouteColor } from '~/components/03.domain/trip-info/geolocation-section/constant/route-color'
import { activityZone, dayTimeZone, duration, scheduleSlots } from '~/components/03.domain/trip-info/lib/schedule'
import { timeToMinutes } from '~/shared/lib/date-time'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'
import { metres, segments } from './segments'
import { transitKinds } from './transit'

export { metres } from './segments'
export type { Ride } from './segments'

export const modeIcons = {
  flight: 'mdi:airplane',
  foot: 'mdi:walk',
  car: 'mdi:car',
  bike: 'mdi:bike',
  metro: 'mdi:subway-variant',
  transit: 'mdi:train',
  bus: 'mdi:bus',
  monorail: 'mdi:tram',
  cable: 'mdi:gondola',
}
export const modes = {
  flight: 'Перелёт',
  foot: 'Пешком',
  car: 'Автомобиль',
  bike: 'Велосипед',
  transit: 'Транспорт',
  bus: 'Автобус',
  monorail: 'Монорельс',
  metro: 'Метро',
  cable: 'Канатная дорога',
}
export type Mode = keyof typeof modes
export function mode(r: MapRoute): Mode {
  if (r.isFlight || r.isMetro)
    return r.isFlight ? 'flight' : 'metro'

  return r.transportMode === 'transit' ? r.transitKind ?? 'transit' : r.transportMode ?? 'foot'
}
export function line(r: MapRoute) {
  return (r.geometry?.length && r.geometry.length >= 2 ? r.geometry : r.points.map(p => p.coordinates)).filter(isValidCoordinate)
}
export function lengthOf(coords: Coordinate[]) {
  return coords.reduce((sum, p, i) => sum + (i ? metres(coords[i - 1], p) : 0), 0)
}
export function km(m: number) {
  return m < 1000 ? `${Math.round(m)} м` : `${(m / 1000).toLocaleString('ru', { maximumFractionDigits: 1 })} км`
}
export function minutes(m: number) {
  m = Math.round(m)

  return m >= 60 ? `${Math.floor(m / 60)} ч ${Math.round(m % 60)} мин` : `${Math.round(m)} мин`
}
export function direct(r: MapRoute) {
  return r.isDirect || !r.geometry || r.geometry.length < 2
}
export function describe(r: MapRoute) {
  if (r.isFlight)
    return `Перелёт · ≈ ${km(lengthOf(line(r)))} · схема`

  if (r.isMetro)
    return `Схема · ${r.points.length - 1} ост.${r.duration ? ` · ~${minutes(r.duration / 60)}` : ''}`

  if (direct(r))
    return 'По прямой'

  return [r.source === 'gpx' ? 'GPX' : r.source === 'road' ? 'По дорогам' : 'Сохранённый путь', km(r.distance || lengthOf(line(r))), r.duration ? `~${minutes(r.duration / 60)}` : ''].filter(Boolean).join(' · ')
}
function placeIcon(a: Activity) {
  const title = a.title.toLowerCase()

  for (const [pattern, icon] of [
    [/отел|гостиниц|hotel|ibis|заселени/, 'mdi:bed'],
    [/аэропорт|airport|вылет/, 'mdi:airplane'],
    [/вокзал|поезд|станци/, 'mdi:train'],
    [/обед|ужин|завтрак|кафе|ресторан/, 'mdi:silverware-fork-knife'],
    [/пляж|beach/, 'mdi:beach'],
    [/смотров|skywalk/, 'mdi:camera'],
    [/парк|лес|сад/, 'mdi:pine-tree'],
    [/паром|причал/, 'mdi:ferry'],
  ] as const) {
    if (pattern.test(title))
      return icon
  }

  return {
    food: 'mdi:silverware',
    walk: 'mdi:hiking',
    attraction: 'mdi:bank',
    relax: 'mdi:coffee',
    transport: 'mdi:bus',
    activity: 'mdi:map-marker',
  }[a.tag ?? 'activity']
}
function withStationZone(activity: Activity, rides: Ride[] | undefined, cities: TripCityRef[]) {
  const point = rides?.[0]?.route.points[0]?.coordinates

  if (!point || !isValidCoordinate(point) || activityZone(activity, cities))
    return activity

  return { ...activity, timeZone: tzLookup(point[1], point[0]) }
}
export function buildRows(
  days: Day[],
  rides: Ride[],
  cities: TripCityRef[] = [],
  zone?: string | null,
) {
  const byActivity = new Map<string, Ride[]>()

  for (const ride of rides) {
    const list = byActivity.get(ride.activity.id) ?? []
    list.push(ride)
    byActivity.set(ride.activity.id, list)
  }

  return days.flatMap((day, i) => {
    const kinds = transitKinds(day.activities)
    // Metro-only sections get station coordinates after the city network loads.
    const activities = day.activities.map(a => withStationZone(a, byActivity.get(a.id), cities))
    const slots = scheduleSlots(
      day.date,
      activities,
      cities,
      dayTimeZone(day, cities, zone),
    )

    if (!day.date)
      slots.sort((a, b) => timeToMinutes(a.activity.startTime) - timeToMinutes(b.activity.startTime))

    return slots.map(({ activity, start, end, zone }) => {
      const { points, routes, order } = segments(activity, byActivity.get(activity.id) ?? [], kinds)
      const city = cities.find(c => c.id === activity.cityId)

      return {
        activity,
        day,
        start,
        end,
        zone,
        number: i + 1,
        order,
        points,
        routes,
        city: city?.name,
        icon: routes.some(r => r.isFlight) ? 'mdi:airplane' : placeIcon(activity),
      }
    })
  })
}
export type Row = ReturnType<typeof buildRows>[number]
export function timeZoneLabel(row: Row, rows: Row[]) {
  if (!rows.some(other => other.day.id === row.day.id && other.zone !== row.zone))
    return undefined

  const place = row.zone.split('/').at(-1)?.replaceAll('_', ' ')

  if (!Number.isFinite(row.start))
    return place

  const formatter = new Intl.DateTimeFormat('ru-RU', { timeZone: row.zone, timeZoneName: 'shortOffset' })

  return formatter.formatToParts(row.start).find(part => part.type === 'timeZoneName')?.value.replace('GMT', 'UTC') ?? place
}

export function playbackLayers(rows: Row[], tracks: MapRoute[], dayId?: string) {
  if (!dayId)
    return { rows, tracks }

  return {
    rows: rows.filter(row => row.day.id === dayId),
    tracks: tracks.filter(track => track.dayId === dayId),
  }
}

export function rowPoints(row: Row): MapPoint[] {
  return [...row.points, ...row.routes.flatMap(r => r.points.filter(p => p.type !== 'connect' && isValidCoordinate(p.coordinates)).map(p => ({
    ...p,
    style: { ...p.style, color: getRouteColor(r) },
  })))]
}
function measure(r: MapRoute) {
  const straight = direct(r)
  const saved = !r.isDirect && r.distance && r.distance > 0 && Number.isFinite(r.distance) ? r.distance : undefined
  const distance = saved ?? lengthOf(straight ? r.points.map(p => p.coordinates).filter(isValidCoordinate) : line(r))

  return { straight, distance, estimate: straight || r.isFlight || r.isMetro }
}
export function summary(rows: Row[]) {
  const planned = rows.reduce((sum, row) => sum + (row.routes.length ? duration(row.activity) : 0), 0)

  return { planned, ...routeSummary(rows.flatMap(row => row.routes)) }
}
export function routeSummary(routes: MapRoute[]) {
  const totals = new Map<Mode, { distance: number, seconds: number, stops: number, direct: number }>()
  let estimated = 0
  let calculated = 0
  let timed = 0
  let count = 0

  for (const r of routes) {
    const key = mode(r)
    const value = totals.get(key) ?? { distance: 0, seconds: 0, stops: 0, direct: 0 }
    const { straight, distance, estimate } = measure(r)
    value.distance += distance
    count++

    if (estimate)
      estimated += distance
    else
      calculated += distance

    if (straight)
      value.direct++

    if (r.isMetro)
      value.stops += Math.max(0, r.points.length - 1)

    if (!straight && r.duration) {
      timed++
      value.seconds += r.duration
    }

    totals.set(key, value)
  }

  return {
    totals,
    estimated,
    calculated,
    timed,
    count,
    distance: estimated + calculated,
  }
}

// Compare ordered coordinates, so a return trip on a different road stays independent.
export function pairedRoutes(routes: MapRoute[]) {
  const keys = new Map<string, string[]>()
  const paired = new Set<string>()

  for (const route of routes) {
    const path = line(route)

    if (path.length < 2)
      continue

    const key = mode(route) + JSON.stringify(path)
    const reverse = mode(route) + JSON.stringify(path.reverse())

    if (key === reverse)
      continue

    const matches = keys.get(reverse)

    if (matches) {
      paired.add(route.id)
      matches.forEach(id => paired.add(id))
    }

    const ids = keys.get(key) ?? []
    ids.push(route.id)
    keys.set(key, ids)
  }

  return paired
}

// Liang–Barsky clipping also handles long legs whose two ends lie off screen.
export function crossesView(path: Coordinate[], bounds: [number, number, number, number]) {
  const [west, south, east, north] = bounds

  const contains = (x: number, y: number) => x >= west && x <= east && y >= south && y <= north

  return path.some(([x, y], i) => {
    if (contains(x, y))
      return true

    if (!i)
      return false

    const [a, b] = path[i - 1]
    let low = 0
    let high = 1

    for (const [direction, limit] of [[a - x, a - west], [x - a, east - a], [b - y, b - south], [y - b, north - b]]) {
      if (direction === 0 && limit < 0)
        return false

      if (direction < 0)
        low = Math.max(low, limit / direction)

      if (direction > 0)
        high = Math.min(high, limit / direction)
    }

    return low <= high
  })
}

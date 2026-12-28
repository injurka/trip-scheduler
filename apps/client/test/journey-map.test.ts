import type { Coordinate, MapRoute } from '../src/renderer/components/03.domain/trip-info/geolocation-section/models/types'
import type { Activity, Day } from '../src/renderer/shared/types/models/activity'
import { expect, it } from 'bun:test'
import { getMetroDurationMinutes } from '../src/renderer/components/03.domain/metro/lib/metro-route'
import { buildRows, crossesView, describe, metres, pairedRoutes, playbackLayers, routeSummary, rowPoints, summary, timeZoneLabel } from '../src/renderer/components/04.features/trip-info/trip-sections/map-section/lib/journey'
import { planPhotos } from '../src/renderer/components/04.features/trip-info/trip-sections/map-section/lib/plan-photos'
import { ordered, segments } from '../src/renderer/components/04.features/trip-info/trip-sections/map-section/lib/segments'
import { clusterPins, overviewStops, todayPlan } from '../src/renderer/components/04.features/trip-info/trip-sections/map-section/lib/views'

function stop(id: string, coordinates: Coordinate, routes: MapRoute[] = []): Activity {
  return {
    id,
    dayId: 'day',
    status: 'none',
    timeZone: 'UTC',
    title: id,
    startTime: '10:00',
    endTime: '10:15',
    sections: [{ type: 'geolocation', id, points: [{ type: 'poi', id, address: 'улица', coordinates }], routes }],
  }
}
function rows(...activities: Activity[]) {
  const day: Day = {
    id: 'day',
    date: '2026-01-21',
    tripId: 'trip',
    title: 'Город',
    description: '',
    activities,
  }

  return buildRows([day], [])
}

const route: MapRoute = {
  id: 'r',
  title: 'Дорога',
  transportMode: 'car',
  isVisible: true,
  geometry: [[37, 55], [37.2, 55]],
  distance: 13000,
  duration: 1800,
  points: [{ type: 'start', id: 'a', coordinates: [37, 55] }, { type: 'connect', id: 'mid', coordinates: [37.1, 55] }, { type: 'end', id: 'b', coordinates: [37.2, 55] }],
}

it('orders local times by instant and honors hidden routes', () => {
  const first = { ...stop('Отель', [101, 3], [{ ...route, isVisible: false }]), startTime: '11:00', timeZone: 'Asia/Kuala_Lumpur' }
  const trip = rows(stop('Москва', [37, 55]), first)
  expect(trip[0].activity.id).toBe('Отель')
  expect(trip[0].routes).toEqual([])
  expect(trip[0].icon).toBe('mdi:bed')
})

it('shows the local offset only for a day with different time zones', () => {
  const [penang] = rows({ ...stop('Такси', [100.3, 5.4]), timeZone: 'Asia/Kuala_Lumpur' })
  const [london] = rows({ ...stop('Лондон', [0, 51]), timeZone: 'Europe/London' })
  const nextDay = { ...london, day: { ...london.day, id: 'next' } }
  const trip = [penang, london]

  expect(timeZoneLabel(penang, [penang, nextDay])).toBeUndefined()
  expect(timeZoneLabel(penang, trip)).toBe('UTC+8')
  expect(timeZoneLabel(london, trip)).toMatch(/^UTC(?:\+0)?$/)
  expect(timeZoneLabel({ ...london, start: Date.parse('2026-07-01T10:00Z') }, trip)).toBe('UTC+1')
  expect(timeZoneLabel({ ...penang, start: Number.NaN }, trip)).toBe('Kuala Lumpur')
})

it('counts scheduled minutes once, includes direct lengths and separates schematic metro stops', () => {
  const trip = rows(stop('transfer', [37, 55], [route, { ...route, isDirect: true }, { ...route, isMetro: true }]))
  const stats = summary(trip)
  expect(stats.planned).toBe(15)
  expect(stats.calculated).toBe(13000)
  expect(stats.estimated).toBeGreaterThan(25000)
  expect(stats.totals.get('car')).toMatchObject({ seconds: 1800, direct: 1, stops: 0 })
  expect(stats.totals.get('metro')?.distance).toBe(13000)
  expect(stats.totals.get('metro')?.stops).toBe(2)
  expect(rowPoints(trip[0]).some(p => p.type === 'connect')).toBe(false)
  expect(describe({ ...route, source: 'gpx' })).toContain('GPX')
  expect(describe({ ...route, source: 'road' })).toContain('По дорогам')
  expect(describe({ ...route, isDirect: true })).toBe('По прямой')
})

it('measures the shorter distance across the date line', () => {
  expect(metres([179.99, 0], [-179.99, 0])).toBeLessThan(2300)
})

it('matches only return journeys along the same geometry without mutating saved coordinates', () => {
  const opposite = { ...route, id: 'back', geometry: route.geometry?.slice().reverse() }
  const different = { ...route, id: 'other', geometry: [[37.2, 55], [37, 56], [37, 55]] as Coordinate[] }
  expect([...pairedRoutes([route, opposite, different])].sort()).toEqual(['back', 'r'])
  expect(route.geometry?.[0]).toEqual([37, 55])
})

it('includes roads crossing the visible area without any visible waypoints', () => {
  expect(crossesView([[0, 0], [10, 10]], [4, 4, 6, 6])).toBe(true)
  expect(crossesView([[0, 0], [10, 10]], [4, 1, 6, 2])).toBe(false)
  expect(crossesView([[5, 0], [5, 10]], [4, 4, 6, 6])).toBe(true)
})

it('draws one schematic flight between airport POIs without changing the saved sections', () => {
  const activity = stop('Перелёт Москва → Чэнду', [37.4, 55.96])
  const geo = activity.sections![0]!

  if (geo.type !== 'geolocation')
    throw new Error('test setup')

  geo.points.push({ id: 'to', coordinates: [104.4, 30.3], type: 'poi' })
  const trip = rows(activity)
  const flight = trip[0]!.routes[0]!
  expect(flight.isFlight).toBe(true)
  expect(flight.geometry!.length).toBeGreaterThan(10)
  expect(summary(trip).estimated).toBeCloseTo(metres([37.4, 55.96], [104.4, 30.3]))
  expect(ordered(trip[0]!)).toEqual([flight])
  expect(geo.routes).toEqual([])
  expect(segments({ ...activity, title: 'Два места' }, []).routes).toEqual([])
})

it('preserves section order and moves a grouped egress walk after the metro', () => {
  const walk: MapRoute = { ...route, id: 'walk', transportMode: 'foot', points: [{ type: 'start', id: 'w1', coordinates: [37.2, 55] }, { type: 'end', id: 'w2', coordinates: [37.21, 55] }] }
  const activity = stop('transfer', [37, 55], [walk])
  activity.sections!.push({
    id: 'metro',
    type: 'metro',
    mode: 'city',
    systemId: 'm',
    rides: [],
  })
  const ride = { sectionId: 'metro', route: { ...route, isMetro: true }, activity, minutes: 10 }
  const result = segments(activity, [ride])
  expect(ordered(result).map(x => x.id)).toEqual(['transfer', 'r', 'walk'])
  expect(ordered({ ...result, routes: [walk] }).map(x => x.id)).toEqual(['transfer', 'walk'])
})

it('uses local calendar dates, skips completed items and keeps overnight activities', () => {
  const first = { ...stop('first', [103, 1]), timeZone: 'Asia/Singapore', startTime: '00:10', endTime: '00:25' }
  const next = { ...first, id: 'next', startTime: '01:00', endTime: '02:00' }
  const plan = todayPlan(rows(first, { ...first, id: 'done', status: 'completed' }, next), new Date('2026-01-20T16:20:00Z'))
  expect(plan.current?.activity.id).toBe('first')
  expect(plan.next?.activity.id).toBe('next')
  expect(todayPlan(rows(first), new Date('2026-01-22T00:00:00Z')).today).toHaveLength(0)
  expect(todayPlan(rows({ ...first, startTime: '23:45' }), new Date('2026-01-21T16:10:00Z')).current?.activity.id).toBe('first')
})

it('groups markers across neighboring cells without swallowing distant pins', () => {
  const pins = [35, 37, 74].map(x => ({
    x,
    y: 1,
    ids: [String(x)],
    label: '',
    icon: '',
    color: '',
  }))
  expect(clusterPins(pins, 36).map(g => g.ids)).toEqual([['35', '37'], ['74']])
})

it('models longer metro stretches separately and keeps fallback for missing coordinates', () => {
  const stations = [0, 0.1, 0.2].map(longitude => ({ longitude, latitude: 0, name: '', id: String(longitude) }))
  const minutes = getMetroDurationMinutes({ stations, stops: 2, direction: '' }, 2)
  expect(minutes).toBeGreaterThan(15)
  expect(minutes).toBeLessThan(25)
  expect(getMetroDurationMinutes(null, 2)).toBe(4)
})

it('separates return visits and preserves consecutive day ranges for each stop', () => {
  const trip = rows(
    stop('A', [37, 55]),
    stop('B', [40, 56]),
    stop('B2', [40.01, 56]),
    stop('A2', [37, 55]),
  )
  const visits = overviewStops(trip.map((r, i) => ({ ...r, number: [1, 1, 2, 3][i]! })), [])
  expect(visits.map(v => [v.first, v.last])).toEqual([[1, 1], [1, 2], [3, 3]])
  expect(visits[0]!.placeId).toBe(visits[2]!.placeId)
  expect(visits[0]!.id).not.toBe(visits[2]!.id)
  expect(visits[1]!.points).toHaveLength(2)
})

function train(
  id: string,
  from: Coordinate,
  to: Coordinate,
  destination?: string,
): MapRoute {
  return {
    id,
    title: id,
    transportMode: 'transit',
    isVisible: true,
    points: [
      { type: 'start', id: `${id}-start`, coordinates: from },
      { type: 'end', id: `${id}-end`, coordinates: to, address: destination },
    ],
  }
}

it('places imported arrival pins in travel order and preserves same-day round trips', () => {
  const origin: Coordinate = [37, 55]
  const destination: Coordinate = [40, 56]
  const out = stop('arrival-pin', destination, [train('out', origin, destination)])
  const back = { ...stop('back-pin', origin, [train('back', destination, origin)]), startTime: '11:00', endTime: '12:00' }
  const visits = overviewStops(rows(out, back), [])

  expect(visits.map(v => v.point)).toEqual([origin, destination, origin])
  expect(visits[1]!.points.map(p => p.id)).toContain('arrival-pin')
  expect(visits[2]!.points.map(p => p.id)).toContain('back-pin')
  expect(visits.every(v => v.transfers.length === 0)).toBe(true)
})

it('includes a station connection between cities even when it is a separate activity', () => {
  const origin: Coordinate = [37, 55]
  const hub: Coordinate = [40, 56]
  const destination: Coordinate = [43, 57]
  const out = stop('out', hub, [train(
    'first-leg',
    origin,
    hub,
    'Вокзал пересадки',
  )])
  const transfer = { ...stop('Пересадка на местный поезд', [40.001, 56]), startTime: '10:15', endTime: '10:35' }
  const onward = { ...stop('onward', destination, [train('second-leg', hub, destination)]), startTime: '10:35', endTime: '12:00' }
  const visits = overviewStops(rows(out, transfer, onward), [])

  expect(visits.map(v => v.point)).toEqual([origin, destination])
  expect(visits[1]!.transfers).toEqual(['Вокзал пересадки'])

  const visitWithoutPin = { ...transfer, title: 'Прогулка по городу', tag: 'walk' as const, sections: [] }
  const visitsWithBreak = overviewStops(rows(out, visitWithoutPin, onward), [])
  expect(visitsWithBreak.map(v => v.point)).toEqual([origin, hub, destination])
  expect(visitsWithBreak[2]!.transfers).toEqual([])
})

it('orders metro-only transfers by station time when there is no activity zone', () => {
  const metro: Activity = {
    ...stop('metro', [104, 30]),
    timeZone: null,
    startTime: '14:50',
    endTime: '16:05',
    sections: [{
      type: 'metro',
      mode: 'city',
      id: 'm',
      systemId: 'metro',
      rides: [],
    }],
  }
  const flight = { ...stop('flight', [104, 30]), timeZone: 'Asia/Shanghai', startTime: '19:05', endTime: '23:59' }
  const departure = { ...stop('departure', [37, 55]), timeZone: 'Europe/Moscow', startTime: '02:55' }
  const day = { ...rows(flight)[0]!.day, activities: [departure, flight, metro] }
  const ride = { ...route, isMetro: true, points: [{ id: 'station', type: 'start' as const, coordinates: [104, 30] as Coordinate }] }
  const result = buildRows(
    [day],
    [{ activity: metro, sectionId: 'm', route: ride, minutes: 45 }],
    [],
    'Europe/Moscow',
  )
  expect(result[1]!.zone).toBe('Asia/Shanghai')
  expect(result[1]!.activity.id).toBe('metro')
  expect(metro.timeZone).toBeNull()
})

it('places each plan gallery at its nearby stop and keeps shared URLs at different stops', () => {
  const activity = stop('A', [37, 55])
  const gallery = { type: 'gallery' as const, id: 'photos', imageUrls: ['https://example.com/a.jpg', 'https://example.com/a.jpg'] }
  activity.sections!.push(gallery, ...stop('B', [38, 55]).sections!, { ...gallery, id: 'more' })
  const [row] = rows(activity)

  expect(planPhotos(row).map(p => p.coords)).toEqual([[37, 55], [38, 55]])
  expect(planPhotos({ ...row, points: [] })).toEqual([])
})

it('anchors a route gallery at arrival and excludes photos outside gallery blocks', () => {
  const [row] = rows(stop('A', [37, 55], [route]))
  expect(planPhotos(row)).toEqual([])
  row.activity.sections!.push({ type: 'gallery', id: 'photos', imageUrls: ['/image/a'] })
  const photos = planPhotos({ ...row, points: [] })
  expect(photos[0].coords).toEqual([37.2, 55])
  expect(photos[0].item.id).toBe(route.id)
})

it('switches map points, routes and GPS tracks with the playback day and restores the full trip', () => {
  const trip = rows(stop('A', [37, 55], [route]), stop('B', [38, 55], [{ ...route, id: 'return' }]))
  trip[1].day = { ...trip[1].day, id: 'next' }
  const tracks = trip.map(r => ({ ...route, dayId: r.day.id, id: `gps:${r.day.id}` }))

  for (const [i, day] of trip.entries()) {
    const layers = playbackLayers(trip, tracks, day.day.id)
    expect(layers.rows).toEqual([day])
    expect(layers.tracks).toEqual([tracks[i]])
  }

  expect(playbackLayers(trip, tracks)).toEqual({ rows: trip, tracks })
})

it('sums day distances by mode without joining separate walks or counting hidden routes', () => {
  const walk: MapRoute = { ...route, transportMode: 'foot', distance: 450 }
  const cable: MapRoute = { ...route, transportMode: 'cable', geometry: undefined, distance: undefined }
  const metro: MapRoute = { ...route, isMetro: true, distance: undefined }
  const first = segments(stop('park', [37, 55], [walk, cable, { ...route, isVisible: false }]), [])
  const last = segments(stop('hotel', [38, 55], [{ ...walk, distance: 350 }, metro]), [])
  const stats = routeSummary([...first.routes, ...last.routes])

  expect(stats.totals.get('foot')?.distance).toBe(800)
  expect(stats.totals.has('car')).toBe(false)
  expect(stats.totals.get('cable')?.direct).toBe(1)
  expect(stats.totals.get('metro')?.distance).toBeCloseTo(metres([37, 55], [37.2, 55]))
  expect(stats.estimated).toBeCloseTo(2 * metres([37, 55], [37.1, 55]) + metres([37, 55], [37.2, 55]))
  expect(stats.distance).toBeCloseTo(800 + stats.estimated)
})

it('separates bus and monorail by service within a day and keeps unknown transit generic', () => {
  function ride(id: string, title: string) {
    return stop(id, [37, 55], [{ ...route, id, title, transportMode: 'transit' }])
  }

  const outbound = ride('out', 'Sky Line · A → B')
  const back = ride('back', 'Sky Line · B → A')
  back.sections?.push({ type: 'description', id: 'hint', text: 'Сесть на [монорельс](https://example.org)' })
  const bus = ride('shuttle', 'Green · C → D')
  bus.sections?.push({
    type: 'bus',
    id: 'bus',
    rides: [{
      id: 'line',
      route: 'Green',
      from: 'C',
      to: 'D',
      code: null,
      color: '#888',
      operator: null,
      direction: 'D',
      stops: 1,
      walk: null,
    }],
  })
  const other = ride('rail', 'Express · D → E')
  const stats = summary(rows(
    outbound,
    back,
    bus,
    other,
  ))

  expect(stats.totals.get('monorail')?.distance).toBe(26000)
  expect(stats.totals.get('bus')?.distance).toBe(13000)
  expect(stats.totals.get('transit')?.distance).toBe(13000)
  expect(summary(rows(outbound)).totals.has('monorail')).toBe(false)
})

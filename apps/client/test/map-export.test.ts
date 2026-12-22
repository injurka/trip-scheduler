import type { MapRoute } from '../src/renderer/components/03.domain/trip-info/geolocation-section/models/types'
import type { ActivitySections, Day } from '../src/renderer/shared/types/models/activity'
import type { TripSection } from '../src/renderer/shared/types/models/trip'
import { afterEach, expect, mock, test } from 'bun:test'
import { strFromU8, unzipSync } from 'fflate'
import { Window } from 'happy-dom'
import singapore from '../../../tools/metro-import/data/singapore.json'
import { prepareMapGroups } from '../src/renderer/components/04.features/trip-info/trip-overview/lib/map-data'
import { buildKmz } from '../src/renderer/components/04.features/trip-info/trip-overview/lib/mapsme-export'
import { bookingLegs } from '../src/renderer/components/04.features/trip-info/trip-sections/booking-section/lib/booking-legs'
import { setForcedOffline } from '../src/renderer/shared/lib/connectivity'

const trip = { id: 'sg', title: 'Сингапур & Малайзия' }
const options = { signal: new AbortController().signal, progress: () => {} }
const originalFetch = globalThis.fetch
const route: MapRoute = {
  id: 'walk',
  title: 'Bayfront → Gardens',
  isVisible: true,
  transportMode: 'foot',
  points: [
    { id: 'start', coordinates: [103.859, 1.282], type: 'start' },
    { id: 'end', coordinates: [103.864, 1.28], type: 'end' },
  ],
}

function day(sections: ActivitySections): Day {
  return {
    id: 'd',
    title: 'Центр',
    date: '2027-01-02',
    tripId: trip.id,
    description: '',
    activities: [{
      id: 'a',
      title: 'На прогулку <20> ]]> ',
      dayId: 'd',
      status: 'none',
      startTime: '10:00',
      endTime: '11:00',
      sections,
    }],
  }
}

function geo(routes: MapRoute[]): Day {
  return day([{ type: 'geolocation', id: 'g', points: [], routes }])
}

afterEach(() => {
  globalThis.fetch = originalFetch
  setForcedOffline(false)
})

test('cable tracks keep straight confirmed lines distinct from diagrams without road requests', async () => {
  const request = mock(async () => Response.error())
  globalThis.fetch = Object.assign(request, { preconnect: originalFetch.preconnect })
  const cable: MapRoute = {
    ...route,
    color: '#B45309',
    transportMode: 'cable',
    geometry: route.points.map(p => p.coordinates),
    isDirect: false,
  }
  const days = [geo([cable, { ...cable, id: 'back', isDirect: true }])]
  const groups = await prepareMapGroups(
    days,
    [],
    [],
    options,
  )
  expect(groups[0]!.routes.map(r => r.isDirect)).toEqual([false, true])
  expect(request).not.toHaveBeenCalled()
  const kmz = unzipSync(buildKmz(trip, groups, 'earth'))
  const text = strFromU8(kmz['doc.kml']!)
  expect(text).toContain('Канатный транспорт')
  expect(text).toContain('ff0c41c2')
})

test('both KMZ files use calculated roads once per unique path, preserve GPX and never reroute transit', async () => {
  const request = mock(async () => Response.json({
    code: 'Ok',
    routes: [{ geometry: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', distance: 100, duration: 50 }],
  }))
  globalThis.fetch = Object.assign(request, { preconnect: originalFetch.preconnect })
  const track: MapRoute = { ...route, id: 'gpx', geometry: [[103, 1], [103.05, 1.2], [103.1, 1.3]] }
  const days = [geo([route, track]), geo([{ ...route, id: 'copy', isDirect: true }, { ...route, id: 'bus', transportMode: 'transit' }])]
  const groups = await prepareMapGroups(
    days,
    [],
    [],
    options,
  )
  expect(request).toHaveBeenCalledTimes(1)
  expect(route.geometry).toBeUndefined()
  expect(groups[0]!.routes[1]!.geometry).toEqual(track.geometry)
  const browser = new Window()

  try {
    for (const target of ['earth', 'mapsme'] as const) {
      const kmz = unzipSync(buildKmz(trip, groups, target))
      const text = strFromU8(kmz[target === 'earth' ? 'doc.kml' : 'sg.kml']!)
      const kml = new browser.DOMParser().parseFromString(text, 'application/xml')
      expect(kml.querySelector('parsererror')).toBeNull()
      expect(kml.querySelectorAll('LineString')).toHaveLength(4)
      expect(kml.querySelectorAll('Folder')).toHaveLength(target === 'earth' ? 2 : 0)
      expect(text).toContain('-120.2,38.5 -120.95,40.7 -126.453,43.252')
      expect(text).toContain('103,1 103.05,1.2 103.1,1.3')
      expect(text).toContain('Схема · Bayfront')
      expect(text.includes('mwm:visibility')).toBe(target === 'mapsme')
    }
  }
  finally {
    await browser.happyDOM.abort()
  }
})

test('offline export keeps metro stations and colors, resolves IATA locally and omits booking secrets', async () => {
  setForcedOffline(true)
  const line = singapore.lines.find(l => l.lineNumber === 'DT')!
  const start = line.stations.find(s => s.name.includes('DT14'))!
  const end = line.stations.find(s => s.name.includes('DT17'))!
  const days = [day([{
    id: 'm',
    type: 'metro',
    mode: 'city',
    systemId: singapore.id,
    rides: [{
      id: 'r',
      startStationId: start.id,
      startStation: start.name,
      endStationId: end.id,
      endStation: end.name,
      lineId: line.id,
      lineName: line.name,
      lineNumber: line.lineNumber,
      lineColor: line.color,
      direction: '',
      stops: 3,
    }],
  }])]
  const legs = bookingLegs([{
    type: 'bookings',
    content: {
      bookings: [{
        type: 'flight',
        id: 'flight',
        data: { bookingReference: 'SECRET', segments: [{ departureDateTime: days[0]!.date, departureAirport: 'SIN', arrivalAirport: 'PEN' }] },
      }],
    },
  } as TripSection])
  const groups = await prepareMapGroups(
    days,
    legs,
    [],
    options,
    new Map([[singapore.id, singapore]]),
  )
  expect(groups[0]!.routes[0]!.geometry).toHaveLength(4)
  expect(groups[0]!.routes[0]!.color).toBe(line.color)
  expect(groups[0]!.points).toHaveLength(2)
  const text = strFromU8(unzipSync(buildKmz(trip, groups, 'earth'))['doc.kml']!)
  expect(text).toContain('Схема · Перелёт · SIN → PEN')
  expect(text).toContain('103.994,1.3502 100.2762,5.2963')
  expect(text).toContain('Promenade')
  expect(text).not.toContain('SECRET')
})

test('offline fallback is labelled, malformed paths are reported and cancellation prevents export', async () => {
  setForcedOffline(true)
  // Use a path not already stored by the online export test.
  const uncached = { ...route, points: [...route.points].reverse() }
  const days = [geo([uncached, { ...route, id: 'broken', points: [], geometry: [[181, 3], [0, 0]] }])]
  const groups = await prepareMapGroups(
    days,
    [],
    [],
    options,
  )
  expect(groups[0]!.routes[0]!.isDirect).toBe(true)
  expect(groups[0]!.missing).toEqual([route.title])
  expect(() => buildKmz(trip, [], 'earth')).toThrow()
  const controller = new AbortController()
  controller.abort()
  await expect(prepareMapGroups(
    days,
    [],
    [],
    { ...options, signal: controller.signal },
  )).rejects.toThrow()
})

test('Google Earth embeds thumbnails by relative path, never by access URL', () => {
  const photo = 'https://example.invalid/image/file?token=SECRET'
  const groups = [{ title: 'Парк', points: [{ ...route.points[0]!, photo, address: 'A & B' }], routes: [], missing: [] }]
  const files = unzipSync(buildKmz(
    trip,
    groups,
    'earth',
    new Map([[photo, new Uint8Array([255, 216, 255, 217])]]),
  ))
  expect(files['files/photo-0.jpg']).toBeDefined()
  expect(strFromU8(files['doc.kml']!)).toContain('files/photo-0.jpg')
  expect(strFromU8(files['doc.kml']!)).not.toContain('SECRET')
})

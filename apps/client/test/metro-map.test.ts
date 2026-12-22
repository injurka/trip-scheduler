import type { ActivitySectionMetro } from '../src/renderer/shared/types/models/activity'
import { expect, test } from 'bun:test'
import singapore from '../../../tools/metro-import/data/singapore.json'
import { metroMapRoutes } from '../src/renderer/components/03.domain/metro/lib/metro-map-routes'
import { getRouteColor } from '../src/renderer/components/03.domain/trip-info/geolocation-section/constant/route-color'
import { visibleTravelSections } from '../src/renderer/components/03.domain/trip-info/lib/metro-geolocation'

const line = singapore.lines.find(line => line.lineNumber === 'DT')!
const start = line.stations.find(station => station.name.includes('DT14'))!
const end = line.stations.find(station => station.name.includes('DT17'))!
const metro: ActivitySectionMetro = {
  id: 'm',
  type: 'metro',
  mode: 'city',
  systemId: singapore.id,
  rides: [{
    id: 'r',
    startStation: start.name,
    endStation: end.name,
    startStationId: start.id,
    endStationId: end.id,
    lineId: line.id,
    lineColor: '#000000',
    lineNumber: 'DT',
    lineName: line.name,
    stops: 3,
    direction: '',
  }],
}

test('trip layer follows the station order and line color with the inline map off', () => {
  const [ride] = metroMapRoutes({ ...metro, showMap: false }, singapore)
  expect(ride!.route.points.map(point => point.address?.split(' (')[0])).toEqual(['Bugis', 'Promenade', 'Bayfront', 'Downtown'])
  expect(ride!.route.points.map(point => point.stationRole)).toEqual(['terminal', 'stop', 'stop', 'terminal'])
  expect(ride!.route.geometry?.[0]).toEqual([start.longitude, start.latitude])
  expect(getRouteColor(ride!.route)).toBe(line.color)
  expect(ride!.minutes).toBe(6)
  expect(metroMapRoutes({ ...metro, mode: 'free' }, singapore)).toEqual([])
})

test('old transit links never hide walks or actual driving routes, and edit data stays intact', () => {
  const points = [{ id: 'p', type: 'start' as const, coordinates: [103, 1] as [number, number], externalUrl: 'https://maps.google.com/?travelmode=transit' }]
  const route = {
    id: 'old',
    title: 'Bugis → Downtown',
    transportMode: 'car' as const,
    isVisible: true,
    points,
  }
  const geo = {
    type: 'geolocation' as const,
    id: 'g',
    points: [],
    routes: [route, { ...route, id: 'walk', transportMode: 'foot' as const }, { ...route, id: 'car', points: [] }],
  }
  const [result] = visibleTravelSections([geo, metro])
  expect(result?.type === 'geolocation' && result.routes.map(route => route.id)).toEqual(['walk', 'car'])
  expect(geo.routes).toHaveLength(3)
  expect(visibleTravelSections([{ ...geo, routes: [route] }, metro])).toEqual([metro])
})

test('hides an orphan metro entrance without dropping the actual walk or a landmark', () => {
  const station = {
    id: 'exit',
    type: 'poi' as const,
    address: 'Bugis MRT Station Exit E, Singapore',
    coordinates: [103.85, 1.3] as [number, number],
    externalUrl: 'https://www.google.com/maps/dir/Hotel/Bugis/data=!3e2',
  }
  const geo = {
    id: 'g',
    type: 'geolocation' as const,
    title: station.address,
    points: [station],
    routes: [],
  }
  expect(visibleTravelSections([geo, metro])).toEqual([metro])
  expect(visibleTravelSections([geo])).toEqual([geo])
  const park = { ...station, id: 'park', address: 'Park' }
  const walk = {
    id: 'walk',
    title: 'Park → Bugis',
    isVisible: true,
    transportMode: 'foot' as const,
    points: [park, station],
  }
  const [result] = visibleTravelSections([{ ...geo, title: [station.address, walk.title].join(' • '), points: [park, station], routes: [walk] }, metro])
  expect(result).toEqual({ ...geo, title: walk.title, points: [park], routes: [walk] })
  expect(geo.points).toHaveLength(1)
})

test('imported rail and cable routes keep their colors alongside metro routes', () => {
  expect(getRouteColor({ transportMode: 'transit', color: '#C2410C' })).toBe('#C2410C')
  expect(getRouteColor({ transportMode: 'transit' })).toBe('#7C3AED')
})

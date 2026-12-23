import type { MetroSystemDetails } from '~/components/03.domain/metro'
import type { MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { ActivitySectionMetro } from '~/shared/types/models/activity'
import { getMetroDurationMinutes, getMetroGeometry, getMetroRidePath } from '~/components/03.domain/metro/lib/metro-route'

export function metroMapRoutes(section: ActivitySectionMetro, system: MetroSystemDetails) {
  if (section.mode !== 'city' || section.systemId !== system.id)
    return []

  return section.rides.flatMap((ride, index) => {
    const line = system.lines.find(line => line.id === ride.lineId)
    const path = getMetroRidePath(line, ride.startStationId, ride.endStationId)
    const geometry = path && getMetroGeometry(path.stations)

    if (!line || !path || !geometry)
      return []

    const id = `metro:${section.id}:${ride.id}`
    const points = path.stations.map((station, i): MapPoint => {
      const first = i === 0
      const last = i === path.stops
      const transfer = (first && index > 0) || (last && index < section.rides.length - 1)

      return {
        id: `${id}:${i}`,
        coordinates: geometry[i]!,
        type: first ? 'start' : last ? 'end' : 'via',
        stationRole: transfer ? 'transfer' : first || last ? 'terminal' : 'stop',
        address: station.name,
        style: { color: line.color },
      }
    })
    const from = path.stations[0]!.name.split(' (')[0]
    const to = path.stations[path.stops]!.name.split(' (')[0]
    const route: MapRoute = {
      id,
      title: [line.lineNumber || line.name, `${from} → ${to}`].join(' · '),
      points,
      geometry,
      isMetro: true,
      transportMode: 'transit',
      isVisible: true,
      color: line.color,
    }

    return [{
      sectionId: section.id,
      route,
      direction: path.direction,
      minutes: getMetroDurationMinutes(path, path.stops),
      line: line.name,
    }]
  })
}

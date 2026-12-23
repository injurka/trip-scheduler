export interface MetroStation {
  id: string
  name: string
  latitude?: number | null
  longitude?: number | null
}

export interface MetroLine {
  id: string
  name: string
  lineNumber: string | null
  color: string
  isCircular?: boolean
  stations: MetroStation[]
}

export interface MetroSystemDetails {
  id: string
  city: string
  lines: MetroLine[]
}

function hasRideInput(line: MetroLine | undefined, startId: string | null, endId: string | null): line is MetroLine {
  return Boolean(line && startId && endId)
}

function getCircularRideStations(line: MetroLine, start: number, end: number): MetroStation[] {
  const forward = (end - start + line.stations.length) % line.stations.length
  const backward = line.stations.length - forward
  const step = forward <= backward ? 1 : -1

  return Array.from({ length: Math.min(forward, backward) + 1 }, (_, index) => line.stations[(start + step * index + line.stations.length) % line.stations.length]!)
}

function getRideDirection(
  line: MetroLine,
  stations: MetroStation[],
  start: number,
  end: number,
): string {
  if (line.isCircular)
    return `по кольцу через ст. «${stations[1]!.name}»`

  const terminalIndex = end > start ? line.stations.length - 1 : 0

  return `в сторону ст. «${line.stations[terminalIndex].name}»`
}

export function getMetroRidePath(line: MetroLine | undefined, startId: string | null, endId: string | null) {
  if (!hasRideInput(line, startId, endId))
    return null

  const start = line.stations.findIndex(s => s.id === startId)
  const end = line.stations.findIndex(s => s.id === endId)

  if (start < 0 || end < 0 || start === end)
    return null

  let stations = line.stations.slice(Math.min(start, end), Math.max(start, end) + 1)

  if (end < start)
    stations.reverse()

  if (line.isCircular)
    stations = getCircularRideStations(line, start, end)

  return {
    stations,
    stops: stations.length - 1,
    direction: getRideDirection(
      line,
      stations,
      start,
      end,
    ),
  }
}

export function getMetroGeometry(stations: MetroStation[]): [number, number][] | null {
  // Never join across a missing station coordinate.
  if (stations.length < 2 || stations.some(s => s.latitude == null || s.longitude == null))
    return null

  return stations.map(s => [s.longitude!, s.latitude!])
}

function getDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371
  const dLat = (lat2 - lat1) * (Math.PI / 180)
  const dLon = (lon2 - lon1) * (Math.PI / 180)
  const a
    = Math.sin(dLat / 2) * Math.sin(dLat / 2)
      + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180))
      * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return R * c
}
export function getMetroDurationMinutes(path: ReturnType<typeof getMetroRidePath>, stops: number): number | null {
  if (!stops || stops <= 0)
    return null

  if (path && path.stations.length > 1 && path.stations.every(hasStationCoordinates)) {
    // Estimate running time per segment. Long express stretches spend a
    // smaller share of the journey accelerating and braking than urban hops.
    const stations = path.stations
    let minutes = 0

    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1]!
      const b = stations[i]!
      const km = getDistanceKm(
        a.latitude!,
        a.longitude!,
        b.latitude!,
        b.longitude!,
      )
      const speed = km >= 5 ? 80 : km >= 2 ? 55 : 40
      minutes += Math.max(1, km * 60 / speed + 0.5)
    }

    if (minutes > 0)
      return Math.round(minutes)
  }

  // Heuristic: ~2.2 minutes per hop (average worldwide for urban rapid transit)
  return Math.max(1, Math.round(stops * 2.2))
}

function hasStationCoordinates(station: { latitude?: number | null, longitude?: number | null }): boolean {
  return station.latitude != null && station.longitude != null
}

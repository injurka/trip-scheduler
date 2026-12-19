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

  const distanceKm = getCompleteMetroPathDistance(path)

  if (distanceKm !== null)
    return Math.max(stops, Math.round((distanceKm / 33) * 60))

  // Heuristic: ~2.2 minutes per hop (average worldwide for urban rapid transit)
  return Math.max(1, Math.round(stops * 2.2))
}

function getCompleteMetroPathDistance(path: ReturnType<typeof getMetroRidePath>): number | null {
  if (!path || path.stations.length < 2)
    return null

  let totalDistanceKm = 0
  let measuredSegments = 0

  for (let index = 0; index < path.stations.length - 1; index++) {
    const current = path.stations[index]
    const next = path.stations[index + 1]

    if (!hasStationCoordinates(current) || !hasStationCoordinates(next))
      continue

    totalDistanceKm += getDistanceKm(
      current.latitude!,
      current.longitude!,
      next.latitude!,
      next.longitude!,
    )
    measuredSegments++
  }

  return measuredSegments === path.stations.length - 1 && totalDistanceKm > 0 ? totalDistanceKm : null
}

function hasStationCoordinates(station: { latitude?: number | null, longitude?: number | null }): boolean {
  return station.latitude != null && station.longitude != null
}

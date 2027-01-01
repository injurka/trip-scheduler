import type { MetroPosition, MetroRoute, ReviewPoint } from './metro'
import { haversineM } from './distance'
import { isPossibleMetroGap } from './metro'

interface Station { id: string, name: string, latitude: number, longitude: number }
interface Line { id: string, lineNumber: string | null, name: string, isCircular?: boolean, stations: Station[] }
export interface MetroNetwork { id: string, lines: Line[] }
export type MetroShapes = Record<string, { edges: Record<string, string>, source: 'osm' | 'gtfs' }>
interface Match { network: MetroNetwork, line: Line, index: number, offset: number }
interface Leg { line: Line, stops: Station[], step: number }

const coord = (s: Station): MetroPosition => [s.longitude, s.latitude]
const distance = (a: MetroPosition, b: MetroPosition) => haversineM(a[1], a[0], b[1], b[0])
const name = (s: Station) => s.name.split(' · ')[0].split(' (')[0]
const stationName = (s: Station) => name(s).replace(/^[A-Z]+\d+[A-Z]? /, '')
const lineName = (line: Line) => line.lineNumber || line.name
const adjacent = (a: Station, b: Station) => a.id === b.id || (stationName(a) === stationName(b) && distance(coord(a), coord(b)) <= 200)

function legs(line: Line, from: number, to: number): Leg[] {
  if (from === to)
    return []
  const count = line.stations.length
  const steps = line.isCircular ? (line.id === 'kr-seoul-line-6-eungam' ? [1] : [1, -1]) : [Math.sign(to - from)]
  return steps.map((step) => {
    const n = ((to - from) * step + count) % count
    const stops = Array.from({ length: n + 1 }, (_, i) => line.stations[(from + i * step + count) % count])
    return { line, stops, step }
  })
}

function withTransfer(a: Match, b: Match): Leg[][] {
  if (a.line === b.line || (a.line.lineNumber && a.line.lineNumber === b.line.lineNumber))
    return []
  const routes: Leg[][] = []
  a.line.stations.forEach((s, i) => {
    if (i === a.index)
      return
    b.line.stations.forEach((t, j) => {
      if (j === b.index || !adjacent(s, t))
        return
      for (const first of legs(a.line, a.index, i)) {
        for (const last of legs(b.line, j, b.index)) {
          // A repeated stop would be a loop or retracing a shared trunk.
          if (first.stops.slice(0, -1).some(stop => last.stops.some(next => adjacent(stop, next))))
            continue
          routes.push([first, last])
        }
      }
    })
  })
  return routes
}

function edgePoints(a: Station, b: Station, shape?: MetroShapes[string]): MetroPosition[] {
  const segment = shape?.edges[`${a.id}>${b.id}`]
  const encoded = segment ?? shape?.edges[`${b.id}>${a.id}`]
  if (!encoded)
    return [coord(a), coord(b)]
  const path = encoded.split(';').map(pair => pair.split(',').map(Number) as MetroPosition)
  return segment ? path : path.reverse()
}

function buildRoute(parts: Leg[], shapes: MetroShapes, elapsed: number): MetroRoute | undefined {
  const stations: string[] = []
  const geometry: MetroPosition[] = []
  const key: string[] = []
  let source: MetroRoute['source'] = shapes[parts[0].line.id]?.source ?? 'stations'
  let meters = 0
  let stops = 0
  let minutes = parts.length > 1 ? 4 : 0
  for (const leg of parts) {
    const shape = shapes[leg.line.id]
    const first = leg.stops[0]
    if (!stations.length)
      stations.push(name(first))
    key.push([leg.line.id, first.id, leg.stops.at(-1)!.id, leg.step].join('/'))
    for (let i = 1; i < leg.stops.length; i++) {
      const a = leg.stops[i - 1]
      const b = leg.stops[i]
      const edge = edgePoints(a, b, shape)
      if (!shape || !(shape.edges[`${a.id}>${b.id}`] || shape.edges[`${b.id}>${a.id}`]))
        source = 'stations'
      let length = 0
      for (let j = 1; j < edge.length; j++)
        length += distance(edge[j - 1], edge[j])
      if (!Number.isFinite(length) || length <= 0)
        return
      meters += length
      const km = length / 1000
      minutes += Math.max(1, km * 60 / (km >= 5 ? 80 : km >= 2 ? 55 : 40) + 0.5)
      if (minutes > elapsed * 2.15 + 0.5)
        return
      stations.push(name(b))
      stops++
      geometry.push(...(geometry.length && distance(geometry.at(-1)!, edge[0]) < 1 ? edge.slice(1) : edge))
    }
  }
  // The same two stations can be served by different lines. Keep all plausible
  // alternatives, but discard impossible speeds, walking and excessively long absences.
  const kmh = meters * 0.06 / elapsed
  if (kmh < 8 || kmh > 105 || elapsed > minutes * 1.85 + 1.5 || elapsed < minutes * 0.5 - 0.25)
    return
  const via = parts.length > 1 ? name(parts[0].stops.at(-1)!) : parts[0].line.isCircular && stops > 1 ? name(parts[0].stops[1]) : undefined
  return { key: key.join('|'), lines: parts.map(p => lineName(p.line)), stations, via, stops, minutes: Math.round(minutes), source, distanceM: Math.round(meters), geometry }
}

/** Small latitude grid. Looking up two fixes never scans every station in the catalog. */
export function createMetroMatcher(networks: MetroNetwork[], shapes: MetroShapes = {}) {
  const grid = new Map<number, Omit<Match, 'offset'>[]>()
  const band = (lat: number) => Math.floor(lat * 100)
  for (const network of networks) {
    for (const line of network.lines) {
      line.stations.forEach((station, index) => {
        const k = band(station.latitude)
        const group = grid.get(k) ?? []
        group.push({ network, line, index })
        grid.set(k, group)
      })
    }
  }
  function nearby(fix: ReviewPoint) {
    const result: Match[] = []
    const k = band(fix.lat)
    for (let j = k - 1; j <= k + 1; j++) {
      for (const entry of grid.get(j) ?? []) {
        const station = entry.line.stations[entry.index]
        if (Math.abs(station.longitude - fix.lng) > 0.005)
          continue
        const offset = haversineM(fix.lat, fix.lng, station.latitude, station.longitude)
        if (offset <= 120)
          result.push({ ...entry, offset })
      }
    }
    return result
  }

  return function matchMetroGap(from: ReviewPoint, to: ReviewPoint) {
    if (!isPossibleMetroGap(from, to))
      return []
    const elapsed = (to.tsUtc - from.tsUtc) / 60_000
    const starts = nearby(from)
    const ends = nearby(to)
    const candidates = new Map<string, { route: MetroRoute, rank: number }>()
    function add(parts: Leg[], offset: number) {
      // Two services can share the first stations, then diverge or skip a stop.
      // Only collapse duplicate variants of the same signed line on a shared trunk.
      const signature = JSON.stringify(parts.map(p => [lineName(p.line), ...p.stops.map(s => s.id)]))
      if (candidates.has(signature))
        return
      const route = buildRoute(parts, shapes, elapsed)
      if (route) {
        const rank = offset / 120 + Math.abs(route.minutes - elapsed) / elapsed + (parts.length - 1)
        candidates.set(signature, { route, rank })
      }
    }
    for (const a of starts) {
      for (const b of ends) {
        if (a.line === b.line) {
          for (const leg of legs(a.line, a.index, b.index))
            add([leg], a.offset + b.offset)
        }
      }
    }
    if (!candidates.size && elapsed >= 4) {
      for (const a of starts) {
        for (const b of ends) {
          if (a.network === b.network) {
            for (const parts of withTransfer(a, b))
              add(parts, a.offset + b.offset)
          }
        }
      }
    }
    return [...candidates.values()].sort((a, b) => a.rank - b.rank).slice(0, 4).map(c => c.route)
  }
}

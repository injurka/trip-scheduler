import type { ActivityCorrection, ReviewPoint, TrackPoint } from '../src'
import type { MetroNetwork } from '../src/metro-matching'
import { describe, expect, it } from 'vitest'
import tokyo from '../../../tools/metro-import/data/jp-tokyo.json'
import kualaLumpur from '../../../tools/metro-import/data/kuala-lumpur.json'
import singapore from '../../../tools/metro-import/data/singapore.json'
import taipei from '../../../tools/metro-import/data/taipei.json'
import { activeMetroRoutes, activityBridges, annotateTrackPoints, applyActivityCorrections, buildTrackIssueAiContext, filterGpsOutliers, haversineM, isPossibleMetroGap, isTrackBreak, prepareTrack, processDayTrack, recordingQuality, reviewMetroGaps, summarizeTrackReview } from '../src'
import { matchMetroGap } from '../src/metro-catalog'
import { createMetroMatcher } from '../src/metro-matching'

const start = Date.parse('2026-11-12T08:00:00Z')
function fix(i: number, x = 4 * i): TrackPoint {
  return {
    clientPointId: String(i),
    sessionId: 'metro-1',
    tsUtc: start + i * 3000,
    lat: 25.05,
    lng: 121.52 + x / 100750,
    accuracy: 7,
    speed: 1.3,
    altitude: null,
    bearing: null,
    activity: 'walk',
    activityConfidence: 90,
    deviceActivity: 'walk',
    deviceActivityConfidence: 95,
    samplingIntervalMs: 3000,
  }
}
function station(code: string, minutes: number) {
  const s = taipei.lines.flatMap(l => l.stations).find(s => s.name.startsWith(`${code} `))!
  return { ...fix(minutes * 20), lat: s.latitude, lng: s.longitude, speed: null, deviceActivity: null, activity: 'unknown' as const }
}
const a = station('R05', 0)
const b = station('R10', 8)
const first = matchMetroGap(a, b)[0]
const choice: ActivityCorrection = { id: '1', createdAt: 1, startedAt: a.tsUtc, endedAt: b.tsUtc, activity: 'metro', sessionId: a.sessionId, metroRoute: first }

const networks = Object.values(import.meta.glob<MetroNetwork>('../../../tools/metro-import/data/*.json', { eager: true, import: 'default' }))
type MetroLine = MetroNetwork['lines'][number]

function elapsedMs(meters: number) {
  const kmh = meters >= 5000 ? 80 : meters >= 2000 ? 55 : 40
  return Math.max(60_000, Math.round(meters * 3600 / kmh) + 30_000)
}

// Use a different 20 m offset at each platform, including the seam of circular lines.
function sampleLine(line: MetroLine, reverse: boolean) {
  const stops = reverse ? line.stations.toReversed() : [...line.stations]
  if (line.isCircular)
    stops.push(stops[0], stops[1])

  let tsUtc = start
  return stops.map((s, i) => {
    const prev = stops[i - 1]
    if (prev)
      tsUtc += elapsedMs(haversineM(prev.latitude, prev.longitude, s.latitude, s.longitude))
    const angle = i * 2.348
    return {
      ...a,
      clientPointId: String(i),
      tsUtc,
      lat: s.latitude + Math.cos(angle) * 20 / 111320,
      lng: s.longitude + Math.sin(angle) * 20 / (111320 * Math.cos(s.latitude * Math.PI / 180)),
      accuracy: 22,
      stationId: s.id,
    }
  })
}

describe('offline metro matching', () => {
  it('follows actual track bends in both directions and preserves the five hops', () => {
    expect(first).toMatchObject({ lines: ['R'], stops: 5, source: 'osm' })
    expect(first.distanceM).toBeCloseTo(4527, -1)
    expect(first.geometry.length).toBeGreaterThan(80)
    const reverse = matchMetroGap(station('R10', 0), station('R05', 9))[0]
    expect(reverse.geometry).toEqual(first.geometry.toReversed())
    expect(reverse.stations).toEqual(first.stations.toReversed())
  })
  it('resolves the curved Kuala Lumpur GTFS path with an identified source', () => {
    const line = kualaLumpur.lines.find(l => l.lineNumber === '5')!
    const points = [8, 13].map((i, j) => ({ ...a, tsUtc: start + j * 720_000, lat: line.stations[i].latitude, lng: line.stations[i].longitude }))
    const [route] = matchMetroGap(points[0], points[1])
    expect(route).toMatchObject({ source: 'gtfs', lines: ['5'], stops: 5 })
    expect(route.geometry.length).toBeGreaterThan(12)
  })
  it('has a usable path for every eligible adjacent pair in each bundled catalog', () => {
    const failures: string[] = []
    expect(networks.length).toBeGreaterThanOrEqual(25)
    for (const { lines } of networks) {
      for (const line of lines) {
        const { stations } = line
        for (const [i, u] of stations.entries()) {
          const v = stations[i + 1] ?? (line.isCircular ? stations[0] : undefined)
          if (!v)
            continue
          const meters = haversineM(u.latitude, u.longitude, v.latitude, v.longitude)
          if (!(meters > 0))
            failures.push(`Duplicate coordinates: ${u.id}, ${v.id}`)
          // A very short walk is intentionally not a tunnel candidate.
          if (meters < 300)
            continue
          const elapsed = elapsedMs(meters)
          const routes = matchMetroGap(
            { ...a, lat: u.latitude, lng: u.longitude },
            { ...b, lat: v.latitude, lng: v.longitude, tsUtc: start + elapsed },
          )
          if (!routes.some(r => r.stops === 1 && r.key.includes(`/${u.id}/${v.id}/`)))
            failures.push(`Missing path: ${u.id}, ${v.id}`)
        }
      }
    }
    expect(failures).toEqual([])
  }, 30_000)
  it('never inserts stops or switches lines when grouping adjacent hops across all catalogs', () => {
    const failures: string[] = []
    let grouped = 0
    for (const line of networks.flatMap(n => n.lines)) {
      // The Eungam loop runs in only one direction.
      for (const reverse of line.id === 'kr-seoul-line-6-eungam' ? [false] : [false, true]) {
        const points = sampleLine(line, reverse)
        for (let i = 0; i + 2 < points.length; i++) {
          const run = points.slice(i, i + 3)
          if (!isPossibleMetroGap(run[0], run[1]) || !isPossibleMetroGap(run[1], run[2]))
            continue
          const gaps = reviewMetroGaps(run, recordingQuality(run).issues, [], matchMetroGap)
          const trip = gaps.get(run[0].tsUtc)?.journey
          if (!trip)
            continue
          grouped++
          // Branches with the same public number may share a trunk and differ only in internal keys.
          if (trip !== gaps.get(run[1].tsUtc)?.journey || trip.stops !== 2 || trip.legs.length !== 2
            || trip.legs.some(({ route }, j) => route.lines[0] !== (line.lineNumber || line.name)
              || !route.key.includes(`/${run[j].stationId}/${run[j + 1].stationId}/`))) {
            failures.push(`${line.id}: ${run.map(p => p.stationId).join(' → ')}`)
          }
        }
      }
    }
    expect(grouped).toBeGreaterThan(0)
    expect(failures).toEqual([])
  }, 30_000)
  it('keeps alternatives, de-duplicates the shared trunk and supports one transfer', () => {
    const options = matchMetroGap(station('R08', 0), station('R11', 6))
    expect(options.map(c => c.lines)).toEqual([['R'], ['G']])
    expect(matchMetroGap(station('O01', 0), station('O10', 18))).toHaveLength(1)
    const transfer = matchMetroGap(a, station('G17', 18))
    expect(transfer.some(r => r.via && r.lines.length === 2)).toBe(true)
  })
  it.each(['forward', 'backward'])('keeps Tokyo G and Z distinct across a shared hop (%s)', (direction) => {
    // Both serve Shibuya and Omote-sando, but only G calls at Gaienmae on the way to Aoyama-itchome.
    const stops = tokyo.lines.find(l => l.id === 'jp-tokyo-line-z')!.stations.slice(0, 3)
    if (direction === 'backward')
      stops.reverse()
    const raw = stops.map((s, i) => ({
      ...fix(i * 60),
      lat: s.latitude,
      lng: s.longitude,
      speed: null,
      deviceActivity: null,
      activity: 'unknown' as const,
    }))
    const { issues } = recordingQuality(raw)
    const review = reviewMetroGaps(raw, issues, [], matchMetroGap)
    for (const point of raw.slice(0, 2)) {
      const gap = review.get(point.tsUtc)!
      expect(gap.routes.map(r => r.lines)).toEqual(expect.arrayContaining([['G'], ['Z']]))
      expect(gap.supported).toBe(false)
      expect(gap.journey).toBeUndefined()
    }
    expect(summarizeTrackReview(raw, issues, [], matchMetroGap)).toMatchObject({ count: 2, metroTrips: 2, pauses: 0 })
  })
  it('requires plausible times, distinct stations and accurate fixes from the same recording', () => {
    for (const end of [station('R05', 7), station('R10', 1), station('R10', 60), { ...b, lat: 0 }, { ...b, sessionId: 'other' }, { ...b, accuracy: 60 }, { ...b, accuracy: null }, { ...b, localPending: true }])
      expect(matchMetroGap(a, end)).toHaveLength(0)
  })
  it('uses a station path for unshaped networks and keeps both realistic directions on a ring', () => {
    const stations = [[25, 121], [25, 121.01], [25.01, 121.01], [25.01, 121]].map(([latitude, longitude], i) => ({ id: String(i), name: String(i), latitude, longitude }))
    const line = { id: 'loop', name: 'Ring', lineNumber: null, stations, isCircular: true }
    const match = (id: string) => createMetroMatcher([{ id: 'network', lines: [{ ...line, id }] }])({ ...a, lat: 25, lng: 121 }, { ...b, lat: 25.01, lng: 121.01, tsUtc: start + 240_000 })
    expect(match(line.id).map(r => [r.source, r.via])).toEqual([['stations', '1'], ['stations', '3']])
    expect(match('kr-seoul-line-6-eungam')).toHaveLength(1)
  })
  it('never changes measured activity or distance, preserves raw pauses and invalidates stale estimates', () => {
    expect(activeMetroRoutes([a, b], [choice])).toHaveLength(1)
    expect(applyActivityCorrections(processDayTrack([a, b]), [choice], [a, b])).toEqual([])
    expect(annotateTrackPoints([a, b], [], [choice]).map(p => p.activity)).toEqual(['unknown', 'unknown'])
    expect(recordingQuality([a, b], [choice]).gapDurationMs).toBe(480000)
    expect(activeMetroRoutes([a, b], [{ ...choice, id: '2', activity: 'walk', metroRoute: null }, choice])).toHaveLength(0)
    expect(activeMetroRoutes([a, station('R07', 3), b], [choice])).toHaveLength(0)
    expect(activeMetroRoutes([a], [choice])).toHaveLength(0)
    expect(activeMetroRoutes([a, { ...b, sessionId: 'other' }], [choice])).toHaveLength(0)
  })
})
describe('singapore East West Line review', () => {
  const stations = singapore.lines.find(l => l.lineNumber === 'EW')!.stations
  const departure = start + 550
  const arrival = departure + 73_557
  const support = arrival + 6666
  const onward = arrival + 72_183
  const destination = onward + 89_297
  const walkStart = Math.floor(destination / 1000) * 1000
  const corrections: ActivityCorrection[] = [
    { id: 'stop', createdAt: 1, sessionId: a.sessionId, activity: 'still', startedAt: arrival, endedAt: support },
    { id: 'exit', createdAt: 2, sessionId: a.sessionId, activity: 'walk', startedAt: walkStart, endedAt: walkStart + 59_000 },
  ]

  function atStation(name: string, tsUtc: number, accuracy: number): TrackPoint {
    const s = stations.find(s => s.name.startsWith(`${name} (`))!
    return { ...a, clientPointId: String(tsUtc), tsUtc, lat: s.latitude, lng: s.longitude, accuracy }
  }

  function singaporeFixes() {
    const raw = [
      atStation('Raffles Place', departure, 7),
      atStation('City Hall', arrival, 52.4),
      atStation('City Hall', support, 26.174),
    ]
    for (let t = support + 3000; t < onward; t += 3000)
      raw.push(atStation('City Hall', t, 5))
    raw.push(atStation('City Hall', onward, 5), atStation('Bugis', destination, 23.7))
    return raw
  }

  it('uses the nearby platform fix to disambiguate the two lines without moving either gap or counting the wait', () => {
    const raw = singaporeFixes()
    const original = structuredClone(raw)
    const annotated = annotateTrackPoints(raw, [], corrections)
    const before = structuredClone(annotated)
    const quality = recordingQuality(raw)
    expect(quality).toMatchObject({ gapCount: 2, gapDurationMs: 162_854 })
    const review = reviewMetroGaps(annotated, quality.issues, corrections, matchMetroGap)
    const trip = review.get(departure)?.journey
    expect(review.size).toBe(2)
    expect(trip).toMatchObject({
      stations: ['Raffles Place', 'City Hall', 'Bugis'],
      stops: 2,
      distanceM: 1922,
      gapDurationMs: 162_854,
      legs: [
        { issue: { startedAt: departure, endedAt: arrival }, route: { lines: ['EW'] } },
        { issue: { startedAt: onward, endedAt: start + 235_587 }, route: { lines: ['EW'] } },
      ],
    })
    expect(review.get(onward)?.journey).toBe(trip)
    expect(summarizeTrackReview(annotated, quality.issues, corrections, matchMetroGap)).toMatchObject({ metroTrips: 1, metroDurationMs: 162_854 })
    expect(annotated).toEqual(before)
    expect(raw).toEqual(original)
  })

  it.each(['late', 'distant', 'another session', 'pending sync', 'geometry edit'])('rejects an inaccurate arrival when the only nearby fix is unusable (%s)', (reason) => {
    // Leave just one possible supporting fix within 15 s of the arrival.
    const raw = singaporeFixes().filter(p => p.tsUtc <= support || p.tsUtc > arrival + 15_000)
    const edits = [...corrections]
    const points: ReviewPoint[] = annotateTrackPoints(raw, [], edits)
    const candidate = points.find(p => p.tsUtc === support)!
    if (reason === 'late')
      points.splice(points.indexOf(candidate), 1)
    if (reason === 'distant')
      candidate.lat += 31 / 111_320
    if (reason === 'another session')
      candidate.sessionId = 'other'
    if (reason === 'pending sync')
      candidate.localPending = true
    if (reason === 'geometry edit')
      edits.push({ ...edits[0], id: 'excluded', geometryAction: 'exclude-manual', startedAt: support, endedAt: support })
    const review = reviewMetroGaps(points, recordingQuality(points).issues, edits, matchMetroGap)
    expect(review.has(departure)).toBe(false)
    expect(review.get(onward)?.journey).toBeUndefined()
  })

  it('does not skip a conflicting, ambiguous or out-of-range reading to find a better fix', () => {
    const [a, b, c] = singaporeFixes()
    const middle = { ...c, tsUtc: arrival + 3000, accuracy: 46 }
    for (const points of [
      [a, { ...b, accuracy: 61 }, c],
      [a, { ...b, accuracy: null }, c],
      [a, b, { ...middle, deviceActivity: 'walk' as const, deviceActivityConfidence: 95 }, c],
      [a, b, { ...middle, speed: 12 }, c],
      [a, b, { ...middle, sessionId: 'other' }, c],
      [a, b, c, { ...c, clientPointId: 'duplicate' }],
    ]) {
      expect(reviewMetroGaps(points, recordingQuality(points).issues, [], matchMetroGap).size).toBe(0)
    }
    const points = [a, b, middle, c]
    const item = reviewMetroGaps(points, recordingQuality(points).issues, [], matchMetroGap).get(departure)
    expect(item?.arrivalConfirmation?.delayMs).toBe(6666)
    expect(item?.supported).toBe(false)
    expect(item?.routes).toHaveLength(2)
  })

  it('keeps point and geometry edits inside the gap and precise subsecond overlaps authoritative', () => {
    const raw = singaporeFixes()
    const end = raw.at(-1)!
    const from = raw.at(-2)!
    const route = matchMetroGap(from, end)[0]
    const saved = { ...choice, startedAt: onward, endedAt: destination, metroRoute: route }
    const exit = corrections[1]
    for (const edit of [
      { ...exit, endedAt: walkStart },
      { ...exit, startedAt: walkStart + 1 },
      { ...exit, endedAt: exit.endedAt + 1 },
      { ...exit, geometryAction: 'exclude-manual' as const, startedAt: destination, endedAt: destination },
    ]) {
      expect(activeMetroRoutes(raw, [saved, edit])).toHaveLength(0)
    }
    expect(activeMetroRoutes(raw, [saved, exit])).toEqual([saved])
    expect(activeMetroRoutes(raw, [saved, { ...exit, startedAt: destination }])).toEqual([saved])
  })

  it('allows a walking sensor reading at a manually marked exit only, never on the platform', () => {
    const raw = singaporeFixes()
    const walk = { deviceActivity: 'walk' as const, deviceActivityConfidence: 95 }
    Object.assign(raw.at(-1)!, walk)
    const { issues } = recordingQuality(raw)
    const review = (edits: ActivityCorrection[]) => reviewMetroGaps(annotateTrackPoints(raw, [], edits), issues, edits, matchMetroGap)
    expect(review(corrections).get(departure)?.journey?.legs).toHaveLength(2)
    expect(review([corrections[0]]).get(departure)?.journey).toBeUndefined()
    Object.assign(raw[4], walk)
    expect(review(corrections).get(departure)?.journey).toBeUndefined()
  })

  it('keeps a confirmed route in the journal if a later edit removes the supporting fix outside the gap', () => {
    const raw = singaporeFixes()
    const { issues } = recordingQuality(raw)
    const metroRoute = reviewMetroGaps(raw, issues, corrections, matchMetroGap).get(departure)!.routes[0]
    const saved = { ...choice, startedAt: departure, endedAt: arrival, metroRoute }
    const excluded = { ...corrections[0], id: 'exclude', startedAt: support, geometryAction: 'exclude-manual' as const }
    const edits = [...corrections, excluded]
    expect(reviewMetroGaps(raw, issues, [...edits, saved], matchMetroGap).get(departure)?.saved).toEqual(saved)
    expect(reviewMetroGaps(raw, issues, edits, matchMetroGap).has(departure)).toBe(false)
  })

  it('respects a walk that actually extends into the second gap or crosses the platform', () => {
    const raw = singaporeFixes()
    const { issues } = recordingQuality(raw)
    const intoGap = [corrections[0], { ...corrections[1], startedAt: walkStart - 1000 }]
    const review = reviewMetroGaps(annotateTrackPoints(raw, [], intoGap), issues, intoGap, matchMetroGap)
    expect(review.has(onward)).toBe(false)
    const crossing = [...corrections, { ...corrections[1], id: 'crossing', startedAt: support + 3000, endedAt: support + 30_000 }]
    const separate = reviewMetroGaps(annotateTrackPoints(raw, [], crossing), issues, crossing, matchMetroGap)
    expect(separate.get(departure)?.journey).toBeUndefined()
    expect(separate.get(onward)?.journey).toBeUndefined()
  })
})
describe('activity consistency', () => {
  const raw = Array.from({ length: 61 }, (_, i) => ({ ...fix(i, 24 * i), speed: 8, activity: 'vehicle' as const, deviceActivity: 'vehicle' as const }))
  const labels = [0, 40].map(i => ({ ...choice, metroRoute: null, id: String(i), startedAt: raw[i].tsUtc, endedAt: raw[i + 20].tsUtc }))
  const track = processDayTrack(raw)
  const points = annotateTrackPoints(raw, applyActivityCorrections(track, labels, raw), labels)
  it('offers a single interval without leaving automatic edges', () => {
    const [suggestion] = activityBridges(points)
    expect(suggestion).toMatchObject({ activity: 'metro', startedAt: start + 60_000, endedAt: start + 120_000 })
    const after = applyActivityCorrections(track, [...labels, { ...suggestion, id: '2', createdAt: 5 }], raw)
    expect(after.every(s => s.activity === 'metro')).toBe(true)
  })
  it('uses adjacent confirmed routes as evidence without relabelling their GPS anchors', () => {
    const from = station('R08', 6)
    const to = station('R09', 8)
    const end = station('R11', 12)
    const ride = raw.slice(0, 41).map((p, i) => ({
      ...p,
      tsUtc: from.tsUtc + i * 3000,
      lat: from.lat + (to.lat - from.lat) * i / 40,
      lng: from.lng + (to.lng - from.lng) * i / 40,
    }))
    const fixes = [a, ...ride, end]
    const routes = activeMetroRoutes(fixes, [
      { ...choice, endedAt: from.tsUtc, metroRoute: matchMetroGap(a, from)[0] },
      { ...choice, id: '2', startedAt: to.tsUtc, endedAt: end.tsUtc, metroRoute: matchMetroGap(to, end)[0] },
    ])
    expect(activityBridges(fixes)).toHaveLength(0)
    expect(activityBridges(fixes, routes)).toEqual([expect.objectContaining({ startedAt: from.tsUtc, endedAt: to.tsUtc, activity: 'metro' })])
    expect(ride.every(p => p.activity === 'vehicle')).toBe(true)
    expect(activityBridges(fixes, [routes[0], { ...routes[1], metroRoute: matchMetroGap(to, station('R07', 12))[0] }])).toEqual([])
    expect(activityBridges(fixes.map((p, i) => i === 1 ? { ...p, activitySource: 'manual' as const } : p), routes)).toEqual([])
  })
  it('can bridge one automatic fix only between two confirmed metro labels', () => {
    const single = points.map((p, i) => i !== 30 ? { ...p, activity: 'metro' as const, activitySource: 'manual' as const } : p)
    expect(activityBridges(single)).toHaveLength(1)
    expect(activityBridges(single.map(p => ({ ...p, activitySource: 'automatic' as const })))).toHaveLength(0)
  })
  it('does not extend a label through a reversal of direction', () => {
    const reverse = points.map((point, i) => i < 20 ? { ...point, lng: points[40 - i].lng } : point)
    expect(activityBridges(reverse)).toEqual([])
  })
  it('protects manual edits, walking, stops and session boundaries', () => {
    for (const change of [{ activitySource: 'manual' as const }, { deviceActivity: 'walk' as const }, { deviceActivity: 'still' as const }, { sessionId: 'other' }, { localPending: true }, { lat: 24 }])
      expect(activityBridges(points.map((p, i) => i === 30 ? { ...p, ...change } : p))).toEqual([])
  })
})
describe('gPS excursions and AI evidence', () => {
  it.each([1, 2, 3, 5])('removes %i displaced fixes on a walk even with high claimed accuracy', (count) => {
    const raw = Array.from({ length: 100 }, (_, i) => fix(i, 4 * i + (i >= 50 && i < 50 + count ? 200 : 0)))
    expect(filterGpsOutliers(raw)).toHaveLength(raw.length - count)
    expect(processDayTrack(raw).reduce((sum, s) => sum + s.features.distanceM, 0)).toBeCloseTo(393, -1)
    expect(raw).toHaveLength(100)
    expect(recordingQuality(raw).gapCount).toBe(0)
  })
  it.each([200, 400, 1500, 17000, 105000])('preserves both clusters without counting a permanent %i metre shift as walking', (offset) => {
    const raw = Array.from({ length: 100 }, (_, i) => fix(i, 4 * i + (i >= 50 ? offset : 0)))
    expect(prepareTrack(raw)).toHaveLength(100)
    const legs = processDayTrack(raw)
    expect(legs).toHaveLength(2)
    expect(legs.reduce((sum, leg) => sum + leg.features.distanceM, 0)).toBeCloseTo(387, -1)
    expect(isTrackBreak(raw[49], raw[50])).toBe(true)
    expect(recordingQuality(raw)).toMatchObject({ gapCount: 1, gapDurationMs: 3000, issues: [{ positionJump: true }] })
  })
  it.each([200, 400, 1500])('recognizes an isolated %im relocation without any recorded speed or sensor', (offset) => {
    const raw = Array.from({ length: 100 }, (_, i) => ({
      ...fix(i, 4 * i + (i < 50 ? 0 : offset)),
      speed: null,
      activity: 'unknown' as const,
      deviceActivity: null,
    }))
    expect(recordingQuality(raw)).toMatchObject({ gapCount: 1, gapDurationMs: 3000, issues: [{ positionJump: true }] })
    const display = prepareTrack(raw)
    expect(display).toHaveLength(100)
    expect(isTrackBreak(display[49], display[50])).toBe(true)
    expect(processDayTrack(raw).reduce((sum, s) => sum + s.features.distanceM, 0)).toBeCloseTo(387, -1)
    expect(raw[50]).not.toHaveProperty('jumpFromTs')
    expect(display[50].speed).toBeNull()
  })
  it('preserves sustained train travel when speed readings are unavailable', () => {
    const train = Array.from({ length: 100 }, (_, i) => ({ ...fix(i, i * 210), activity: 'vehicle' as const, speed: null, deviceActivity: null }))
    expect(recordingQuality(train).gapCount).toBe(0)
    expect(processDayTrack(train).reduce((sum, s) => sum + s.features.distanceM, 0)).toBeGreaterThan(20_000)
  })
  it('keeps fast, physically consistent travel continuous and does not use distant anchors to delete a fix', () => {
    for (const speed of [36, 70, 245]) {
      const a = { ...fix(0), speed }
      const b = { ...fix(1, speed * 3), speed }
      expect(isTrackBreak(a, b)).toBe(false)
      const fast = Array.from({ length: 100 }, (_, i) => ({
        ...fix(i, i * speed * 3),
        speed,
        deviceActivity: 'vehicle' as const,
        activity: 'vehicle' as const,
      }))
      expect(prepareTrack(fast)).toHaveLength(fast.length)
      expect(processDayTrack(fast).reduce((total, segment) => total + segment.features.distanceM, 0)).toBeGreaterThan(speed * 295)
    }
  })
  it('does not discard a new location after a real gap', () => {
    const group = [fix(1), fix(2), fix(40, 200), fix(41, 203), fix(85), fix(86)]
    expect(filterGpsOutliers(group)).toHaveLength(6)
  })
  it('covers both sides, worst accuracy and the full interval without truncating five minutes', () => {
    const points = Array.from({ length: 161 }, (_, i) => ({ ...fix(i), accuracy: i === 120 ? 59 : 8 }))
    const c = buildTrackIssueAiContext(points, points[30].tsUtc, points[130].tsUtc)!
    expect(c.samples.length).toBeLessThanOrEqual(48)
    expect(c.samples.map(p => p.second)).toEqual(expect.arrayContaining([0, 87, 90, 360, 390, 393, 480]))
  })
})

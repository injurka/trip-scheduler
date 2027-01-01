import type { TrackPoint } from '@limiteddissolve/track-processing'
import { measuredTotals, processDayTrack } from '@limiteddissolve/track-processing'
import { expect, it } from 'vitest'
import { SessionDistance } from '../src/shared/services/tracking/session-distance'

function walking(offset: number, n = 60, speed: number | null = 1.3): TrackPoint[] {
  return Array.from({ length: n }, (_, i) => ({
    lat: 25.05,
    lng: 121.52 + (i * 4 + (i >= 30 ? offset : 0)) / 100750,
    speed,
    sessionId: 'walking',
    tsUtc: 1_800_000_000_000 + 3000 * i,
    activity: 'walk',
    clientPointId: String(i),
    accuracy: 6,
    activityConfidence: 90,
    altitude: null,
    bearing: null,
  }))
}

it.each([0, 200, 300])('live walk agrees with measured history after a %i meter shift', (offset) => {
  for (const speed of [1.3, null]) {
    const points = walking(offset, 60, speed)
    const counter = new SessionDistance()

    for (const point of points) counter.append([point])

    const expected = measuredTotals(processDayTrack(points))

    expect(counter.meters).toBeCloseTo(expected.totalDistanceM, 0)
    expect(counter.meters).toBeLessThan(240)
    expect(counter.meters).toBeGreaterThan(215)
  }
})

it('retains edges across window boundaries and ignores replayed prefixes', () => {
  const points = walking(200, 280)
  const live = new SessionDistance()
  const replay = new SessionDistance()

  for (const point of points) live.append([point])

  replay.append(points.slice(0, 155))
  replay.append(points.slice(110))
  replay.append(points)
  expect(live.meters).toBeCloseTo(replay.meters, 0)
  expect(live.meters).toBeCloseTo(measuredTotals(processDayTrack(points)).totalDistanceM, 0)
  replay.reset()
  expect(replay.meters).toBe(0)
})

it('starts a fresh session with no stale distance or edges to a different recording', () => {
  const [a, b, c, d] = walking(0, 4)
  const counter = new SessionDistance()
  counter.append([a, { ...b, sessionId: 'another', lng: 25 }, c, d])
  const distanceM = counter.meters
  expect(distanceM).toBeGreaterThan(10)
  expect(distanceM).toBeLessThan(13)
  counter.reset(distanceM, d)
  counter.append([b, d, { ...d, tsUtc: d.tsUtc + 1, sessionId: 'another' }])
  expect(counter.meters).toBe(distanceM)
  counter.reset(Number.NaN)
  expect(counter.meters).toBe(0)
  counter.append([{ ...a, sessionId: 'new' }])
  expect(counter.meters).toBe(0)
})

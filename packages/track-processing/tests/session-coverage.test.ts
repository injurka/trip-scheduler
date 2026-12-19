import type { TrackPoint } from '../src/index'
import { expect, it } from 'vitest'
import { processDayTrack, recordingQuality } from '../src/index'

function walk(id: string, offset = 0, accuracy = 5): TrackPoint[] {
  return Array.from({ length: 101 }, (_, i) => ({
    clientPointId: id + i,
    sessionId: id,
    tsUtc: 1800000000000 + offset + i * 3000,
    lat: 55 + i * 0.00004,
    lng: 48,
    accuracy,
    speed: 1.5,
    altitude: null,
    bearing: null,
    activity: 'walk',
    activityConfidence: 95,
    deviceActivity: 'walk',
    deviceActivityConfidence: 95,
  }))
}
function totals(points: TrackPoint[]) {
  const segments = processDayTrack(points)
  return {
    ms: segments.reduce((sum, s) => sum + s.features.durationMs, 0),
    m: segments.reduce((sum, s) => sum + s.features.distanceM, 0),
    sources: [...new Set(segments.map(s => s.points[0].sessionId))],
  }
}
it('selects the more accurate recording regardless of input order', () => {
  const accurate = walk('z')
  const expected = totals(accurate)
  expect(expected.m).toBeGreaterThan(420)
  expect(expected.ms).toBe(300000)
  expect(totals([...walk('a', 0, 15), ...accurate])).toEqual(expected)
  expect(totals([...accurate, ...walk('a', 0, 15)])).toEqual(expected)
})
it.each([1500, 150000])('keeps only the uncovered tail of overlapping recordings shifted by %i ms', (offset) => {
  const base = walk('a')
  const result = totals([...base, ...walk('b', offset)])
  expect(result.ms).toBe(300000 + offset)
  expect(result.m).toBeCloseTo(totals(base).m * (1 + offset / 300000), -1)
})
it('excludes a tunnel from movement and distance, allowing another session to cover the gap', () => {
  const points = walk('a').map((p, i) => i < 50 ? p : { ...p, tsUtc: p.tsUtc + 300000, lat: p.lat + 0.004 })
  expect(recordingQuality(points).gapDurationMs).toBe(303000)
  expect(totals(points).ms).toBe(297000)
  expect(totals(points).m).toBeLessThan(460)
  expect(recordingQuality([...points, ...walk('b', 150000)]).gapDurationMs).toBe(3000)
})
it('respects explicit economy sampling, including one missed fix', () => {
  const points = walk('a').filter((_, i) => i % 10 === 0 && i !== 50).map(p => ({ ...p, samplingIntervalMs: 30000 }))
  expect(recordingQuality(points).gapDurationMs).toBe(0)
  expect(totals(points).ms).toBe(300000)
})

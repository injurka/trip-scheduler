import type { TrackPoint } from '@limiteddissolve/track-processing'
import { processDayTrack, summarizeRecordedDay } from '@limiteddissolve/track-processing'
import { describe, expect, it } from 'bun:test'
import { summarizeTripTrack } from './trip-statistics.compute'

function route(sessionId = 'one', start = Date.parse('2026-11-11T10:00:00Z')): TrackPoint[] {
  return Array.from({ length: 100 }, (_, i) => ({ clientPointId: `${sessionId}-${i}`, sessionId, tsUtc: start + i * 5000, lat: 0, lng: 30 + i * 7 / 111195, speed: 1.4, accuracy: 3, altitude: null, bearing: null, activity: 'walk', activityConfidence: 90 }))
}

describe('trip tracking statistics', () => {
  it('handles empty tracks without invented achievements', () => {
    expect(summarizeTripTrack([], [])).toEqual({ distanceM: { walk: 0, bike: 0, vehicle: 0, rail: 0, metro: 0, ship: 0, plane: 0, cable_car: 0, moto: 0, bus: 0, unknown: 0 }, speedByActivity: {}, movingDurationMs: 0, longestDay: null, trackedDays: 0 })
  })
  it('agrees with daily metrics on short, unknown and manually stationary sections', () => {
    const short = route().slice(0, 3).map((p, i) => ({
      ...p,
      lat: 25.05,
      lng: 121.52 + (i * 25 / 100750),
      activity: 'unknown' as const,
      speed: null,
      accuracy: 7,
      activityConfidence: 0,
    }))
    const day = summarizeRecordedDay('2026-11-11', short, processDayTrack(short), [])
    const stats = summarizeTripTrack(short, [])
    expect(day.totalDurationMs).toBe(10_000)
    expect(day.movingDurationMs).toBe(0)
    expect(stats.movingDurationMs).toBe(day.movingDurationMs)
    expect(stats.distanceM.unknown).toBeCloseTo(day.totalDistanceM)
    const points = route()
    const stationary = summarizeTripTrack(points, [{
      id: 'stop',
      activity: 'still',
      sessionId: 'one',
      createdAt: 1,
      startedAt: points[0].tsUtc,
      endedAt: points.at(-1)!.tsUtc,
    }])
    expect(stationary.movingDurationMs).toBe(0)
    expect(Object.values(stationary.distanceM).reduce((a, b) => a + b, 0)).toBe(0)
  })
  it('reports a restored gap separately and excludes it from speed and movement', () => {
    const [a, b] = [route()[0], route()[96]]
    const correction = {
      id: 'estimate',
      createdAt: 1,
      activity: 'metro' as const,
      sessionId: a.sessionId,
      startedAt: a.tsUtc,
      endedAt: b.tsUtc,
      metroRoute: { key: 'example', lines: ['R'], stations: ['A', 'B'], source: 'stations' as const, stops: 1, minutes: 8, distanceM: 3500, geometry: [] },
    }
    const measured = summarizeTripTrack([a, b], [])
    expect(summarizeTripTrack([a, b], [correction])).toEqual({ ...measured, estimatedMetroDurationMs: 480_000, estimatedMetroDistanceM: 3500 })
    expect(summarizeTripTrack([a, { ...route()[20], accuracy: 2000 }, b], [correction]).estimatedMetroDistanceM).toBe(3500)
    expect(summarizeTripTrack([a, route()[20], b], [correction])).not.toHaveProperty('estimatedMetroDistanceM')
  })
  it('uses the trip calendar for local midnight and rejects out-of-range accuracy just like the player', () => {
    const zone = 'Asia/Taipei'
    const morning = route('morning', Date.parse('2026-11-11T23:56:00Z'))
    const extra = { ...morning[0], tsUtc: Date.parse('2026-11-10T01:00:00Z'), accuracy: 2000 }
    const result = summarizeTripTrack([...morning, extra], [], zone)
    expect(result.trackedDays).toBe(1)
    expect(result.longestDay?.date).toBe('2026-11-12')
    const midnight = route('midnight', Date.parse('2026-11-11T15:56:00Z'))
    expect(summarizeTripTrack(midnight, [], zone).trackedDays).toBe(2)
  })
  it('measures walking and keeps manual changes', () => {
    const points = route()
    const auto = summarizeTripTrack(points, [])
    expect(auto.distanceM.walk).toBeGreaterThan(500)
    expect(auto.longestDay?.date).toBe('2026-11-11')
    expect(auto.speedByActivity.walk?.medianKmh).toBeCloseTo(5.04)
    const corrected = summarizeTripTrack(points, [{ id: 'manual-change', sessionId: 'one', startedAt: points[0].tsUtc, endedAt: points.at(-1)!.tsUtc, activity: 'vehicle', createdAt: 1 }])
    expect(corrected.distanceM.walk).toBe(0)
    expect(corrected.distanceM.vehicle).toBeCloseTo(auto.distanceM.walk)
    expect(corrected.speedByActivity.walk).toBeUndefined()
    expect(corrected.speedByActivity.vehicle).toEqual(auto.speedByActivity.walk)
  })
  it.each([['metro', 'ship'], ['plane', 'cable_car'], ['moto', 'ship'], ['bus', 'metro']] as const)('counts %s and %s distances separately', (early, late) => {
    const metro = route('subway')
    const ship = route('ferry', Date.parse('2026-11-11T10:20:00Z'))
    const corrected = summarizeTripTrack([...metro, ...ship], [
      { id: 'metro', sessionId: 'subway', startedAt: metro[0].tsUtc, endedAt: metro.at(-1)!.tsUtc, activity: early, createdAt: 1 },
      { id: 'ship', sessionId: 'ferry', startedAt: ship[0].tsUtc, endedAt: ship.at(-1)!.tsUtc, activity: late, createdAt: 2 },
    ])
    expect(corrected.distanceM[early]).toBeGreaterThan(500)
    expect(corrected.distanceM[late]).toBeGreaterThan(500)
    expect(corrected.distanceM.walk).toBe(0)
  })
  it('does not bridge separate days or recording sessions', () => {
    const first = route()
    const second = route('two', Date.parse('2026-11-12T10:00:00Z')).map(p => ({ ...p, lng: p.lng + 10 }))
    const result = summarizeTripTrack([...second, ...first], [])
    expect(result.trackedDays).toBe(2)
    expect(result.distanceM.walk).toBeCloseTo(summarizeTripTrack(first, []).distanceM.walk * 2)
    expect(result.distanceM.vehicle).toBe(0)
  })

  it('weights speed percentiles by time instead of the number of fixes', () => {
    const start = Date.parse('2026-11-11T10:00:00Z')
    const runs = [
      { seconds: 30, step: 1, speed: 10 },
      { seconds: 80, step: 10, speed: 20 },
      { seconds: 45, step: 5, speed: 30 },
    ].map(({ seconds, step, speed }, index) => {
      const offset = start + index * 600_000
      return route(String(index), offset).slice(0, seconds / step + 1).map((point, i) => ({
        ...point,
        tsUtc: offset + i * step * 1000,
        lng: 30 + i * step * speed / 111195,
        speed,
      }))
    })
    const corrections = runs.map(run => ({
      id: run[0].sessionId,
      sessionId: run[0].sessionId,
      startedAt: run[0].tsUtc,
      endedAt: run.at(-1)!.tsUtc,
      activity: 'rail' as const,
      createdAt: 1,
    }))
    const speed = summarizeTripTrack(runs.flat(), corrections).speedByActivity.rail
    expect(speed?.p25Kmh).toBeCloseTo(72, 0)
    expect(speed?.medianKmh).toBeCloseTo(72, 0)
    expect(speed?.p75Kmh).toBeCloseTo(108, 0)
  })

  it('uses the recording cadence and omits speed when fixes are too sparse, inaccurate, or few', () => {
    const start = Date.parse('2026-11-11T10:00:00Z')
    const points = route().slice(0, 12).map((point, i) => ({
      ...point,
      tsUtc: start + i * 60_000,
      lng: 30 + i * 90 / 111195,
    }))
    const correction = { id: 'metro', sessionId: 'one', startedAt: start, endedAt: points.at(-1)!.tsUtc, activity: 'metro' as const, createdAt: 1 }
    // A regular interval is inferred for older recordings without cadence metadata.
    expect(summarizeTripTrack(points, [correction]).speedByActivity.metro?.medianKmh).toBeCloseTo(5.4)
    const sparse = points.map(point => ({ ...point, samplingIntervalMs: 5000 }))
    expect(summarizeTripTrack(sparse, [correction]).speedByActivity).toEqual({})
    const background = points.map(point => ({ ...point, samplingIntervalMs: 30_000 }))
    expect(summarizeTripTrack(background, [correction]).speedByActivity.metro?.medianKmh).toBeCloseTo(5.4)
    expect(summarizeTripTrack(background.map(point => ({ ...point, accuracy: 40 })), [correction]).speedByActivity).toEqual({})
    expect(summarizeTripTrack(route().slice(0, 5), [correction]).speedByActivity).toEqual({})
  })

  it('does not infer subway speed from a stop manually relabelled as metro', () => {
    const points = route().map(point => ({ ...point, lng: 30, speed: 0, activity: 'still' as const }))
    const correction = { id: 'metro', sessionId: 'one', startedAt: points[0].tsUtc, endedAt: points.at(-1)!.tsUtc, activity: 'metro' as const, createdAt: 1 }
    expect(summarizeTripTrack(points, [correction]).speedByActivity).toEqual({})
  })
})

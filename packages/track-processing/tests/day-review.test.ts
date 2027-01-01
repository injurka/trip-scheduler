import type { ActivityCorrection, TrackPoint } from '../src'
import { describe, expect, it, vi } from 'vitest'
import { canExcludeReviewFix, processDayTrack, recordingQuality, summarizeRecordedDay, summarizeTrackReview, trackReviewFindings } from '../src'

const day = '2026-11-17'
const start = Date.parse('2026-11-17T05:00:00Z')
const clean = { count: 0, pauses: 0, metroTrips: 0, metroDurationMs: 0 }
function fix(i: number, extra: Partial<TrackPoint> = {}): TrackPoint {
  return {
    clientPointId: String(i),
    tsUtc: start + i * 3000,
    sessionId: 'a',
    lat: 25,
    lng: 121 + 4 * i / 100750,
    accuracy: 6,
    speed: 1.3,
    altitude: null,
    bearing: null,
    activity: 'walk',
    activityConfidence: 90,
    ...extra,
  }
}

describe('automatic review of completed days', () => {
  it('does not flag a clean walk, a restart or a loss of signal while stationary as disputed movement', () => {
    const points = Array.from({ length: 50 }, (_, i) => fix(i))
    points.push(fix(110, { sessionId: 'b' }), fix(111, { tsUtc: start + 600000, sessionId: 'b' }))
    const summary = summarizeRecordedDay(day, points, processDayTrack(points), [])
    expect(summary.review).toEqual(clean)
    expect(summary.gapDurationMs).toBe(270000)
    expect(summary.totalDistanceM).toBeLessThan(200)
    expect(summary.totalDistanceM).toBeGreaterThan(180)
    expect(summary.lastPointTs).toBe(start + 600000)
  })

  it('identifies a short moving unknown run once without mutating the recorded measurements', () => {
    const raw = Array.from({ length: 21 }, (_, i) => fix(i, { activity: 'unknown' }))
    const copy = structuredClone(raw)
    const issue = { startedAt: start, endedAt: start + 60000, sessionId: 'a' }
    expect(summarizeTrackReview(raw, [], [])).toEqual({ ...clean, count: 1 })
    expect(trackReviewFindings(raw, [{ ...issue, kind: 'accuracy', points: 2 }])).toHaveLength(1)
    const saved: ActivityCorrection = { id: 'manual', ...issue, activity: 'walk', createdAt: 1 }
    expect(summarizeTrackReview(raw, [], [saved])).toEqual(clean)
    expect(summarizeTrackReview(raw.map(p => ({ ...p, activitySource: 'manual' as const })), [], [])).toEqual(clean)
    expect(raw).toEqual(copy)
  })

  it('does not concatenate unknown movement across a spatial jump or offer metro for a teleport', () => {
    const raw = Array.from({ length: 12 }, (_, i) => fix(i, { activity: 'unknown', lat: i < 6 ? 25 : 25.1 }))
    const quality = recordingQuality(raw)
    const match = vi.fn(() => [])
    expect(quality.issues).toMatchObject([{ kind: 'pause', positionJump: true }])
    expect(summarizeTrackReview(raw, quality.issues, [], match)).toEqual({ ...clean, pauses: 1 })
    expect(match).not.toHaveBeenCalled()
  })

  it('coalesces neighbouring noisy readings only within the same recording', () => {
    const a = fix(0, { accuracy: 60 })
    const b = fix(3, { accuracy: 53 })
    const c = fix(5, { accuracy: 62, sessionId: 'b' })
    const points = [a, b, c]
    const issues = points.map(p => ({ startedAt: p.tsUtc, endedAt: p.tsUtc, kind: 'accuracy' as const, sessionId: p.sessionId, points: 1 }))
    expect(trackReviewFindings(points, issues)).toMatchObject([
      { category: 'glitch', issue: { sessionId: 'a', startedAt: a.tsUtc, endedAt: b.tsUtc, points: 2 } },
      { category: 'glitch', issue: { sessionId: 'b', points: 1 } },
    ])
    expect(issues[0].points).toBe(1)
  })

  it('restricts individual exclusion to noisy fixes available for review', () => {
    expect([null, 0, 25, 25.1, 65, 65.1, NaN].map(accuracy => canExcludeReviewFix({ accuracy })))
      .toEqual([true, false, false, true, true, false, false])
  })
})

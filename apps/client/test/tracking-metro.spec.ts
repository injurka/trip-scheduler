import type { DayData, DayPoint } from '../src/components/04.features/day-track-player/models/types'
import { recordingQuality, summarizeTrackReview } from '@limiteddissolve/track-processing'
import { matchMetroGap } from '@limiteddissolve/track-processing/src/metro-catalog'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { computed, h, ref } from 'vue'
import taipei from '../../../tools/metro-import/data/taipei.json'
import { useDayTrackPlayback } from '../src/components/04.features/day-track-player/composables/use-day-track-playback'
import { exportTrackGpx, originalTrackView } from '../src/components/04.features/day-track-player/lib/track-export'
import { metroRenderSegments, reviewMetroGaps } from '../src/components/04.features/day-track-player/lib/track-metro'
import { prepareReviewChoices } from '../src/components/04.features/day-track-player/lib/track-review-choices'

const start = Date.parse('2026-11-12T08:00:00Z')
function station(code: string, at: number): DayPoint {
  const s = taipei.lines.flatMap(l => l.stations).find(s => s.name.startsWith(`${code} `))!

  return {
    tsUtc: start + at * 1000,
    lat: s.latitude,
    lng: s.longitude,
    accuracy: 6,
    speed: null,
    clientPointId: String(at),
    sessionId: 'one',
    activity: 'unknown',
  }
}
function reviews(track: DayPoint[]) {
  return reviewMetroGaps(
    track,
    recordingQuality(track).issues,
    [],
    matchMetroGap,
  )
}
describe('station evidence and gaps', () => {
  const a = station('R05', 0)
  const b = station('R08', 360)
  const c = station('R08', 363)
  const d = station('R08', 366)
  const e = station('R11', 726)
  it('finds a consistent line after several readings at the same platform without dropping alternatives', () => {
    const result = reviews([a, b, c, d, e])
    expect(result.size).toBe(2)
    expect(result.get(start)?.supported).toBe(true)
    const next = result.get(d.tsUtc)!
    expect(next.routes.map(r => r.lines[0])).toEqual(['R', 'G'])
    expect(next.continuationKey).toBe(next.routes[0].key)
    expect(reviews([a, b, e]).get(start)?.supported).toBe(true)
  })
  it('does not infer a continuation across a change of session, a walk or a turn back', () => {
    for (const change of [{ deviceActivity: 'walk' as const, deviceActivityConfidence: 90 }, { sessionId: 'other' }, { lat: c.lat + 0.01 }, { localPending: true }]) {
      expect(reviews([a, b, { ...c, ...change }, d, e]).get(start)?.supported).toBe(false)
    }

    expect(reviews([a, b, station('R05', 720)]).get(start)?.supported).toBe(false)
    expect(reviews([a, b, station('R08', 510), station('R11', 870)]).get(start)?.supported).toBe(false)
  })
  it('does not use a different recording as evidence even if it falls in the same time window', () => {
    expect(reviews([a, { ...c, tsUtc: start + 5000, sessionId: 'other' }, b]).size).toBe(0)
  })
  it('keeps a real 8 minute signal loss out of playback speed and GPX, even on a restored route', () => {
    const from = { ...a, speed: 8 }
    const to = station('R10', 480)
    const raw = [from, to]
    const data = ref<DayData>({ points: raw, rawPoints: raw, segments: [] })
    const route = matchMetroGap(from, to)[0]
    const segments = computed(() => metroRenderSegments(data.value))
    let playback!: ReturnType<typeof useDayTrackPlayback>
    const wrapper = mount({
      setup() {
        playback = useDayTrackPlayback({
          dayData: data,
          selectedDay: ref('2026-11-12'),
          dayStart: computed(() => start),
          dayEnd: computed(() => to.tsUtc),
          renderSegments: segments,
        })

        return () => h('div')
      },
    })

    try {
      playback.t.value = start + 240_000
      expect(playback.inGap.value).toBe(true)
      expect(playback.currentActivityLabel.value).toBe('Пауза GPS')
      expect(playback.speedKmhFromPoints.value).toBeNull()
      data.value.publicMetroRoutes = [{ sessionId: a.sessionId, startedAt: start, endedAt: to.tsUtc, metroRoute: route }]
      expect(playback.inGap.value).toBe(false)
      expect(playback.currentPoint.value).toMatchObject({ activity: 'metro', accuracy: null, speed: null })
      expect(playback.speedKmhFromPoints.value).toBeNull()
      expect(segments.value[0].points[0].tsUtc).toBe(start)
      expect(segments.value[0].points.at(-1)?.tsUtc).toBe(to.tsUtc)
      playback.t.value = to.tsUtc
      expect(playback.estimatedSegment.value).toBeUndefined()
      expect(playback.currentPoint.value?.activity).toBe('unknown')
      expect(playback.speedKmhFromPoints.value).toBeNull()
      expect(metroRenderSegments(originalTrackView(data.value))).toEqual([])
      const xml = exportTrackGpx('2026-11-12', raw, data.value.points)
      expect(xml.match(/<trkseg>/g)).toHaveLength(4)
      expect(xml.match(/<trkpt /g)).toHaveLength(4)
      expect(xml).not.toContain('<type>metro</type>')
    }
    finally {
      wrapper.unmount()
    }
  })
})

describe('one journey across intermediate station fixes', () => {
  const raw = ['R05', 'R08', 'R11', 'R14', 'R17'].map((stationCode, i) => station(stationCode, 360 * i))
  const { issues } = recordingQuality(raw)
  const metro = reviews(raw)
  const journey = metro.get(start)?.journey
  const proposals = journey?.legs.map(({ issue, route }) => ({ issue, metroRoute: route })) ?? []
  const saved = proposals.map(({ issue, metroRoute }, i) => ({
    ...issue,
    id: String(i),
    createdAt: start,
    activity: 'metro' as const,
    metroRoute,
  }))

  it('counts 4 gaps and 12 stops as one review while retaining the other line and all time boundaries', () => {
    expect(journey?.legs).toHaveLength(4)
    expect(journey?.stations).toHaveLength(13)
    expect(journey?.stops).toBe(12)
    expect(journey?.distanceM).toBeCloseTo(saved.reduce((sum, s) => sum + s.metroRoute.distanceM, 0))
    expect(metro.get(raw[1].tsUtc)?.routes.map(r => r.lines[0])).toEqual(['R', 'G'])

    for (const p of raw.slice(0, -1))
      expect(metro.get(p.tsUtc)?.journey).toBe(journey)

    expect(summarizeTrackReview(
      raw,
      issues,
      [],
      matchMetroGap,
    )).toMatchObject({
      count: 1,
      metroTrips: 1,
      metroDurationMs: 24 * 60_000,
      pauses: 0,
    })
    const { choices, focus } = prepareReviewChoices(proposals, { raw, points: raw, issues, metro })
    expect(choices).toHaveLength(4)
    expect(focus).toMatchObject({ startedAt: start, endedAt: raw.at(-1)!.tsUtc })
    expect(() => prepareReviewChoices(proposals, { raw, points: raw, issues: issues.slice(1), metro })).toThrow('Пауза изменилась')
  })

  it('retains saved legs, excludes completed journeys from review, and never bundles saved and unsaved legs together', () => {
    expect(summarizeTrackReview(
      raw,
      issues,
      saved,
      matchMetroGap,
    )).toEqual({ count: 0, metroTrips: 0, metroDurationMs: 0, pauses: 0 })
    const full = reviewMetroGaps(
      raw,
      issues,
      saved,
      matchMetroGap,
    )
    expect(full.get(start)?.journey?.legs.map(l => l.correctionId)).toEqual(['0', '1', '2', '3'])
    const partial = reviewMetroGaps(
      raw,
      issues,
      [saved[0]],
      matchMetroGap,
    )
    expect(partial.get(start)?.journey).toBeUndefined()
    expect(partial.get(raw[1].tsUtc)?.journey?.legs).toHaveLength(3)
    expect(summarizeTrackReview(
      raw,
      issues,
      [saved[0]],
      matchMetroGap,
    )).toMatchObject({ count: 1, metroDurationMs: 18 * 60_000 })
  })

  it('does not bridge a manual activity on a platform or include its dwell time as missing GPS', () => {
    const fixes = [raw[0], raw[1], station('R08', 366), raw[2]]
    const gaps = recordingQuality(fixes).issues
    expect(reviews(fixes).get(start)?.journey?.gapDurationMs).toBe(714_000)
    const correction = {
      id: 'walk',
      createdAt: start,
      activity: 'walk' as const,
      sessionId: 'one',
      startedAt: start + 362_000,
      endedAt: start + 364_000,
    }
    expect(reviewMetroGaps(
      fixes,
      gaps,
      [correction],
      matchMetroGap,
    ).get(start)?.journey).toBeUndefined()

    for (const change of [{ sessionId: 'two' }, { accuracy: 250 }, { localPending: true }, { activitySource: 'manual' as const, activity: 'vehicle' as const }]) {
      const altered = [raw[0], { ...raw[1], ...change }, raw[2]]
      expect(reviews(altered).get(start)?.journey).toBeUndefined()
    }

    expect(reviews([raw[0], raw[1], station('R05', 720)]).get(start)?.journey).toBeUndefined()
  })
})

import type { Overview, OverviewInsights } from '@injurka/trip-contract/admin'
import { expect, it } from 'bun:test'
import { audienceWindows, groups, overviewMetrics } from '../src/05.modules/overview/metrics'

const info: OverviewInsights = {
  start: '2026-03-01T00:00:00.000Z',
  end: '2026-03-03T11:30:00.000Z',
  compareStart: '2026-02-26T00:00:00.000Z',
  compareEnd: '2026-02-28T11:30:00.000Z',
  telemetryCutoff: '2026-02-02T00:00:00.000Z',
  registrations: 3,
  trips: 2,
  sessionMs: 120000,
  dau: 4,
  wau: 6,
  mau: 21,
  previous: { dau: 0, wau: 3, mau: 20, sessionMs: 90000, registrations: 1, trips: 0, visitors: 3, views: 18, requests: 20, errors: 0, readyP95: null },
  trend: [],
  heatmap: [],
  problems: [],
}
const report: Overview = {
  kind: 'overview',
  totals: { users: 5, guests: 1, sessions: 9, requests: 42, views: 18, errors: 3, active: 3, returning: 2, readyP95: 380, apiP95: 200, readySamples: 4, apiErrors: 1 },
  trend: [],
  platforms: [],
  usage: [],
  insights: info,
}

it('uses inclusive UTC calendar windows and checks each baseline independently', () => {
  const [day, week, month] = audienceWindows(info)
  expect(day.delta?.change).toBe('+4')
  expect(week.delta?.change).toBe('+100%')
  expect(month).toMatchObject({ current: 21, previous: null, delta: undefined })
  const [, , partial] = audienceWindows({ ...info, telemetryCutoff: '2026-02-02T00:00:00.001Z' })
  expect(partial.current).toBeNull()
  expect(partial.delta).toBeUndefined()
})

it('withholds partial audience windows, including when a later date is used for comparison', () => {
  const [day, week, month] = audienceWindows({
    ...info,
    compareEnd: '2026-04-04T00:00:00.000Z',
    telemetryCutoff: '2026-03-01T19:00:00.000Z',
  })
  expect(day.current).toBe(4)
  expect(week).toMatchObject({ current: null, previous: 3, delta: undefined })
  expect(month).toMatchObject({ current: null, previous: 20, delta: undefined })
  const [midnight] = audienceWindows({ ...info, telemetryCutoff: '2026-03-03T00:00:00.001Z' })
  expect(midnight.current).toBeNull()
})

it('displays the API denominator separately from total errors and handles missing requests', () => {
  const { highlights } = overviewMetrics(report, [], false, false)
  expect(highlights.map(item => item.key)).toEqual(['visitors', 'active', 'errors', 'readyP95'])
  expect(highlights[2].value).toBe('3')
  expect(highlights[2].detail).toContain('1 из 42')
  expect(highlights[2].detail).toContain('2,4%')
  const noApi = { ...report, totals: { ...report.totals, requests: 0, apiErrors: 0 } }
  expect(overviewMetrics(noApi, [], false, true).highlights[2].detail).not.toContain('%')
})

it('keeps complete audience comparisons even if earlier days in the report are outside retention', () => {
  const metrics = overviewMetrics({ ...report, insights: { ...info, compareStart: '2026-01-03T00:00:00Z' } }, [], false, true)
  expect(metrics.partialComparison).toBeTrue()
  expect(metrics.highlights[0].delta).toBeUndefined()
  expect(metrics.audience[1].delta?.change).toBe('+100%')
  expect(metrics.details.find(item => item.key === 'trips')?.delta?.change).toBe('+2')
})

it('honours the same visibility keys for metrics and preferences without losing values', () => {
  const allKeys = groups.flatMap(group => Object.keys(group.items))
  expect(new Set(allKeys).size).toBe(allKeys.length)
  const hidden = overviewMetrics(report, allKeys, false, false)
  expect([hidden.audience, hidden.highlights, hidden.details]).toEqual([[], [], []])
  const restored = overviewMetrics(report, [], false, false)
  expect(restored.audience).toHaveLength(3)
  expect(restored.details).toHaveLength(8)
  const legacy = overviewMetrics({ ...report, insights: undefined }, ['errors'], true, false)
  expect(legacy.highlights.map(item => item.key)).toEqual(['visitors', 'active', 'readyP95'])
  expect(legacy.details.map(item => item.key)).toEqual(['views', 'sessions', 'requests', 'apiP95'])
})

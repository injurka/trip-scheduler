import { activeSince, calendarStart } from '@injurka/trip-contract/admin'
import { expect, it } from 'bun:test'
import { reportPeriod } from './period'

it('keeps the rolling five minutes across UTC midnight and clips the report to today', () => {
  const end = new Date('2024-03-01T00:02:00Z')
  const today = reportPeriod({ kind: 'overview', days: 1 }, end)
  expect(today.start.toISOString()).toBe('2024-03-01T00:00:00.000Z')
  expect(activeSince(today.end).toISOString()).toBe('2024-02-29T23:57:00.000Z')
  expect(activeSince(new Date('2024-03-01T00:05:00Z'))).toEqual(today.start)
  const historic = reportPeriod({ kind: 'overview', days: 7, range: { from: '2024-02-29', to: '2024-02-29' } }, end)
  expect(historic.end.toISOString()).toBe('2024-02-29T23:59:59.999Z')
  expect(activeSince(historic.end).toISOString()).toBe('2024-02-29T23:54:59.999Z')
})

it('counts calendar days inclusively and checks MAU against the rolling 90-day cutoff', () => {
  const now = new Date('2024-03-01T00:02:00Z')
  expect(calendarStart(now, 7).toISOString()).toBe('2024-02-24T00:00:00.000Z')
  expect(calendarStart(now, 30).toISOString()).toBe('2024-02-01T00:00:00.000Z')
  expect(calendarStart(now, 90).toISOString()).toBe('2023-12-03T00:00:00.000Z')

  // The day selected for comparison is available, but the first two minutes
  // of its 30-day window fall outside the retained history.
  const cutoff = now.getTime() - 90 * 86_400_000
  const compare = { from: '2023-12-31', to: '2023-12-31' }
  const period = reportPeriod({ kind: 'overview', days: 1, compare }, now)
  expect(period.compare.start.getTime()).toBeGreaterThan(cutoff)
  expect(calendarStart(period.compare.end, 30).getTime()).toBe(cutoff - 120_000)
  expect(calendarStart(new Date('2024-01-01'), 30).getTime()).toBeGreaterThan(cutoff)
})

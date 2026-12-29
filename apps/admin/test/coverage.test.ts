import type { ReportQuery } from '@injurka/trip-contract/admin'
import { expect, it } from 'bun:test'
import { coverage, quiet } from '../src/03.domain/reports/coverage'

const freshness = {
  generatedAt: '2026-10-10T12:00:00Z',
  enabled: true,
  telemetryCutoff: '2026-07-12T12:00:00Z',
  lastReceivedAt: '2026-10-10T11:00:00Z',
}
const query: ReportQuery = { kind: 'events', days: 7, errors: false }

it('distinguishes partial UTC dates, unavailable history, late arrivals and a disjoint window', () => {
  const range = { from: '2026-07-01', to: '2026-07-11' }
  expect(coverage(query, freshness)).toBeUndefined()
  expect(coverage({ ...query, range }, freshness)).toBe('unavailable')
  expect(coverage({ ...query, range: { ...range, to: '2026-07-12' } }, freshness)).toBe('partial')
  expect(coverage({ ...query, range }, { ...freshness, earlierEvents: true })).toBe('partial')
  expect(coverage({ kind: 'incidents', days: 7, range }, { ...freshness, earlierEvents: true })).toBe('unavailable')
  expect(coverage({ ...query, window: { from: '2026-10-01T10:00:00Z', to: '2026-10-01T10:05:00Z' } }, freshness)).toBe('outside')
})

it('uses the server clock for one hour of silence while collection is enabled', () => {
  expect(quiet(freshness)).toBeTrue()
  expect(quiet({ ...freshness, lastReceivedAt: '2026-10-10T11:00:01Z' })).toBeFalse()
  expect(quiet({ ...freshness, enabled: false })).toBeFalse()
  expect(quiet({ ...freshness, lastReceivedAt: null })).toBeFalse()
})

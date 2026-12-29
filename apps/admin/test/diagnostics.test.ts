import type { ReleasesReport } from '@injurka/trip-contract/admin'
import { expect, it } from 'bun:test'
import { shallowRef } from 'vue'
import { compareReleases, failedSessionLabel, useReleaseComparison } from '../src/04.features/diagnostics/use-release-comparison'

const release: ReleasesReport['releases'][number] = {
  release: '2.0.1',
  sessions: 100,
  failedSessions: 5,
  visitors: 25,
  errors: 7,
  requests: 40,
  apiErrors: 3,
  apiP95: 430,
  networkErrors: 1,
  readyP95: 1050,
  readySamples: 4,
  lcp: null,
  cls: 0.05,
  fcp: 75,
  inp: 63,
  lastSeen: '2026-01-01T00:00:00Z',
}

it('compares rates in percentage points, respects units and never invents missing samples', () => {
  const metrics = compareReleases(release, { ...release, sessions: 50, requests: 0, cls: 0.025, fcp: 100, lcp: 450 })
  expect(metrics[0]).toMatchObject({ change: '−5 п. п.', relative: '−50%', tone: 'improved', currentDetail: '5 из 100' })
  expect(metrics[1]).toMatchObject({ change: '—', relative: '—', pair: null, empty: false, tone: 'missing' })
  expect(metrics[4].change).toBe('−25 мс')
  expect(metrics[5]).toMatchObject({ current: '—', change: '—' })
  expect(metrics[7]).toMatchObject({ current: '0,05', change: '+0,025', relative: '+100%', tone: 'danger' })
})

it('uses unrounded readings for bars and relative differences and flags the maximum startup percentile', () => {
  const current = { ...release, readyP95: 1287, readySamples: 19 }
  const base = { ...release, readyP95: 147, readySamples: 20 }
  const startup = compareReleases(current, base)[2]
  expect(startup).toMatchObject({
    current: '1,287 с',
    previous: '147 мс',
    pair: { current: 1287, previous: 147, max: 1287 },
    change: '+1,14 с',
    relative: '+775,5%',
    smallSample: true,
  })
  expect(compareReleases(base, current)[2]).toMatchObject({ change: '−1,14 с', relative: '−88,6%' })
  expect(compareReleases(base, base)[2]).toMatchObject({ smallSample: false, relative: '0%', tone: 'equal' })
})

it('distinguishes no samples from zero and leaves a zero baseline without a relative difference', () => {
  const zero = { ...release, failedSessions: 0, apiErrors: 0, inp: 0, cls: 0 }
  const metrics = compareReleases({ ...release, apiErrors: 0 }, zero)
  expect(metrics[0]).toMatchObject({ previous: '0%', relative: '—', change: '+5 п. п.', tone: 'danger' })
  expect(metrics[1]).toMatchObject({ empty: false, pair: { max: 0 }, relative: '—', tone: 'equal' })
  expect(metrics[5]).toMatchObject({ empty: true, tone: 'missing' })
  expect(metrics[6]).toMatchObject({ previous: '0 мс', change: '+63 мс', relative: '—' })
  expect(compareReleases(zero, release)[7]).toMatchObject({ relative: '−100%', tone: 'improved' })
  expect(failedSessionLabel({ ...release, sessions: 0 })).toBe('—')
  expect(failedSessionLabel({ ...release, failedSessions: 1, sessions: 100000 })).toBe('0,001%')
})

it('swaps an explicitly chosen pair and keeps it when a newer release arrives', () => {
  const report = shallowRef<ReleasesReport>({ kind: 'releases', releases: [release, { ...release, release: '2.0.2' }, { ...release, release: '2.0.3' }] })
  const pair = useReleaseComparison(() => report.value)
  pair.compareWith('2.0.1')
  report.value = { ...report.value, releases: [{ ...release, release: '2.0.4' }, ...report.value.releases] }
  expect(pair.current.value.release).toBe('2.0.3')
  pair.select('2.0.1')
  expect(pair.base.value.release).toBe('2.0.3')
  pair.select('2.0.2')
  expect(pair.base.value.release).toBe('2.0.3')
  expect(pair.baseOptions.value.map(row => row.value)).toEqual(['2.0.4', '2.0.3', '2.0.1'])
  report.value = { kind: 'releases', releases: [] }
  expect(pair.metrics.value).toEqual([])
})

it('keeps the release pair distinct when a version changes or leaves the period', () => {
  const report = shallowRef<ReleasesReport>({ kind: 'releases', releases: [release, { ...release, release: '2.0.9' }, { ...release, release: '2.0.10' }] })
  const pair = useReleaseComparison(() => report.value)
  expect(pair.current.value.release).toBe('2.0.10')
  expect(pair.base.value.release).toBe('2.0.9')
  pair.baseline.value = '2.0.9'
  pair.selected.value = '2.0.9'
  expect(pair.base.value.release).toBe('2.0.10')
  report.value = { kind: 'releases', releases: [release] }
  expect(pair.current.value.release).toBe('2.0.1')
  expect(pair.base.value).toBeUndefined()
})

it('separates the measured change from a metric tolerance and flags both small percentile samples', () => {
  const base = { ...release, apiSamples: 300, fcpSamples: 2 }
  const current = { ...release, apiP95: 434, apiSamples: 3, fcpSamples: 35, fcp: 78 }
  const metrics = compareReleases(current, base, 1, { fcp: 5 })
  expect(metrics[3]).toMatchObject({ change: '+4 мс', smallSample: true, withinTolerance: true, previousDetail: 'Замеров · 300', currentDetail: 'Замеров · 3' })
  expect(metrics[4]).toMatchObject({ tone: 'equal', withinTolerance: true, smallSample: true, tolerance: 5 })
  expect(compareReleases(current, base, 1)[4]).toMatchObject({ tone: 'danger', withinTolerance: false })
})

import type { ReleasesReport } from '@injurka/trip-contract/admin'
import { expect, it } from 'bun:test'
import { shallowRef } from 'vue'
import { compareReleases, useReleaseComparison } from '../src/04.features/diagnostics/use-release-comparison'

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
  expect(metrics[0]).toMatchObject({ change: '−5 п. п.', tone: 'improved' })
  expect(metrics[1].change).toBe('—')
  expect(metrics[4].change).toBe('−25 мс')
  expect(metrics[5]).toMatchObject({ current: '—', change: '—' })
  expect(metrics[7]).toMatchObject({ current: '0,05', change: '+0,025', tone: 'danger' })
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

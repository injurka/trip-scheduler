import type { ReleasesReport } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import { num } from '~/01.shared/lib/format'
import { useViewOption } from '~/03.domain/preferences/view-options'

type Release = ReleasesReport['releases'][number]
interface Indicator {
  id: string
  title: string
  percentile?: 'p75' | 'p95'
  unit: 'time' | 'percent' | 'score'
  value: (row: Release) => number | null
  detail?: (row: Release) => string
  samples?: (row: Release) => number | undefined
}

const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 })
const percent = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
const tiny = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 2 })
const rate = (errors: number, total: number) => total ? errors / total * 100 : null
const versions = new Intl.Collator('en', { numeric: true })
export const failedSessionRate = (row: Release) => rate(row.failedSessions, row.sessions)

const indicators: Indicator[] = [
  {
    id: 'sessions',
    title: 'Сессии с ошибками',
    unit: 'percent',
    value: failedSessionRate,
    samples: row => row.sessions,
    detail: row => `${num(row.failedSessions)} из ${num(row.sessions)}`,
  },
  {
    id: 'api',
    title: 'Ошибки API',
    unit: 'percent',
    value: row => rate(row.apiErrors, row.requests),
    samples: row => row.requests,
    detail: row => `${num(row.apiErrors)} из ${num(row.requests)}`,
  },
  {
    id: 'ready',
    title: 'Запуск приложения',
    percentile: 'p95',
    unit: 'time',
    value: row => row.readyP95,
    detail: row => `Замеров · ${num(row.readySamples)}`,
    samples: row => row.readySamples,
  },
  { id: 'latency', title: 'Ответ API', percentile: 'p95', unit: 'time', value: row => row.apiP95, samples: row => row.apiSamples },
  { id: 'fcp', title: 'Первый контент · FCP', percentile: 'p75', unit: 'time', value: row => row.fcp, samples: row => row.fcpSamples },
  { id: 'lcp', title: 'Основной контент · LCP', percentile: 'p75', unit: 'time', value: row => row.lcp, samples: row => row.lcpSamples },
  { id: 'inp', title: 'Отклик · INP', percentile: 'p75', unit: 'time', value: row => row.inp, samples: row => row.inpSamples },
  { id: 'cls', title: 'Смещение макета · CLS', percentile: 'p75', unit: 'score', value: row => row.cls, samples: row => row.clsSamples },
]

export function newest(a: Release, b: Release) {
  const [majorA, suffixA] = a.release.split('-')
  const [majorB, suffixB] = b.release.split('-')
  return versions.compare(majorB, majorA) || Number(!!suffixA) - Number(!!suffixB) || versions.compare(suffixB ?? '', suffixA ?? '')
}

function format(value: number, unit: Indicator['unit'], difference = false) {
  if (unit === 'time')
    return value < 1000 ? `${num(value)} мс` : `${decimal.format(value / 1000)} с`
  if (unit === 'score')
    return value > 0 && value < 0.0001 ? tiny.format(value) : decimal.format(value)
  const amount = value < 0.1 ? tiny.format(value) : percent.format(value)
  return difference ? `${amount} п. п.` : `${amount}%`
}

export function failedSessionLabel(row: Release) {
  const value = failedSessionRate(row)
  return value === null ? '—' : format(value, 'percent')
}

function reading(metric: Indicator, row?: Release) {
  const value = row ? metric.value(row) : null
  const samples = row && value !== null ? metric.samples?.(row) : undefined
  return {
    value,
    label: value === null ? '—' : format(value, metric.unit),
    detail: row && value !== null ? metric.detail?.(row) ?? (samples === undefined ? undefined : `Замеров · ${num(samples)}`) : undefined,
    small: samples !== undefined && samples > 0 && samples < 20,
  }
}

function compare(metric: Indicator, release: Release, base: Release | undefined, tolerance: number) {
  const current = reading(metric, release)
  const previous = reading(metric, base)
  const pair = current.value === null || previous.value === null
    ? null
    : { current: current.value, previous: previous.value, max: Math.max(current.value, previous.value) }
  const delta = pair ? pair.current - pair.previous : null
  const sign = delta && delta > 0 ? '+' : '−'
  const relative = delta !== null && pair?.previous ? Math.abs(delta) / pair.previous * 100 : null

  return {
    id: metric.id,
    title: metric.title,
    tolerance,
    percentile: metric.percentile,
    current: current.label,
    previous: previous.label,
    currentDetail: current.detail,
    previousDetail: previous.detail,
    pair,
    empty: current.value === null && previous.value === null,
    smallSample: current.small || previous.small,
    withinTolerance: !!delta && relative !== null && relative <= tolerance,
    change: delta === null ? '—' : delta === 0 ? 'Без изменений' : sign + format(Math.abs(delta), metric.unit, true),
    relative: relative === null ? '—' : relative === 0 ? '0%' : `${sign}${relative < 0.1 ? tiny.format(relative) : num(relative)}%`,
    tone: delta === null ? 'missing' : delta === 0 || (relative !== null && relative <= tolerance) ? 'equal' : delta > 0 ? 'danger' : 'improved',
  } as const
}

export type ReleaseMetric = ReturnType<typeof compare>

export function compareReleases(current: Release, base?: Release, tolerance = 0, limits: Record<string, number> = {}) {
  return indicators.map(metric => compare(metric, current, base, limits[metric.id] ?? tolerance))
}

export function useReleaseComparison(report: () => ReleasesReport) {
  const overrides = useViewOption<string>('limits', '')
  const limits = computed(() => Object.fromEntries(overrides.value.split(',').flatMap((entry) => {
    const [key, value] = entry.split('=')
    return indicators.some(metric => metric.id === key) && ['0', '1', '3', '5', '10'].includes(value) ? [[key, Number(value)]] : []
  })))
  function override(key: string, value: string) {
    const next = { ...limits.value }
    if (value)
      next[key] = Number(value)
    else
      delete next[key]
    overrides.value = Object.entries(next).map(([id, amount]) => `${id}=${amount}`).join(',')
  }
  const tolerance = useViewOption<string>('tolerance', '0', ['0', '1', '3', '5', '10'])
  const selected = useViewOption<string>('release', '')
  const baseline = useViewOption<string>('baseline', '')
  const releases = computed(() => [...report().releases].sort(newest))
  const current = computed(() => releases.value.find(row => row.release === selected.value) ?? releases.value[0])
  const alternatives = computed(() => releases.value.filter(row => row !== current.value))
  const base = computed(() => alternatives.value.find(row => row.release === baseline.value) ?? alternatives.value[0])
  const toOption = (row: Release) => ({ value: row.release, label: row.release })

  function select(release: string) {
    // Pin the visible pair, including versions resolved from defaults after a period change.
    baseline.value = (release === base.value?.release ? current.value : base.value)?.release ?? ''
    selected.value = release
  }

  function compareWith(release: string) {
    selected.value = current.value.release
    baseline.value = release
  }

  return {
    tolerance,
    limits,
    override,
    selected,
    baseline,
    select,
    compareWith,
    current,
    base,
    options: computed(() => releases.value.map(toOption)),
    baseOptions: computed(() => alternatives.value.map(toOption)),
    metrics: computed(() => current.value ? compareReleases(current.value, base.value, Number(tolerance.value), limits.value) : []),
  }
}

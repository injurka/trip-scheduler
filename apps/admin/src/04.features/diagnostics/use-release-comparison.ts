import type { ReleasesReport } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import { num } from '~/01.shared/lib/format'
import { useViewOption } from '~/03.domain/preferences/view-options'

type Release = ReleasesReport['releases'][number]
interface Indicator {
  title: string
  percentile?: 'p75' | 'p95'
  unit: 'time' | 'percent' | 'score'
  value: (row: Release) => number | null
  detail?: (row: Release) => string
  samples?: (row: Release) => number
}

const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 })
const percent = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
const tiny = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 2 })
const rate = (errors: number, total: number) => total ? errors / total * 100 : null
const versions = new Intl.Collator('en', { numeric: true })
export const failedSessionRate = (row: Release) => rate(row.failedSessions, row.sessions)

const indicators: Indicator[] = [
  {
    title: 'Сессии с ошибками',
    unit: 'percent',
    value: failedSessionRate,
    detail: row => `${num(row.failedSessions)} из ${num(row.sessions)}`,
  },
  {
    title: 'Ошибки API',
    unit: 'percent',
    value: row => rate(row.apiErrors, row.requests),
    detail: row => `${num(row.apiErrors)} из ${num(row.requests)}`,
  },
  {
    title: 'Запуск приложения',
    percentile: 'p95',
    unit: 'time',
    value: row => row.readyP95,
    detail: row => `Замеров · ${num(row.readySamples)}`,
    samples: row => row.readySamples,
  },
  { title: 'Ответ API', percentile: 'p95', unit: 'time', value: row => row.apiP95 },
  { title: 'Первый контент · FCP', percentile: 'p75', unit: 'time', value: row => row.fcp },
  { title: 'Основной контент · LCP', percentile: 'p75', unit: 'time', value: row => row.lcp },
  { title: 'Отклик · INP', percentile: 'p75', unit: 'time', value: row => row.inp },
  { title: 'Смещение макета · CLS', percentile: 'p75', unit: 'score', value: row => row.cls },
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
    detail: row && value !== null ? metric.detail?.(row) : undefined,
    // percentile_disc(0.95) picks the maximum for 1–19 startup samples.
    maximum: samples !== undefined && samples > 0 && samples < 20,
  }
}

function compare(metric: Indicator, release: Release, base?: Release) {
  const current = reading(metric, release)
  const previous = reading(metric, base)
  const pair = current.value === null || previous.value === null
    ? null
    : { current: current.value, previous: previous.value, max: Math.max(current.value, previous.value) }
  const delta = pair ? pair.current - pair.previous : null
  const sign = delta && delta > 0 ? '+' : '−'
  const relative = delta !== null && pair?.previous ? Math.abs(delta) / pair.previous * 100 : null

  return {
    title: metric.title,
    percentile: metric.percentile,
    current: current.label,
    previous: previous.label,
    currentDetail: current.detail,
    previousDetail: previous.detail,
    pair,
    empty: current.value === null && previous.value === null,
    smallSample: current.maximum || previous.maximum,
    change: delta === null ? '—' : delta === 0 ? 'Без изменений' : sign + format(Math.abs(delta), metric.unit, true),
    relative: relative === null ? '—' : relative === 0 ? '0%' : `${sign}${relative < 0.1 ? tiny.format(relative) : num(relative)}%`,
    tone: delta === null ? 'missing' : delta === 0 ? 'equal' : delta > 0 ? 'danger' : 'improved',
  } as const
}

export type ReleaseMetric = ReturnType<typeof compare>

export function compareReleases(current: Release, base?: Release) {
  return indicators.map(metric => compare(metric, current, base))
}

export function useReleaseComparison(report: () => ReleasesReport) {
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
    selected,
    baseline,
    select,
    compareWith,
    current,
    base,
    options: computed(() => releases.value.map(toOption)),
    baseOptions: computed(() => alternatives.value.map(toOption)),
    metrics: computed(() => current.value ? compareReleases(current.value, base.value) : []),
  }
}

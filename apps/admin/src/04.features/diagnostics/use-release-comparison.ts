import type { ReleasesReport } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import { ms } from '~/01.shared/lib/format'
import { useViewOption } from '~/03.domain/preferences/view-options'

type Release = ReleasesReport['releases'][number]

const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 })
const rate = (errors: number, total: number) => total ? 100 * errors / total : null
const percentage = (value: number) => `${decimal.format(value)}%`
const versions = new Intl.Collator('en', { numeric: true })

function newest(a: Release, b: Release) {
  const [majorA, suffixA] = a.release.split('-')
  const [majorB, suffixB] = b.release.split('-')
  return versions.compare(majorB, majorA) || Number(!!suffixA) - Number(!!suffixB) || versions.compare(suffixB ?? '', suffixA ?? '')
}

function metric(
  title: string,
  current: number | null,
  previous: number | null,
  format: (value: number) => string = ms,
) {
  const delta = current === null || previous === null ? null : current - previous
  const gap = delta === null ? null : Math.abs(delta)
  const difference = gap === null ? '—' : format === percentage ? `${decimal.format(gap)} п. п.` : format(gap)

  return {
    title,
    current: current === null ? '—' : format(current),
    previous: previous === null ? '—' : format(previous),
    change: delta === null ? '—' : delta === 0 ? 'Без изменений' : `${delta > 0 ? '+' : '−'}${difference}`,
    tone: delta === null || !delta ? '' : delta > 0 ? 'danger' : 'improved',
  }
}

export function compareReleases(current: Release, base?: Release) {
  return [
    metric('Сессии с ошибками', rate(current.failedSessions, current.sessions), base ? rate(base.failedSessions, base.sessions) : null, percentage),
    metric('Ошибки API', rate(current.apiErrors, current.requests), base ? rate(base.apiErrors, base.requests) : null, percentage),
    metric('Запуск · p95', current.readyP95, base?.readyP95 ?? null),
    metric('Ответ API · p95', current.apiP95, base?.apiP95 ?? null),
    metric('Первый контент · FCP', current.fcp, base?.fcp ?? null),
    metric('Основной контент · LCP', current.lcp, base?.lcp ?? null),
    metric('Отклик · INP', current.inp, base?.inp ?? null),
    metric('Смещение макета · CLS', current.cls, base?.cls ?? null, decimal.format),
  ]
}

export function useReleaseComparison(report: () => ReleasesReport) {
  const selected = useViewOption<string>('release', '')
  const baseline = useViewOption<string>('baseline', '')
  const releases = computed(() => [...report().releases].sort(newest))
  const current = computed(() => releases.value.find(row => row.release === selected.value) ?? releases.value[0])
  const alternatives = computed(() => releases.value.filter(row => row !== current.value))
  const base = computed(() => alternatives.value.find(row => row.release === baseline.value) ?? alternatives.value[0])
  const toOption = (row: Release) => ({ value: row.release, label: row.release })

  return {
    selected,
    baseline,
    current,
    base,
    options: computed(() => releases.value.map(toOption)),
    baseOptions: computed(() => alternatives.value.map(toOption)),
    metrics: computed(() => current.value ? compareReleases(current.value, base.value) : []),
  }
}

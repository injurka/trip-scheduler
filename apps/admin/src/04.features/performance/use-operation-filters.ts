import type { PerformanceReport } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import { useViewOption } from '~/03.domain/preferences/view-options'
import { label } from '~/03.domain/telemetry'

export const operationTabs = [
  { value: 'client', label: 'Загрузка клиента' },
  { value: 'api', label: 'API и файлы' },
  { value: 'errors', label: 'Ошибки' },
] as const
const clientSorts = [
  { value: 'hits', label: 'По числу замеров' },
  { value: 'p95', label: 'По времени p95' },
] as const
const apiSorts = [
  ...clientSorts,
  { value: 'errors', label: 'По ошибкам' },
  { value: 'bytes', label: 'По объёму' },
] as const

type Tab = typeof operationTabs[number]['value']
type Sort = typeof apiSorts[number]['value']

export function useOperationFilters(report: () => PerformanceReport) {
  const selected = useViewOption<Tab>('tab', 'client', operationTabs.map(item => item.value))
  const sort = useViewOption<Sort>('sort', 'hits', apiSorts.map(item => item.value))
  const sortOptions = computed(() => selected.value === 'api' ? apiSorts : clientSorts)
  const search = useViewOption<string>('search', '')
  function match(...fields: (string | null)[]) {
    return fields.join(' ').toLowerCase().includes(search.value.toLowerCase().trim())
  }
  const rows = computed(() => report().operations.filter(row => (row.source === 'client') === (selected.value === 'client') && match(row.operation, row.screen, label(row.operation), label(row.screen))).sort((a, b) => (b[sort.value] ?? -1) - (a[sort.value] ?? -1)))
  const failures = computed(() => report().failures.filter(row => match(row.operation, label(row.operation), row.code, String(row.status ?? ''))))

  function select(key: Tab) {
    selected.value = key
    search.value = ''
    sort.value = 'hits'
  }

  return { selected, search, sort, sortOptions, rows, failures, select }
}

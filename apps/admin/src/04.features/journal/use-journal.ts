import type { Period } from '@injurka/trip-contract/admin'
import type { EventFilter, EventQuery } from '~/03.domain/telemetry'
import { computed, ref, watch } from 'vue'
import { useCursorPages } from '~/03.domain/reports/use-cursor-pages'

export function useJournal(days: () => Period) {
  const filters = ref<EventFilter>({})
  const { cursor, fromLink, page, reset, next, previous, snapshot, resume } = useCursorPages()
  const query = computed<EventQuery>(() => ({
    kind: 'events',
    days: days(),
    errors: false,
    ...filters.value,
    before: cursor.value,
  }))

  function firstPage() {
    reset()
  }

  function select(filter: EventFilter, before?: number) {
    filters.value = filter
    reset(before)
  }

  function resetPeriod() {
    if (filters.value.window)
      filters.value = { ...filters.value, window: undefined }
    firstPage()
  }

  watch(days, resetPeriod, { flush: 'sync' })
  return { query, page, fromLink, select, next, previous, firstPage, resetPeriod, snapshot, resume }
}

import type { Period } from '@injurka/trip-contract/admin'
import type { EventFilter, EventQuery } from '~/03.domain/telemetry'
import { computed, ref, watch } from 'vue'

export function useJournal(days: () => Period) {
  const filters = ref<EventFilter>({})
  const cursors = ref<number[]>([])
  const page = computed(() => cursors.value.length + 1)
  const query = computed<EventQuery>(() => ({
    kind: 'events',
    days: days(),
    errors: false,
    ...filters.value,
    before: cursors.value.at(-1),
  }))

  function firstPage() {
    cursors.value = []
  }

  function select(filter: EventFilter) {
    filters.value = filter
    firstPage()
  }

  function next(before: number) {
    cursors.value.push(before)
  }

  function previous() {
    cursors.value.pop()
  }

  watch(days, firstPage, { flush: 'sync' })
  return { query, page, select, next, previous, firstPage }
}

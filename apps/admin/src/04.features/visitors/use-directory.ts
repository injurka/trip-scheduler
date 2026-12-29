import type { Period } from '@injurka/trip-contract/admin'
import type { VisitorFilter, VisitorQuery } from '~/03.domain/telemetry'
import { computed, ref, watch } from 'vue'

function defaults(): VisitorFilter {
  return { audience: 'all', search: '', page: 1, sort: 'recent' }
}

export function useDirectory(days: () => Period) {
  const filters = ref(defaults())
  const query = computed<VisitorQuery>(() => ({ kind: 'visitors', days: days(), ...filters.value }))

  function change(patch: Partial<VisitorFilter>) {
    filters.value = { ...filters.value, ...patch }
  }

  function showActive() {
    filters.value = { ...defaults(), activeOnly: true }
  }

  watch(days, () => {
    filters.value.page = 1
  }, { flush: 'sync' })
  return { query, change, showActive }
}

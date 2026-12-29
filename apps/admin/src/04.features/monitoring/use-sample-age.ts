import { computed, onScopeDispose, ref, watch } from 'vue'

export function useSampleAge(sampledAt: () => string | null, generatedAt: () => string | undefined) {
  // Keep the age accurate when automatic refresh is off and the browser clock differs from the API.
  const now = ref(Date.now())
  let offset = 0
  watch(generatedAt, (value) => {
    const local = Date.now()
    offset = value ? Date.parse(value) - local : 0
    now.value = local + offset
  }, { immediate: true })
  const timer = window.setInterval(() => {
    now.value = Date.now() + offset
  }, 15_000)
  onScopeDispose(() => window.clearInterval(timer))
  const minutes = computed(() => {
    const sample = sampledAt()
    return sample ? Math.max(0, Math.floor((now.value - Date.parse(sample)) / 60_000)) : null
  })
  const stale = computed(() => minutes.value !== null && minutes.value >= 3)
  return { minutes, stale }
}

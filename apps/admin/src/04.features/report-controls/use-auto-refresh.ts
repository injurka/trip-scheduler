import { onScopeDispose, ref, watch } from 'vue'

export function useAutoRefresh(refresh: () => void, seconds: () => number) {
  const live = ref(false)
  let timer: number
  watch(seconds, (delay) => {
    clearInterval(timer)
    timer = window.setInterval(() => {
      if (live.value && !document.hidden)
        refresh()
    }, delay * 1000)
  }, { immediate: true })
  onScopeDispose(() => clearInterval(timer))
  return live
}

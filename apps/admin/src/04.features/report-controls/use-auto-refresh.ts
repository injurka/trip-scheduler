import { watch } from 'vue'

/** One timer for the signed-in workspace. Refresh once when returning to an overdue tab. */
export function useAutoRefresh(refresh: () => void, enabled: () => boolean, seconds: () => number) {
  watch([enabled, seconds], ([live, interval], _, cleanup) => {
    if (!live)
      return

    const delay = interval * 1000
    let next = Date.now() + delay
    let timer: number
    function schedule() {
      window.clearTimeout(timer)
      if (document.hidden)
        return
      const now = Date.now()
      if (now >= next) {
        next = now + delay
        refresh()
      }
      timer = window.setTimeout(schedule, next - now)
    }

    document.addEventListener('visibilitychange', schedule)
    schedule()
    cleanup(() => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    })
  }, { immediate: true })
}

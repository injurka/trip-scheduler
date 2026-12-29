import type { ReportQuery } from '@injurka/trip-contract/admin'
import type { ViewOptions } from '~/03.domain/preferences/view-options'
import type { CursorSnapshot, useCursorPages } from '~/03.domain/reports/use-cursor-pages'
import { onMounted, onUnmounted, watchEffect } from 'vue'
import { onTraversal, resolvePage } from './router'
import { parseLink, reportLink } from './use-report-selection'

type Pages = Pick<ReturnType<typeof useCursorPages>, 'resume' | 'snapshot'>
interface Snapshot {
  selection: string
  cursor?: CursorSnapshot
  y: number
}

// History entries only carry random identifiers. The selections disappear on logout.
export function useReportHistory(
  read: () => { query: ReportQuery, view: ViewOptions },
  restore: (query: ReportQuery, state: ViewOptions) => void,
  journal: Pages,
  timeline: Pages,
) {
  const saved = new Map<string, Snapshot>()
  const mode = history.scrollRestoration
  history.scrollRestoration = 'manual'
  let target: ResizeObserver | undefined
  let timer: number
  let restoring: string | undefined
  function stop() {
    target?.disconnect()
    clearTimeout(timer)
    restoring = undefined
  }
  function key() {
    if (!history.state?.entry)
      history.replaceState({ entry: crypto.randomUUID() }, '')
    return history.state.entry as string
  }
  function scroll() {
    const item = saved.get(history.state?.entry)
    if (item && !restoring)
      item.y = window.scrollY
  }
  function visit() {
    stop()
    const id = key()
    const previous = saved.get(id)
    const selection = previous && parseLink(previous.selection)
    if (!selection || !previous || resolvePage(location.hash) !== selection.query.kind)
      return
    const { query, view } = selection
    restore(query, view)
    if (previous.cursor)
      (query.kind === 'events' ? journal : timeline).resume(previous.cursor)
    if (previous.y <= 0)
      return
    restoring = id
    // Dynamic imports and async reports can both change the height after navigation.
    target = new ResizeObserver(() => {
      if (history.state?.entry !== id || restoring !== id)
        return stop()
      window.scrollTo(0, previous.y)
      if (Math.abs(window.scrollY - previous.y) < 2)
        stop()
    })
    target.observe(document.body)
    timer = window.setTimeout(stop, 5000)
  }
  watchEffect(() => {
    const { query, view } = read()
    const id = key()
    const cursor = query.kind === 'events' ? journal.snapshot() : query.kind === 'sessions' && query.sessionId ? timeline.snapshot() : undefined
    saved.set(id, { selection: reportLink(query, view), cursor, y: saved.get(id)?.y ?? 0 })
    if (saved.size > 80)
      saved.delete(saved.keys().next().value!)
  }, { flush: 'post' })
  onTraversal(visit)
  onMounted(() => {
    window.addEventListener('scroll', scroll)
    window.addEventListener('wheel', stop)
    window.addEventListener('touchstart', stop)
  })
  onUnmounted(() => {
    stop()
    history.scrollRestoration = mode
    window.removeEventListener('scroll', scroll)
    window.removeEventListener('wheel', stop)
    window.removeEventListener('touchstart', stop)
  })
}

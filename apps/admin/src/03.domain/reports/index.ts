import type { ReportQuery, ReportResponse } from '@injurka/trip-contract/admin'
import type { Ref } from 'vue'
import { ref, shallowRef, watch } from 'vue'
import { postAdmin } from '../../00.infrastructure'

export interface ReportAccess {
  session: Readonly<Ref<{ accessToken: string } | undefined>>
  expire: () => void
}

export function useReport(query: () => ReportQuery, auth: ReportAccess, post = postAdmin) {
  const data = shallowRef<ReportResponse>()
  const error = ref('')
  const loading = ref(false)
  const updated = ref('')
  const tick = ref(0)

  function refresh() {
    if (!loading.value)
      tick.value++
  }

  function invalidate() {
    tick.value++
  }

  watch([query, auth.session, tick], async ([request, session], [previous, previousSession], cleanup) => {
    error.value = ''
    if (session !== previousSession || JSON.stringify(request) !== JSON.stringify(previous)) {
      data.value = undefined
      updated.value = ''
    }
    if (!session) {
      loading.value = false
      return
    }

    const controller = new AbortController()
    const current = () => !controller.signal.aborted && auth.session.value === session
    cleanup(() => controller.abort())
    loading.value = true
    try {
      const result = await post('report', request, { accessToken: session.accessToken, signal: controller.signal })
      if (!current())
        return
      if (result.status === 401 || result.status === 403) {
        auth.expire()
        return
      }
      if (!result.ok)
        throw new Error('Invalid admin API response')
      const report: ReportResponse = await result.json()
      if (report.kind !== request.kind)
        throw new Error('Invalid admin API response')
      if (current()) {
        data.value = report
        updated.value = (report.freshness?.generatedAt ?? new Date().toISOString()).slice(11, 19)
      }
    }
    catch {
      if (current())
        error.value = 'Не удалось загрузить отчёт.'
    }
    finally {
      if (current())
        loading.value = false
    }
  }, { immediate: true })
  return { data, loading, updated, error, refresh, invalidate }
}

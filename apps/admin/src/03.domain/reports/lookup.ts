import type { AdminMatch } from '@injurka/trip-contract/admin'
import type { InjectionKey } from 'vue'
import type { ReportAccess } from './index'
import { inject, provide, ref, shallowRef, watch } from 'vue'
import { postAdmin } from '~/00.infrastructure'

const access: InjectionKey<ReportAccess> = Symbol('lookup')
export function provideLookup(auth: ReportAccess) {
  provide(access, auth)
}

export function useLookup(term: () => string) {
  const auth = inject(access)
  const results = shallowRef<AdminMatch[]>([])
  const pending = ref(false)
  const failed = ref(false)
  watch(term, (text, _, cleanup) => {
    results.value = []
    pending.value = failed.value = false
    const session = auth?.session.value
    if (!session || text.length < 2)
      return
    const controller = new AbortController()
    const active = () => !controller.signal.aborted && auth?.session.value === session
    pending.value = true
    const timeout = setTimeout(async () => {
      try {
        const response = await postAdmin('lookup', { text }, { accessToken: session.accessToken, signal: controller.signal })
        if (!active())
          return
        if (response.status === 401 || response.status === 403)
          return auth?.expire()
        const data = response.ok && await response.json()
        if (!Array.isArray(data))
          throw new Error('Invalid search response')
        if (active())
          results.value = data
      }
      catch {
        if (active())
          failed.value = true
      }
      finally {
        if (active())
          pending.value = false
      }
    }, 250)
    cleanup(() => {
      clearTimeout(timeout)
      controller.abort()
    })
  })
  return { results, pending, failed }
}

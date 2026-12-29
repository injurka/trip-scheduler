import type { ReportQuery } from '@injurka/trip-contract/admin'
import type { InjectionKey } from 'vue'
import type { Auth } from '~/03.domain/auth'
import type { ViewOptions } from '~/03.domain/preferences/view-options'
import type { Page } from '~/06.layouts/navigation'
import { inject, onScopeDispose, provide, watch } from 'vue'
import { parseLink, reportLink } from './use-report-selection'

type Selection = NonNullable<ReturnType<typeof parseLink>>
const key: InjectionKey<ReturnType<typeof createReportResume>> = Symbol('report-resume')

// Keep only the validated selection in memory, never the session, result or an account identifier in the URL.
export function createReportResume(auth: Auth, replace: (target: Page) => void, hash = () => location.hash) {
  let read: (() => Selection | undefined) | undefined
  let pending: { adminId: string, selection: Selection } | undefined

  watch(auth.session, (session, previous) => {
    if (!session) {
      const selection = auth.expired.value && read?.()
      pending = previous && selection ? { adminId: previous.admin.id, selection } : undefined
      replace('overview')
    }
    else if (pending) {
      // An explicit new destination chosen during sign-in takes precedence.
      if (session.admin.id !== pending.adminId || hash() !== '#overview')
        pending = undefined
      else
        replace(pending.selection.query.kind)
    }
  }, { flush: 'sync' })

  return (query: () => ReportQuery, view: () => ViewOptions) => {
    const snapshot = () => parseLink(reportLink(query(), view()))
    read = snapshot
    onScopeDispose(() => {
      if (read === snapshot)
        read = undefined
    })
    const request = pending
    pending = undefined
    return request?.adminId === auth.session.value?.admin.id ? request?.selection : undefined
  }
}

export function provideReportResume(auth: Auth, replace: (target: Page) => void) {
  provide(key, createReportResume(auth, replace))
}

export function useReportResume(query: () => ReportQuery, view: () => ViewOptions) {
  return inject(key)!(query, view)
}

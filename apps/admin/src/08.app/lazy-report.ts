import type { Component } from 'vue'
import type { Page } from '~/06.layouts/navigation'
import { defineAsyncComponent, h } from 'vue'
import ReportSkeleton from '~/05.modules/report-loading/report-skeleton.vue'
import ReportUnavailable from '~/05.modules/report-loading/report-unavailable.vue'

export function lazyReport<T extends Component>(kind: Page, loader: () => Promise<{ default: T }>) {
  return defineAsyncComponent<T>({
    loader,
    delay: 0,
    loadingComponent: () => h(ReportSkeleton, { kind }),
    errorComponent: ReportUnavailable,
    timeout: 30000,
    onError(_error, retry, fail, attempts) {
      if (attempts === 1)
        window.setTimeout(retry, 400)
      else
        fail()
    },
  })
}

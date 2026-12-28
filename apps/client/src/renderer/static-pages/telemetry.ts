import type { App } from 'vue'
import { readAuthValue, TOKEN_KEY, USER_KEY } from '~/shared/services/api/auth-keys'
import { apiHeaders, telemetryEnabled } from '~/shared/services/telemetry/identity'
import { observePage } from '~/shared/services/telemetry/page'
import { createReporter } from '~/shared/services/telemetry/reporter'

// The pre-rendered pages hydrate without Pinia, auth refresh or the SPA router.
function staticHeaders() {
  const token = readAuthValue(TOKEN_KEY)

  try {
    const user = JSON.parse(readAuthValue(USER_KEY) ?? 'null')

    return apiHeaders(token, user?.id)
  }
  catch {
    return apiHeaders(token)
  }
}

export function mountStaticPage(app: App, screen: 'about' | 'onboarding') {
  if (!telemetryEnabled) {
    app.mount('#static-page')

    return
  }

  const report = createReporter(staticHeaders)
  const page = observePage(app, report, () => screen)
  app.mount('#static-page')
  report.record({ name: 'page.view', screen })
  page.mounted()
}

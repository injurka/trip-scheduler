import type { ClientEvent } from '@injurka/trip-contract/telemetry'
import type { App } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'
import type { Screen } from './reporter'
import { AppRouteNames } from '~/shared/constants/routes'
import { contentCollector } from './content'
import { bindDiagnostics } from './diagnostics'
import { telemetryEnabled } from './identity'
import { observePage } from './page'
import { createReporter } from './reporter'

type Section = Extract<ClientEvent, { name: 'trip.section' }>['screen']
const screens: Screen[] = [...Object.values(AppRouteNames), 'post-edit']
const sections: Section[] = ['map', 'bookings', 'finances', 'checklist', 'documents', 'gallery', 'notes']

function screenName(route: RouteLocationNormalized): Screen {
  return screens.find(name => name === route.name) ?? 'other'
}

function sectionName(route: RouteLocationNormalized): Section | undefined {
  if (route.name !== AppRouteNames.TripInfo)
    return

  const { section, day } = route.query

  if (!section || section === 'overview')
    return typeof day === 'string' && day ? 'day' : 'overview'

  return section === 'memories' ? 'gallery' : sections.find(name => name === section)
}

/** Route counters never use raw parameters. Only a loaded view can report its canonical model ID. */
export function installTelemetry(app: App, router: Router, getHeaders: () => Record<string, string>) {
  if (!telemetryEnabled)
    return () => {}

  const report = createReporter(getHeaders)
  const current = () => screenName(router.currentRoute.value)
  app.provide(contentCollector, { current, getHeaders, report })
  const page = observePage(app, report, current)
  app.onUnmount(bindDiagnostics((details, owner) => report.diagnostic(current(), details, owner)))
  const starts = new WeakMap<RouteLocationNormalized, number>()

  router.beforeEach((to) => {
    starts.set(to, performance.now())
  })
  router.afterEach((to, from, failure) => {
    if (failure)
      return

    const screen = screenName(to)
    const changed = !from.name || from.path !== to.path
    const section = sectionName(to)
    const start = starts.get(to)

    if (changed) {
      page.finishPaint()
      report.record({ name: 'page.view', screen })

      if (from.name && start !== undefined)
        report.timing('route.change', screen, performance.now() - start)
    }

    if (section && (changed || section !== sectionName(from)))
      report.record({ name: 'trip.section', screen: section })
  })
  router.onError((error, to) => {
    report.error(screenName(to), 'router', error)
    report.flush()
  })

  return () => {
    void router.isReady().then(page.mounted, () => {})
  }
}

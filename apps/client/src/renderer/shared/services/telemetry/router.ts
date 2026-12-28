import type { ClientEvent } from '@injurka/trip-contract/telemetry'
import type { App } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'
import type { Screen } from './reporter'
import { AppRouteNames } from '~/shared/constants/routes'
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

  return sections.find(name => name === section)
}

/** The URL, query values, slugs and entity IDs never enter the reporter. */
export function installTelemetry(app: App, router: Router, getHeaders: () => Record<string, string>) {
  if (!telemetryEnabled)
    return () => {}

  const report = createReporter(getHeaders)
  const page = observePage(app, report, () => screenName(router.currentRoute.value))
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
  router.onError((_, to) => {
    report.error(screenName(to), 'router')
    report.flush()
  })

  return () => {
    void router.isReady().then(page.mounted, () => {})
  }
}

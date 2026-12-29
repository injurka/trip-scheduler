import type { App } from 'vue'
import type { Reporter, Screen } from './reporter'
import { watch } from 'vue'
import { onCLS, onFCP, onINP } from 'web-vitals'
import { observeNetworkFailures, useConnectivity } from '~/shared/lib/connectivity'

type Measure = ReturnType<Reporter['pageTiming']>

function observePaint(measure: Measure) {
  let latest: PerformanceEntry | undefined
  let observer: PerformanceObserver | undefined

  function finish() {
    if (!observer)
      return

    latest = observer.takeRecords().at(-1) ?? latest
    observer.disconnect()
    observer = undefined
    window.removeEventListener('pointerdown', finish, true)
    window.removeEventListener('keydown', finish, true)

    if (latest)
      measure('page.lcp', latest.startTime)
  }

  if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint')) {
    observer = new PerformanceObserver((entries) => {
      latest = entries.getEntries().at(-1) ?? latest
    })
    observer.observe({ type: 'largest-contentful-paint', buffered: true })
    window.addEventListener('pointerdown', finish, true)
    window.addEventListener('keydown', finish, true)
  }

  return finish
}

function measureLoad(record: Measure) {
  const entry = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined

  if (!entry)
    return

  if (entry.responseStart > 0)
    record('page.ttfb', entry.responseStart)

  function measure() {
    if (entry && entry.loadEventEnd > 0) {
      let bytes: number | undefined

      try {
        bytes = entry.decodedBodySize
      }
      catch { /* The browser may restrict access to the document size. */ }

      record('page.load', entry.loadEventEnd, bytes)
    }
  }

  // loadEventEnd becomes available only once all load handlers have returned.
  if (document.readyState === 'complete')
    setTimeout(measure, 0)
  else
    window.addEventListener('load', () => setTimeout(measure, 0), { once: true })
}

export function observePage(app: App, report: Reporter, current: () => Screen) {
  let finishPaint: (() => void) | undefined
  let ready = false

  const previous = app.config.errorHandler
  app.config.errorHandler = (error, instance, info) => {
    report.error(current(), 'vue', error)

    if (previous)
      previous(error, instance, info)
    else
      console.error(error)
  }

  window.addEventListener('error', (event) => {
    report.error(current(), event.target === window ? 'runtime' : 'resource', event.error)
  }, true)
  window.addEventListener('unhandledrejection', (event) => {
    report.error(current(), ready ? 'promise' : 'startup', event.reason)
  })

  const { isOnline, forcedOffline } = useConnectivity()
  let reason: 'network' | 'manual' = 'network'
  app.onUnmount(observeNetworkFailures(() => report.observeRequest(current())))
  app.onUnmount(watch(isOnline, (online, previous) => {
    if (!online) {
      reason = forcedOffline.value ? 'manual' : 'network'
      report.diagnostic(current(), { name: 'offline.start', code: reason })
    }
    else {
      if (previous === false)
        report.diagnostic(current(), { name: 'offline.end', code: reason })

      void report.resume()
    }
  }, { flush: 'sync', immediate: true }))

  function hide() {
    finishPaint?.()
    report.flush()
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden')
      hide()
  })
  window.addEventListener('pagehide', hide)

  return {
    finishPaint: () => finishPaint?.(),
    mounted() {
      ready = true
      const measure = report.pageTiming(current())
      measure('app.ready', performance.now())
      measureLoad(measure)

      if (document.visibilityState !== 'hidden') {
        finishPaint = observePaint(measure)
        onFCP(({ value }) => measure('page.fcp', value))
        onCLS(({ value }) => {
          measure('page.cls', value)
          report.flush()
        })
        onINP(({ value }) => {
          measure('page.inp', value)
          report.flush()
        })
      }
    },
  }
}

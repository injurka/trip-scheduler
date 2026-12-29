import type { Period, ReportQuery } from '@injurka/trip-contract/admin'
import { afterEach, beforeEach, expect, it } from 'bun:test'
import { effectScope, ref } from 'vue'
import { resolvePage } from '../src/08.app/router'
import { useReportSelection } from '../src/08.app/use-report-selection'

let scope: ReturnType<typeof effectScope>
beforeEach(() => {
  scope = effectScope()
})
afterEach(() => {
  scope.stop()
})

function setup() {
  const page = ref<ReportQuery['kind']>('overview')
  const days = ref<Period>(7)
  const selection = scope.run(() => useReportSelection(
    () => page.value,
    () => days.value,
    (next) => {
      page.value = next
    },
  ))!
  return { ...selection, days, page }
}

it('restores a supported route and falls back to the overview for unknown hashes', () => {
  expect(resolvePage('#performance')).toBe('performance')
  expect(resolvePage('')).toBe('overview')
  expect(resolvePage('#login')).toBe('overview')
  expect(resolvePage('#constructor')).toBe('overview')
})

it('preserves directory state on return and resets pagination on a new period', () => {
  const { directory, query, days, openJournal, selectPage, openActiveVisitors } = setup()
  selectPage('visitors')
  directory.change({ search: 'alex', page: 2, sort: 'views' })
  const before = directory.query.value
  openJournal({ operation: 'page.view' })
  selectPage('visitors')
  expect(query.value).toEqual(before)
  days.value = 30
  expect(query.value).toEqual({ ...before, days: 30, page: 1 })
  openActiveVisitors()
  expect(query.value).toEqual({ kind: 'visitors', days: 30, audience: 'all', search: '', sort: 'recent', page: 1, activeOnly: true })
})

it('keeps cursors scoped to a single journal filter and selected period', () => {
  const { journal, query, page, days, openJournal, selectPage } = setup()
  const actor = { kind: 'guest', id: crypto.randomUUID() } as const
  openJournal({ actor })
  journal.next(53)
  journal.next(28)
  expect(query.value).toMatchObject({ kind: 'events', actor, before: 28 })
  journal.previous()
  expect(journal.page.value).toBe(2)
  expect(query.value).toMatchObject({ before: 53 })
  days.value = 1
  expect(journal.page.value).toBe(1)
  expect(query.value).toEqual({ kind: 'events', days: 1, actor, errors: false, before: undefined })
  journal.next(53)
  openJournal({ errors: true })
  expect(query.value).toEqual({ kind: 'events', days: 1, errors: true, before: undefined })
  page.value = 'system'
  expect(query.value).toEqual({ kind: 'system', days: 1 })
  // Browser history restores the last filters, while the menu opens a clean journal.
  page.value = 'events'
  expect(query.value).toMatchObject({ errors: true })
  selectPage('events')
  expect(query.value).toEqual({ kind: 'events', days: 1, errors: false, before: undefined })
})

it('returns from a later timeline batch to the original event, including after history restoration', () => {
  const { openSessions, timeline, query, restore } = setup()
  const actor = { kind: 'user' as const, id: 'c0dd5242-ca32-400b-9953-db7e68484ac1' }
  const sessionId = 'c0dd5242-ca32-400b-9953-db7e68484ac2'
  function paginate() {
    openSessions({ actor, sessionId, after: timeline.cursor.value, focus: timeline.focus.value })
  }
  openSessions({ actor, sessionId, focus: 130 })
  expect(timeline.fromLink.value).toBeTrue()
  timeline.next(222)
  paginate()
  expect(query.value).toMatchObject({ after: 222, focus: undefined })
  const snapshot = timeline.snapshot()
  restore(query.value)
  timeline.resume(snapshot)
  timeline.previous()
  paginate()
  expect(query.value).toMatchObject({ focus: 130, after: undefined })
  openSessions({ actor, sessionId, errors: true })
  expect(timeline.focus.value).toBeUndefined()
  expect(timeline.fromLink.value).toBeFalse()
})

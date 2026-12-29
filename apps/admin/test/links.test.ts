import type { Period, ReportQuery } from '@injurka/trip-contract/admin'
import type { ViewOptions } from '../src/03.domain/preferences/view-options'
import { afterEach, beforeEach, expect, it } from 'bun:test'
import { effectScope, ref } from 'vue'
import { createAuth } from '../src/03.domain/auth'
import { useCursorPages } from '../src/03.domain/reports/use-cursor-pages'
import { createReportResume } from '../src/08.app/use-report-resume'
import { useReportSelection } from '../src/08.app/use-report-selection'

let scope: ReturnType<typeof effectScope>
beforeEach(() => {
  scope = effectScope()
})
afterEach(() => {
  scope.stop()
})

const range = { from: '2026-03-01', to: '2026-03-09' }
const performance = { kind: 'performance', days: 30, range } as const
const view = { tab: 'api', search: 'trip.', sort: 'bytes' }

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

async function signIn() {
  const hash = ref('#performance')
  let admin = 'one'
  const auth = scope.run(() => createAuth(async () => admin
    ? Response.json({ admin: { id: admin, name: null }, accessToken: 'test' })
    : new Response(null, { status: 401 })))!
  const connect = scope.run(() => createReportResume(auth, (page) => {
    hash.value = `#${page}`
  }, () => hash.value))!
  const login = async (id: string) => {
    admin = id
    await auth.login('test@example.invalid', 'test')
  }
  await login('one')
  function mount(query: ReportQuery = performance, options: ViewOptions = view) {
    return scope.run(() => connect(() => query, () => options))
  }
  return { auth, login, mount, hash }
}

it('restores a validated snapshot exactly once after expiry and reauthentication', async () => {
  const { auth, login, mount, hash } = await signIn()
  const draft = { ...view, trend: 'unrelated' }
  mount(performance, draft)
  auth.expire()
  draft.search = 'changed'
  expect(hash.value).toBe('#overview')
  await login('')
  expect(auth.session.value).toBeUndefined()
  await login('one')
  expect(hash.value).toBe('#performance')
  expect(mount()).toEqual({ query: performance, view })
  expect(mount()).toBeUndefined()
})

it('does not restore visitor identifiers across accounts or after explicit logout', async () => {
  const { auth, login, mount, hash } = await signIn()
  const request = { kind: 'sessions', days: 90, page: 1, actor: { kind: 'user', id: crypto.randomUUID() }, sessionId: crypto.randomUUID(), after: 12 } as const
  mount(request)
  auth.expire()
  await login('two')
  expect(hash.value).toBe('#overview')
  expect(mount(request)).toBeUndefined()
  auth.logout()
  await login('two')
  expect(mount()).toBeUndefined()
  auth.logout()
  await login('one')
  expect(mount()).toBeUndefined()
})

it('honours a new link opened while signing in', async () => {
  const { auth, login, mount, hash } = await signIn()
  mount()
  auth.expire()
  hash.value = '#events'
  await login('one')
  expect(hash.value).toBe('#events')
  expect(mount()).toBeUndefined()
})

it('returns from a later batch to the linked cursor, then to the first journal batch without losing filters', () => {
  const { query, restore, journal, days } = setup()
  const request = { kind: 'events', days: 7, errors: true, source: 'client', release: '2.60.52', before: 31, range } as const
  restore(request)
  expect(query.value).toEqual(request)
  expect(journal.fromLink.value).toBeTrue()
  journal.next(20)
  journal.next(9)
  journal.previous()
  expect(query.value).toEqual({ ...request, before: 20 })
  journal.previous()
  expect(query.value).toEqual(request)
  journal.firstPage()
  expect(query.value).toEqual({ ...request, before: undefined })
  expect(journal.fromLink.value).toBeFalse()
  expect(journal.page.value).toBe(1)
  restore(request)
  days.value = 30
  expect(journal.fromLink.value).toBeFalse()
  expect(journal.query.value.before).toBeUndefined()
})

it('resets the timeline history on another permalink', () => {
  const cursor = useCursorPages()
  cursor.reset(123)
  cursor.next(223)
  cursor.previous()
  expect(cursor.cursor.value).toBe(123)
  cursor.next(223)
  cursor.reset(11)
  cursor.previous()
  expect(cursor.cursor.value).toBe(11)
  expect(cursor.page.value).toBe(1)
  cursor.reset()
  expect(cursor.cursor.value).toBeUndefined()
  expect(cursor.fromLink.value).toBeFalse()
})

it('opens an unfiltered directory and excludes the custom period from settings alone', () => {
  const { directory, query, openActiveVisitors, openDirectory, range: activeRange, selectPage, days } = setup()
  days.value = 30
  activeRange.value = range
  openActiveVisitors()
  directory.change({ search: 'previous', audience: 'guest', sort: 'views', page: 3 })
  openDirectory('new')
  expect(query.value).toEqual({ kind: 'visitors', days: 30, range, activeOnly: false, audience: 'all', search: 'new', sort: 'recent', page: 1 })
  openDirectory()
  expect(query.value).toMatchObject({ search: '', activeOnly: false })
  selectPage('settings')
  expect(query.value).toEqual({ kind: 'settings', days: 7 })
  selectPage('alerts')
  expect(query.value).toEqual({ kind: 'alerts', days: 30, range })
})

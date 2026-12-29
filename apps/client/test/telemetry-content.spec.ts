import type { App } from 'vue'
import { telemetryBatchSchema } from '@injurka/trip-contract/telemetry'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, watch } from 'vue'
import { createMemoryHistory, createRouter, RouterView, useRoute } from 'vue-router'
import { useProfileView } from '../src/components/05.modules/account/profile/composables/use-profile-view'
import { usePostDetails } from '../src/components/05.modules/post/composables/use-post-details'
import { useTripInfoView } from '../src/components/05.modules/trip-info/composables/use-trip-info-view'
import { setForcedOffline } from '../src/shared/lib/connectivity'
import { apiHeaders } from '../src/shared/services/telemetry/identity'
import { createReporter } from '../src/shared/services/telemetry/reporter'
import { installTelemetry } from '../src/shared/services/telemetry/router'

const mocks = vi.hoisted(() => ({ module: vi.fn(), post: vi.fn(), profile: vi.fn() }))
vi.mock('~/components/04.features/trip-info/composables/use-trip-info-module', () => ({ useModuleStore: mocks.module }))
vi.mock('~/components/05.modules/post/store/post.store', () => ({
  usePostStore: () => ({ getPostById: (id: string) => ({ id }), fetchPostById: mocks.post }),
}))
vi.mock('~/plugins/request', () => ({
  useRequestStatus: () => false,
  useRequest: async ({ fn, onSuccess }: { fn: (db: unknown) => Promise<unknown>, onSuccess: (user: unknown) => void }) => {
    const user = await fn({ user: { getById: mocks.profile } })

    if (user)
      onSuccess(user)
  },
}))

const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 202 }))
const tripId = crypto.randomUUID()
const dayA = crypto.randomUUID()
const dayB = crypto.randomUUID()
const galleryId = crypto.randomUUID()
const notesId = crypto.randomUUID()
let app: App | undefined
let account: string | undefined
let retry: () => void

function tripModel() {
  const sections = reactive({
    sections: [] as { id: string, type: string, tripId: string }[],
    setSections(items: typeof sections.sections) {
      this.sections = items
    },
    reset: vi.fn(),
  })
  const plan = reactive({
    trip: null as { id: string } | null,
    isLoading: false,
    fetchError: false,
    currentTripId: '',
    days: [dayA, dayB].map(id => ({ id, tripId })),
    currentDayId: '',
    get getSelectedDay() {
      return this.days.find((day: { id: string }) => day.id === this.currentDayId)
    },
    setCurrentDay(id: string) {
      this.currentDayId = id
    },
    fetchTripDetails(key: string, day: string, loaded: (items: typeof sections.sections) => void) {
      this.fetchError = key === 'unavailable'
      this.trip = this.fetchError ? null : { id: tripId }
      this.currentTripId = this.trip?.id ?? key
      loaded(this.trip ? [{ id: galleryId, type: 'memories', tripId }, { id: notesId, type: 'notes', tripId }] : [])
      this.currentDayId = day || ''
    },
    reset: vi.fn(),
  })
  const ui = reactive({
    activeView: 'plan',
    setActiveView(view: string) { this.activeView = view },
    clearCollapsedState: vi.fn(),
    reset: vi.fn(),
    lastDayByTrip: {},
  })
  mocks.module.mockReturnValue({
    plan,
    ui,
    sections,
    memories: { fetchMemories: vi.fn(), reset: vi.fn() },
    routeGallery: { reset: vi.fn() },
  })

  return { plan, ui }
}

async function start(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/trip/:id',
        name: 'trip-info',
        component: {
          setup() {
            retry = useTripInfoView().retry

            return () => null
          },
        },
      },
      {
        path: '/user/:id',
        name: 'user-profile',
        component: {
          setup() {
            const profile = useProfileView()
            const route = useRoute()
            watch(() => String(route.params.id), profile.init, { immediate: true })

            return () => null
          },
        },
      },
      { path: '/post/list', name: 'post-list', component: { render: () => null } },
      {
        path: '/post/:id',
        name: 'post-details',
        component: {
          setup() {
            usePostDetails()

            return () => null
          },
        },
      },
    ],
  })
  app = createApp(() => h(RouterView))
  installTelemetry(app, router, () => account ? apiHeaders('auth-secret', account) : apiHeaders())
  await router.push(path)
  app.use(router)
  app.mount(document.createElement('div'))
  await nextTick()

  return router
}

function payloads() {
  return send.mock.calls.map(([, request]) => telemetryBatchSchema.parse(JSON.parse(String(request.body))))
}

function events() {
  window.dispatchEvent(new Event('pagehide'))

  return payloads().flatMap(payload => payload.events)
}

beforeEach(() => {
  vi.stubGlobal('fetch', send)
  sessionStorage.clear()
  localStorage.clear()
  account = undefined
})

afterEach(() => {
  events()
  app?.unmount()
  app = undefined
  setForcedOffline(false)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

it('identifies a loaded trip behind a short slug and only real sections and days, including drawer changes', async () => {
  const { plan, ui } = tripModel()
  const path = '/trip/private-slug'
  const router = await start(`${path}?day=${dayA}&view=memories&shareSlug=secret`)
  await router.push(`${path}?day=${dayA}&view=plan`)
  ui.setActiveView('memories')
  await vi.waitFor(() => expect(router.currentRoute.value.query.view).toBe('memories'))
  plan.setCurrentDay(dayB)
  await vi.waitFor(() => expect(router.currentRoute.value.query.day).toBe(dayB))
  await router.push(`${path}?section=gallery`)
  await router.push(`${path}?section=memories`)
  await router.push(`${path}?section=${galleryId}`)
  await router.push(`${path}?section=${notesId}&folder=secret`)
  await router.push(`${path}?section=notes#secret`)
  await router.push(`${path}?section=bookings`)
  await router.push(`${path}?section=map`)
  await router.push(path)
  retry()
  await nextTick()
  const sent = events()
  expect(sent.filter(event => event.name === 'page.view')).toHaveLength(1)
  expect(sent.filter(event => event.name === 'content.view')).toMatchObject([{ screen: 'trip-info', contentId: tripId }])
  const entries = sent.filter(event => event.name === 'content.section')
  expect(entries.map(event => event.screen)).toEqual(['day', 'memories', 'memories', 'day', 'memories', 'gallery', 'notes', 'map', 'overview'])
  expect(entries.filter(event => event.dayId).map(event => event.dayId)).toEqual([dayA, dayB])
  expect(entries.every(event => event.contentId === tripId)).toBe(true)
  expect(JSON.stringify(sent)).not.toMatch(/secret|private-slug/)
})

it('does not identify unavailable trips, missing days or sections belonging to another trip', async () => {
  const { plan } = tripModel()
  const router = await start('/trip/unavailable')
  expect(events().filter(event => event.name.startsWith('content.'))).toHaveLength(0)
  plan.days[0].tripId = crypto.randomUUID()
  await router.push(`/trip/short?day=${dayA}`)
  await router.push('/trip/short?section=documents')
  expect(events().filter(event => event.name === 'content.section')).toHaveLength(0)
})

it('matches the rendered overview and prioritizes the map when the query still contains a day', async () => {
  tripModel()
  const path = '/trip/short'
  const router = await start(`${path}?section=overview`)
  await router.push(path)
  await router.push(`${path}?day=${dayA}`)
  await router.push(`${path}?section=map&day=${dayA}`)
  await router.push(`${path}?section=map&day=${dayB}`)
  await router.push(`${path}?section=overview`)
  const sent = events()
  const screens = ['overview', 'day', 'map', 'overview']
  expect(sent.filter(event => event.name === 'trip.section').map(event => event.screen)).toEqual(screens)
  const entries = sent.filter(event => event.name === 'content.section')
  expect(entries.map(event => event.screen)).toEqual(screens)
  expect(entries.filter(event => event.dayId).map(event => event.dayId)).toEqual([dayA])
})

it('records successful profile and post transitions, excluding cached cards, stale responses and failed loads', async () => {
  const a = crypto.randomUUID()
  const b = crypto.randomUUID()
  mocks.profile.mockResolvedValueOnce({ id: a }).mockResolvedValueOnce({ id: b }).mockResolvedValueOnce(null)
  const router = await start(`/user/${a}`)
  await router.push(`/user/${a}?tab=open-trips`)
  await router.push(`/user/${b}`)
  await router.push(`/user/${crypto.randomUUID()}`)
  const pending = Promise.withResolvers<{ id: string }>()
  mocks.post.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ id: b }).mockResolvedValueOnce({ id: a }).mockResolvedValueOnce(undefined)
  await router.push(`/post/${a}`)
  await router.push(`/post/${b}`)
  pending.resolve({ id: a })
  await nextTick()
  await router.push(`/post/${a}`)
  await router.push(`/post/${crypto.randomUUID()}`)
  await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('post-list'))
  expect(events().filter(event => event.name === 'content.view')).toMatchObject([
    { screen: 'user-profile', contentId: a },
    { screen: 'user-profile', contentId: b },
    { screen: 'post-details', contentId: b },
    { screen: 'post-details', contentId: a },
  ])
})

it('does not attribute a delayed view to the next signed-in account', async () => {
  account = crypto.randomUUID()
  const post = Promise.withResolvers<{ id: string }>()
  const id = crypto.randomUUID()
  mocks.post.mockReturnValueOnce(post.promise)
  await start(`/post/${id}`)
  account = crypto.randomUUID()
  post.resolve({ id })
  await post.promise
  await nextTick()
  expect(events().filter(event => event.name === 'content.view')).toHaveLength(0)
})

it('keeps the original counter IDs if an older server rejects a buffered mixed batch', async () => {
  setForcedOffline(true)
  const report = createReporter(apiHeaders)
  report.record({ name: 'page.view', screen: 'trip-info' })
  report.record({ name: 'content.view', screen: 'trip-info', contentId: tripId })
  report.record({ name: 'trip.section', screen: 'day' })
  report.record({ name: 'content.section', screen: 'day', contentId: tripId, dayId: dayA })
  setForcedOffline(false)
  send.mockResolvedValueOnce(new Response(null, { status: 400 }))
  send.mockResolvedValueOnce(new Response(null, { status: 400 }))
  await report.resume()
  await report.resume()
  const [original, fallback] = payloads()
  expect(send).toHaveBeenCalledTimes(2)
  expect(original.events).toHaveLength(4)
  expect(fallback.events).toEqual([original.events[0], original.events[2]])
})

it('does not even resolve an identity or model when telemetry is disabled', async () => {
  vi.stubEnv('VITE_TELEMETRY_ENABLED', 'false')
  vi.resetModules()
  const { installTelemetry: disabled } = await import('../src/shared/services/telemetry/router')
  const { useContentView } = await import('../src/shared/services/telemetry/content')
  const getHeaders = vi.fn(apiHeaders)
  const model = vi.fn(() => tripId)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/trip/:id', name: 'trip-info', component: {} }] })
  app = createApp({
    setup() {
      useContentView('trip-info', model, () => ({ screen: 'overview' }))

      return () => null
    },
  })
  disabled(app, router, getHeaders)
  await router.push('/trip/private-slug')
  app.mount(document.createElement('div'))
  await nextTick()
  expect(events()).toEqual([])
  expect(model).not.toHaveBeenCalled()
  expect(getHeaders).not.toHaveBeenCalled()
  expect(localStorage.length + sessionStorage.length).toBe(0)
})

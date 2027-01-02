import type { UseDayTrackMapOptions } from '../src/components/04.features/day-track-player/composables/use-day-track-map'
import type { DayData, DayPoint } from '../src/components/04.features/day-track-player/models/types'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, effectScope, h, nextTick, ref } from 'vue'
import { createMemoryHistory, createRouter, createWebHashHistory, createWebHistory, matchedRouteKey } from 'vue-router'
import taipei from '../../../tools/metro-import/data/taipei.json'
import { useDialogHistory, waitForDialogHistory } from '../src/components/01.kit/kit-dialog-with-close/composables/use-dialog-history'
import Player from '../src/components/04.features/day-track-player/ui/day-track-player.vue'
import { notifyQueueChange } from '../src/shared/services/tracking/queue-events'

const api = vi.hoisted(() => ({
  fitMetroRoute: vi.fn(),
  confirm: vi.fn(),
  deletePoint: vi.fn(),
  getDay: vi.fn(),
  getTripDay: vi.fn(),
  getTripDaySummary: vi.fn(),
  correctActivities: vi.fn(),
  analyzeQualityIssue: vi.fn(),
  closePopup: vi.fn(),
  mapOptions: null as unknown as UseDayTrackMapOptions,
}))
vi.mock('../src/components/04.features/day-track-player/lib/track-preview-client', async () => {
  const { createTrackPreviewTask } = await import('../src/components/04.features/day-track-player/lib/track-preview-task')

  return {
    createTrackPreviewProcessor: () => {
      const task = createTrackPreviewTask()

      return {
        process: async (base: DayData, corrections: NonNullable<DayData['corrections']>) => {
          task.initialize(base)

          return task.calculate(corrections)
        },
        cancel: () => {},
      }
    },
  }
})
vi.mock('~/shared/composables/use-confirm', () => ({ useConfirm: () => api.confirm }))
vi.mock('~/shared/services/database/tracking.service', () => ({ trackingService: api }))
vi.mock('~/shared/services/tracking/geotrack-client', () => ({ geotrack: { localPoints: async () => [] }, deleteStoredPoint: vi.fn() }))
vi.mock('~/shared/store/tracking.store', () => ({ useTrackingStore: () => ({ isRunning: false }) }))
vi.mock('~/shared/store/auth.store', () => ({ useAuthStore: () => ({ isAuthenticated: true }) }))
vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))
vi.mock('~/components/01.kit/kit-image-viewer', () => ({ KitImageViewer: { render: () => null }, useImageViewer: () => ({ isOpen: ref(false), images: ref([]), currentIndex: ref(0) }) }))
vi.mock('~/components/01.kit/kit-map', () => ({ KitMap: { template: '<div />' } }))
vi.mock('../src/components/04.features/day-track-player/composables/use-day-track-map', () => ({
  useDayTrackMap: (options: UseDayTrackMapOptions) => {
    api.mapOptions = options

    return {
      selectedPoint: ref(null),
      rebuildFeatures: vi.fn(),
      isCopied: ref(false),
      centerCurrentPoint: vi.fn(),
      fitMetroRoute: api.fitMetroRoute,
      closePointPopup: api.closePopup,
      closePhotoPopup: vi.fn(),
    }
  },
}))
vi.mock('../src/components/04.features/day-track-player/composables/use-day-track-photos', () => ({
  useDayTrackPhotos: () => ({
    isPhotosVisible: ref(true),
    locatedPhotos: ref([]),
    unlocatedPhotos: ref([]),
    totalPhotosCount: ref(0),
    timelinePhotoMarkers: ref([]),
    selectedPhoto: ref(null),
    selectedClusterPhotos: ref([]),
    selectPhoto: vi.fn(),
    selectCluster: vi.fn(),
    closePhotoPopup: vi.fn(),
  }),
}))
vi.mock('../src/components/04.features/day-track-player/composables/use-day-track-timezone', () => ({
  useDayTrackTimezone: () => ({
    timeLabel: ref('10:00'),
    timezoneMode: ref('track'),
    deviceTimezone: 'UTC',
    trackTimezone: ref('UTC'),
    fmtRange: () => '10:00',
    formatPointTime: () => '10:00',
  }),
}))

const start = Date.parse('2026-11-12T10:00:00Z')
const points: DayPoint[] = Array.from({ length: 100 }, (_, i) => ({
  clientPointId: `p-${i}`,
  sessionId: 'test-session',
  tsUtc: start + i * 5000,
  lat: 0,
  lng: 30 + i * 7 / 111195,
  accuracy: 5,
  speed: 1.4,
  activity: 'walk',
}))
const data: DayData = { points, segments: [], corrections: [] }
const choice = { sessionId: 'test-session', startedAt: start, endedAt: start + 400000, activity: 'vehicle' }
async function setup(history = createMemoryHistory(), props: Partial<InstanceType<typeof Player>['$props']> = {}) {
  const router = createRouter({ history, routes: [{ path: '/', component: { render: () => null } }] })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(Player, {
    props: { dayUtc: '2026-11-12', mode: 'memories', ...props },
    global: {
      provide: { [matchedRouteKey as symbol]: computed(() => router.currentRoute.value.matched[0]) },
      plugins: [router],
      stubs: {
        DayTrackTopNav: defineComponent({ setup: (_, { slots }) => () => h('nav', [slots['map-info']?.(), slots['map-controls']?.()]) }),
        DayTrackBeacon: true,
        DayTrackPointPopup: true,
        DayTrackPhotoPopup: true,
        DayTrackOverlayState: defineComponent({ name: 'DayTrackOverlayState', props: ['isLoading', 'summary', 'summaryTimeZone'], render: () => null }),
        DayTrackEmpty: true,
        KitDialogWithClose: defineComponent({ props: { visible: Boolean }, setup: (props, { slots }) => () => props.visible ? h('div', slots.default?.()) : null }),
        DayTrackActivityEditor: defineComponent({ name: 'Editor', props: ['visible', 'stageCorrection', 'removeCorrection'], emits: ['update:visible'], render: () => null }),
        DayTrackPlaybackPanel: defineComponent({ name: 'DayTrackPlaybackPanel', props: { t: Number, speedMultiplier: Number }, setup: (_, { slots }) => () => h('div', { 'data-testid': 'playback-panel' }, [slots.quality?.({ close: () => {} }), slots['draft-actions']?.()]) }),
        KitBtn: defineComponent({ setup: (_, { slots, attrs }) => () => h('button', attrs, slots.default?.()) }),
      },
    },
  })
  await flushPromises()

  return wrapper
}
function button(wrapper: Awaited<ReturnType<typeof setup>>, text: string) {
  return wrapper.findAll('button').find(b => b.text() === text)!
}
beforeEach(() => {
  localStorage.setItem('auth_user', JSON.stringify({ id: 'test-owner' }))
  api.fitMetroRoute.mockReset()
  api.confirm.mockReset()
  api.deletePoint.mockReset()
  api.closePopup.mockReset()
  api.getDay.mockReset().mockImplementation(async () => structuredClone(data))
  api.correctActivities.mockReset().mockResolvedValue({ success: true })
  api.analyzeQualityIssue.mockReset()
  api.getTripDay.mockReset()
  api.getTripDaySummary.mockReset()
})
it('asks before deleting a point, including its timestamp, and reloads after confirmation', async () => {
  const wrapper = await setup()
  const popup = wrapper.getComponent({ name: 'DayTrackPointPopup' })
  api.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  api.deletePoint.mockResolvedValue({ success: true })
  popup.vm.$emit('delete', points[0])
  await flushPromises()
  expect(api.confirm).toHaveBeenCalledWith(expect.objectContaining({ type: 'danger', description: expect.stringContaining('12.11.2026') }))
  expect(api.deletePoint).not.toHaveBeenCalled()
  popup.vm.$emit('delete', points[0])
  await flushPromises()
  expect(api.deletePoint).toHaveBeenCalledOnce()
  expect(api.getDay).toHaveBeenCalledTimes(2)
  wrapper.unmount()
})

describe('day summary while loading the route', () => {
  const summary = {
    dayUtc: '2026-11-12',
    totalDistanceM: 6000,
    totalDurationMs: 600_000,
    byActivity: [{ activity: 'rail' as const, distanceM: 6000, durationMs: 600_000, segmentCount: 1 }],
    firstPointTs: start,
    lastPointTs: start + 600_000,
    hasData: true,
  }

  it('reuses the activity summary immediately', async () => {
    const pendingDay = Promise.withResolvers<DayData>()
    api.getDay.mockReturnValueOnce(pendingDay.promise)
    const wrapper = await setup(undefined, { daySummaries: [summary], timeZone: 'UTC' })
    const overlay = wrapper.getComponent({ name: 'DayTrackOverlayState' })

    expect(overlay.props('isLoading')).toBe(true)
    expect(overlay.props('summary')).toEqual(summary)
    expect(wrapper.find('[aria-label="Слежение за текущей точкой"]').exists()).toBe(false)
    expect(api.getTripDaySummary).not.toHaveBeenCalled()
    pendingDay.resolve(structuredClone(data))
    await flushPromises()
    expect(overlay.props('isLoading')).toBe(false)
    expect(wrapper.find('[aria-label="Слежение за текущей точкой"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('displays the trip summary without waiting for the full track', async () => {
    const pendingDay = Promise.withResolvers<DayData>()
    api.getTripDay.mockReturnValueOnce(pendingDay.promise)
    api.getTripDaySummary.mockResolvedValueOnce({ summary, timeZone: 'Asia/Taipei' })
    const wrapper = await setup(undefined, { tripId: 'test-trip' })
    const overlay = wrapper.getComponent({ name: 'DayTrackOverlayState' })

    expect(overlay.props('isLoading')).toBe(true)
    expect(overlay.props('summary')).toEqual(summary)
    expect(overlay.props('summaryTimeZone')).toBe('Asia/Taipei')
    expect(api.getTripDaySummary).toHaveBeenCalledWith('test-trip', summary.dayUtc, undefined)
    pendingDay.resolve(structuredClone(data))
    await flushPromises()
    expect(overlay.props('isLoading')).toBe(false)
    wrapper.unmount()
  })
})

describe('batch correction player', () => {
  it('stages an AI GPS fix for map comparison and only saves after confirmation', async () => {
    const gpsPoints = points.map((point, index) => index === 10
      ? { ...point, lng: point.lng + 0.0015, accuracy: 60 }
      : point)

    api.getDay.mockImplementation(async () => structuredClone({ ...data, points: gpsPoints }))
    api.analyzeQualityIssue.mockResolvedValue({ action: 'exclude-spike', reason: 'Одиночный скачок.', affectedFixes: 1 })
    const wrapper = await setup()

    try {
      await wrapper.findAll('button').find(b => b.text().startsWith('Проверить участки'))!.trigger('click')
      const quality = wrapper.findAllComponents({ name: 'DayTrackQuality' }).find(view => !view.props('summaryOnly'))!
      const issue = quality.props('quality').issues[0]

      await quality.props('analyze')(issue)
      expect(api.analyzeQualityIssue).toHaveBeenCalledWith(expect.objectContaining({
        dayUtc: '2026-11-12',
        sessionId: issue.sessionId,
        startedAt: issue.startedAt,
        endedAt: issue.endedAt,
      }))
      await quality.props('preview')(issue, 'exclude-spike')
      await flushPromises()
      expect(api.correctActivities).not.toHaveBeenCalled()
      expect(api.mapOptions.dayData.value?.corrections).toEqual([expect.objectContaining({ geometryAction: 'exclude-spike' })])
      expect(api.mapOptions.dayData.value?.rawPoints?.[10].lng).toBe(gpsPoints[10].lng)
      await button(wrapper, 'До').trigger('click')
      expect(api.mapOptions.dayData.value?.corrections).toEqual([])
      expect(button(wrapper, 'После').exists()).toBe(true)
      await button(wrapper, 'После').trigger('click')
      await button(wrapper, 'Применить').trigger('click')
      await flushPromises()
      expect(api.correctActivities).toHaveBeenCalledWith(expect.objectContaining({
        additions: [expect.objectContaining({
          geometryAction: 'exclude-spike',
          startedAt: issue.startedAt,
          endedAt: issue.endedAt,
        })],
      }))
    }
    finally {
      wrapper.unmount()
    }
  })

  it('opens the quality review independently and stages all day proposals before saving', async () => {
    const gpsPoints = points.map((point, index) => index === 10 || index === 25
      ? { ...point, lng: point.lng + 0.0015, accuracy: 60 }
      : point)
    api.getDay.mockImplementation(async () => structuredClone({ ...data, points: gpsPoints }))
    const wrapper = await setup()

    try {
      await wrapper.findAll('button').find(b => b.text().startsWith('Проверить участки'))!.trigger('click')
      expect(wrapper.findAllComponents({ name: 'DayTrackQuality' })).toHaveLength(2)
      await wrapper.findAll('button').find(b => b.text().includes('Предпросмотр правок'))!.trigger('click')
      await flushPromises()
      expect(wrapper.findAllComponents({ name: 'DayTrackQuality' })).toHaveLength(1)
      expect(api.correctActivities).not.toHaveBeenCalled()
      expect(api.mapOptions.dayData.value?.corrections).toHaveLength(2)
      expect(api.mapOptions.dayData.value?.rawPoints).toHaveLength(gpsPoints.length)
      await button(wrapper, 'Применить').trigger('click')
      await flushPromises()
      expect(api.correctActivities).toHaveBeenCalledWith(expect.objectContaining({
        additions: [expect.objectContaining({ geometryAction: 'exclude-spike' }), expect.objectContaining({ geometryAction: 'exclude-spike' })],
      }))
    }
    finally {
      wrapper.unmount()
    }
  })

  it('previews a recording gap separately from the recorded route', async () => {
    const last = points.at(-1)!
    const after = { ...last, tsUtc: last.tsUtc + 100_000, lng: last.lng + 0.002, clientPointId: 'after-gap' }
    api.getDay.mockImplementation(async () => structuredClone({ ...data, points: [...points, after] }))
    const wrapper = await setup()

    try {
      await wrapper.findAll('button').find(b => b.text().startsWith('Журнал'))!.trigger('click')
      await wrapper.get('.quality-issue-link').trigger('click')
      expect(api.mapOptions.gapConnection?.value).toEqual([[last.lng, last.lat], [after.lng, after.lat]])
      expect(wrapper.text()).toContain('путь между замерами неизвестен')
      expect(api.correctActivities).not.toHaveBeenCalled()
    }
    finally {
      wrapper.unmount()
    }
  })

  it('refreshes silently and defers queue results while the correction editor is open', async () => {
    const wrapper = await setup()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    try {
      const update = Promise.withResolvers<DayData>()
      api.getDay.mockReturnValueOnce(update.promise)
      notifyQueueChange('test-owner', [start])
      await vi.advanceTimersByTimeAsync(5000)
      expect(api.getDay).toHaveBeenCalledTimes(2)
      expect(wrapper.findComponent({ name: 'DayTrackOverlayState' }).props('isLoading')).toBe(false)

      const editor = wrapper.findComponent({ name: 'Editor' })
      editor.vm.$emit('update:visible', true)
      await nextTick()
      update.resolve({ points: [], segments: [] })
      await flushPromises()
      notifyQueueChange('test-owner', [start])
      await vi.advanceTimersByTimeAsync(10000)
      expect(api.getDay).toHaveBeenCalledTimes(2)

      await editor.props('stageCorrection')(choice)
      editor.vm.$emit('update:visible', false)
      await nextTick()
      await vi.advanceTimersByTimeAsync(5000)
      expect(api.getDay).toHaveBeenCalledTimes(2)
      expect(wrapper.text()).toContain('Правок: 1')

      await button(wrapper, 'Отменить').trigger('click')
      await vi.advanceTimersByTimeAsync(5000)
      expect(api.getDay).toHaveBeenCalledTimes(3)
    }
    finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('hides and restores the player without losing position, speed or correction drafts', async () => {
    const wrapper = await setup()
    const panel = wrapper.findComponent({ name: 'DayTrackPlaybackPanel' })
    panel.vm.$emit('update:t', start + 100000)
    panel.vm.$emit('update:speedMultiplier', 4)
    await wrapper.findComponent({ name: 'Editor' }).props('stageCorrection')(choice)
    await flushPromises()
    const before = { ...panel.props() }
    expect(before.t).toBe(start + 100000)
    expect(before.speedMultiplier).toBe(4)
    await wrapper.get('[aria-label="Скрыть плеер"]').trigger('click')
    expect(wrapper.find('[data-testid="playback-panel"]').exists()).toBe(false)
    expect(wrapper.get('[aria-label="Показать плеер"]').attributes('aria-pressed')).toBe('false')
    await wrapper.get('[aria-label="Показать плеер"]').trigger('click')
    const restored = wrapper.findComponent({ name: 'DayTrackPlaybackPanel' })
    expect(restored.props('t')).toBe(before.t)
    expect(restored.props('speedMultiplier')).toBe(before.speedMultiplier)
    expect(wrapper.text()).toContain('Правок: 1')
    expect(api.correctActivities).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('stages several edits without requests and applies with one mutation and one day reload', async () => {
    const wrapper = await setup()
    const editor = wrapper.findComponent({ name: 'Editor' })
    await editor.props('stageCorrection')(choice)
    await editor.props('stageCorrection')({ ...choice, startedAt: start + 100000, endedAt: start + 200000, activity: 'bike' })
    await flushPromises()
    expect(wrapper.text()).toContain('Правок: 2')
    expect(api.closePopup).toHaveBeenCalledTimes(2)
    expect(api.correctActivities).not.toHaveBeenCalled()
    expect(api.getDay).toHaveBeenCalledTimes(1)
    api.mapOptions.t.value = start + 170000
    const reload = Promise.withResolvers<DayData>()
    api.getDay.mockReturnValueOnce(reload.promise)
    await button(wrapper, 'Применить').trigger('click')
    await flushPromises()
    expect(wrapper.getComponent({ name: 'DayTrackOverlayState' }).props('isLoading')).toBe(true)
    expect(wrapper.find('[data-testid="playback-panel"]').exists()).toBe(false)
    reload.resolve(structuredClone(data))
    await flushPromises()
    expect(api.correctActivities).toHaveBeenCalledTimes(1)
    expect(api.correctActivities.mock.calls[0][0].additions).toHaveLength(2)
    expect(api.getDay).toHaveBeenCalledTimes(2)
    expect(api.closePopup).toHaveBeenCalledTimes(3)
    expect(api.mapOptions.t.value).toBe(start + 170000)
    expect(wrapper.find('.draft-toolbar').exists()).toBe(false)
    expect(wrapper.find('[data-testid="playback-panel"]').exists()).toBe(true)
    wrapper.unmount()
  })
  it('retains edits after a failed save and retries the same IDs', async () => {
    const wrapper = await setup()
    await wrapper.findComponent({ name: 'Editor' }).props('stageCorrection')(choice)
    api.correctActivities.mockRejectedValueOnce(new Error('Нет сети'))
    await flushPromises()
    await button(wrapper, 'Применить').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('Нет сети')
    expect(api.getDay).toHaveBeenCalledTimes(1)
    const id = api.correctActivities.mock.calls[0][0].additions[0].id
    await button(wrapper, 'Применить').trigger('click')
    await flushPromises()
    expect(api.correctActivities.mock.calls[1][0].additions[0].id).toBe(id)
    wrapper.unmount()
  })
  it('retries only the reload when saving succeeded but reading failed', async () => {
    const wrapper = await setup()
    await wrapper.findComponent({ name: 'Editor' }).props('stageCorrection')(choice)
    api.getDay.mockRejectedValueOnce(new Error('Нет сети'))
    await flushPromises()
    await button(wrapper, 'Применить').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Правки сохранены')
    await button(wrapper, 'Загрузить').trigger('click')
    await flushPromises()
    expect(api.correctActivities).toHaveBeenCalledTimes(1)
    expect(api.getDay).toHaveBeenCalledTimes(3)
    wrapper.unmount()
  })
  it('guards exit and allows staying or discarding without requests', async () => {
    const wrapper = await setup()
    await wrapper.findComponent({ name: 'Editor' }).props('stageCorrection')(choice)
    await flushPromises()
    const leaving = (wrapper.vm as unknown as { requestLeave: () => Promise<boolean> }).requestLeave()
    await flushPromises()
    document.body.querySelectorAll('button').forEach((b) => {
      if (b.textContent?.trim() === 'Остаться')
        b.click()
    })
    expect(await leaving).toBe(false)
    const discard = (wrapper.vm as unknown as { requestLeave: () => Promise<boolean> }).requestLeave()
    await flushPromises()
    document.body.querySelectorAll('button').forEach((b) => {
      if (b.textContent?.trim() === 'Сбросить и продолжить')
        b.click()
    })
    expect(await discard).toBe(true)
    expect(api.correctActivities).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('applies the packet before allowing navigation', async () => {
    const wrapper = await setup()
    await wrapper.findComponent({ name: 'Editor' }).props('stageCorrection')(choice)
    await flushPromises()
    const leaving = (wrapper.vm as unknown as { requestLeave: () => Promise<boolean> }).requestLeave()
    await flushPromises()
    document.body.querySelectorAll('button').forEach((b) => {
      if (b.textContent?.trim() === 'Применить и продолжить')
        b.click()
    })
    expect(await leaving).toBe(true)
    expect(api.correctActivities).toHaveBeenCalledTimes(1)
    expect(api.getDay).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
  it.each(['web', 'hash'])('keeps tracking open after staging and Stay with %s history', async (mode) => {
    window.history.replaceState(null, '', '/')
    const history = mode === 'hash' ? createWebHashHistory() : createWebHistory()
    const wrapper = await setup(history)
    const outerOpen = ref(false)
    const parentOpen = ref(false)
    const editorOpen = ref(false)
    const scope = effectScope()
    scope.run(() => {
      useDialogHistory(`outer-${mode}`, outerOpen)
      useDialogHistory(`tracking-${mode}`, parentOpen, { canClose: () => (wrapper.vm as unknown as { requestLeave: () => Promise<boolean> }).requestLeave() })
      useDialogHistory(`editor-${mode}`, editorOpen)
    })
    outerOpen.value = true
    await nextTick()
    parentOpen.value = true
    await nextTick()
    editorOpen.value = true
    await nextTick()
    await wrapper.findComponent({ name: 'Editor' }).props('stageCorrection')(choice)
    editorOpen.value = false
    await waitForDialogHistory()
    await flushPromises()
    expect(parentOpen.value).toBe(true)
    expect(document.querySelector('[role=alertdialog]')).toBeNull()
    window.history.back()
    await new Promise(resolve => setTimeout(resolve, 100))
    await flushPromises()
    expect(parentOpen.value).toBe(true)
    const stay = [...document.body.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Остаться')
    expect(stay).toBeDefined()
    stay!.click()
    await flushPromises()
    expect(parentOpen.value).toBe(true)
    expect(wrapper.text()).toContain('Правок: 1')
    expect(window.history.state.dialogId).toBe(`tracking-${mode}`)
    await button(wrapper, 'Отменить').trigger('click')
    window.history.back()
    await new Promise(resolve => setTimeout(resolve, 100))
    await waitForDialogHistory()
    expect(parentOpen.value).toBe(false)
    expect(outerOpen.value).toBe(true)
    wrapper.unmount()
    outerOpen.value = false
    await waitForDialogHistory()
    scope.stop()
    history.destroy()
  })
})

it('opens and closes map tools independently of following the track and displaying playback', async () => {
  const wrapper = await setup()
  const toggle = wrapper.get('[aria-label="Управление картой"]')
  const panel = wrapper.get('[aria-label="Инструменты карты"]')
  const follow = wrapper.get('[aria-label="Слежение за текущей точкой"]')
  const pressed = follow.attributes('aria-pressed')
  expect(toggle.attributes('aria-expanded')).toBe('false')
  expect(toggle.attributes('aria-controls')).toBe(panel.attributes('id'))
  expect(panel.attributes('style')).toContain('display: none')
  await toggle.trigger('click')
  expect(panel.attributes('style') ?? '').not.toContain('display: none')
  expect(follow.attributes('aria-pressed')).toBe(pressed)
  expect(wrapper.find('[data-testid="playback-panel"]').exists()).toBe(true)
  await toggle.trigger('keydown', { key: 'Escape' })
  expect(panel.attributes('style')).toContain('display: none')
  wrapper.unmount()
})

it('reviews a tunnel, previews the line, compares with raw fixes and sends only a catalog choice', async () => {
  const fixes: DayPoint[] = [
    {
      ...points[0],
      lat: 25.032943,
      lng: 121.543551,
      speed: 8,
      activity: 'unknown',
    },
    {
      ...points[1],
      lat: 25.046255,
      lng: 121.517532,
      speed: null,
      activity: 'unknown',
      tsUtc: start + 480_000,
    },
  ]
  api.getDay.mockImplementation(async () => structuredClone({ ...data, points: fixes }))
  const wrapper = await setup()

  try {
    await vi.waitFor(() => expect(wrapper.text()).toContain('Проверить участки'), { timeout: 8000 })
    await wrapper.findAll('button').find(b => b.text().startsWith('Проверить участки'))!.trigger('click')
    expect(wrapper.text()).toContain('Возможная поездка в метро')
    expect(wrapper.text()).toContain('Daan')
    expect(wrapper.text()).toContain('OpenStreetMap')
    expect(wrapper.text()).not.toContain('Предпросмотр правок')
    await button(wrapper, 'Предпросмотр маршрута').trigger('click')
    await flushPromises()
    expect(api.correctActivities).not.toHaveBeenCalled()
    const routes = () => api.mapOptions.renderSegments.value.filter(s => s.metroRoute)
    const [segment] = routes()
    expect(segment.metroRoute?.source).toBe('osm')
    expect(segment.points.length).toBeGreaterThan(80)
    expect(wrapper.get('.metro-legend').text()).toContain('Расчётный путь метро')
    expect(api.mapOptions.gapConnection?.value).toBeUndefined()
    expect(api.mapOptions.t.value).toBe(start + 240_000)
    expect(api.mapOptions.currentPoint.value).toMatchObject({ activity: 'metro', speed: null })
    expect(api.mapOptions.dayData.value?.rawPoints).toHaveLength(2)
    await button(wrapper, 'До').trigger('click')
    expect(routes()).toHaveLength(0)
    expect(wrapper.find('.metro-legend').exists()).toBe(false)
    expect(api.mapOptions.renderSegments.value.every(s => s.t0 === s.t1)).toBe(true)
    await button(wrapper, 'После').trigger('click')
    expect(routes()).toHaveLength(1)
    await button(wrapper, 'Применить').trigger('click')
    await flushPromises()
    const [addition] = api.correctActivities.mock.calls[0][0].additions
    expect(addition).toMatchObject({ activity: 'metro', startedAt: start, endedAt: start + 480_000, metroRouteKey: segment.metroRoute?.key })
    expect(addition).not.toHaveProperty('metroRoute')
  }
  finally { wrapper.unmount() }
})

it('keeps ambiguous lines out of batch previews and stages the explicitly chosen route', async () => {
  const fixes: DayPoint[] = [
    { ...points[0], lat: 25.032729, lng: 121.51827, activity: 'unknown' },
    {
      ...points[1],
      lat: 25.052685,
      lng: 121.520392,
      activity: 'unknown',
      tsUtc: start + 360_000,
    },
  ]
  api.getDay.mockImplementation(async () => structuredClone({ ...data, points: fixes }))
  const wrapper = await setup()

  try {
    await vi.waitFor(() => expect(wrapper.text()).toContain('Проверить участки'))
    await wrapper.findAll('button').find(b => b.text().startsWith('Проверить участки'))!.trigger('click')
    const options = wrapper.findAll('.metro-option')
    expect(options).toHaveLength(2)
    expect(wrapper.text()).not.toContain('Предпросмотр правок')
    await options.find(option => option.text().startsWith('G ·'))!.get('button').trigger('click')
    await flushPromises()
    expect(api.mapOptions.renderSegments.value.find(s => s.metroRoute)?.metroRoute?.lines).toEqual(['G'])
    await button(wrapper, 'Отменить').trigger('click')
    expect(api.mapOptions.renderSegments.value.some(s => s.metroRoute)).toBe(false)
    expect(api.correctActivities).not.toHaveBeenCalled()
  }
  finally { wrapper.unmount() }
})

it('shows only the confirmed line to a read-only travel companion', async () => {
  const a = { ...points[0], lat: 25.032943, lng: 121.543551 }
  const b = { ...points[1], lat: 25.046255, lng: 121.517532, tsUtc: start + 480_000 }
  const { matchMetroGap } = await import('@limiteddissolve/track-processing/src/metro-catalog')
  const [metroRoute] = matchMetroGap(a, b)
  api.getTripDay.mockResolvedValue({
    ...data,
    points: [a, b],
    canEdit: false,
    publicMetroRoutes: [{ sessionId: a.sessionId, startedAt: a.tsUtc, endedAt: b.tsUtc, metroRoute }],
  })
  const wrapper = await setup(undefined, { tripId: 'shared-trip' })

  try {
    expect(api.mapOptions.renderSegments.value.some(s => s.metroRoute)).toBe(true)
    await wrapper.findAll('button').find(b => b.text().startsWith('Журнал'))!.trigger('click')
    expect(wrapper.text()).toContain('Метро · расчётный путь')
    expect(wrapper.text()).not.toContain('Возможная поездка в метро')
    expect(wrapper.text()).not.toContain('Убрать расчётный путь')
    expect(wrapper.text()).not.toContain('Проверить с ИИ')
    expect(api.analyzeQualityIssue).not.toHaveBeenCalled()
  }
  finally {
    wrapper.unmount()
  }
})

it('previews an automatic car ride between two confirmed metro paths without replacing either path', async () => {
  const { matchMetroGap } = await import('@limiteddissolve/track-processing/src/metro-catalog')
  const a = { ...points[0], lat: 25.032943, lng: 121.543551, activity: 'unknown' as const }
  const b = {
    ...points[1],
    lat: 25.032729,
    lng: 121.51827,
    tsUtc: start + 360_000,
    activity: 'vehicle' as const,
  }
  const c = {
    ...points[25],
    lat: 25.041256,
    lng: 121.51604,
    tsUtc: start + 480_000,
    activity: 'vehicle' as const,
  }
  const d = {
    ...points[26],
    lat: 25.052685,
    lng: 121.520392,
    tsUtc: start + 720_000,
    activity: 'unknown' as const,
  }
  const ride = points.slice(1, 26).map((p, i) => ({
    ...p,
    activity: 'vehicle' as const,
    speed: 8,
    tsUtc: b.tsUtc + i * 5000,
    lat: b.lat + (c.lat - b.lat) * i / 24,
    lng: b.lng + (c.lng - b.lng) * i / 24,
  }))
  const corrections = [[a, b], [c, d]].map(([from, to]) => ({
    id: from.clientPointId,
    createdAt: from.tsUtc,
    sessionId: from.sessionId,
    activity: 'metro' as const,
    startedAt: from.tsUtc,
    endedAt: to.tsUtc,
    metroRoute: matchMetroGap(from, to)[0],
  }))
  api.getDay.mockImplementation(async () => structuredClone({ ...data, points: [a, ...ride, d], corrections }))
  const wrapper = await setup()

  try {
    await vi.waitFor(() => expect(wrapper.text()).toContain('Проверить участки'))
    await wrapper.findAll('button').find(b => b.text().startsWith('Проверить участки'))!.trigger('click')
    expect(wrapper.text()).toContain('Метро → Авто → Метро')
    await wrapper.findAll('button').find(b => b.text().includes('Транспорт: Метро'))!.trigger('click')
    await flushPromises()
    expect(api.mapOptions.renderSegments.value.filter(s => s.metroRoute)).toHaveLength(2)
    expect(api.mapOptions.renderSegments.value.some(s => !s.metroRoute && s.activity === 'metro')).toBe(true)
    await button(wrapper, 'Применить').trigger('click')
    await flushPromises()
    expect(api.correctActivities.mock.calls[0][0]).toMatchObject({
      additions: [expect.objectContaining({ activity: 'metro', startedAt: b.tsUtc, endedAt: c.tsUtc })],
      removals: [],
    })
  }
  finally { wrapper.unmount() }
})

function journeyFixes() {
  return ['R05', 'R08', 'R11', 'R14', 'R17'].map((code, i) => {
    const s = taipei.lines.flatMap(l => l.stations).find(s => s.name.startsWith(`${code} `))!

    return {
      ...points[i],
      lat: s.latitude,
      lng: s.longitude,
      tsUtc: start + 360_000 * i,
      speed: null,
      activity: 'unknown' as const,
    }
  })
}

it('opens the first finding once, previews a whole journey, undoes it, then sends all route keys in one batch', async () => {
  const fixes = journeyFixes()
  api.getDay.mockImplementation(async () => structuredClone({ ...data, points: fixes }))
  const wrapper = await setup(undefined, { reviewOnOpen: true })

  try {
    await vi.waitFor(() => expect(wrapper.find('.metro-journey').exists()).toBe(true), { timeout: 8000 })
    expect(wrapper.findAll('.quality-issue')).toHaveLength(1)
    expect(wrapper.findAll('.metro-leg')).toHaveLength(4)
    expect(wrapper.findAll('.metro-option')).toHaveLength(5)
    expect(api.mapOptions.t.value).toBe(start)
    expect(api.mapOptions.gapConnection?.value?.[1]).toEqual([fixes[1].lng, fixes[1].lat])
    expect(api.analyzeQualityIssue).not.toHaveBeenCalled()
    const preview = async () => {
      await button(wrapper, 'Посмотреть поездку на карте').trigger('click')
      await flushPromises()
      expect(wrapper.find('.metro-journey').exists()).toBe(false)
      expect(api.mapOptions.renderSegments.value.filter(s => s.metroRoute)).toHaveLength(4)
      expect(api.mapOptions.t.value).toBe(start + 180_000)
      expect(api.mapOptions.gapConnection?.value).toBeUndefined()
      expect(api.mapOptions.dayData.value?.rawPoints).toHaveLength(5)
      expect(api.fitMetroRoute.mock.calls.at(-1)?.[1]).toHaveLength(3)
      expect(api.correctActivities).not.toHaveBeenCalled()
    }
    await preview()
    await button(wrapper, 'Отменить расчёт пути метро').trigger('click')
    await flushPromises()
    expect(api.mapOptions.renderSegments.value.some(s => s.metroRoute)).toBe(false)
    await button(wrapper, 'Проверить участки · 1').trigger('click')
    await preview()
    await button(wrapper, 'Применить').trigger('click')
    await flushPromises()
    expect(api.correctActivities).toHaveBeenCalledTimes(1)
    const { additions, removals } = api.correctActivities.mock.calls[0][0]
    expect(removals).toEqual([])
    expect(additions).toHaveLength(4)

    for (const [i, leg] of additions.entries()) {
      expect(leg).toMatchObject({ activity: 'metro', startedAt: fixes[i].tsUtc, endedAt: fixes[i + 1].tsUtc, metroRouteKey: expect.any(String) })
      expect(leg).not.toHaveProperty('metroRoute')
    }

    expect(wrapper.find('.metro-journey').exists()).toBe(false)
    expect(api.analyzeQualityIssue).not.toHaveBeenCalled()
  }
  finally { wrapper.unmount() }
})

it.each([true, false])('checks only the weak Singapore arrival with batch AI and previews both EW gaps on request (AI agrees %s)', async (agrees) => {
  const { annotateTrackPoints } = await import('@limiteddissolve/track-processing')
  const { matchMetroGap } = await import('@limiteddissolve/track-processing/src/metro-catalog')
  const timeZone = 'Asia/Singapore'
  const arrival = Date.parse('2026-11-12T16:01:31.587+08:00')
  const departure = arrival - 89_297
  const cityHall = {
    ...points[0],
    tsUtc: departure - 72_183,
    lat: 1.292933,
    lng: 103.852609,
    accuracy: 52.4,
    speed: null,
    activity: 'unknown' as const,
  }
  const raffles = {
    ...cityHall,
    tsUtc: cityHall.tsUtc - 73_557,
    lat: 1.284067,
    lng: 103.851459,
    accuracy: 7,
  }
  const support = { ...cityHall, tsUtc: cityHall.tsUtc + 6666, accuracy: 26.174 }
  const onward = { ...cityHall, tsUtc: departure, accuracy: 5 }
  const bugis = {
    ...cityHall,
    tsUtc: arrival,
    lat: 1.300627,
    lng: 103.855839,
    accuracy: 23.7,
  }
  const platform = [support]

  for (let tsUtc = support.tsUtc + 3000; tsUtc < departure; tsUtc += 3000)
    platform.push({ ...onward, tsUtc })

  // Each recording has its own cached analysis, even when times are identical.
  const raw = [raffles, cityHall, ...platform, onward, bugis].map(p => ({ ...p, clientPointId: `sg-${agrees}-${p.tsUtc}` }))
  const { sessionId } = cityHall
  const walkStart = Math.floor(arrival / 1000) * 1000
  const corrections = [
    {
      id: 'stop',
      sessionId,
      startedAt: cityHall.tsUtc,
      endedAt: support.tsUtc,
      activity: 'still' as const,
      createdAt: start,
    },
    {
      id: 'walk',
      sessionId,
      startedAt: walkStart,
      endedAt: walkStart + 59_000,
      activity: 'walk' as const,
      createdAt: start + 1,
    },
  ]
  const fixes = annotateTrackPoints(raw, [], corrections)
  const eastWest = matchMetroGap(raffles, { ...cityHall, accuracy: support.accuracy }).find(route => route.lines[0] === 'EW')!
  api.getDay.mockImplementation(async () => structuredClone({ ...data, points: fixes, corrections, timeZone }))
  api.analyzeQualityIssue.mockResolvedValue(agrees
    ? { action: null, affectedFixes: 0, reason: 'Линия EW', metroRouteKey: eastWest.key }
    : { action: null, affectedFixes: 0, reason: 'Недостаточно данных', insufficient: true })
  const wrapper = await setup(undefined, { reviewOnOpen: true, timeZone })

  try {
    await vi.waitFor(() => expect(wrapper.get('.metro-journey').text()).toContain('EW · Raffles Place → Bugis'), { timeout: 8000 })
    expect(wrapper.findAll('.metro-leg')).toHaveLength(2)
    expect(api.analyzeQualityIssue).not.toHaveBeenCalled()
    await button(wrapper, 'Проверить все с ИИ · 1').trigger('click')
    await flushPromises()
    expect(api.analyzeQualityIssue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      dayUtc: '2026-11-12',
      timeZone,
      sessionId,
      startedAt: raffles.tsUtc,
      endedAt: cityHall.tsUtc,
      metroGap: true,
    }))
    expect(wrapper.get('.metro-journey').text().includes('ИИ не подтвердил часть пути')).toBe(!agrees)
    expect(wrapper.get('.metro-leg').text()).toContain('GPS уточнил позицию через 7 с')
    expect(api.mapOptions.renderSegments.value.some(s => s.metroRoute)).toBe(false)
    await button(wrapper, 'Посмотреть поездку на карте').trigger('click')
    await flushPromises()
    expect(api.mapOptions.renderSegments.value.filter(s => s.metroRoute)).toMatchObject([
      { t0: raffles.tsUtc, t1: cityHall.tsUtc, metroRoute: { key: eastWest.key, lines: ['EW'] } },
      { t0: departure, t1: arrival, metroRoute: { lines: ['EW'] } },
    ])
    expect(api.mapOptions.dayData.value?.corrections?.filter(c => !c.metroRoute)).toEqual(corrections)
    expect(api.correctActivities).not.toHaveBeenCalled()
  }
  finally { wrapper.unmount() }
})

it('removes a saved journey as a single reversible batch', async () => {
  const fixes = journeyFixes()
  const { matchMetroGap } = await import('@limiteddissolve/track-processing/src/metro-catalog')
  const corrections = fixes.slice(0, -1).map((fix, i) => ({
    id: `saved-${i}`,
    sessionId: fix.sessionId,
    startedAt: fix.tsUtc,
    endedAt: fixes[i + 1].tsUtc,
    activity: 'metro',
    metroRoute: matchMetroGap(fix, fixes[i + 1]).find(route => route.lines[0] === 'R')!,
    createdAt: start,
  }))
  api.getDay.mockImplementation(async () => structuredClone({ ...data, points: fixes, corrections }))
  const wrapper = await setup()

  try {
    await vi.waitFor(() => expect(wrapper.text()).toContain('Журнал · 1'))
    await button(wrapper, 'Журнал · 1').trigger('click')
    await button(wrapper, 'Убрать расчёт всей поездки').trigger('click')
    await flushPromises()
    expect(wrapper.find('.metro-journey').exists()).toBe(false)
    expect(api.correctActivities).not.toHaveBeenCalled()
    expect(api.mapOptions.renderSegments.value.some(s => s.metroRoute)).toBe(false)
    await button(wrapper, 'Применить').trigger('click')
    await flushPromises()
    expect(api.correctActivities).toHaveBeenCalledWith(expect.objectContaining({
      additions: [],
      removals: corrections.map(c => c.id),
    }))
  }
  finally { wrapper.unmount() }
})

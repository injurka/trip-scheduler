import type { DayData, DayPoint } from '../src/components/04.features/day-track-player/models/types'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useDayTrackData } from '../src/components/04.features/day-track-player/composables/use-day-track-data'
import ActivityEditor from '../src/components/04.features/day-track-player/ui/day-track-activity-editor.vue'
import PointPopup from '../src/components/04.features/day-track-player/ui/day-track-point-popup.vue'

vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))

const api = vi.hoisted(() => ({
  getDay: vi.fn(),
  getTripDay: vi.fn(),
  getTripDaySummary: vi.fn(),
  deletePoint: vi.fn(),
  correctActivity: vi.fn(),
  removeCorrection: vi.fn(),
  stage: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('~/shared/services/database/tracking.service', () => ({ trackingService: api }))
vi.mock('~/shared/services/tracking/geotrack-client', () => ({ deleteStoredPoint: vi.fn() }))
const time = Date.parse('2026-11-10T13:00:00Z')
const points: DayPoint[] = [0, 60_000, 120_000].map(offset => ({
  clientPointId: `point-${offset}`,
  tsUtc: time + offset,
  sessionId: 'session-a',
  lat: 54,
  lng: 48,
  speed: 14,
  accuracy: 7,
  activity: 'walk',
}))
const data: DayData = {
  points,
  rawPoints: points,
  segments: [{
    id: 's',
    sessionId: 'session-a',
    startedAt: time,
    endedAt: time + 120_000,
    activity: 'walk',
    confidence: 0.8,
    geometry: [],
    distanceM: 100,
    pointCount: 3,
  }],
  corrections: [{
    id: 'correction',
    sessionId: 'session-a',
    startedAt: time,
    endedAt: time + 60_000,
    activity: 'vehicle',
    createdAt: time,
  }],
}
const wrapperOptions = {
  props: {
    stageCorrection: api.stage,
    removeCorrection: api.remove,
    visible: false,
    initialTime: time + 60_000,
    dayData: data,
  },
  global: {
    stubs: {
      KitDialogWithClose: defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }),
      TrackDateTimeField: defineComponent({ props: ['modelValue'], emits: ['update:modelValue'], setup: (props, { emit }) => () => h('input', { value: props.modelValue, onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value) }) }),
      KitBtn: defineComponent({ setup: (_, { slots, attrs }) => () => h('button', attrs, slots.default?.()) }),
      KitRadioGroup: defineComponent({ emits: ['update:modelValue'], setup: (_, { emit }) => () => h('button', { 'type': 'button', 'data-test': 'vehicle', 'onClick': () => emit('update:modelValue', 'vehicle') }, 'Авто') }),
    },
  },
}

beforeEach(() => {
  api.stage.mockReset().mockResolvedValue(undefined)
  api.remove.mockReset().mockResolvedValue(undefined)
  api.getDay.mockClear()
  api.getTripDay.mockReset()
  api.deletePoint.mockReset().mockResolvedValue({ success: true })
  api.correctActivity.mockReset().mockResolvedValue({ success: true })
  api.removeCorrection.mockReset().mockResolvedValue({ success: true })
})

it('converts local Samara time to UTC for the correct session', async () => {
  const wrapper = mount(ActivityEditor, wrapperOptions)
  await wrapper.setProps({ visible: true })
  const inputs = wrapper.findAll<HTMLInputElement>('input:not([type=checkbox])')
  expect(inputs[0].element.value).toBe('10.11.2026 17:00:00')
  expect(inputs[1].element.value).toBe('10.11.2026 17:02:00')
  await inputs[0].setValue('10.11.2026 17:00:10')
  await inputs[1].setValue('10.11.2026 17:01:30')
  await wrapper.findAll('[role=radio]').find(button => button.text() === 'Авто')!.trigger('click')
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('form').attributes('aria-busy')).toBe('false'))
  expect(api.stage.mock.calls[0]).toEqual([{ sessionId: 'session-a', startedAt: time + 10_000, endedAt: time + 90_000, activity: 'vehicle' }])
  expect(api.correctActivity).not.toHaveBeenCalled()
  expect(api.stage).toHaveBeenCalledOnce()
  expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false])
  wrapper.unmount()
})

const segmentStart = time + 91_587
const segmentEnd = time + 150_682

it.each([
  { edit: 'activity only', startedAt: segmentStart, endedAt: segmentEnd },
  { edit: 'activity and start time', startedAt: time + 95_000, endedAt: segmentEnd },
  { edit: 'activity and end time', startedAt: segmentStart, endedAt: time + 145_000 },
])('preserves untouched GPS boundaries after a metro gap when changing $edit', async ({ edit, startedAt, endedAt }) => {
  const dayData: DayData = {
    timeZone: 'Europe/Moscow',
    points: [time, segmentStart, segmentEnd].map((tsUtc, i) => ({ ...points[i], tsUtc })),
    segments: [
      { ...data.segments[0], id: 'gap', activity: 'metro', endedAt: segmentStart },
      { ...data.segments[0], activity: 'vehicle', startedAt: segmentStart, endedAt: segmentEnd },
    ],
  }
  const wrapper = mount(ActivityEditor, { ...wrapperOptions, props: { ...wrapperOptions.props, initialTime: time + 120_000, dayData } })
  await wrapper.setProps({ visible: true })
  const [start, end] = wrapper.findAll<HTMLInputElement>('input:not([type=checkbox])')
  expect(start.element.value).toBe('10.11.2026 16:01:31')
  expect(end.element.value).toBe('10.11.2026 16:02:30')

  if (edit === 'activity and start time')
    await start.setValue('10.11.2026 16:01:35')

  if (edit === 'activity and end time')
    await end.setValue('10.11.2026 16:02:25')

  await wrapper.findAll('[role=radio]').find(button => button.text() === 'Пешком')!.trigger('click')
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('form').attributes('aria-busy')).toBe('false'))
  expect(api.stage).toHaveBeenCalledWith({ sessionId: 'session-a', startedAt, endedAt, activity: 'walk' })
  wrapper.unmount()
})

it('resets exact bounds when switching to a session with two points in the same second', async () => {
  const session = [time + 123, time + 789].map((tsUtc, i) => ({ ...points[i], tsUtc, sessionId: 'session-b' }))
  const dayData = { ...data, rawPoints: [...points, ...session] }
  const wrapper = mount(ActivityEditor, {
    props: { ...wrapperOptions.props, dayData },
    global: { stubs: { ...wrapperOptions.global.stubs, KitDropdown: true } },
  })
  await wrapper.setProps({ visible: true })
  wrapper.getComponent({ name: 'KitDropdown' }).vm.$emit('update:modelValue', 'session-b')
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('form').attributes('aria-busy')).toBe('false'))
  expect(api.stage).toHaveBeenCalledWith({ sessionId: 'session-b', startedAt: session[0].tsUtc, endedAt: session[1].tsUtc, activity: 'vehicle' })
  wrapper.unmount()
})

it.each([['Метро', 'metro'], ['Судно', 'ship'], ['Самолёт', 'plane'], ['Канатная дорога', 'cable_car'], ['Мото', 'moto'], ['Автобус', 'bus']])('offers %s as a manual activity', async (label, activity) => {
  const wrapper = mount(ActivityEditor, wrapperOptions)
  await wrapper.setProps({ visible: true })
  await wrapper.findAll('[role=radio]').find(button => button.text() === label)!.trigger('click')
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(api.stage).toHaveBeenCalledWith(expect.objectContaining({ activity })))
  wrapper.unmount()
})

it('stages cancellation of a saved correction without a server request', async () => {
  const wrapper = mount(ActivityEditor, wrapperOptions)
  await wrapper.setProps({ visible: true })
  expect(wrapper.find('.correction-row').exists()).toBe(false)
  await wrapper.get('[aria-expanded]').trigger('click')
  expect(wrapper.get('[aria-expanded]').attributes('aria-expanded')).toBe('true')
  await wrapper.findAll('button').find(button => button.text() === 'Отменить')!.trigger('click')
  expect(api.remove.mock.calls[0]).toEqual(['correction'])
  expect(api.removeCorrection).not.toHaveBeenCalled()
  await wrapper.setProps({ visible: false })
  await wrapper.setProps({ visible: true })
  expect(wrapper.find('.correction-row').exists()).toBe(false)
  wrapper.unmount()
})

it('keeps canonical server labels and confidence instead of classifying the day again in the browser', async () => {
  const effectivePoints = Array.from({ length: 40 }, (_, i) => ({
    ...points[0],
    tsUtc: time + i * 5_000,
    lng: 48 + i * 0.00063,
    activity: 'bike',
    recordedActivity: 'walk',
    activityConfidence: 1,
    activitySource: 'manual',
  }))
  api.getDay.mockResolvedValue({ points: effectivePoints, corrections: [], segments: [{ ...data.segments[0], activity: 'bike', activitySource: 'manual', confidence: 1 }] })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] })
  await router.push('/?day=2026-11-10')
  await router.isReady()
  let result: ReturnType<typeof useDayTrackData> | undefined
  const wrapper = mount(defineComponent({
    setup() {
      result = useDayTrackData()

      return () => h('div')
    },
  }), { global: { plugins: [router] } })
  await flushPromises()
  expect(result?.dayData.value?.segments[0].activity).toBe('bike')
  expect(result?.dayData.value?.points[0].activityConfidence).toBe(1)
  expect(result?.dayData.value?.rawPoints?.[0].recordedActivity).toBe('walk')
  wrapper.unmount()
})

it('corrects a single final GPS fix without inventing an end time, including milliseconds', async () => {
  const fix = { ...points[0], tsUtc: time + 123 }
  const wrapper = mount(ActivityEditor, { ...wrapperOptions, props: { ...wrapperOptions.props, initialTime: fix.tsUtc, dayData: { points: [fix], segments: [], corrections: [] } } })
  await wrapper.setProps({ visible: true })
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('form').attributes('aria-busy')).toBe('false'))
  expect(api.stage.mock.calls[0]).toEqual([expect.objectContaining({ startedAt: fix.tsUtc, endedAt: fix.tsUtc, point: true })])
  expect(wrapper.find('[role=alert]').exists()).toBe(false)
  wrapper.unmount()
})

it('loads shared trip data instead of a guest personal endpoint and blocks deletion in view-only mode', async () => {
  api.getTripDay.mockResolvedValue({ ...data, canEdit: false })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] })
  await router.push('/?shareSlug=shared-day')
  await router.isReady()
  let result!: ReturnType<typeof useDayTrackData>
  const wrapper = mount(defineComponent({
    setup() {
      result = useDayTrackData({ tripId: ref('trip'), dayUtcProp: ref('2026-11-10') })

      return () => h('div')
    },
  }), { global: { plugins: [router] } })
  await flushPromises()
  expect(api.getTripDay).toHaveBeenCalledWith(
    'trip',
    '2026-11-10',
    'shared-day',
    undefined,
  )
  expect(api.getTripDaySummary).toHaveBeenCalledWith('trip', '2026-11-10', 'shared-day')
  expect(api.getDay).not.toHaveBeenCalled()
  expect(result.dayData.value?.points.length).toBeGreaterThan(0)
  await result.handleDeletePoint(points[0])
  expect(api.deletePoint).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('hides point mutations from visitors while preserving point information and copying', () => {
  const wrapper = mount(PointPopup, {
    props: {
      readonly: true,
      selectedPoint: { point: points[0], index: 1, total: 3 },
      timezoneMode: 'track',
      formattedTime: '13:00:00',
      isCopied: false,
      isDeleting: false,
      statusBadge: null,
    },
  })
  expect(wrapper.find('[aria-label="Удалить точку"]').exists()).toBe(false)
  expect(wrapper.find('[aria-label="Исправить движение"]').exists()).toBe(false)
  expect(wrapper.find('.coords-card').exists()).toBe(true)
  expect(wrapper.text()).toContain('13:00:00')
  wrapper.unmount()
})

it('paints busy feedback before staging and ignores duplicate submissions', async () => {
  let paint!: FrameRequestCallback
  const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    paint = callback

    return 1
  })
  const wrapper = mount(ActivityEditor, wrapperOptions)

  try {
    await wrapper.setProps({ visible: true })
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('form').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[role="status"]').text()).toBe('Добавляем…')
    expect(api.stage).not.toHaveBeenCalled()
    await wrapper.get('form').trigger('submit')
    expect(frame).toHaveBeenCalledOnce()
    paint(performance.now())
    await vi.waitFor(() => expect(api.stage).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(wrapper.get('form').attributes('aria-busy')).toBe('false'))
    expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false])
  }
  finally {
    wrapper.unmount()
    frame.mockRestore()
  }
})
it('restores the form after validation fails and allows retrying', async () => {
  const wrapper = mount(ActivityEditor, wrapperOptions)
  await wrapper.setProps({ visible: true })
  const inputs = wrapper.findAll<HTMLInputElement>('input:not([type=checkbox])')
  await inputs[1].setValue('10.11.2026 16:00:00')
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('[role="alert"]').text()).toContain('позже начала'))
  expect(wrapper.get('form').attributes('aria-busy')).toBe('false')
  expect(api.stage).not.toHaveBeenCalled()
  expect(wrapper.emitted('update:visible')).toBeUndefined()
  await inputs[1].setValue('10.11.2026 17:02:00')
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(api.stage).toHaveBeenCalledOnce())
  wrapper.unmount()
})

it('does not stage a correction after the editor is unmounted before processing', async () => {
  let paint!: FrameRequestCallback
  const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    paint = callback

    return 1
  })
  const wrapper = mount(ActivityEditor, wrapperOptions)

  try {
    await wrapper.setProps({ visible: true })
    await wrapper.get('form').trigger('submit')
    wrapper.unmount()
    paint(performance.now())
    await new Promise(resolve => setTimeout(resolve, 0))
    await flushPromises()
    expect(api.stage).not.toHaveBeenCalled()
  }
  finally { frame.mockRestore() }
})

it('keeps the editor busy until the parent worker result is ready', async () => {
  let resolve!: () => void
  api.stage.mockReturnValue(new Promise<void>((r) => {
    resolve = r
  }))
  const wrapper = mount(ActivityEditor, wrapperOptions)
  await wrapper.setProps({ visible: true })
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(api.stage).toHaveBeenCalledOnce())
  expect(wrapper.get('form').attributes('aria-busy')).toBe('true')
  expect(wrapper.find('.pending-spinner').element.tagName).toBe('SPAN')
  expect(wrapper.emitted('update:visible')).toBeUndefined()
  resolve()
  await vi.waitFor(() => expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false]))
  wrapper.unmount()
})
it('keeps the form open and restores retry after background processing fails', async () => {
  api.stage.mockRejectedValueOnce(new Error('Не удалось пересчитать трек'))
  const wrapper = mount(ActivityEditor, wrapperOptions)
  await wrapper.setProps({ visible: true })
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('[role="alert"]').text()).toContain('пересчитать'))
  expect(wrapper.get('form').attributes('aria-busy')).toBe('false')
  expect(wrapper.emitted('update:visible')).toBeUndefined()
  api.stage.mockResolvedValue(undefined)
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false]))
  wrapper.unmount()
})

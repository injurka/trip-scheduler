import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, Teleport } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { focusActivity } from '../src/renderer/components/04.features/trip-info/trip-plan/lib/focus-activity'
import { useNoteNavigation } from '../src/renderer/components/04.features/trip-info/trip-sections/notes-section/composables/use-note-navigation'
import { useTripDayPreview } from '../src/renderer/components/05.modules/trip-info/composables/use-trip-day-preview'
import { useTripLinkPreview } from '../src/renderer/components/05.modules/trip-info/composables/use-trip-link-preview'
import { useCurrentTime } from '../src/renderer/shared/composables/use-current-time'
import { useFullscreenBackground } from '../src/renderer/shared/composables/use-fullscreen-background'

const wrappers: ReturnType<typeof mount>[] = []
afterEach(() => {
  wrappers.forEach(wrapper => wrapper.unmount())
  wrappers.length = 0
  document.body.innerHTML = ''
  document.body.style.overflow = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('trip link preview', () => {
  const external = 'https://example.org/path?route=1#garden'

  function clickLink(href: string, options: MouseEventInit = {}, download = false) {
    const preview = useTripLinkPreview()
    const root = document.createElement('div')
    const link = document.createElement('a')
    link.href = href

    if (download)
      link.download = 'file'

    const label = document.createElement('strong')
    root.append(link)
    link.append(label)
    root.addEventListener('click', preview.handleLinkClick, true)
    const followLink = vi.fn((event: Event) => event.preventDefault())
    link.addEventListener('click', followLink)
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...options }))

    return { ...preview, followLink }
  }

  it('previews the original URL when clicking nested link text without activating the parent', () => {
    const { previewUrl, previewVisible, followLink } = clickLink(external)
    expect(previewVisible.value).toBe(true)
    expect(previewUrl.value?.href).toBe(external)
    expect(followLink).not.toHaveBeenCalled()
  })

  it.each(['www.gardensbythebay.com.sg', 'gardensbythebay.com.sg'])('opens %s directly without a blocked iframe', (host) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const href = `https://${host}/en/plan-your-visit/getting-here.html#map`
    const { previewVisible, previewUrl, followLink } = clickLink(href)
    expect(previewVisible.value).toBe(false)
    expect(previewUrl.value).toBeUndefined()
    expect(followLink).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledExactlyOnceWith(href, '_blank', 'noopener,noreferrer')
  })

  it.each(['#trip-document=trips%2Fa%2Fdocuments%2Fb', '/trip/other', 'mailto:test@example.org', 'tel:123', 'https://user:pass@example.org'])('leaves %s untouched', (href) => {
    const { previewVisible, followLink } = clickLink(href)
    expect(previewVisible.value).toBe(false)
    expect(followLink).toHaveBeenCalledOnce()
  })

  it('preserves download and browser shortcuts', () => {
    for (const options of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])
      expect(clickLink(external, options).previewVisible.value).toBe(false)

    expect(clickLink(external, {}, true).previewVisible.value).toBe(false)
  })
})

describe('fullscreen route isolation', () => {
  it('suspends the background, keeps teleported controls accessible, restores state and scroll on exit and unmount', async () => {
    const root = document.createElement('div')
    root.id = 'app'
    root.style.contentVisibility = 'visible'
    root.style.containIntrinsicSize = 'auto 900px'
    document.body.append(root)
    document.body.style.overflow = 'auto'
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({ width: 390, height: 2400 } as DOMRect)
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 680 })
    const fullscreen = ref(false)
    const wrapper = mount(defineComponent({
      setup() {
        useFullscreenBackground(fullscreen)

        return () => h(Teleport, { to: 'body', disabled: !fullscreen.value }, h('button', 'Маршрут'))
      },
    }), { attachTo: root })
    wrappers.push(wrapper)
    fullscreen.value = true
    await nextTick()
    expect(root.style.contentVisibility).toBe('hidden')
    expect(root.style.containIntrinsicSize).toBe('390px 2400px')
    expect(root.inert).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.body.querySelector('button')?.closest('#app')).toBeNull()
    fullscreen.value = false
    await nextTick()
    await nextTick()
    expect(root.style.contentVisibility).toBe('visible')
    expect(root.style.containIntrinsicSize).toBe('auto 900px')
    expect(root.inert).toBeFalsy()
    expect(document.body.style.overflow).toBe('auto')
    expect(scroll).toHaveBeenCalledWith({ left: 0, top: 680, behavior: 'instant' })
    fullscreen.value = true
    await nextTick()
    wrapper.unmount()
    wrappers.length = 0
    expect(root.style.contentVisibility).toBe('visible')
    expect(root.inert).toBeFalsy()
    expect(document.body.style.overflow).toBe('auto')
  })
})

describe('live date and booking clock', () => {
  it('updates over midnight and on foreground return, then cleans up', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(
      2026,
      10,
      8,
      23,
      59,
      55,
    ))
    let clock: ReturnType<typeof useCurrentTime> | undefined
    const wrapper = mount(defineComponent({
      setup() {
        clock = useCurrentTime()

        return () => h('div')
      },
    }))
    wrappers.push(wrapper)
    vi.advanceTimersByTime(15_000)
    expect(clock!.value.getDate()).toBe(9)
    vi.setSystemTime(new Date(
      2026,
      10,
      10,
      12,
    ))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(clock!.value.getDate()).toBe(10)
    wrapper.unmount()
    wrappers.length = 0
    vi.setSystemTime(new Date(
      2026,
      10,
      11,
      12,
    ))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(clock!.value.getDate()).toBe(10)
    expect(vi.getTimerCount()).toBe(0)
  })
})

it('keeps the activity header visible after layout shifts until the user scrolls', () => {
  vi.useFakeTimers()
  const card = document.createElement('article')
  document.body.append(card)
  let top = 1200
  let resize = () => {}
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) {
      resize = callback
    }

    observe() {}
    disconnect() { resize = () => {} }
  })
  vi.spyOn(card, 'getBoundingClientRect').mockImplementation(() => new DOMRect(
    0,
    top,
    300,
    1600,
  ))
  const scroll = vi.spyOn(card, 'scrollIntoView').mockImplementation(() => {
    top = 72
  })

  try {
    const clear = focusActivity(card)
    expect(scroll).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' })
    expect(card.classList.contains('highlight-pulse')).toBe(true)
    top += 450
    resize()
    vi.advanceTimersByTime(32)
    expect(top).toBe(72)
    top += 80
    resize()
    window.dispatchEvent(new Event('wheel'))
    vi.advanceTimersByTime(2000)
    expect(top).toBe(152)
    expect(card.classList.contains('highlight-pulse')).toBe(false)
    clear()
  }
  finally {
    vi.unstubAllGlobals()
  }
})

it('restores note selection through history and only leaves notes on explicit day navigation', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/trip', component: { render: () => null } }],
  })
  await router.push('/trip?section=notes#note-a')
  const files = ref<{ id: string }[]>([])
  const days = ref(['one', 'two'].map(id => ({
    id,
    tripId: 'trip',
    date: null,
    title: id,
    description: '',
    activities: [],
  })))
  const wrapper = mount(defineComponent({
    setup: () => ({ ...useNoteNavigation(files), ...useTripDayPreview(days, ref(true)) }),
    render: () => null,
  }), { global: { plugins: [router] } })
  wrappers.push(wrapper)
  const vm = wrapper.vm
  expect(vm.activeNoteId).toBeNull()
  files.value = [{ id: 'a' }, { id: 'b' }]
  expect(vm.activeNoteId).toBe('a')
  await vm.navigateToNote('b')
  await vm.navigateToNote('b')
  expect(router.currentRoute.value.fullPath).toBe('/trip?section=notes#note-b')
  router.back()
  await vi.waitFor(() => expect(vm.activeNoteId).toBe('a'))
  router.forward()
  await vi.waitFor(() => expect(vm.activeNoteId).toBe('b'))

  vm.resolveDay('День 01')?.navigate()
  vm.resolveDay('День 02')?.navigate()
  expect(vm.dayPreviewVisible).toBe(true)
  expect(vm.previewDay?.id).toBe('two')
  expect(router.currentRoute.value.fullPath).toBe('/trip?section=notes#note-b')
  vm.previewDays.pop()
  await vm.openPreviewDay()
  expect(vm.dayPreviewVisible).toBe(false)
  expect(router.currentRoute.value.fullPath).toBe('/trip?day=one&view=plan')
  router.back()
  await vi.waitFor(() => expect(vm.activeNoteId).toBe('b'))
})

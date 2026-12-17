import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import KitImageViewer from '../src/ui/kit-image-viewer.vue'
import KitViewerControls from '../src/ui/kit-viewer-controls.vue'

describe('kitImageViewer - quality change resets zoom', () => {
  const images = [
    {
      url: 'https://example.com/orig.jpg',
      variants: {
        small: 'https://example.com/small.jpg',
        medium: 'https://example.com/med.jpg',
        large: 'https://example.com/lg.jpg',
      },
    },
  ]

  it('resets transform when quality prop is changed', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 1000,
      height: 800,
      top: 0,
      left: 0,
      bottom: 800,
      right: 1000,
      x: 0,
      y: 0,
      toJSON: () => {},
    })

    const wrapper = mount(KitImageViewer, {
      props: {
        visible: true,
        images,
        currentIndex: 0,
        quality: 'large',
      },
      attachTo: document.body,
      global: {
        stubs: {
          Icon: true,
          ImageMetadataPanel: true,
          KitViewerTooltip: true,
        },
      },
    })

    const imgEl = document.querySelector('img.viewer-image') as HTMLImageElement
    expect(imgEl).not.toBeNull()

    // Double click to zoom to 2x
    imgEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 500, clientY: 400 }))
    await nextTick()

    expect(imgEl.style.transform).toContain('scale(2)')

    // Change quality prop
    await wrapper.setProps({ quality: 'small' })
    await nextTick()

    // Zoom must be reset to default (scale(1))
    expect((document.querySelector('img.viewer-image') as HTMLImageElement).style.transform).toBe('translate(0px, 0px) scale(1)')

    wrapper.unmount()
  })

  it('resets transform when quality is selected from controls dropdown', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 1000,
      height: 800,
      top: 0,
      left: 0,
      bottom: 800,
      right: 1000,
      x: 0,
      y: 0,
      toJSON: () => {},
    })

    const wrapper = mount(KitImageViewer, {
      props: {
        visible: true,
        images,
        currentIndex: 0,
      },
      attachTo: document.body,
      global: {
        stubs: {
          Icon: true,
          ImageMetadataPanel: true,
          KitViewerTooltip: true,
        },
      },
    })

    const imgEl = document.querySelector('img.viewer-image') as HTMLImageElement
    expect(imgEl).not.toBeNull()

    // Double click to zoom to 2x
    imgEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 500, clientY: 400 }))
    await nextTick()

    expect(imgEl.style.transform).toContain('scale(2)')

    // Find KitViewerControls component and emit update:quality
    const controls = wrapper.findComponent(KitViewerControls)
    expect(controls.exists()).toBe(true)
    controls.vm.$emit('update:quality', 'small')
    await nextTick()

    // Zoom must be reset to default (scale(1))
    expect((document.querySelector('img.viewer-image') as HTMLImageElement).style.transform).toBe('translate(0px, 0px) scale(1)')

    wrapper.unmount()
  })
})

describe('kitImageViewer - persistent close action', () => {
  it('keeps the close button available after the other controls become idle', async () => {
    vi.useFakeTimers()
    const wrapper = mount(KitImageViewer, {
      props: { visible: true, currentIndex: 0, images: [{ url: 'https://example.com/photo.jpg' }] },
      attachTo: document.body,
      global: { stubs: { Icon: true, ImageMetadataPanel: true } },
    })

    try {
      await vi.advanceTimersByTimeAsync(3500)
      await nextTick()

      const header = document.querySelector<HTMLElement>('.viewer-header')
      const close = document.querySelector<HTMLButtonElement>('.viewer-close-btn')
      expect(header?.style.display).toBe('none')
      expect(close?.closest('.viewer-header')).toBeNull()
      expect(close?.getAttribute('aria-label')).toBe('Закрыть просмотр')

      close?.click()
      expect(wrapper.emitted('update:visible')).toEqual([[false]])
      expect(wrapper.emitted('close')).toHaveLength(1)
    }
    finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })
})

describe('kitImageViewer - Escape isolation', () => {
  it('closes the image without passing Escape to the fullscreen gallery', async () => {
    const wrapper = mount(KitImageViewer, {
      props: { visible: true, currentIndex: 0, images: [{ url: 'https://example.com/photo.jpg' }] },
      attachTo: document.body,
      global: { stubs: { Icon: true, ImageMetadataPanel: true } },
    })
    const galleryEscape = vi.fn()
    window.addEventListener('keydown', galleryEscape)

    try {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.body.dispatchEvent(event)
      await nextTick()

      expect(wrapper.emitted('update:visible')).toEqual([[false]])
      expect(event.defaultPrevented).toBe(true)
      expect(galleryEscape).not.toHaveBeenCalled()

      await wrapper.setProps({ visible: false })
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(galleryEscape).toHaveBeenCalledOnce()
    }
    finally {
      window.removeEventListener('keydown', galleryEscape)
      wrapper.unmount()
    }
  })
})

describe('kitImageViewer - video playback', () => {
  it('uses the original video, isolates playback keys and removes inactive players', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const wrapper = mount(KitImageViewer, {
      props: {
        visible: true,
        currentIndex: 0,
        images: [
          { url: '/clip.mp4?token=test', mediaType: 'video', variants: { large: '/poster.jpg' } },
          { url: '/second.webm', mediaType: 'video' },
          { url: '/photo.jpg' },
        ],
      },
      attachTo: document.body,
      global: { stubs: { Icon: true, ImageMetadataPanel: true } },
    })
    try {
      await nextTick()
      const video = document.querySelector('video.viewer-video') as HTMLVideoElement
      expect(document.querySelectorAll('video.viewer-video')).toHaveLength(1)
      expect(video.getAttribute('src')).toBe('/clip.mp4?token=test')
      expect(video.style.transform).toBe('')
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
      expect(play).toHaveBeenCalledOnce()
      expect(wrapper.emitted('update:currentIndex')).toBeUndefined()
      video.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
      expect(wrapper.emitted('update:currentIndex')).toBeUndefined()
      await wrapper.setProps({ currentIndex: 1 })
      expect(pause).toHaveBeenCalled()
      expect(document.querySelectorAll('video.viewer-video')).toHaveLength(1)
      expect(document.querySelector('video.viewer-video')?.getAttribute('src')).toBe('/second.webm')
      await wrapper.setProps({ currentIndex: 2 })
      expect(document.querySelector('video.viewer-video')).toBeNull()
    }
    finally {
      wrapper.unmount()
      play.mockRestore()
      pause.mockRestore()
    }
  })
})

describe('kitImageViewer - UI visibility & arrow navigation', () => {
  const images = [
    { url: 'https://example.com/1.jpg' },
    { url: 'https://example.com/2.jpg' },
    { url: 'https://example.com/3.jpg' },
  ]

  it('keeps ArrowLeft and ArrowRight navigation working when hide UI button is focused', async () => {
    localStorage.removeItem('viewer-ui-visible-preference')
    const wrapper = mount(KitImageViewer, {
      props: { visible: true, currentIndex: 0, images },
      attachTo: document.body,
      global: { stubs: { Icon: true, ImageMetadataPanel: true } },
    })

    try {
      await nextTick()
      const hideBtn = document.querySelector('.control-buttons > .viewer-tooltip-wrapper .control-btn, .control-buttons .control-btn') as HTMLButtonElement
      expect(hideBtn).not.toBeNull()

      hideBtn.focus()
      hideBtn.click()
      await nextTick()

      expect(document.querySelector('.slide-wrapper')?.classList.contains('is-ui-hidden')).toBe(true)

      hideBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
      await nextTick()
      expect(wrapper.emitted('update:currentIndex')).toEqual([[1]])

      await wrapper.setProps({ currentIndex: 1 })
      hideBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }))
      await nextTick()
      expect(wrapper.emitted('update:currentIndex')).toEqual([[1], [0]])

      // Space on focused button should not trigger viewer next()
      hideBtn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
      await nextTick()
      expect(wrapper.emitted('update:currentIndex')).toEqual([[1], [0]])
    }
    finally {
      wrapper.unmount()
      localStorage.removeItem('viewer-ui-visible-preference')
    }
  })

  it('persists hidden UI state across close/reopen and across viewer remounts', async () => {
    localStorage.removeItem('viewer-ui-visible-preference')
    const wrapper = mount(KitImageViewer, {
      props: { visible: true, currentIndex: 0, images },
      attachTo: document.body,
      global: { stubs: { Icon: true, ImageMetadataPanel: true } },
    })

    try {
      await nextTick()
      const hideBtn = document.querySelector('.control-buttons .control-btn') as HTMLButtonElement
      hideBtn.click()
      await nextTick()

      expect(document.querySelector('.slide-wrapper')?.classList.contains('is-ui-hidden')).toBe(true)

      // Close and reopen the same viewer instance
      await wrapper.setProps({ visible: false })
      await nextTick()
      await wrapper.setProps({ visible: true })
      await nextTick()

      expect(document.querySelector('.slide-wrapper')?.classList.contains('is-ui-hidden')).toBe(true)
      wrapper.unmount()

      // Remount a fresh viewer instance
      const reopened = mount(KitImageViewer, {
        props: { visible: true, currentIndex: 0, images },
        attachTo: document.body,
        global: { stubs: { Icon: true, ImageMetadataPanel: true } },
      })
      try {
        await nextTick()
        expect(document.querySelector('.slide-wrapper')?.classList.contains('is-ui-hidden')).toBe(true)
      }
      finally {
        reopened.unmount()
      }
    }
    finally {
      if (wrapper.exists())
        wrapper.unmount()
      localStorage.removeItem('viewer-ui-visible-preference')
    }
  })
})

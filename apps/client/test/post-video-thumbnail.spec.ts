import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import PostVideoThumbnail from '../src/renderer/components/05.modules/post/ui/shared/post-video-thumbnail.vue'

let intersect: (entries: { isIntersecting: boolean }[]) => void
vi.mock('@vueuse/core', () => ({
  useIntersectionObserver: (_target: unknown, callback: typeof intersect) => {
    intersect = callback
  },
}))
vi.mock('~/shared/lib/url', () => ({ resolveApiUrl: (url: string) => url }))

it('loads the poster alone and limits fallback video loading to nearby items', async () => {
  const wrapper = mount(PostVideoThumbnail, { props: { src: '/movie.mp4', poster: '/poster.webp' } })
  expect(wrapper.get('img').attributes('src')).toBe('/poster.webp')
  expect(wrapper.find('video').exists()).toBe(false)
  intersect([{ isIntersecting: false }])
  await wrapper.get('img').trigger('error')
  expect(wrapper.find('video').exists()).toBe(false)
  intersect([{ isIntersecting: true }])
  await nextTick()
  const video = wrapper.get('video')
  await video.trigger('loadeddata')
  expect(video.classes()).toContain('is-ready')
  expect(video.attributes('preload')).toBe('none')
  wrapper.unmount()
})

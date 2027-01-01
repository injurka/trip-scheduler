import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import KitImageViewer from '~/components/01.kit/kit-image-viewer/ui/kit-image-viewer.vue'
import { setForcedOffline } from '~/shared/lib/connectivity'

const lookup = vi.hoisted(() => vi.fn())
vi.mock('~/shared/lib/offline-cache', () => ({
  getOfflineAccountId: () => 'alice',
  createOfflineMediaLookup: () => vi.fn(),
  getOfflineImageUrl: lookup,
}))
vi.mock('~/shared/services/trpc/trpc.service', () => ({ trpc: {} }))
vi.mock('~/components/01.kit/kit-map', () => ({ KitMap: {} }))
vi.mock('@limiteddissolve/kit-image-viewer', () => ({
  KitImageViewer: {
    name: 'BaseViewer',
    props: ['resolveUrl'],
    emits: ['visibleUrlsChange'],
    render: () => null,
  },
}))

afterEach(() => {
  setForcedOffline(false)
  vi.restoreAllMocks()
  lookup.mockReset()
})

it.each(['small', 'medium', 'large', 'original'])('opens the saved %s photo without falling back to the network', async (quality) => {
  setForcedOffline(true)
  const resolveUrl = vi.fn((url: string) => `https://example.test/${url}`)
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  lookup.mockImplementation(async (url: string) => url === quality ? 'blob:saved' : null)
  const wrapper = mount(KitImageViewer, {
    props: {
      visible: true,
      images: [
        { url: 'original', variants: { small: 'small', medium: 'medium', large: 'large' } },
        { url: 'unrelated' },
      ],
      resolveUrl,
    },
  })

  try {
    const viewer = wrapper.getComponent({ name: 'BaseViewer' })
    const resolve = viewer.props('resolveUrl') as (url: string) => string
    viewer.vm.$emit('visibleUrlsChange', ['large', 'small'])
    expect(resolve('large')).toBe('')
    await flushPromises()
    expect(resolve('large')).toBe('blob:saved')
    expect(resolve('small')).toBe('blob:saved')
    expect(resolve('unrelated')).toBe('')
    expect(resolveUrl).not.toHaveBeenCalled()
    expect(lookup).toHaveBeenCalledTimes(4)
    viewer.vm.$emit('visibleUrlsChange', [])
    expect(revoke).toHaveBeenCalledWith('blob:saved')
    setForcedOffline(false)
    expect(resolve('large')).toBe('https://example.test/large')
  }
  finally {
    wrapper.unmount()
  }
})

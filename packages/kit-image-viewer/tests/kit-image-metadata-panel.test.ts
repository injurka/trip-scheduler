import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ImageMetadataPanel from '../src/ui/kit-image-metadata-panel.vue'

const stubs = {
  Icon: { template: '<i />' },
  KitViewerTooltip: { template: '<div><slot /></div>' },
  teleport: true,
}

describe('kitImageMetadataPanel - download', () => {
  const meta = { takenAt: '2026-11-04T19:35:00', width: 4080, height: 3072 }

  it('emits download when the header button is clicked', async () => {
    const wrapper = mount(ImageMetadataPanel, {
      props: {
        visible: true,
        meta,
        downloadUrl: 'https://example.com/trips/photo.jpg',
        isDownloading: false,
      },
      global: { stubs },
    })

    const button = wrapper.get('.download-btn-panel')
    expect(button.attributes('disabled')).toBeUndefined()

    await button.trigger('click')

    expect(wrapper.emitted('download')).toHaveLength(1)
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('disables the button while a download is in progress', () => {
    const wrapper = mount(ImageMetadataPanel, {
      props: {
        visible: true,
        meta,
        downloadUrl: 'https://example.com/trips/photo.jpg',
        isDownloading: true,
      },
      global: { stubs },
    })

    expect(wrapper.get('.download-btn-panel').attributes('disabled')).toBeDefined()
  })

  it('hides the download button when there is no url', () => {
    const wrapper = mount(ImageMetadataPanel, {
      props: { visible: true, meta },
      global: { stubs },
    })

    expect(wrapper.find('.download-btn-panel').exists()).toBe(false)
  })
})

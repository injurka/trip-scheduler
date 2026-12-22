import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { useImageViewer } from '../src/composables/use-image-viewer'
import KitImageViewer from '../src/ui/kit-image-viewer.vue'

it('restores page scrolling after repeated gallery closes and unmount', async () => {
  const previous = document.body.style.overflow
  document.body.style.overflow = 'auto'
  const wrapper = mount(defineComponent({
    components: { KitImageViewer },
    setup() {
      const { isOpen } = useImageViewer()
      return { isOpen }
    },
    template: `<KitImageViewer :visible="isOpen" :images="[{ url: '/photo.jpg' }]" />`,
  }))

  try {
    for (let i = 0; i < 2; i++) {
      wrapper.vm.isOpen = true
      await nextTick()
      expect(document.body.style.overflow).toBe('hidden')
      wrapper.vm.isOpen = false
      await nextTick()
      expect(document.body.style.overflow).toBe('auto')
    }
    wrapper.vm.isOpen = true
    await nextTick()
    wrapper.unmount()
    expect(document.body.style.overflow).toBe('auto')
  }
  finally {
    if (wrapper.exists())
      wrapper.unmount()
    document.body.style.overflow = previous
  }
})

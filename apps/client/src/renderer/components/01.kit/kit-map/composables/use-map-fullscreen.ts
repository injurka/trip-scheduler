import type { Ref } from 'vue'
import { useEventListener, useFullscreen } from '@vueuse/core'
import { computed, ref } from 'vue'

// The fullscreen target can include a route editor or a trip sidebar.
export function useMapFullscreen(target: Ref<HTMLElement | null>) {
  const native = useFullscreen(target)
  const fallback = ref(false)
  const isFullscreen = computed(() => native.isFullscreen.value || fallback.value)

  useEventListener('keydown', (event) => {
    if (event.key === 'Escape' && fallback.value)
      fallback.value = false
  })

  async function toggleFullscreen() {
    if (!target.value)
      return

    if (fallback.value) {
      fallback.value = false

      return
    }

    if (native.isSupported.value) {
      try {
        await native.toggle()

        return
      }
      catch {
        if (native.isFullscreen.value)
          return
      }
    }

    fallback.value = true
  }

  return { isFullscreen, toggleFullscreen }
}

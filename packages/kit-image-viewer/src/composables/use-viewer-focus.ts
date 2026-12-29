import type { Ref } from 'vue'
import { watch } from 'vue'

// Both the viewer and its metadata panel are teleported to the document body.
export function useViewerFocus(overlay: Ref<HTMLElement | null>, closeButton: Ref<HTMLButtonElement | null>) {
  watch(overlay, (element, _, onCleanup) => {
    if (!element)
      return

    const previous = document.activeElement
    const siblings = Array.from(document.body.children).filter((node): node is HTMLElement =>
      node instanceof HTMLElement && !node.inert && !node.contains(element))

    closeButton.value?.focus({ preventScroll: true })
    for (const node of siblings)
      node.inert = true

    function wrapTab(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !element)
        return

      const controls = Array.from(element.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, textarea, video[controls], [tabindex]',
      )).filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[inert]') && node.getClientRects().length)
      const first = controls[0]
      const last = controls.at(-1)

      if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
        event.preventDefault()
        const destination = event.shiftKey ? last : first
        destination?.focus()
      }
    }

    element.addEventListener('keydown', wrapTab)
    onCleanup(() => {
      element.removeEventListener('keydown', wrapTab)
      for (const node of siblings)
        node.inert = false

      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true })
    })
  }, { flush: 'post' })
}

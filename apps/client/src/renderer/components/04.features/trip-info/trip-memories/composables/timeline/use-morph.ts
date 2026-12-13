import type { CSSProperties, Ref } from 'vue'
import { useEventListener, usePreferredReducedMotion, useScrollLock } from '@vueuse/core'

const morphTransition = 'all 0.4s cubic-bezier(0.25, 0.8, 0.25, 1)'

export function useMorph(targetRef: Ref<HTMLElement | null>, placeholderRef: Ref<HTMLElement | null>) {
  const isMorphed = ref(false)
  const morphStyle = ref<CSSProperties>({})
  const reducedMotion = usePreferredReducedMotion()
  const scrollLocked = useScrollLock(typeof document !== 'undefined' ? document.body : null)

  let openingFrame: number | undefined
  let isClosing = false

  const enterMorph = async () => {
    const el = targetRef.value

    if (!el || isMorphed.value)
      return

    const rect = el.getBoundingClientRect()
    morphStyle.value = {
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      position: 'fixed',
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      zIndex: '1000',
      transition: 'none',
      borderRadius: getComputedStyle(el).borderRadius,
    }

    isMorphed.value = true
    scrollLocked.value = true

    await nextTick()

    if (targetRef.value !== el || isClosing || !isMorphed.value)
      return

    // Resolve the initial fixed position before transitioning to the viewport center.
    el.getBoundingClientRect()
    openingFrame = requestAnimationFrame(() => {
      openingFrame = undefined
      const scale = Math.min(window.innerWidth * 0.9 / rect.width, 1000 / rect.width, window.innerHeight * 0.9 / rect.height)

      morphStyle.value = {
        ...morphStyle.value,
        top: '50%',
        left: '50%',
        width: `${rect.width * scale}px`,
        height: `${rect.height * scale}px`,
        transform: 'translate(-50%, -50%)',
        transition: reducedMotion.value === 'reduce' ? 'none' : morphTransition,
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
      }
    })
  }

  const cancelOpeningFrame = () => {
    if (openingFrame !== undefined) {
      cancelAnimationFrame(openingFrame)
      openingFrame = undefined
    }
  }

  const leaveMorph = async () => {
    const el = targetRef.value

    if (!el || !isMorphed.value || isClosing)
      return

    isClosing = true
    cancelOpeningFrame()

    const rect = placeholderRef.value?.getBoundingClientRect() ?? el.getBoundingClientRect()
    morphStyle.value = {
      ...morphStyle.value,
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      transform: 'none',
      transition: reducedMotion.value === 'reduce' ? 'none' : morphStyle.value.transition,
      boxShadow: 'none',
    }

    await nextTick()

    if (targetRef.value !== el)
      return

    // Wait for the card itself. Transitions on the image and controls run independently.
    await Promise.allSettled(el.getAnimations().map(animation => animation.finished))

    if (targetRef.value !== el)
      return

    isMorphed.value = false
    morphStyle.value = {}
    scrollLocked.value = false
    isClosing = false
  }

  useEventListener('keydown', (event) => {
    if (event.key === 'Escape')
      void leaveMorph()
  })

  onBeforeUnmount(cancelOpeningFrame)

  return { isMorphed, morphStyle, enterMorph, leaveMorph }
}

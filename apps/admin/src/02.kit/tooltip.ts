import type { ObjectDirective } from 'vue'

type Hint = string | undefined
const cleanups = new WeakMap<HTMLElement, () => void>()

function describe(element: HTMLElement, value: Hint) {
  if (value)
    element.setAttribute('aria-description', value)
  else
    element.removeAttribute('aria-description')
}

function attach(element: HTMLElement) {
  let timer: number | undefined
  let tooltip: HTMLElement | undefined
  let listeners: AbortController | undefined

  function hide() {
    window.clearTimeout(timer)
    listeners?.abort()
    tooltip?.remove()
    tooltip = undefined
  }

  function show() {
    const text = element.getAttribute('aria-description') || element.getAttribute('aria-label')
    if (!text || !element.isConnected || element.matches(':disabled'))
      return

    const rect = element.getBoundingClientRect()
    tooltip = document.createElement('span')
    tooltip.className = 'kit-tooltip'
    // The trigger already exposes this text to assistive technology.
    tooltip.setAttribute('aria-hidden', 'true')
    tooltip.textContent = text
    document.body.append(tooltip)
    const { offsetWidth: width, offsetHeight: height } = tooltip
    const x = rect.left + (rect.width - width) / 2
    const y = rect.top - height - 8
    tooltip.style.left = `${Math.max(8, Math.min(x, document.documentElement.clientWidth - width - 8))}px`
    tooltip.style.top = `${y >= 8 ? y : rect.bottom + 8}px`
  }

  function schedule(event: Event) {
    if (event instanceof PointerEvent && event.pointerType !== 'mouse')
      return
    if (event.type === 'focus' && !element.matches(':focus-visible'))
      return
    hide()
    listeners = new AbortController()
    const { signal } = listeners
    window.addEventListener('keydown', hide, { signal })
    window.addEventListener('resize', hide, { signal })
    window.addEventListener('scroll', hide, { signal, capture: true })
    timer = window.setTimeout(show, 350)
  }

  const bindings = new AbortController()
  const { signal } = bindings
  element.addEventListener('pointerenter', schedule, { signal })
  element.addEventListener('focus', schedule, { signal })
  element.addEventListener('pointerleave', hide, { signal })
  element.addEventListener('blur', hide, { signal })
  element.addEventListener('click', hide, { signal })
  return () => {
    hide()
    bindings.abort()
  }
}

function bind(element: HTMLElement, value: Hint) {
  cleanups.get(element)?.()
  describe(element, value)
  cleanups.set(element, attach(element))
}

export const vTooltip: ObjectDirective<HTMLElement, Hint> = {
  mounted(element, { value }) {
    bind(element, value)
  },
  updated(element, { value, oldValue }) {
    if (value !== oldValue)
      bind(element, value)
  },
  beforeUnmount(element) {
    cleanups.get(element)?.()
    cleanups.delete(element)
  },
}

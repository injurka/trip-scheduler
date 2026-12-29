<script setup lang="ts">
import { arrow, autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue'
import { onClickOutside, useEventListener, useMediaQuery } from '@vueuse/core'
import { computed, onUnmounted, ref, useSlots } from 'vue'

interface Props {
  text?: string
  delegated?: boolean
  placement?: 'top' | 'bottom' | 'left' | 'right' | 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end'
  disabled?: boolean
}

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<Props>(), {
  placement: 'top',
  disabled: false,
})

const slots = useSlots()
const isHoverable = useMediaQuery('(hover: hover) and (pointer: fine)')

const wrapperRef = ref<HTMLElement | null>(null)
const referenceRef = ref<HTMLElement | SVGElement | null>(null)
const delegatedText = ref('')
const floatingRef = ref<HTMLElement | null>(null)
const arrowRef = ref<HTMLElement | null>(null)
const isVisible = ref(false)

const {
  x,
  y,
  strategy,
  middlewareData,
  placement: finalPlacement,
} = useFloating(referenceRef, floatingRef, {
  placement: props.placement,
  whileElementsMounted: autoUpdate,
  middleware: [
    offset(8),
    flip(),
    shift({ padding: 8 }),
    arrow({ element: arrowRef }),
  ],
  open: isVisible,
})

const isTouchActive = ref(false)
let timeout: ReturnType<typeof setTimeout>
let touchTimeout: ReturnType<typeof setTimeout>
let observer: MutationObserver | undefined

const tooltipText = computed(() => props.delegated ? delegatedText.value : props.text)
const floatingStyle = computed(() => {
  const isPositioned = x.value != null && y.value != null

  return {
    position: strategy.value,
    top: isPositioned ? `${y.value}px` : '0',
    left: isPositioned ? `${x.value}px` : '0',
    width: 'max-content',
    visibility: isPositioned ? 'visible' as const : 'hidden' as const,
  }
})
const arrowStyle = computed(() => {
  if (!middlewareData.value.arrow)
    return {}

  const { x: arrowX, y: arrowY } = middlewareData.value.arrow
  const staticSide = {
    top: 'bottom',
    right: 'left',
    bottom: 'top',
    left: 'right',
  }[finalPlacement.value.split('-')[0]]

  return {
    left: arrowX != null ? `${arrowX}px` : '',
    top: arrowY != null ? `${arrowY}px` : '',
    [staticSide as string]: '-4px',
  }
})

function show() {
  if (props.disabled || (!tooltipText.value && !slots.content) || !isHoverable.value || isTouchActive.value)
    return

  clearTimeout(timeout)
  timeout = setTimeout(() => {
    if (!isTouchActive.value) {
      isVisible.value = true
    }
  }, 200)
}
function showImmediately() {
  if (props.disabled || (!tooltipText.value && !slots.content))
    return

  clearTimeout(timeout)
  isVisible.value = true
}
function hide() {
  clearTimeout(timeout)
  isVisible.value = false

  if (props.delegated) {
    observer?.disconnect()
    referenceRef.value = null
  }
}
function handlePointerEnter(event: PointerEvent) {
  if (event.pointerType === 'touch' || isTouchActive.value)
    return

  show()
}
function handlePointerLeave(event: PointerEvent) {
  if (event.pointerType === 'touch')
    return

  hide()
}
function handlePointerDown(event: PointerEvent) {
  if (event.pointerType === 'touch') {
    isTouchActive.value = true
    hide()
    clearTimeout(touchTimeout)
    touchTimeout = setTimeout(() => {
      isTouchActive.value = false
    }, 500)
  }
}
function hasKeyboardFocus(target: HTMLElement | null): boolean {
  if (target?.matches(':focus-visible'))
    return true

  const wrapper = wrapperRef.value

  if (!wrapper)
    return false

  return wrapper.matches(':focus-visible') || Boolean(wrapper.querySelector(':focus-visible'))
}
function handleFocusIn(event: FocusEvent) {
  if (props.disabled || (!tooltipText.value && !slots.content) || isTouchActive.value)
    return

  clearTimeout(timeout)
  timeout = setTimeout(() => {
    if (isTouchActive.value)
      return

    if (hasKeyboardFocus(event.target as HTMLElement | null)) {
      isVisible.value = true
    }
  }, 200)
}
function handleClick(event: MouseEvent) {
  if (props.disabled || (!tooltipText.value && !slots.content))
    return

  const target = event.target as HTMLElement | null
  const isInteractive = Boolean(target?.closest('button, a, input, select, textarea, [role="button"]'))

  if (isInteractive) {
    hide()

    return
  }

  if (isVisible.value) {
    hide()
  }
  else if (!isTouchActive.value) {
    showImmediately()
  }
}

// One shared instance for data-kit-tooltip triggers, including teleports and SVG.
if (props.delegated) {
  function findTrigger(target: EventTarget | null) {
    return target instanceof Element ? target.closest<HTMLElement | SVGElement>('[data-kit-tooltip]') : null
  }

  function refreshText() {
    const trigger = referenceRef.value

    if (!trigger?.isConnected || !trigger.hasAttribute('data-kit-tooltip')) {
      hide()

      return
    }

    delegatedText.value = trigger.dataset.kitTooltip || trigger.getAttribute('aria-label') || ''

    if (!delegatedText.value)
      hide()
  }

  function activate(trigger: HTMLElement | SVGElement) {
    refreshText()

    if (!referenceRef.value)
      return

    observer ??= new MutationObserver(refreshText)
    observer.observe(trigger, { attributeFilter: ['aria-label', 'data-kit-tooltip'] })
    observer.observe(document.body, { childList: true, subtree: true })
    showImmediately()
  }

  function schedule(trigger: HTMLElement | SVGElement) {
    hide()
    referenceRef.value = trigger
    timeout = setTimeout(activate, 200, trigger)
  }

  useEventListener(
    document,
    'pointerover',
    (event) => {
      if (event.pointerType === 'touch' || !isHoverable.value || event.buttons)
        return

      const trigger = findTrigger(event.target)

      if (trigger && trigger !== referenceRef.value)
        schedule(trigger)
    },
    true,
  )
  useEventListener(
    document,
    'pointerout',
    (event) => {
      if (referenceRef.value && findTrigger(event.relatedTarget) !== referenceRef.value)
        hide()
    },
    true,
  )
  useEventListener(
    document,
    'focusin',
    (event) => {
      const trigger = findTrigger(event.target)

      if (trigger && !isTouchActive.value && trigger.matches(':focus-visible'))
        schedule(trigger)
    },
    true,
  )
  useEventListener(
    document,
    'pointerdown',
    (event) => {
      hide()
      handlePointerDown(event)
    },
    true,
  )
  useEventListener(
    document,
    'focusout',
    hide,
    true,
  )
  useEventListener(
    document,
    'click',
    hide,
    true,
  )
}
else {
  onClickOutside(wrapperRef, hide, { ignore: [floatingRef] })
}

useEventListener(
  window,
  'scroll',
  hide,
  { capture: true, passive: true },
)
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key === 'Escape')
    hide()
})
useEventListener(window, 'blur', hide)
useEventListener(window, 'popstate', hide)
useEventListener(window, 'hashchange', hide)

onUnmounted(() => {
  hide()
  clearTimeout(touchTimeout)
})
</script>

<template>
  <div
    v-if="!delegated"
    ref="wrapperRef"
    v-bind="$attrs"
    class="kit-tooltip-wrapper"
    @pointerenter="handlePointerEnter"
    @pointerleave="handlePointerLeave"
    @pointerdown="handlePointerDown"
    @focusin="handleFocusIn"
    @focusout="hide"
    @click="handleClick"
  >
    <div ref="referenceRef" class="kit-tooltip-trigger">
      <slot />
    </div>
  </div>

  <Teleport to="body">
    <Transition name="tooltip-fade">
      <div
        v-if="isVisible"
        ref="floatingRef"
        class="kit-tooltip-floating"
        :data-placement="finalPlacement"
        :style="floatingStyle"
        role="tooltip"
      >
        <slot name="content">
          {{ tooltipText }}
        </slot>
        <div ref="arrowRef" class="kit-tooltip-arrow" :style="arrowStyle" />
      </div>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
.kit-tooltip-wrapper {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
}

.kit-tooltip-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  max-width: 100%;
  min-width: 0;

  :deep(.dialog-icon-btn) {
    display: flex;
    align-items: center;
    justify-content: center;
  }
}

.kit-tooltip-floating {
  // Fullscreen post maps use 99999.
  z-index: var(--z-tooltip, 100000);
  background-color: var(--bg-tertiary-color);
  color: var(--fg-primary-color);
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 0.85rem;
  font-weight: 500;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  pointer-events: none;
  max-width: 250px;
  white-space: normal;
  overflow-wrap: anywhere;
  text-align: center;
  border: 1px solid var(--border-secondary-color);
  transform-origin: center;
}

.kit-tooltip-arrow {
  position: absolute;
  width: 8px;
  height: 8px;
  background-color: var(--bg-tertiary-color);
  transform: rotate(45deg);
}

.kit-tooltip-floating[data-placement^='top'] .kit-tooltip-arrow {
  border-bottom: 1px solid var(--border-secondary-color);
  border-right: 1px solid var(--border-secondary-color);
}

.kit-tooltip-floating[data-placement^='bottom'] .kit-tooltip-arrow {
  border-top: 1px solid var(--border-secondary-color);
  border-left: 1px solid var(--border-secondary-color);
}

.kit-tooltip-floating[data-placement^='left'] .kit-tooltip-arrow {
  border-top: 1px solid var(--border-secondary-color);
  border-right: 1px solid var(--border-secondary-color);
}

.kit-tooltip-floating[data-placement^='right'] .kit-tooltip-arrow {
  border-bottom: 1px solid var(--border-secondary-color);
  border-left: 1px solid var(--border-secondary-color);
}

.tooltip-fade-enter-active,
.tooltip-fade-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}
.tooltip-fade-enter-from,
.tooltip-fade-leave-to {
  opacity: 0;
  transform: scale(0.95);
}
</style>

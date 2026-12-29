<script setup lang="ts" generic="T extends string">
import type { StyleValue } from 'vue'
import check from '@iconify-icons/mdi/check'
import chevron from '@iconify-icons/mdi/chevron-down'
import { Icon } from '@iconify/vue'
import { computed, ref, useAttrs, useId, useTemplateRef, watch } from 'vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{
  modelValue: T
  label: string
  options: readonly { value: T, label: string }[]
  compact?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()
const attrs = useAttrs()
const button = useTemplateRef<HTMLButtonElement>('button')
const list = useTemplateRef<HTMLElement>('list')
const id = useId()
const selected = computed(() => props.options.findIndex(item => item.value === props.modelValue))
const active = ref(-1)
const expanded = computed(() => active.value >= 0)
let prefix = ''
let lastTyped = 0

function buttonAttrs() {
  const { class: _class, style: _style, ...rest } = attrs
  return props.options.length ? rest : { ...rest, disabled: true }
}

function open(index = selected.value) {
  if (!props.options.length || button.value?.disabled)
    return
  button.value?.focus({ preventScroll: true })
  active.value = Math.max(0, Math.min(index, props.options.length - 1))
}

function close() {
  active.value = -1
  prefix = ''
}

function choose(index: number) {
  const option = props.options[index]
  close()
  button.value?.focus({ preventScroll: true })
  if (option && option.value !== props.modelValue)
    emit('update:modelValue', option.value)
}

function findByPrefix(key: string) {
  const now = performance.now()
  const letter = key.toLocaleLowerCase()
  prefix = now - lastTyped > 700 || prefix === letter ? letter : prefix + letter
  lastTyped = now
  const start = (expanded.value ? active.value : selected.value) + (prefix.length === 1 ? 1 : 0)
  const count = props.options.length
  for (let offset = 0; offset < count; offset++) {
    const index = (start + offset + count) % count
    if (props.options[index].label.toLocaleLowerCase().startsWith(prefix)) {
      open(index)
      return
    }
  }
  prefix = ''
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.ctrlKey || event.metaKey)
    return
  const key = event.key
  if (key === 'Tab') {
    close()
    return
  }
  if (key === 'Escape' && expanded.value) {
    event.stopPropagation()
    close()
  }
  else if (key === 'Enter' || key === ' ') {
    if (!event.repeat)
      expanded.value ? choose(active.value) : open()
  }
  else if (key === 'ArrowDown' || key === 'ArrowUp') {
    if (key === 'ArrowUp' && event.altKey)
      close()
    else if (!expanded.value)
      open()
    else
      open(active.value + (key === 'ArrowDown' ? 1 : -1))
  }
  else if (key === 'Home' || key === 'End') {
    open(key === 'Home' ? 0 : props.options.length - 1)
  }
  else if (key.length === 1 && !event.altKey) {
    findByPrefix(key)
  }
  else {
    return
  }
  event.preventDefault()
}

function revealActive() {
  const box = list.value
  const option = box?.children[active.value] as HTMLElement | undefined
  if (!box || !option)
    return
  // Scroll only the popup, leaving the page and its nested containers in place.
  const top = option.offsetTop
  const bottom = top + option.offsetHeight
  if (top < box.scrollTop)
    box.scrollTop = top
  else if (bottom > box.scrollTop + box.clientHeight)
    box.scrollTop = bottom - box.clientHeight
}

watch(active, revealActive, { flush: 'post' })
watch([selected, () => props.options.length], () => {
  if (expanded.value)
    props.options.length ? open() : close()
})

watch(expanded, (visible, _, cleanup) => {
  const trigger = button.value
  const popup = list.value
  if (!visible || !trigger || !popup)
    return

  const viewport = window.visualViewport
  const position = () => {
    const rect = trigger.getBoundingClientRect()
    const left = (viewport?.offsetLeft ?? 0) + 8
    const top = (viewport?.offsetTop ?? 0) + 8
    const width = (viewport?.width ?? document.documentElement.clientWidth) - 16
    const bottom = top + (viewport?.height ?? document.documentElement.clientHeight) - 16
    if (rect.top >= bottom || rect.bottom <= top || rect.right <= left || rect.left >= left + width) {
      close()
      return
    }

    popup.style.minWidth = `${Math.min(rect.width, width)}px`
    popup.style.maxWidth = `${width}px`
    const below = bottom - rect.bottom - 6
    const above = rect.top - top - 6
    const flip = below < Math.min(popup.scrollHeight + 2, 300) && above > below
    popup.style.maxHeight = `${Math.min(flip ? above : below, 300)}px`
    popup.style.left = `${Math.max(left, Math.min(rect.left, left + width - popup.offsetWidth))}px`
    popup.style.top = `${flip ? rect.top - popup.offsetHeight - 6 : rect.bottom + 6}px`
    popup.style.transformOrigin = flip ? 'bottom' : 'top'
  }

  const dismiss = (event: Event) => {
    const path = event.composedPath()
    if (!path.includes(trigger) && !path.includes(popup))
      close()
  }

  position()
  revealActive()
  const observer = new ResizeObserver(() => {
    position()
    revealActive()
  })
  observer.observe(trigger)
  observer.observe(popup)
  observer.observe(document.body)
  const controller = new AbortController()
  const options = { signal: controller.signal, capture: true }
  document.addEventListener('pointerdown', dismiss, options)
  document.addEventListener('focusin', dismiss, options)
  window.addEventListener('scroll', position, options)
  window.addEventListener('resize', position, options)
  viewport?.addEventListener('resize', position, options)
  viewport?.addEventListener('scroll', position, options)
  cleanup(() => {
    controller.abort()
    observer.disconnect()
  })
}, { flush: 'post' })
</script>

<template>
  <span class="kit-select" :class="[$attrs.class, { compact }]" :style="$attrs.style as StyleValue">
    <button
      ref="button" v-bind="buttonAttrs()" type="button" class="trigger" role="combobox"
      :aria-label="label" aria-haspopup="listbox" :aria-expanded="expanded"
      :aria-controls="expanded ? id : undefined" :aria-activedescendant="expanded ? `${id}-${active}` : undefined"
      @click="expanded ? close() : open()" @keydown="onKeydown"
    >
      <span class="caption">
        <span v-for="option in options" :key="option.value" aria-hidden="true" :data-width="option.label" />
        <span>{{ options[selected]?.label ?? label }}</span>
      </span>
      <Icon class="chevron" :icon="chevron" aria-hidden="true" />
    </button>
    <Teleport to="body">
      <Transition name="dropdown">
        <div v-if="expanded" :id="id" ref="list" class="list" role="listbox" :aria-label="label" @mousedown.prevent>
          <div
            v-for="(option, index) in options" :id="`${id}-${index}`" :key="option.value"
            class="option" :class="{ active: index === active }" role="option" :aria-selected="index === selected"
            @pointermove="$event.pointerType === 'mouse' && (active = index)" @click="choose(index)"
          >
            <span>{{ option.label }}</span>
            <Icon v-if="index === selected" :icon="check" aria-hidden="true" />
          </div>
        </div>
      </Transition>
    </Teleport>
  </span>
</template>

<style scoped>
.kit-select { display: inline-flex; min-width: 0; max-width: 100%; }
.trigger {
  width: 100%; min-width: 0; min-height: var(--control-height); padding: 6px 10px 6px 13px;
  justify-content: space-between; align-items: center; gap: 12px;
  color: var(--ink); font-size: 14px; font-weight: 480; text-align: left;
  border: 1px solid var(--field-line); background: var(--surface); border-radius: var(--control-radius);
}
.trigger:not(:disabled):hover { border-color: var(--border-accent-color); }
.trigger:focus-visible, .trigger[aria-expanded=true] { outline: 2px solid transparent; border-color: var(--link); box-shadow: var(--focus-ring); }
.compact .trigger { min-height: 34px; padding: 4px 8px 4px 10px; font-size: 13px; gap: 8px; }
.chevron { color: var(--muted); font-size: 18px; flex: none; }
.trigger[aria-expanded=true] .chevron { transform: rotate(180deg); color: var(--link); }
/* Size for the widest label without duplicating option text for assistive technology. */
.caption { display: grid; min-width: 0; }
.caption span { grid-area: 1 / 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.caption [data-width]::before { content: attr(data-width); visibility: hidden; }
.list {
  position: fixed; z-index: 1000; width: max-content; overflow-y: auto; overscroll-behavior: contain;
  padding: 5px; background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: 13px;
  box-shadow: 0 12px 30px color-mix(in srgb, var(--shade) 15%, transparent), 0 2px 6px color-mix(in srgb, var(--shade) 7%, transparent);
}
.option {
  display: flex; justify-content: space-between; align-items: center; gap: 10px;
  min-height: 36px; padding: 7px 10px; border-radius: 8px; font-size: 14px;
  overflow-wrap: anywhere; cursor: pointer; user-select: none;
}
.option svg { font-size: 17px; flex: none; }
.option.active { background: var(--surface-soft); }
.option[aria-selected=true] { background: var(--accent-soft); color: var(--link); font-weight: 560; }
.option.active[aria-selected=true] { box-shadow: inset 0 0 0 1px var(--border-button-secondary-color); }
.dropdown-leave-active { pointer-events: none; }
@media (pointer: coarse) {
  .option { min-height: 42px; }
}
@media (prefers-reduced-motion: no-preference) {
  .trigger { transition: border-color .16s var(--ease), box-shadow .16s var(--ease); }
  .option { transition: color .12s, background-color .12s; }
  .chevron { transition: transform .18s var(--ease), color .18s var(--ease); }
  .dropdown-enter-active, .dropdown-leave-active { transition: opacity .13s var(--ease), transform .13s var(--ease); }
  .dropdown-enter-from, .dropdown-leave-to { opacity: 0; transform: scale(.98); }
}
</style>

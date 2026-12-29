<script setup lang="ts" generic="T extends string | number">
import { onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps<{ label: string, modelValue: T, options: readonly { value: T, label: string }[] }>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()
const group = ref<HTMLElement>()
const marker = ref<{ width: string, transform: string }>()
let observer: ResizeObserver | undefined

function sync() {
  const button = group.value?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
  marker.value = button ? { width: `${button.offsetWidth}px`, transform: `translateX(${button.offsetLeft}px)` } : undefined
}

function move(event: KeyboardEvent, index: number) {
  const count = props.options.length
  const positions: Record<string, number> = {
    ArrowLeft: (index + count - 1) % count,
    ArrowRight: (index + 1) % count,
    Home: 0,
    End: count - 1,
  }
  if (!Object.hasOwn(positions, event.key))
    return
  event.preventDefault()
  const next = positions[event.key]
  group.value?.querySelectorAll('button')[next]?.focus()
  emit('update:modelValue', props.options[next].value)
}

onMounted(() => {
  sync()
  observer = new ResizeObserver(sync)
  group.value?.querySelectorAll('button').forEach(button => observer?.observe(button))
})
watch(() => props.modelValue, sync, { flush: 'post' })
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <div ref="group" role="group" :aria-label="label" class="segments">
    <i v-if="marker" aria-hidden="true" :style="marker" />
    <button
      v-for="(option, index) in options" :key="option.value" type="button"
      :aria-pressed="modelValue === option.value" :tabindex="modelValue === option.value || (!index && !options.some(o => o.value === modelValue)) ? 0 : -1"
      @click="emit('update:modelValue', option.value)" @keydown="move($event, index)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

<style scoped>
.segments {
  position: relative;
  display: inline-flex;
  min-height: var(--control-height);
  max-width: 100%;
  padding: 3px;
  border-radius: calc(var(--control-radius) + 2px);
  background: var(--surface-soft);
  box-shadow: inset 0 0 0 1px var(--line);
}
i {
  position: absolute;
  inset: 3px auto 3px 0;
  border-radius: calc(var(--control-radius) - 1px);
  background: var(--surface);
  box-shadow: 0 1px 4px color-mix(in srgb, var(--shade) 10%, transparent), inset 0 0 0 1px var(--bg-pressed-color);
  transition: transform .26s var(--ease), width .26s var(--ease);
  pointer-events: none;
}
button {
  position: relative;
  border-radius: 9px;
  padding: 6px var(--segment-padding, 13px);
  flex: 1 1 auto;
  font-size: var(--segment-size, 13px);
  font-weight: 530;
  line-height: 1.25;
  color: var(--muted);
  white-space: nowrap;
}
button[aria-pressed=true] { color: var(--link); font-weight: 620; }
button:focus-visible { z-index: 1; outline-offset: 0; }
@media (hover: hover) {
  button:hover { color: var(--link); }
}
@media (max-width: 520px) {
  button { font-size: var(--segment-size, 12px); padding: 6px var(--segment-padding, 7px); white-space: normal; }
}
@media (forced-colors: active) {
  button[aria-pressed=true] { outline: 1px solid Highlight; }
}
</style>

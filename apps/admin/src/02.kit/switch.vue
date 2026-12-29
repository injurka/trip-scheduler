<script setup lang="ts">
import check from '@iconify-icons/mdi/check'
import { Icon } from '@iconify/vue'

defineProps<{ modelValue: boolean, label: string }>()
defineEmits<{ 'update:modelValue': [checked: boolean] }>()
</script>

<template>
  <button
    class="toggle" type="button" role="switch" :aria-checked="modelValue"
    @click="$emit('update:modelValue', !modelValue)"
  >
    <span class="track" aria-hidden="true">
      <span class="knob"><Icon :icon="check" /></span>
    </span>
    {{ label }}
  </button>
</template>

<style scoped>
.toggle {
  --track: var(--track-rest);
  gap: 9px;
  min-height: var(--control-height);
  text-align: left;
  border-radius: var(--control-radius);
  color: var(--muted);
  font-size: 13px;
  font-weight: 510;
}
.track {
  display: flex;
  width: 36px;
  height: 21px;
  padding: 3px;
  flex: none;
  border-radius: 20px;
  background: var(--track);
  box-shadow: inset 0 1px 2px color-mix(in srgb, var(--shade) 8%, transparent);
  transition: background .22s, box-shadow .2s;
}
.knob {
  width: 15px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--knob);
  color: var(--link);
  box-shadow: 0 1px 3px color-mix(in srgb, var(--shade) 22%, transparent);
  transition: transform .24s var(--ease);
}
.knob svg { font-size: 12px; stroke: currentColor; stroke-width: 1.8; opacity: 0; transform: scale(.5); transition: .2s var(--ease); }
.toggle[aria-checked=true] { --track: var(--accent); color: var(--link); }
[aria-checked=true] .knob { transform: translateX(15px); background: var(--on-accent); }
[aria-checked=true] svg { opacity: 1; transform: none; }
@media (hover: hover) {
  .toggle:hover .track { box-shadow: 0 0 0 4px var(--bg-accent-overlay-color); }
  .toggle:hover { color: var(--link); }
  .toggle[aria-checked=false]:hover { --track: var(--fg-secondary-color); }
}
@media (forced-colors: active) {
  .track { outline: 1px solid ButtonText; }
  .knob { background: ButtonText; }
}
</style>

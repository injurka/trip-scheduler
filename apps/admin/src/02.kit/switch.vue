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
  --track: #bac6d3;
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
  box-shadow: inset 0 1px 2px #17273a13;
  transition: background .22s, box-shadow .2s;
}
.knob {
  width: 15px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: white;
  color: var(--accent);
  box-shadow: 0 1px 3px #12263936;
  transition: transform .24s var(--ease);
}
.knob svg { font-size: 12px; stroke: currentColor; stroke-width: 1.8; opacity: 0; transform: scale(.5); transition: .2s var(--ease); }
.toggle[aria-checked=true] { --track: var(--accent); color: var(--accent); }
[aria-checked=true] .knob { transform: translateX(15px); }
[aria-checked=true] svg { opacity: 1; transform: none; }
@media (hover: hover) {
  .toggle:hover .track { box-shadow: 0 0 0 4px #128c7c10; }
  .toggle:hover { color: var(--accent); }
  .toggle[aria-checked=false]:hover { --track: #96a9b9; }
}
@media (forced-colors: active) {
  .track { outline: 1px solid ButtonText; }
  .knob { background: ButtonText; }
}
</style>

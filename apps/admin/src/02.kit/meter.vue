<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ value: number, max: number, label: string, violet?: boolean }>()
const ratio = computed(() => props.max > 0 ? Math.min(1, Math.max(0, props.value / props.max)) : 0)
</script>

<template>
  <span
    class="meter" role="meter" :aria-label="label" aria-valuemin="0"
    :aria-valuemax="Math.max(1, max)" :aria-valuenow="value" :class="{ violet }"
  >
    <i :style="{ transform: `scaleX(${ratio})` }" />
  </span>
</template>

<style scoped>
.meter { --bar: var(--accent); display: block; min-width: 0; height: 6px; background: var(--surface-soft); border-radius: 6px; overflow: hidden; }
.violet { --bar: var(--blue); }
i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--bar), color-mix(in srgb, var(--bar) 80%, var(--surface)));
  transform-origin: left center;
  animation: grow .55s var(--ease);
  transition: transform .45s var(--ease);
}
@keyframes grow { from { transform: scaleX(0); } }
</style>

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
.meter { display: block; min-width: 0; height: 6px; background: #edf1f5; border-radius: 6px; overflow: hidden; }
i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #21877f, #41b6a4);
  transform-origin: left center;
  animation: grow .55s var(--ease);
  transition: transform .45s var(--ease);
}
.violet i { background: linear-gradient(90deg, #7177d5, #9b9fea); }
@keyframes grow { from { transform: scaleX(0); } }
</style>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ values: readonly (number | null)[], label: string }>()
const path = computed(() => {
  const values = props.values.filter((v): v is number => v !== null && Number.isFinite(v))
  if (!values.length)
    return ''
  const low = Math.min(0, ...values)
  const span = Math.max(...values) - low || 1
  let drawing = false
  let line = ''
  props.values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) {
      drawing = false
      return
    }
    const x = props.values.length === 1 ? 50 : 2 + i * 96 / (props.values.length - 1)
    const y = 25 - (v - low) * 22 / span
    // An isolated sample is a dot. Do not join across missing observations.
    line += `${drawing ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}${drawing ? '' : 'h0'}`
    drawing = true
  })
  return line
})
</script>

<template>
  <svg v-if="path" class="spark" :aria-label="label" role="img" viewBox="0 0 100 28" preserveAspectRatio="none">
    <path :d="path" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
  </svg>
</template>

<style scoped>
.spark { width: 100%; height: 28px; display: block; min-width: 0; color: var(--accent); }
</style>

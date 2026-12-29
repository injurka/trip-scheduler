<script setup lang="ts">
import type { comparison } from './comparison'

defineProps<{ delta: ReturnType<typeof comparison> }>()
</script>

<template>
  <small class="delta">
    <b :class="delta.tone">{{ delta.change }}</b>
    {{ delta.label }}
  </small>
</template>

<style scoped>
.delta { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 7px; }
.delta b { padding: 2px 6px; border-radius: 6px; background: var(--surface-soft); }
.delta .positive { color: color-mix(in srgb, var(--success) 67%, var(--ink)); background: var(--bg-success-color); }
.delta .negative { color: var(--danger-text); background: var(--bg-error-color); }
</style>

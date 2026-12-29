<script setup lang="ts">
import warning from '@iconify-icons/mdi/alert-outline'
import { Icon } from '@iconify/vue'
</script>

<template>
  <div class="notice report-enter" role="status">
    <Icon :icon="warning" />
    <span><slot /></span>
    <slot name="action" />
  </div>
</template>

<style scoped>
.notice {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: var(--bg-warning-color);
  color: color-mix(in srgb, var(--sand) 37%, var(--ink));
  border: 1px solid var(--border-warning-color);
  border-radius: 12px;
}
span { flex: 1; }
@media (max-width: 520px) {
  .notice { align-items: start; flex-wrap: wrap; }
  span { flex-basis: calc(100% - 32px); }
  :slotted(button) { width: 100%; }
}
</style>

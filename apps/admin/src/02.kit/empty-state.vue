<script setup lang="ts">
import empty from '@iconify-icons/mdi/inbox-outline'
import { Icon } from '@iconify/vue'
</script>

<template>
  <div class="empty-state" role="status">
    <span><Icon :icon="empty" /></span>
    <slot />
  </div>
</template>

<style scoped>
.empty-state { display: grid; justify-items: center; gap: 10px; text-align: center; color: var(--muted); font-size: 13px; padding: 32px 16px; }
span { background: var(--surface-soft); display: grid; place-items: center; width: 42px; height: 42px; border-radius: 14px; color: var(--muted); }
svg { font-size: 23px; }
</style>

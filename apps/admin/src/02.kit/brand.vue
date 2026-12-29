<script setup lang="ts">
import route from '@iconify-icons/mdi/map-marker-path'
import { Icon } from '@iconify/vue'
</script>

<template>
  <div class="brand">
    <span><Icon :icon="route" /></span>
    <div>Trip Scheduler<small>Администрирование</small></div>
  </div>
</template>

<style scoped>
.brand { display: flex; align-items: center; gap: 12px; color: white; font-size: 16px; font-weight: 650; line-height: 1.4; letter-spacing: -.02em; }
.brand small { color: #a7b9cd; letter-spacing: normal; font-size: 11px; font-weight: 450; }
.brand span { display: grid; place-items: center; width: 38px; height: 38px; flex-shrink: 0; border-radius: 11px; background: #82e1cb; color: var(--nav); }
.brand svg { font-size: 27px; }
</style>

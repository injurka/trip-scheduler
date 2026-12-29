<script setup lang="ts">
import type { VisitorEnvironment } from '@injurka/trip-contract/admin'
import cellphone from '@iconify-icons/mdi/cellphone'
import monitor from '@iconify-icons/mdi/monitor'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { deviceInfo } from './environment'

const props = defineProps<{ environment: VisitorEnvironment }>()
const device = computed(() => deviceInfo(props.environment))
</script>

<template>
  <span class="device">
    <Icon :icon="device.mobile ? cellphone : monitor" />
    <span>{{ device.title }}<small v-if="device.subtitle">{{ device.subtitle }}</small></span>
  </span>
</template>

<style scoped>
.device { display: flex; align-items: center; gap: 8px; overflow-wrap: anywhere; }
svg { color: var(--muted); font-size: 18px; }
small { font-weight: 430; }
</style>

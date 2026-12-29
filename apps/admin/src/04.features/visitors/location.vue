<script setup lang="ts">
import type { VisitorEnvironment } from '@injurka/trip-contract/admin'
import marker from '@iconify-icons/mdi/map-marker-outline'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { vTooltip } from '~/02.kit'
import { countryName } from './environment'

const props = defineProps<{ geo: NonNullable<VisitorEnvironment['geo']> }>()
const country = computed(() => countryName(props.geo.countryCode))
</script>

<template>
  <span v-tooltip="'GeoIP определяет место приблизительно. При подключении через VPN здесь может быть город сервера.'" class="location">
    <Icon :icon="marker" />
    <span>{{ geo.city || country }}<small v-if="geo.city">{{ ` ${country}` }}</small></span>
  </span>
</template>

<style scoped>
.location { display: flex; align-items: center; gap: 6px; white-space: normal; overflow-wrap: anywhere; }
svg { color: var(--muted); font-size: 18px; }
small { font-weight: 430; }
</style>

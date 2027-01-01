<script setup lang="ts">
import type { MetroRoute } from '@limiteddissolve/track-processing'

interface Props {
  source: MetroRoute['source']
}
defineProps<Props>()
</script>

<template>
  <a
    v-if="source === 'osm'"
    href="https://www.openstreetmap.org/copyright"
    target="_blank"
    rel="noopener noreferrer"
  >
    © OpenStreetMap contributors
  </a>
  <span v-else-if="source === 'gtfs'">
    <a href="https://developer.data.gov.my/realtime-api/gtfs-static" target="_blank" rel="noopener noreferrer">GTFS · Prasarana Malaysia</a>
    · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
  </span>
  <span v-else>По станциям</span>
</template>

<style scoped lang="scss">
a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>

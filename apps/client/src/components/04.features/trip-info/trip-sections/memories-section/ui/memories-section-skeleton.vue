<script setup lang="ts">
import { useMemoriesGridSize } from '../composables/use-memories-view'
import MemoriesFilters from './memories-filters.vue'
import MemoriesGalleryStatus from './memories-gallery-status.vue'

const gridSize = useMemoriesGridSize()
</script>

<template>
  <div class="memories-section-skeleton">
    <MemoriesFilters
      inert
      class="loading-filters"
      filter-day="all"
      :filter-rating="0"
      sort-order="date-asc"
      :grid-size="gridSize"
      :available-days="[]"
      :sort-options="[]"
    />

    <MemoriesGalleryStatus loading />
  </div>
</template>

<style scoped lang="scss">
.memories-section-skeleton {
  display: flex;
  flex-direction: column;
  min-height: 400px;
  min-width: 0;
  gap: 16px;
}

.loading-filters {
  opacity: 0.6;
}
</style>

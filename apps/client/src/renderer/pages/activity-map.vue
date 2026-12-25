<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { PageContent } from '~/components/02.shared/page-content'
import { ActivityMap } from '~/components/05.modules/activity-map'

const route = useRoute()
const isMapMode = ref(route.query.view === 'map')

watch(() => route.query.view, (view) => {
  if (view === 'map' || view === 'list') {
    isMapMode.value = view === 'map'
  }
})

function handleModeChange(mode: 'list' | 'map') {
  isMapMode.value = mode === 'map'
}
</script>

<template>
  <PageContent
    :waves="!isMapMode"
    :class="{ 'is-map-mode': isMapMode }"
  >
    <ActivityMap
      @mode-change="handleModeChange"
    />
  </PageContent>
</template>

<style scoped lang="scss">
.content-wrapper {
  position: relative;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  flex: 1;
  height: 100%;
  padding: 16px;
  max-width: 1400px;
  min-height: calc(100vh - var(--header-height));

  &.is-map-mode {
    max-width: 100%;
    padding: 0;
    margin: 0;
    flex: 1;
    height: 100%;
    max-height: 100%;
    overflow: hidden;

    &.is-map-mode {
      padding-top: calc(var(--header-height) + var(--safe-area-inset-top)) !important;
    }
  }
}

:global(.is-tauri .content-wrapper.is-map-mode) {
  padding-top: calc(var(--header-height) + var(--safe-area-inset-top)) !important;
}
</style>

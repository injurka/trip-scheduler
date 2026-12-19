<script setup lang="ts">
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { TileSourceId } from '../../../../../shared/lib/map-styles-sources'
import { KitBtn } from '~/components/01.kit/kit-btn'
import KitMapLayerMenu from '~/components/01.kit/kit-map/ui/kit-map-layer-menu.vue'
import { useAppSettingsStore } from '~/shared/store/app-settings.store'
import { TILE_SOURCES } from '../../../../../shared/lib/map-styles-sources'

interface Props {
  mapInstance: MapLibreMap | null
  isFullscreen: boolean
  portalTarget?: HTMLElement
  withPanel?: boolean
  withFullscreenControl?: boolean
  hasContent?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  withFullscreenControl: true,
  hasContent: false,
})

const emit = defineEmits<{
  (e: 'togglePanel'): void
  (e: 'toggleFullscreen'): void
  (e: 'setTileSource', sourceId: TileSourceId): void
  (e: 'centerOnMyLocation'): void
  (e: 'fitBounds'): void
}>()

const appSettingsStore = useAppSettingsStore()
const layers = Object.entries(TILE_SOURCES).map(([id, { label, icon }]) => ({ id, label, icon }))

function selectLayer(id: string) {
  emit('setTileSource', id as TileSourceId)
}

function zoomIn() {
  if (props.mapInstance) {
    props.mapInstance.zoomTo(props.mapInstance.getZoom() + 1, { duration: 250 })
  }
}

function zoomOut() {
  if (props.mapInstance) {
    props.mapInstance.zoomTo(props.mapInstance.getZoom() - 1, { duration: 250 })
  }
}
</script>

<template>
  <div class="custom-map-controls" :class="{ 'is-fullscreen': isFullscreen }">
    <KitBtn
      variant="outlined"
      color="secondary"
      icon="mdi:crosshairs-gps"
      aria-label="Мое местоположение"
      @click="$emit('centerOnMyLocation')"
    />
    <div class="zoom-controls">
      <KitBtn
        variant="outlined"
        color="secondary"
        icon="mdi:plus"
        aria-label="Приблизить"
        @click="zoomIn"
      />
      <KitBtn
        variant="outlined"
        color="secondary"
        icon="mdi:minus"
        aria-label="Отдалить"
        @click="zoomOut"
      />
      <KitBtn
        v-if="hasContent"
        variant="outlined"
        color="secondary"
        icon="mdi:fit-to-screen-outline"
        aria-label="Вписать весь маршрут"
        title="Вписать весь маршрут"
        @click="emit('fitBounds')"
      />
    </div>
    <KitMapLayerMenu
      :active-layer-id="appSettingsStore.activeTileSource"
      :layers="layers"
      :presets="appSettingsStore.tilePresets"
      :selected-preset-id="appSettingsStore.selectedPreset?.id"
      :portal-target="portalTarget"
      @select="selectLayer"
      @preset="appSettingsStore.applyTilePreset"
      @configure="appSettingsStore.openTileSettings(portalTarget)"
    >
      <KitBtn
        variant="outlined"
        color="secondary"
        icon="mdi:layers-outline"
        aria-label="Слои карты"
      />
    </KitMapLayerMenu>
    <KitBtn
      v-if="withFullscreenControl !== false"
      variant="outlined"
      color="secondary"
      :icon="isFullscreen ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'"
      aria-label="Во весь экран"
      @click="emit('toggleFullscreen')"
    />
    <KitBtn
      v-if="isFullscreen && withPanel"
      variant="outlined"
      color="secondary"
      icon="mdi:view-list"
      aria-label="Показать/скрыть панель"
      @click="emit('togglePanel')"
    />
  </div>
</template>

<style scoped lang="scss">
.custom-map-controls {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 6;

  &.is-fullscreen {
    top: calc(12px + var(--safe-area-inset-top));
    right: calc(12px + var(--safe-area-inset-right));
  }

  .kit-btn,
  :deep(.kit-btn) {
    padding: 0;
    width: 26px;
    height: 26px;
    flex-shrink: 0;
    background-color: var(--bg-secondary-color);

    // Keep the map hidden beneath the translucent interaction color.
    @include hover {
      &:not(:disabled) {
        background-color: var(--bg-secondary-color);
        background-image: linear-gradient(var(--bg-hover-color), var(--bg-hover-color));
      }
    }

    &:not(:disabled):active {
      background-color: var(--bg-secondary-color);
      background-image: linear-gradient(var(--bg-hover-color), var(--bg-hover-color));
    }
  }
}

.zoom-controls {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
</style>

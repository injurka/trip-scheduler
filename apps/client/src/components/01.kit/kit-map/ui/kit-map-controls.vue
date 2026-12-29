<script setup lang="ts">
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { MapLayerOption } from '../models/types'
import type { TilePreset } from '~/shared/lib/maps/tile-presets'
import { Marker } from 'maplibre-gl'
import { onUnmounted, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import KitMapLayerMenu from '~/components/01.kit/kit-map/ui/kit-map-layer-menu.vue'
import { useToast } from '~/shared/composables/use-toast'

interface Props {
  mapInstance: MapLibreMap | null
  isFullscreen: boolean
  portalTarget?: HTMLElement
  horizontal?: boolean
  withPanel?: boolean
  withFullscreenControl?: boolean
  hasContent?: boolean
  fitLabel: string
  layers: MapLayerOption[]
  activeLayerId: string
  presets?: TilePreset[]
  selectedPresetId?: string
}

const props = withDefaults(defineProps<Props>(), {
  withFullscreenControl: true,
  hasContent: false,
})
const emit = defineEmits<{
  (e: 'togglePanel'): void
  (e: 'toggleFullscreen'): void
  (e: 'update:activeLayerId', id: string): void
  (e: 'preset', id: string): void
  (e: 'configure'): void
  (e: 'fitBounds'): void
}>()

let currentLocationMarker: Marker | null = null
let locationRequest = 0

watch(() => props.mapInstance, clearLocation)

function clearLocation() {
  locationRequest++
  currentLocationMarker?.remove()
  currentLocationMarker = null
}
function showCurrentLocation() {
  const map = props.mapInstance

  if (!map)
    return

  if (!navigator.geolocation) {
    useToast().error('Геолокация не поддерживается вашим браузером.')

    return
  }

  const request = ++locationRequest
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (request !== locationRequest)
      return

    const center: [number, number] = [coords.longitude, coords.latitude]
    map.flyTo({ center, zoom: 14, duration: 700 })

    if (!currentLocationMarker) {
      const element = document.createElement('div')
      element.className = 'maplibre-current-location-marker'
      currentLocationMarker = new Marker({ element, anchor: 'center' }).setLngLat(center).addTo(map)
    }
    else {
      currentLocationMarker.setLngLat(center)
    }
  }, () => {
    if (request === locationRequest)
      useToast().error('Не удалось определить местоположение.')
  }, { enableHighAccuracy: true })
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

onUnmounted(clearLocation)
</script>

<template>
  <div
    class="kit-map-controls"
    :class="{ 'is-fullscreen': isFullscreen, 'is-horizontal': horizontal }"
    @click.stop
    @pointerdown.stop
    @mousedown.stop
    @touchstart.stop
  >
    <KitBtn
      variant="outlined"
      color="secondary"
      icon="mdi:crosshairs-gps"
      aria-label="Мое местоположение"
      data-kit-tooltip="Мое местоположение"
      @click="showCurrentLocation"
    />
    <div class="zoom-controls">
      <KitBtn
        variant="outlined"
        color="secondary"
        icon="mdi:plus"
        aria-label="Приблизить"
        data-kit-tooltip="Приблизить"
        @click="zoomIn"
      />
      <KitBtn
        variant="outlined"
        color="secondary"
        icon="mdi:minus"
        aria-label="Отдалить"
        data-kit-tooltip="Отдалить"
        @click="zoomOut"
      />
      <KitBtn
        v-if="hasContent"
        variant="outlined"
        color="secondary"
        icon="mdi:fit-to-screen-outline"
        :aria-label="fitLabel"
        :data-kit-tooltip="fitLabel"
        @click="emit('fitBounds')"
      />
    </div>
    <KitMapLayerMenu
      v-if="layers.length"
      :active-layer-id="activeLayerId"
      :layers="layers"
      :presets="presets"
      :selected-preset-id="selectedPresetId"
      :portal-target="portalTarget"
      @select="emit('update:activeLayerId', $event)"
      @preset="emit('preset', $event)"
      @configure="emit('configure')"
    >
      <KitBtn
        variant="outlined"
        color="secondary"
        icon="mdi:layers-outline"
        aria-label="Слои карты"
        data-kit-tooltip="Слои карты"
      />
    </KitMapLayerMenu>
    <KitBtn
      v-if="withFullscreenControl !== false"
      variant="outlined"
      color="secondary"
      :icon="isFullscreen ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'"
      :aria-label="isFullscreen ? 'Выйти из полноэкранного режима' : 'Во весь экран'"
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
    <slot />
  </div>
</template>

<style scoped lang="scss">
:global(.maplibre-current-location-marker) {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background-color: #3498db;
  border: 2.5px solid #fff;
  box-shadow: 0 0 0 4px rgba(52, 152, 219, 0.35);
}

.kit-map-controls {
  position: absolute;
  --controls-top: 12px;
  top: var(--controls-top);
  right: 12px;
  max-height: calc(100% - var(--controls-top) - 12px);
  flex-wrap: wrap-reverse;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 20;

  &.is-horizontal {
    position: static;
    max-height: none;
    flex-flow: row nowrap;
    align-items: center;
    gap: 4px;

    .zoom-controls {
      flex-direction: row;
      gap: 4px;
    }

    :deep(.kit-btn) {
      width: 34px;
      height: 34px;
      border-radius: var(--r-full);
      border: none;
    }
  }

  &.is-fullscreen {
    // A fullscreen parent may already keep the map inside the safe area.
    --controls-top: calc(12px + var(--map-safe-top, var(--safe-area-inset-top, 0px)));
    right: calc(12px + var(--map-safe-right, var(--safe-area-inset-right, 0px)));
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
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
</style>

<script setup lang="ts">
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { KitMapRoute, MapLayerOption, MapMarker } from '../models/types'
import type { TileSourceId } from '~/shared/lib/map-styles-sources'
import { useResizeObserver } from '@vueuse/core'
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { mapProviders } from '~/shared/lib/map-providers'
import { checkMapTilerAvailability, getMapStyle, TILE_SOURCES } from '~/shared/lib/map-styles-sources'
import { openExternalUrl } from '~/shared/lib/opener'
import { useAppSettingsStore } from '~/shared/store/app-settings.store'
import { useKitMap } from '../composables/use-kit-map'
import KitMapControls from './kit-map-controls.vue'
import KitMapSearchControl from './kit-map-search-control.vue'
import 'maplibre-gl/dist/maplibre-gl.css'

interface Props {
  center: [number, number]
  zoom?: number
  pitch?: number
  bearing?: number
  height?: string
  width?: string
  markers?: MapMarker[]
  routes?: KitMapRoute[]
  autoPan?: boolean
  customLayers?: MapLayerOption[]
  enableSearch?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  zoom: 12,
  pitch: 0,
  bearing: 0,
  height: '100%',
  width: '100%',
  markers: () => [],
  routes: () => [],
  autoPan: true,
  customLayers: undefined,
  enableSearch: false,
})
const emit = defineEmits<{
  (e: 'mapReady', map: MapLibreMap): void
  (e: 'click', coords: [number, number]): void
}>()

const {
  mapInstance,
  isMapReady,
  initMap,
  setStyle,
  zoomIn,
  zoomOut,
  updateMarkers,
  updateRoutes,
  fitViewToMarkers,
  setSearchResult,
  clearSearchResult,
} = useKitMap()

defineExpose({
  flyTo: (lon: number, lat: number, zoom = 14) => {
    mapInstance.value?.flyTo({ center: [lon, lat], zoom, duration: 600 })
  },
  resize: () => mapInstance.value?.resize(),
  updateSize: () => mapInstance.value?.resize(),
})

const appSettingsStore = useAppSettingsStore()

const mapWrapperRef = ref<HTMLElement | null>(null)
const popupRef = ref<HTMLElement | null>(null)
const isFullscreen = ref(false)
const localLayerId = ref<string>('osm')
const availableLayers = shallowRef<MapLayerOption[]>([])
const externalMaps = mapProviders.map(provider => ({
  label: provider.name,
  icon: provider.icon,
  value: provider.name,
}))

const activeLayerId = computed({
  get: () => props.customLayers ? localLayerId.value : getPreferredMapLayerId(availableLayers.value),
  set: (id: string) => {
    if (props.customLayers)
      localLayerId.value = id
    else if (Object.hasOwn(TILE_SOURCES, id))
      appSettingsStore.activeTileSource = id as TileSourceId
  },
})

const externalMapLabel = computed(() => props.markers.length === 1
  ? 'Открыть метку в другой карте'
  : 'Открыть центр карты в другом сервисе')

watch([activeLayerId, () => appSettingsStore.customTileUrl, () => appSettingsStore.customMapTilerKey], ([id]) => {
  applyTileLayer(id)
})
watch(() => props.center, (newCenter) => {
  mapInstance.value?.flyTo({ center: newCenter, duration: 500 })
})
watch(() => props.markers, (newMarkers) => {
  if (isMapReady.value) {
    updateMarkers(newMarkers)
  }
})
watch(() => props.routes, (newRoutes) => {
  if (isMapReady.value) {
    updateRoutes(newRoutes || [])

    if (props.autoPan && ((newRoutes && newRoutes.length > 0) || props.markers.length > 0)) {
      fitViewToMarkers()
    }
  }
})

function openExternalMap(name: string) {
  const provider = mapProviders.find(item => item.name === name)
  const map = mapInstance.value

  if (!provider || !map)
    return

  const { lat, lon } = props.markers.length === 1
    ? props.markers[0].coords
    : { lat: map.getCenter().lat, lon: map.getCenter().wrap().lng }

  if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
    void openExternalUrl(provider.getExternalUrl(lat, lon))
}
async function toggleFullscreen() {
  if (!mapWrapperRef.value)
    return

  if (document.fullscreenElement) {
    try {
      await document.exitFullscreen()
    }
    catch {
      isFullscreen.value = false
    }
  }
  else if (isFullscreen.value) {
    isFullscreen.value = false
  }
  else {
    try {
      if (document.fullscreenEnabled && mapWrapperRef.value.requestFullscreen) {
        await mapWrapperRef.value.requestFullscreen()
      }
      else {
        isFullscreen.value = true
      }
    }
    catch {
      isFullscreen.value = true
    }
  }

  nextTick(() => {
    mapInstance.value?.resize()
  })
}
function handleFsChange() {
  isFullscreen.value = document.fullscreenElement === mapWrapperRef.value
  nextTick(() => {
    mapInstance.value?.resize()
  })
}
function handleFsKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isFullscreen.value && !document.fullscreenElement) {
    isFullscreen.value = false
    nextTick(() => {
      mapInstance.value?.resize()
    })
  }
}
function applyTileLayer(newId: string) {
  if (!isMapReady.value)
    return

  const style = props.customLayers?.find(layer => layer.id === newId)?.style ?? getMapStyle(newId as TileSourceId)

  setStyle(style, { diff: false })
}
async function initializeAvailableLayers() {
  if (props.customLayers) {
    availableLayers.value = props.customLayers
    localLayerId.value = props.customLayers[0]?.id || 'osm'

    return
  }

  availableLayers.value = await createDefaultMapLayers()
}
async function createDefaultMapLayers(): Promise<MapLayerOption[]> {
  const layers: MapLayerOption[] = []

  if (await checkMapTilerAvailability()) {
    layers.push({ id: 'maptilerStreets', label: TILE_SOURCES.maptilerStreets.label, icon: TILE_SOURCES.maptilerStreets.icon, style: getMapStyle('maptilerStreets') })
    layers.push({ id: 'maptilerOutdoor', label: TILE_SOURCES.maptilerOutdoor.label, icon: TILE_SOURCES.maptilerOutdoor.icon, style: getMapStyle('maptilerOutdoor') })
    layers.push({ id: 'satellite', label: TILE_SOURCES.satellite.label, icon: TILE_SOURCES.satellite.icon, style: getMapStyle('satellite') })
  }

  layers.push({ id: 'osm', label: TILE_SOURCES.osm.label, icon: TILE_SOURCES.osm.icon, style: getMapStyle('osm') })

  layers.push({
    id: 'custom',
    label: appSettingsStore.customTileName || TILE_SOURCES.custom.label,
    icon: TILE_SOURCES.custom.icon,
    style: getMapStyle('custom'),
  })

  return layers
}
function getPreferredMapLayerId(layers: MapLayerOption[]): string {
  const preferredSource = appSettingsStore.activeTileSource

  return preferredSource && layers.some(layer => layer.id === preferredSource)
    ? preferredSource
    : layers[0]?.id ?? 'osm'
}
async function initializeKitMap() {
  const initialStyle = availableLayers.value.find(l => l.id === activeLayerId.value)?.style || getMapStyle('maptilerStreets')

  const container = mapWrapperRef.value

  if (!container)
    return

  await initMap(container, popupRef.value, {
    center: props.center,
    zoom: props.zoom,
    pitch: props.pitch,
    bearing: props.bearing,
    autoPan: props.autoPan,
    initialStyle,
  })

  if (mapInstance.value)
    registerMapEvents(mapInstance.value)
}
function registerMapEvents(map: MapLibreMap) {
  map.on('click', (event) => {
    emit('click', [event.lngLat.lng, event.lngLat.lat])
  })
  emit('mapReady', map)

  if (props.markers.length > 0)
    updateMarkers(props.markers)

  if (props.routes.length > 0)
    updateRoutes(props.routes)

  if (shouldAutoPanToContent())
    fitViewToMarkers()
}
function shouldAutoPanToContent(): boolean {
  return props.autoPan && (props.markers.length > 0 || props.routes.length > 0)
}

useResizeObserver(mapWrapperRef, () => {
  mapInstance.value?.resize()
})

onMounted(async () => {
  if (!mapWrapperRef.value)
    return

  await initializeAvailableLayers()
  await initializeKitMap()

  document.addEventListener('fullscreenchange', handleFsChange)
  window.addEventListener('keydown', handleFsKeyDown)
})
onUnmounted(() => {
  document.removeEventListener('fullscreenchange', handleFsChange)
  window.removeEventListener('keydown', handleFsKeyDown)
})
</script>

<template>
  <div
    ref="mapWrapperRef"
    class="kit-map-wrapper"
    :class="{ 'is-fullscreen': isFullscreen }"
    :style="isFullscreen ? { height: '100vh', width: '100vw' } : { height, width }"
  >
    <div v-if="!isMapReady" class="loading-overlay">
      <span>Инициализация карты...</span>
    </div>

    <slot />

    <KitMapSearchControl
      v-if="enableSearch"
      @found="setSearchResult"
      @clear="clearSearchResult"
    />

    <KitMapControls
      v-model:active-layer-id="activeLayerId"
      :layers="availableLayers"
      :presets="customLayers ? undefined : appSettingsStore.tilePresets"
      :selected-preset-id="appSettingsStore.selectedPreset?.id"
      :portal-target="isFullscreen ? mapWrapperRef ?? undefined : undefined"
      @preset="appSettingsStore.applyTilePreset"
      @configure="appSettingsStore.openTileSettings(isFullscreen ? mapWrapperRef ?? undefined : undefined)"
      @zoom-in="zoomIn"
      @zoom-out="zoomOut"
    />

    <div
      v-if="isMapReady"
      class="external-map-control"
      @click.stop
      @pointerdown.stop
      @mousedown.stop
      @touchstart.stop
    >
      <KitDropdown
        :items="externalMaps"
        side="top"
        :portal-target="isFullscreen ? mapWrapperRef ?? undefined : undefined"
        align="end"
        @update:model-value="openExternalMap"
      >
        <template #trigger>
          <KitBtn
            class="corner-btn"
            icon="mdi:open-in-new"
            size="sm"
            color="secondary"
            :aria-label="externalMapLabel"
            :title="externalMapLabel"
          />
        </template>
      </KitDropdown>
    </div>

    <div class="fullscreen-control">
      <KitBtn
        variant="solid"
        color="secondary"
        :icon="isFullscreen ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'"
        size="sm"
        class="corner-btn"
        aria-label="Во весь экран"
        @click="toggleFullscreen"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.kit-map-wrapper {
  position: relative;
  background-color: var(--bg-tertiary-color);
  border-radius: var(--r-m);
  overflow: hidden;

  &:fullscreen,
  &.is-fullscreen {
    position: fixed;
    inset: 0;
    z-index: 2000;
    border-radius: 0;
    width: 100vw !important;
    height: 100vh !important;
  }
}

.loading-overlay {
  position: absolute;
  inset: 0;
  background-color: rgba(var(--bg-primary-color-rgb), 0.7);
  color: var(--fg-primary-color);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  font-weight: 500;
}

.external-map-control {
  position: absolute;
  right: 12px;
  bottom: max(12px, var(--safe-area-inset-bottom, 0px));
  z-index: 21;
}

.fullscreen-control {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 10;
}

:deep(.corner-btn) {
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: var(--r-s);
  border: 1px solid var(--border-secondary-color);
  background-color: var(--bg-secondary-color);
  color: var(--fg-primary-color);
  box-shadow: var(--s-m);

  &:hover {
    background-color: var(--bg-hover-color);
    transform: none;
  }
}
</style>

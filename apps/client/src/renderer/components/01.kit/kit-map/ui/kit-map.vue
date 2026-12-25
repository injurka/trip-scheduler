<script setup lang="ts">
import type { FitBoundsOptions, LngLatBoundsLike, Map as MapLibreMap } from 'maplibre-gl'
import type { KitMapRoute, MapLayerOption, MapMarker } from '../models/types'
import type { TileSourceId } from '~/shared/lib/map-styles-sources'
import { computed, onMounted, ref, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { useMapLayers } from '~/shared/composables/use-map-layers'
import { mapProviders } from '~/shared/lib/map-providers'
import { getMapStyle } from '~/shared/lib/map-styles-sources'
import { openExternalUrl } from '~/shared/lib/opener'
import { useKitMap } from '../composables/use-kit-map'
import { useMapFullscreen } from '../composables/use-map-fullscreen'
import KitMapActivation from './kit-map-activation.vue'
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
  /** A specialized renderer supplies its controller so all layers share one MapLibre instance. */
  controller?: ReturnType<typeof useKitMap>
  bounds?: LngLatBoundsLike
  fitBoundsOptions?: FitBoundsOptions
  showAttribution?: boolean
  interactiveOnClick?: boolean
  loading?: boolean
  /** Omit for local fullscreen. Set when a parent owns a larger fullscreen surface. */
  fullscreen?: boolean
  /** A host toolbar can provide its own mount point. Null waits for the host to mount. */
  controlsTarget?: HTMLElement | null
  withPanel?: boolean
  withFullscreenControl?: boolean
  withExternalMaps?: boolean
  fitContent?: () => void
  fitLabel?: string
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
  fullscreen: undefined,
  withExternalMaps: true,
  withFullscreenControl: true,
})
const emit = defineEmits<{
  (e: 'toggleFullscreen'): void
  (e: 'togglePanel'): void
  (e: 'interactiveChange', active: boolean): void
  (e: 'mapReady', map: MapLibreMap): void
  (e: 'click', coords: [number, number]): void
}>()

const {
  activeLayer,
  layers,
  style,
  presets,
  selectedPresetId,
  applyPreset,
  configure,
} = useMapLayers()

const {
  mapInstance,
  isMapReady,
  initMap,
  setStyle,
  setInteractive,
  updateMarkers,
  updateRoutes,
  fitViewToMarkers,
  setSearchResult,
  clearSearchResult,
} = props.controller ?? useKitMap()

defineExpose({
  flyTo: (lon: number, lat: number, zoom = 14) => {
    mapInstance.value?.flyTo({ center: [lon, lat], zoom, duration: 600 })
  },
  resize: () => mapInstance.value?.resize(),
  updateSize: () => mapInstance.value?.resize(),
})

const mapWrapperRef = ref<HTMLElement | null>(null)
const local = props.fullscreen === undefined ? useMapFullscreen(mapWrapperRef) : undefined
const active = ref(!props.interactiveOnClick)
const localLayerId = ref(props.customLayers?.[0]?.id ?? 'osm')
const externalMaps = mapProviders.map(provider => ({
  label: provider.name,
  icon: provider.icon,
  value: provider.name,
}))

const localFullscreen = computed(() => local?.isFullscreen.value ?? false)
const isFullscreen = computed(() => props.fullscreen ?? localFullscreen.value)
const portalTarget = computed(() => isFullscreen.value ? mapWrapperRef.value ?? undefined : undefined)
const activeLayerId = computed({
  get: () => props.customLayers ? localLayerId.value : activeLayer.value,
  set: (id: string) => {
    if (props.customLayers)
      localLayerId.value = id
    else
      activeLayer.value = id
  },
})
const selectedStyle = computed(() => props.customLayers
  ? props.customLayers.find(layer => layer.id === localLayerId.value)?.style ?? getMapStyle(localLayerId.value as TileSourceId)
  : style.value)
const canFit = computed(() => Boolean(props.fitContent || props.markers.length || props.routes.length))
const contentLabel = computed(() => {
  if (props.fitLabel)
    return props.fitLabel

  if (props.routes.length)
    return 'Вписать весь маршрут'

  return props.markers.length === 1 ? 'Показать метку' : 'Показать все метки'
})
const externalMapLabel = computed(() => props.markers.length === 1
  ? 'Открыть метку в другой карте'
  : 'Открыть центр карты в другом сервисе')

watch(() => props.interactiveOnClick, (enabled) => {
  active.value = !enabled
})
watch(active, (enabled) => {
  setInteractive(enabled)
  emit('interactiveChange', enabled)
})
watch(selectedStyle, (newStyle) => {
  if (isMapReady.value)
    setStyle(newStyle, { diff: false })
})
watch(isFullscreen, () => mapInstance.value?.resize(), { flush: 'post' })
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
function toggleFullscreen() {
  if (local)
    void local.toggleFullscreen()
  else
    emit('toggleFullscreen')
}
async function initializeKitMap() {
  const initialStyle = selectedStyle.value
  const container = mapWrapperRef.value

  if (!container)
    return

  await initMap(container, null, {
    center: props.center,
    zoom: props.zoom,
    pitch: props.pitch,
    bearing: props.bearing,
    autoPan: props.autoPan,
    initialStyle,
    interactive: active.value,
    bounds: props.bounds,
    fitBoundsOptions: props.fitBoundsOptions,
    showAttribution: props.showAttribution,
  })

  if (mapWrapperRef.value && mapInstance.value) {
    if (selectedStyle.value !== initialStyle)
      setStyle(selectedStyle.value, { diff: false })

    setInteractive(active.value)
    registerMapEvents(mapInstance.value)
  }
}
function registerMapEvents(map: MapLibreMap) {
  map.on('click', (event) => {
    if (active.value)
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

onMounted(initializeKitMap)
</script>

<template>
  <div
    ref="mapWrapperRef"
    class="kit-map-wrapper"
    :class="{ 'is-fullscreen': localFullscreen }"
    :style="localFullscreen ? { height: '100vh', width: '100vw' } : { height, width }"
  >
    <KitMapActivation v-if="!active" @activate="active = true" />
    <div v-if="!isMapReady || loading" class="loading-overlay">
      <span>{{ loading ? 'Загрузка...' : 'Инициализация карты...' }}</span>
    </div>

    <div class="map-content" :inert="!active">
      <slot />
      <KitMapSearchControl
        v-if="enableSearch"
        @found="setSearchResult"
        @clear="clearSearchResult"
      />
      <Teleport v-if="controlsTarget !== null" :to="controlsTarget ?? 'body'" :disabled="!controlsTarget">
        <slot name="controls" :map-instance="mapInstance">
          <KitMapControls
            v-model:active-layer-id="activeLayerId"
            :map-instance="mapInstance"
            :horizontal="!!controlsTarget"
            :is-fullscreen="isFullscreen"
            :with-panel="withPanel"
            :with-fullscreen-control="withFullscreenControl"
            :has-content="canFit"
            :fit-label="contentLabel"
            :layers="customLayers ?? layers"
            :presets="customLayers ? undefined : presets"
            :selected-preset-id="selectedPresetId"
            :portal-target="portalTarget"
            @preset="applyPreset"
            @configure="configure(portalTarget)"
            @toggle-panel="emit('togglePanel')"
            @toggle-fullscreen="toggleFullscreen"
            @fit-bounds="fitContent ? fitContent() : fitViewToMarkers()"
          >
            <KitDropdown
              v-if="withExternalMaps && isMapReady"
              :items="externalMaps"
              side="top"
              :portal-target="portalTarget"
              align="end"
              @update:model-value="openExternalMap"
            >
              <template #trigger>
                <KitBtn
                  variant="outlined"
                  icon="mdi:open-in-new"
                  size="sm"
                  color="secondary"
                  :aria-label="externalMapLabel"
                  :data-kit-tooltip="externalMapLabel"
                />
              </template>
            </KitDropdown>
          </KitMapControls>
        </slot>
      </Teleport>
    </div>
  </div>
</template>

<style scoped lang="scss">
.kit-map-wrapper {
  position: relative;
  background-color: var(--bg-tertiary-color);
  border-radius: var(--r-xs);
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

.kit-map-wrapper :deep(.kit-map-search-popup .maplibregl-popup-content) {
  padding-right: 32px;
}

.map-content {
  display: contents;
}
</style>

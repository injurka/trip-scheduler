<script setup lang="ts">
import type { Coordinate, MapPoint, MapRoute } from '../models/types'
import { computed, nextTick, ref, watch } from 'vue'
import { KitMap, useKitMap } from '~/components/01.kit/kit-map'
import { computeBoundingBox, isValidCoordinate } from '~/shared/services/geo'
import { useGeolocationMap } from '../composables/use-geolocation-map'

interface Props {
  points: MapPoint[]
  routes: MapRoute[]
  mode: 'pan' | 'add_point' | 'add_route_point' | 'move_point'
  center: Coordinate
  height: string
  isLoading: boolean
  readonly?: boolean
  zoom?: number
  pitch?: number
  bearing?: number
  isFullscreen: boolean
  interactiveOnClick?: boolean
  withPanel?: boolean
  withFullscreenControl?: boolean
  activeItemId?: string | null
  withSearchControl?: boolean
  selectedCoords?: Coordinate | null
  useStaticRenderer?: boolean
  journey?: boolean
  fitOverride?: () => void
  autoFit?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  readonly: true,
  zoom: 13.5,
  pitch: 0,
  bearing: 0,
  interactiveOnClick: false,
  withPanel: true,
  withFullscreenControl: true,
  activeItemId: null,
  withSearchControl: false,
  selectedCoords: null,
  useStaticRenderer: false,
  autoFit: true,
})
const emit = defineEmits<{
  (e: 'mapClick', coords: Coordinate): void
  (e: 'mapReady', controller: ReturnType<typeof useGeolocationMap>): void
  (e: 'togglePanel'): void
  (e: 'toggleFullscreen'): void
}>()

const kitMap = useKitMap()
const controller = useGeolocationMap(kitMap, props.journey)

const {
  mapInstance,
  isMapLoaded,
  addOrUpdatePoint,
  removePoint,
  addOrUpdateRoute,
  removeRoute,
  modifyInteraction,
  setActivePointId,
  setSelectionMarker,
  setStaticMapData,
  fitToContent,
} = controller
const initialBounds = props.autoFit ? computeBoundingBox(props.points, props.routes) : null
const initialView = getInitialMapView(initialBounds)
let hasAutoFitted = Boolean(initialBounds)
const isMapActive = ref(!props.interactiveOnClick)
let previousPointIds = new Set<string>()
let previousRouteIds = new Set<string>()
const hasMapContent = computed(() => {
  return props.points.length > 0 || props.routes.some(r => (r.points?.length ?? 0) > 0 || (r.geometry?.length ?? 0) > 0)
})

watch([isMapActive, () => props.readonly], ([active, readonly]) => {
  modifyInteraction.setActive(active && !readonly)
}, { immediate: true })
watch(() => props.points, (newPoints) => {
  if (props.useStaticRenderer) {
    setStaticMapData(newPoints, props.routes)

    return
  }

  if (!isMapLoaded.value)
    return

  const newPointIds = new Set(newPoints.map(p => p.id))
  previousPointIds.forEach((id) => {
    if (!newPointIds.has(id))
      removePoint(id)
  })
  newPoints.forEach(addOrUpdatePoint)
  previousPointIds = newPointIds

  if (props.autoFit && !hasAutoFitted && hasMapContent.value) {
    hasAutoFitted = true
    nextTick(() => {
      performAutoFit(400)
    })
  }
}, { deep: !props.journey })
watch(() => props.routes, (newRoutes) => {
  if (props.useStaticRenderer) {
    setStaticMapData(props.points, newRoutes)

    return
  }

  if (!isMapLoaded.value)
    return

  const newRouteIds = new Set(newRoutes.map(r => r.id))
  previousRouteIds.forEach((id) => {
    if (!newRouteIds.has(id))
      removeRoute(id)
  })

  newRoutes.forEach((route) => {
    if (route.isVisible)
      addOrUpdateRoute(route)
    else
      removeRoute(route.id)
  })
  previousRouteIds = newRouteIds

  if (props.autoFit && !hasAutoFitted && hasMapContent.value) {
    hasAutoFitted = true
    nextTick(() => {
      performAutoFit(400)
    })
  }
}, { deep: !props.journey })
watch(() => props.activeItemId, (newId) => {
  setActivePointId(newId ?? null)
}, { immediate: true })
watch(() => props.selectedCoords, (coords) => {
  setSelectionMarker(coords || null)
}, { immediate: true })
watch(isMapLoaded, (isReady) => {
  if (isReady) {
    if (props.useStaticRenderer) {
      setStaticMapData(props.points, props.routes)

      return
    }

    props.points.forEach(addOrUpdatePoint)
    previousPointIds = new Set(props.points.map(p => p.id))

    props.routes.forEach((route) => {
      if (route.isVisible)
        addOrUpdateRoute(route)
    })
    previousRouteIds = new Set(props.routes.map(r => r.id))

    if (props.autoFit && !hasAutoFitted && hasMapContent.value) {
      hasAutoFitted = true
      nextTick(() => {
        performAutoFit(400)
      })
    }
  }
})

function performAutoFit(duration = 400) {
  if (!hasMapContent.value)
    return

  const map = mapInstance.value

  if (!map)
    return

  map.resize()
  fitToContent(props.points, props.routes, {
    duration,
    padding: 60,
    maxZoom: 14.8,
  })
}
function getSinglePointAutoFitCenter(): Coordinate | null {
  const point = props.points.length === 1 ? props.points[0] : undefined

  if (point && isValidCoordinate(point.coordinates))
    return point.coordinates

  const route = props.routes.length === 1 ? props.routes[0] : undefined

  if (route?.points?.length === 1 && isValidCoordinate(route.points[0].coordinates))
    return route.points[0].coordinates

  return null
}
function getInitialMapView(initialBounds: ReturnType<typeof computeBoundingBox>) {
  if (props.autoFit && !initialBounds) {
    const center = getSinglePointAutoFitCenter()

    if (center)
      return { center, zoom: 13.5 }
  }

  return { center: props.center, zoom: props.zoom }
}
function onMapReady() {
  controller.attachOverlays()
  emit('mapReady', controller)
}
</script>

<template>
  <KitMap
    class="geolocation-map-container"
    :controller="kitMap"
    :center="initialView.center"
    :zoom="initialView.zoom"
    :pitch="pitch"
    :bearing="bearing"
    :bounds="initialBounds ?? undefined"
    :fit-bounds-options="initialBounds ? { padding: 60, maxZoom: 14.8 } : undefined"
    :height="isFullscreen ? '100%' : height"
    :loading="isLoading"
    :enable-search="withSearchControl"
    :fullscreen="isFullscreen"
    :interactive-on-click="interactiveOnClick"
    :with-panel="withPanel"
    :with-fullscreen-control="withFullscreenControl"
    :with-external-maps="false"
    :fit-content="hasMapContent ? fitOverride ?? performAutoFit : undefined"
    fit-label="Вписать весь маршрут"
    show-attribution
    :class="{
      'cursor-crosshair': mode === 'add_point' || mode === 'add_route_point',
      'cursor-grab': mode === 'pan' && isMapActive,
      'cursor-move': mode === 'move_point',
    }"
    @interactive-change="isMapActive = $event"
    @map-ready="onMapReady"
    @click="emit('mapClick', $event)"
    @toggle-panel="emit('togglePanel')"
    @toggle-fullscreen="emit('toggleFullscreen')"
  >
    <template v-if="$slots.controls" #controls="slotProps">
      <slot name="controls" v-bind="slotProps" />
    </template>
    <slot name="fullscreen-panel" />
  </KitMap>
</template>

<style>
.cursor-move {
  cursor: move;
}

.ol-attribution {
  bottom: 6px !important;
  right: 6px !important;
  background: rgba(var(--bg-secondary-color-rgb), 0.85) !important;
  backdrop-filter: blur(6px) !important;
  border-radius: var(--r-xs) !important;
  border: 1px solid var(--border-secondary-color) !important;
  font-size: 0.65rem !important;
  line-height: 1.2 !important;
  padding: 2px !important;
  max-width: calc(100% - 100px);

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    color: var(--fg-secondary-color);
  }

  a {
    color: var(--fg-primary-color) !important;
    text-decoration: none;
    font-weight: 500;

    &:hover {
      text-decoration: underline;
    }
  }

  button {
    background-color: transparent !important;
    color: var(--fg-secondary-color) !important;
    font-size: 0.75rem !important;
    border: none !important;
    cursor: pointer;
  }
}
</style>

<style scoped lang="scss">
.geolocation-map-container {
  position: relative;
  width: 100%;
  border-radius: var(--r-xs);
  overflow: hidden;
  user-select: none;

  &.cursor-crosshair {
    cursor: crosshair;
  }
  &.cursor-grab {
    cursor: grab;
    &:active {
      cursor: grabbing;
    }
  }
}
</style>

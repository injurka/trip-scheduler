<script setup lang="ts">
import type { useGeolocationMap } from '~/components/03.domain/trip-info/geolocation-section/composables/use-geolocation-map'
import type { Coordinate, MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { TripCityRef } from '~/shared/types/models/geo-place'
import { Icon } from '@iconify/vue'
import { useIntersectionObserver } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { useMapFullscreen } from '~/components/01.kit/kit-map/composables/use-map-fullscreen'
import { useRoadRoutesPreference, useTripMapRoadRoutes } from '~/components/03.domain/trip-info/composables/use-trip-map-road-routes'
import { getRouteColor } from '~/components/03.domain/trip-info/geolocation-section/constant/route-color'
import GeolocationMap from '~/components/03.domain/trip-info/geolocation-section/ui/geolocation-map.vue'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'

interface Props {
  tripId: string
  cityRefs?: TripCityRef[]
  points?: MapPoint[]
  routes?: MapRoute[]
}

const props = withDefaults(defineProps<Props>(), {
  cityRefs: () => [],
  points: () => [],
  routes: () => [],
})

const router = useRouter()
const { smAndDown } = useDisplay()
const useRoadRoutes = useRoadRoutesPreference()

const mapWidgetRef = ref<HTMLElement | null>(null)

const { isFullscreen, toggleFullscreen } = useMapFullscreen(mapWidgetRef)

const shouldMountMap = ref(typeof IntersectionObserver === 'undefined')

const { stop: stopMapObserver } = useIntersectionObserver(mapWidgetRef, ([entry]) => {
  if (entry?.isIntersecting) {
    shouldMountMap.value = true
    stopMapObserver()
  }
}, { rootMargin: '500px 0px' })

// A cached road can extend beyond its endpoints. Preserve the user's view after interaction.
const mapController = shallowRef<ReturnType<typeof useGeolocationMap>>()
const hasInteracted = ref(false)

const mapRoutes = computed(() => shouldMountMap.value
  ? props.routes.filter(route => route.isVisible !== false).map(normalizeRoute)
  : [])

const { displayRoutes } = useTripMapRoadRoutes(mapRoutes, useRoadRoutes, {
  mode: 'cache-only',
  tripId: () => props.tripId,
})

const mapPoints = computed<MapPoint[]>(() => {
  if (!props.points.length && !props.routes.length) {
    return [...props.cityRefs].sort((a, b) => a.position - b.position).map(place => ({
      id: `city-${place.id}`,
      coordinates: [place.longitude, place.latitude],
      type: 'poi',
      comment: `${place.name} · ${place.countryName}`,
    }))
  }

  const points = props.points.filter(point => isValidCoordinate(point?.coordinates))
  const ids = new Set(points.map(point => point.id))

  props.routes.forEach((route) => {
    const color = route.transportMode === 'cable' ? getRouteColor(route) : route.color

    for (const point of route.points ?? []) {
      if (!isValidCoordinate(point?.coordinates) || ids.has(point.id))
        continue

      ids.add(point.id)
      points.push({
        ...point,
        type: point.type || 'via',
        style: point.style?.color ? point.style : { ...point.style, color },
      })
    }
  })

  return points
})
const mapCenter = computed<Coordinate>(() => mapPoints.value[0]?.coordinates ?? mapRoutes.value[0]?.geometry?.[0] ?? [37.6176, 55.7558])

watch(displayRoutes, fitViewToData)

// Some older routes store latitude first. Keep valid routes and their cache keys unchanged.
function normalizeRoute(route: MapRoute): MapRoute {
  if (!route.points)
    return { ...route, points: [] }

  if (route.points.every(point => isValidCoordinate(point.coordinates)))
    return route

  const points = route.points.map((point): MapPoint => {
    const [lon, lat] = point.coordinates ?? [0, 0]

    return Math.abs(lat) > 90 && Math.abs(lon) <= 90 ? { ...point, coordinates: [lat, lon] } : point
  })

  return { ...route, points }
}
function openFullMap() {
  router.push({ query: { ...router.currentRoute.value.query, section: 'map' } })
}
function fitViewToData() {
  if (!hasInteracted.value)
    mapController.value?.fitToContent(mapPoints.value, displayRoutes.value, { padding: 60, maxZoom: 13.5, duration: 500 })
}
function handleMapReady(controller: ReturnType<typeof useGeolocationMap>) {
  mapController.value = controller
  fitViewToData()
}
</script>

<template>
  <div ref="mapWidgetRef" class="trip-map-widget" :class="{ 'is-fullscreen': isFullscreen }">
    <div class="widget-title">
      <Icon icon="mdi:map-search-outline" class="title-icon" />
      <span>Карта путешествия</span>
      <div class="spacer" />
      <KitBtn
        variant="text"
        size="sm"
        icon="mdi:arrow-expand"
        @click="openFullMap"
      >
        {{ smAndDown ? '' : 'Подробнее' }}
      </KitBtn>
    </div>

    <div class="map-wrapper" @pointerdown.capture="hasInteracted = true">
      <div v-if="!shouldMountMap" class="loading-state">
        <Icon icon="mdi:loading" class="spin" />
        <span>Загрузка карты...</span>
      </div>

      <div v-else-if="mapPoints.length === 0 && mapRoutes.length === 0 && cityRefs.length === 0" class="empty-state">
        <Icon icon="mdi:map-marker-off-outline" />
        <span>Нет отмеченных локаций</span>
      </div>

      <GeolocationMap
        v-else
        :is-loading="false"
        :center="mapCenter"
        :zoom="10"
        height="100%"
        :points="mapPoints"
        :routes="displayRoutes"
        use-static-renderer
        :readonly="true"
        interactive-on-click
        mode="pan"
        :with-panel="false"
        :with-fullscreen-control="false"
        :is-fullscreen="isFullscreen"
        class="interactive-map"
        @map-ready="handleMapReady"
        @toggle-fullscreen="toggleFullscreen"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.trip-map-widget {
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  padding: 1rem;
  display: flex;
  flex-direction: column;

  :deep(.controls-container) {
    display: none;
  }

  &.is-fullscreen,
  &:fullscreen {
    position: fixed;
    inset: 0;
    z-index: 2000;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    padding: 1rem;
    border: 0;
    border-radius: 0;
  }
}

.widget-title {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 1.25rem;
  font-weight: 600;
  margin: 0.5rem 0.5rem 1rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--border-secondary-color);
  color: var(--fg-primary-color);

  .title-icon {
    color: var(--fg-accent-color);
  }
}

.spacer {
  flex-grow: 1;
}

.map-wrapper {
  position: relative;
  height: 400px;
  width: 100%;
  background-color: var(--bg-tertiary-color);
  border-radius: var(--r-m);
  overflow: hidden;
  border: 1px solid var(--border-secondary-color);

  .trip-map-widget.is-fullscreen &,
  .trip-map-widget:fullscreen & {
    height: auto;
    flex: 1;
  }
}

:deep(.geolocation-map-container),
:deep(.kit-map-wrapper) {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100% !important;
  border-radius: 0;
}

.loading-state,
.empty-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--fg-secondary-color);
  background-color: var(--bg-tertiary-color);
  z-index: 5;

  .iconify {
    font-size: 2.5rem;
    opacity: 0.5;
  }

  span {
    font-size: 0.9rem;
    font-weight: 500;
  }
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>

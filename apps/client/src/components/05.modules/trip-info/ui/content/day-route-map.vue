<script setup lang="ts">
import type { Coordinate, MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section'
import type { IDay } from '~/components/04.features/trip-info/trip-plan/models/types'
import { Icon } from '@iconify/vue'
import { useStorage } from '@vueuse/core'
import { useMapFullscreen } from '~/components/01.kit/kit-map/composables/use-map-fullscreen'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { useRoadRoutesPreference, useTripMapRoadRoutes } from '~/components/03.domain/trip-info/composables/use-trip-map-road-routes'
import { getRouteColor } from '~/components/03.domain/trip-info/geolocation-section/constant/route-color'
import { useTripMetro } from '~/components/04.features/trip-info/trip-sections/map-section/composables/use-trip-metro'
import { km, modeIcons, modes, routeSummary } from '~/components/04.features/trip-info/trip-sections/map-section/lib/journey'
import { segments } from '~/components/04.features/trip-info/trip-sections/map-section/lib/segments'
import { transitKinds } from '~/components/04.features/trip-info/trip-sections/map-section/lib/transit'
import { lazyComponent } from '~/shared/lib/lazy-component'

interface Props {
  day: IDay
}

const props = defineProps<Props>()

// Запоминаем состояние развернутости в localStorage
const isExpanded = useStorage<boolean>('trip-day-route-map-expanded', false)
const useRoadRoutes = useRoadRoutesPreference()
const metro = useTripMetro(() => [props.day], () => true)

const GeolocationMap = lazyComponent(() => import('~/components/03.domain/trip-info/geolocation-section/ui/geolocation-map.vue'))
const wrapperRef = ref<HTMLElement | null>(null)

const { isFullscreen, toggleFullscreen } = useMapFullscreen(wrapperRef)

const kinds = computed(() => transitKinds(props.day.activities))
const parts = computed(() => props.day.activities.map(activity =>
  segments(activity, metro.rides.value.filter(ride => ride.activity.id === activity.id), kinds.value)))
const routes = computed<MapRoute[]>(() => parts.value.flatMap(part => part.routes))

const { displayRoutes, isRouting } = useTripMapRoadRoutes(routes, useRoadRoutes, { tripId: () => props.day.tripId })

const standalonePoints = computed<MapPoint[]>(() => parts.value.flatMap(part => part.points))
const routePoints = computed<MapPoint[]>(() => routes.value.flatMap(route =>
  route.points.filter(point => point.type !== 'connect' && point.stationRole !== 'stop').map(point => ({
    ...point,
    style: { ...point.style, color: getRouteColor(route) },
  }))))
const points = computed(() => [...standalonePoints.value, ...routePoints.value])
const center = computed<Coordinate>(() => {
  const firstPoint = points.value[0]

  if (firstPoint)
    return firstPoint.coordinates

  const firstRoute = routes.value[0]

  return firstRoute?.geometry?.[0] ?? firstRoute?.points[0]?.coordinates ?? [37.6176, 55.7558]
})
const hasMapData = computed(() => points.value.length > 0 || routes.value.length > 0)
const locationsCount = computed(() => points.value.length)
const routesCount = computed(() => routes.value.length)
const locationsLabel = computed(() => {
  const count = locationsCount.value

  return `${count} ${pluralize(
    count,
    'локация',
    'локации',
    'локаций',
  )}`
})
const routesLabel = computed(() => {
  const count = routesCount.value

  return `${count} ${pluralize(
    count,
    'маршрут',
    'маршрута',
    'маршрутов',
  )}`
})
const stats = computed(() => routeSummary(displayRoutes.value))
const distances = computed(() => [...stats.value.totals].filter(([, value]) => value.distance > 0))
const incompleteMetro = computed(() => metro.incomplete.value && !metro.pending.size)

function toggleExpand() {
  isExpanded.value = !isExpanded.value
}
function handleToggleFullscreen() {
  if (!isFullscreen.value && !isExpanded.value) {
    isExpanded.value = true
  }

  toggleFullscreen()
}
function pluralize(
  n: number,
  one: string,
  few: string,
  many: string,
) {
  const abs = Math.abs(n) % 100
  const rem = abs % 10

  if (abs > 10 && abs < 20)
    return many

  if (rem > 1 && rem < 5)
    return few

  if (rem === 1)
    return one

  return many
}
</script>

<template>
  <section
    v-if="hasMapData"
    ref="wrapperRef"
    class="day-route-map-card"
    :class="{
      'is-expanded': isExpanded,
      'is-fullscreen': isFullscreen,
    }"
  >
    <header
      class="day-route-map-card__header"
      role="button"
      tabindex="0"
      :aria-expanded="isExpanded"
      @click="toggleExpand"
      @keydown.enter.prevent="toggleExpand"
      @keydown.space.prevent="toggleExpand"
    >
      <div class="day-route-map-card__info">
        <div class="map-badge-icon">
          <Icon icon="mdi:map-marker-distance" />
        </div>

        <div class="day-route-map-card__title-row">
          <span class="card-title">Карта дня</span>
          <div class="stat-pills">
            <span v-if="locationsCount > 0" class="stat-pill" data-kit-tooltip="Отмеченные локации">
              <Icon icon="mdi:map-marker-outline" />
              <span>{{ locationsLabel }}</span>
            </span>

            <span v-if="routesCount > 0" class="stat-pill" data-kit-tooltip="Маршруты дня">
              <Icon icon="mdi:routes" />
              <span>{{ routesLabel }}</span>
            </span>

            <span v-if="stats.distance > 0" class="stat-pill stat-pill--highlight" data-kit-tooltip="Сумма учтённых участков">
              <Icon icon="mdi:navigation-variant-outline" />
              <span>{{ stats.estimated ? '≈ ' : '' }}{{ km(stats.distance) }}</span>
            </span>
          </div>
        </div>
      </div>

      <div class="day-route-map-card__actions" @click.stop>
        <KitTooltip :text="isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'">
          <button
            type="button"
            class="map-icon-action-btn"
            :class="{ 'is-active': isFullscreen }"
            :aria-label="isFullscreen ? 'Свернуть полноэкранный режим' : 'Открыть на весь экран'"
            @click="handleToggleFullscreen"
          >
            <Icon :icon="isFullscreen ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'" />
          </button>
        </KitTooltip>

        <button
          type="button"
          class="map-expand-btn"
          :class="{ 'is-expanded': isExpanded }"
          @click="toggleExpand"
        >
          <span class="btn-label">{{ isExpanded ? 'Свернуть карту' : 'Развернуть карту' }}</span>
          <Icon icon="mdi:chevron-down" class="btn-chevron" :class="{ 'is-rotated': isExpanded }" />
        </button>
      </div>
    </header>

    <div v-if="distances.length || incompleteMetro" class="route-distances">
      <span
        v-for="[key, value] in distances"
        :key="key"
        :data-kit-tooltip="key === 'metro' ? 'По прямой между станциями' : value.direct || key === 'flight' ? 'Есть участки по прямой' : undefined"
      >
        <Icon :icon="modeIcons[key]" />
        {{ modes[key] }}
        <strong>{{ value.direct || key === 'metro' || key === 'flight' ? '≈ ' : '' }}{{ km(value.distance) }}</strong>
      </span>
      <span v-if="isRouting || metro.pending.size">Уточняем расстояния…</span>
      <span v-if="incompleteMetro">Учтены не все поездки на метро</span>
    </div>

    <Transition name="expand-map">
      <div v-if="isExpanded || isFullscreen" class="day-route-map-card__content">
        <GeolocationMap
          :points="points"
          :routes="displayRoutes"
          :center="center"
          height="100%"
          :is-fullscreen="isFullscreen"
          :is-loading="false"
          :readonly="true"
          :with-panel="false"
          with-fullscreen-control
          mode="pan"
          use-static-renderer
          :interactive-on-click="!isFullscreen"
          @toggle-fullscreen="handleToggleFullscreen"
        />
      </div>
    </Transition>
  </section>
</template>

<style scoped lang="scss">
.day-route-map-card {
  position: relative;
  display: flex;
  flex-direction: column;
  margin-top: 20px;
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  overflow: hidden;
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;

  &:hover {
    border-color: color-mix(in srgb, var(--fg-accent-color) 35%, var(--border-secondary-color));
  }

  &.is-expanded {
    box-shadow: var(--s-m);

    .day-route-map-card__header {
      border-bottom: 1px solid var(--border-secondary-color);
    }
  }

  &.is-fullscreen {
    --map-safe-top: 0px;
    --map-safe-right: 0px;
    position: fixed;
    inset: 0;
    z-index: 2000;
    height: 100vh;
    height: 100dvh;
    margin: 0;
    padding: var(--safe-area-inset-top, 0px) var(--safe-area-inset-right, 0px) var(--safe-area-inset-bottom, 0px)
      var(--safe-area-inset-left, 0px);
    border: none;
    border-radius: 0;
    background-color: var(--bg-primary-color);
    box-shadow: none;

    .day-route-map-card__header {
      border-radius: 0;
      border-bottom: 1px solid var(--border-secondary-color);
      background-color: var(--bg-secondary-color);
      flex-shrink: 0;
    }

    .day-route-map-card__content {
      flex: 1;
      min-height: 0;
    }
  }
}

.day-route-map-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  gap: 12px;
  cursor: pointer;
  user-select: none;
  background-color: var(--bg-secondary-color);
  transition: background-color 0.2s ease;

  &:hover {
    background-color: var(--bg-hover-color);

    .map-badge-icon {
      background-color: color-mix(in srgb, var(--fg-accent-color) 20%, transparent);
      color: var(--fg-accent-color);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: -2px;
  }
}

.route-distances {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  padding: 8px 16px;
  border-top: 1px solid var(--border-secondary-color);
  color: var(--fg-secondary-color);
  font-size: 0.8rem;

  span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  strong {
    color: var(--fg-primary-color);
    font-weight: 600;
    white-space: nowrap;
  }
}

.day-route-map-card__info {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1;
}

.map-badge-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--r-s);
  background-color: color-mix(in srgb, var(--fg-accent-color) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--fg-accent-color) 22%, transparent);
  color: var(--fg-accent-color);
  font-size: 1.15rem;
  flex-shrink: 0;
  transition: all 0.2s ease;
}

.day-route-map-card__title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  min-width: 0;
}

.card-title {
  font-family: var(--font-accent);
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--fg-primary-color);
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.stat-pills {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.stat-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.76rem;
  font-weight: 500;
  color: var(--fg-secondary-color);
  background-color: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: 999px;
  padding: 4px 9px;
  line-height: 1.2;
  transition: all 0.15s ease;

  .iconify {
    font-size: 0.88rem;
    color: var(--fg-accent-color);
  }

  &--highlight {
    background-color: color-mix(in srgb, var(--fg-accent-color) 8%, var(--bg-primary-color));
    border-color: color-mix(in srgb, var(--fg-accent-color) 25%, transparent);
    color: var(--fg-primary-color);
  }
}

.day-route-map-card__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.map-icon-action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  background: transparent;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
  color: var(--fg-secondary-color);
  cursor: pointer;
  font-size: 1.1rem;
  transition: all 0.2s ease;

  &:hover {
    color: var(--fg-accent-color);
    border-color: var(--fg-accent-color);
    background-color: var(--bg-hover-color);
  }

  &.is-active {
    color: var(--fg-accent-color);
    background-color: color-mix(in srgb, var(--fg-accent-color) 12%, transparent);
    border-color: var(--fg-accent-color);
  }
}

.map-expand-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  background-color: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
  color: var(--fg-secondary-color);
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
  height: 30px;

  &:hover {
    color: var(--fg-primary-color);
    border-color: var(--fg-accent-color);
    background-color: var(--bg-hover-color);
  }

  &.is-expanded {
    color: var(--fg-accent-color);
    border-color: color-mix(in srgb, var(--fg-accent-color) 40%, transparent);
    background-color: color-mix(in srgb, var(--fg-accent-color) 8%, transparent);
  }

  .btn-chevron {
    font-size: 1rem;
    transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);

    &.is-rotated {
      transform: rotate(180deg);
    }
  }
}

.day-route-map-card__content {
  height: 380px;
  position: relative;
  width: 100%;
}

.expand-map-enter-active,
.expand-map-leave-active {
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  max-height: 600px;
  opacity: 1;
  overflow: hidden;
}

.expand-map-enter-from,
.expand-map-leave-to {
  max-height: 0;
  opacity: 0;
}

@include media-down(sm) {
  .day-route-map-card__header {
    padding: 10px 12px;
  }

  .card-title {
    font-size: 0.88rem;
  }

  .stat-pill {
    padding: 1px 7px;
    font-size: 0.72rem;
  }

  .map-expand-btn .btn-label {
    display: none;
  }

  .map-expand-btn {
    padding: 5px 8px;
  }
}
</style>

<script setup lang="ts">
import type { useGeolocationMap } from '~/components/03.domain/trip-info/geolocation-section/composables/use-geolocation-map'
import type { ActivitySectionGeolocation, MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { IDay } from '~/components/04.features/trip-info/trip-plan/models/types'
import { Icon } from '@iconify/vue'
import { useFullscreen, useMediaQuery, useStorage } from '@vueuse/core'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitSelectWithSearch } from '~/components/01.kit/kit-select-with-search'
import { KitSwitch } from '~/components/01.kit/kit-switch'
import { getRouteColor } from '~/components/03.domain/trip-info/geolocation-section/constant/route-color'
import GeolocationMap from '~/components/03.domain/trip-info/geolocation-section/ui/geolocation-map.vue'
import { visibleTravelSections } from '~/components/03.domain/trip-info/lib/metro-geolocation'
import { timeToMinutes } from '~/shared/lib/date-time'
import { EActivitySectionType } from '~/shared/types/models/activity'
import { useRoadRoutesPreference, useTripMapRoadRoutes } from '../composables/use-trip-map-road-routes'
import { useTripMetro } from '../composables/use-trip-metro'
import { TripMapDetailsItem } from './details'
import TripMapSidebarItem from './trip-map-sidebar-item.vue'

interface Props {
  days: IDay[]
}
interface TimelineItem {
  item: MapPoint | MapRoute
  type: 'point' | 'route'
}
interface TimelineActivity {
  id: string
  dayNumber: number
  dayTitle: string
  title: string
  startTime: string
  endTime: string
  items: TimelineItem[]
}

const props = defineProps<Props>()

const router = useRouter()
const isMobile = useMediaQuery('(max-width: 768px)')
const isSmallScreen = useMediaQuery('(max-width: 1200px)')
const isLargeScreen = useMediaQuery('(min-width: 1920px)')
const useRoadRoutes = useRoadRoutesPreference()
const showActivityLabels = useStorage('trip-map:activity-labels', true)
const showMetro = useStorage('trip-map:metro', true)
const {
  rides,
  hasMetro,
  hasError,
  incomplete,
  pending,
  reload,
} = useTripMetro(() => props.days, () => showMetro.value)

const mapSectionWrapperRef = ref<HTMLElement | null>(null)

const { isFullscreen: isNativeFullscreen, isSupported: isFullscreenSupported, toggle: toggleNativeFullscreen } = useFullscreen(mapSectionWrapperRef)

const isCustomFullscreen = ref(false)
const mapController = shallowRef<ReturnType<typeof useGeolocationMap>>()
const selectedDayId = ref('all')
const selectedItemId = ref<string | null>(null)
const isRoutingExpanded = ref(false)
const isSidebarVisible = ref(!isSmallScreen.value)
const sidebarWidth = ref(320)
const isSidebarResizing = ref(false)
const detailsPanelRef = ref<HTMLElement | null>(null)
const detailsWidth = ref(480)
const detailsHeight = ref<number>()
const isDetailsResizing = ref(false)
let previousView: { center: [number, number], zoom: number, bearing: number, pitch: number } | undefined

const isFullscreen = computed(() => isNativeFullscreen.value || isCustomFullscreen.value)
const dayOptions = computed(() => {
  const options: Array<{ value: string, label: string, dayNumber: number | null }> = [{ value: 'all', label: 'Все дни', dayNumber: null }]
  props.days.forEach((day, index) => {
    options.push({ value: day.id, label: day.title || `День ${index + 1}`, dayNumber: index + 1 })
  })

  return options
})
const allGeoSections = computed(() => {
  const sections: { section: ActivitySectionGeolocation, dayId: string, activityId: string, activityTitle: string }[] = []
  props.days.forEach((day) => {
    day.activities.forEach((activity) => {
      visibleTravelSections(activity.sections).forEach((section) => {
        if (section.type === EActivitySectionType.GEOLOCATION) {
          sections.push({ section, dayId: day.id, activityId: activity.id, activityTitle: activity.title })
        }
      })
    })
  })

  return sections
})
const allPoints = computed(() => allGeoSections.value.flatMap(s => s.section.points.map(p => ({ ...p, dayId: s.dayId }))))
const allRoutes = computed(() => allGeoSections.value.flatMap(s => s.section.routes.map(r => ({ ...r, dayId: s.dayId }))))
const filteredPoints = computed(() => selectedDayId.value === 'all' ? allPoints.value : allPoints.value.filter(p => p.dayId === selectedDayId.value))
const filteredRoutes = computed(() => selectedDayId.value === 'all' ? allRoutes.value : allRoutes.value.filter(r => r.dayId === selectedDayId.value))

const {
  displayRoutes: roadRoutes,
  isRouting,
  completed,
  total,
  hasResolvedRoutes,
  hasUnresolvedRoutes,
  isOnline,
} = useTripMapRoadRoutes(filteredRoutes, useRoadRoutes)

const visibleRides = computed(() => rides.value.filter(ride => selectedDayId.value === 'all' || ride.dayId === selectedDayId.value))
const selectedRide = computed(() => visibleRides.value.find(ride => ride.route.id === selectedItemId.value))
const geolocationMapRoutes = computed(() => [...roadRoutes.value, ...visibleRides.value.map(ride => ride.route)])
const timelineActivities = computed<TimelineActivity[]>(() => props.days.flatMap((day, dayIndex) => {
  if (selectedDayId.value !== 'all' && day.id !== selectedDayId.value)
    return []

  return [...day.activities]
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))
    .map((activity) => {
      const geoSections = visibleTravelSections(activity.sections).filter(section => section.type === EActivitySectionType.GEOLOCATION)
      const items = geoSections.flatMap((section): TimelineItem[] => [
        ...section.points.map(point => ({ item: point, type: 'point' as const })),
        ...section.routes.flatMap(route => [
          { item: { ...route, color: getRouteColor(route) }, type: 'route' as const },
          ...route.points.filter(point => point.type !== 'connect').map(point => ({ item: withRouteColor(point, route), type: 'point' as const })),
        ]),
      ])

      for (const ride of visibleRides.value) {
        if (ride.activity.id === activity.id)
          items.push({ item: ride.route, type: 'route' })
      }

      return {
        id: activity.id,
        dayNumber: dayIndex + 1,
        dayTitle: day.title || `День ${dayIndex + 1}`,
        title: activity.title,
        startTime: activity.startTime,
        endTime: activity.endTime,
        items,
      }
    })
    .filter(activity => activity.items.length > 0)
}))
const selectedActivity = computed(() => {
  if (!selectedItemId.value)
    return null

  if (selectedRide.value)
    return selectedRide.value.activity

  const geoSection = allGeoSections.value.find(s =>
    s.section.points.some(p => p.id === selectedItemId.value)
    || s.section.routes.some((route: MapRoute) =>
      route.id === selectedItemId.value
      || route.points.some(point => point.id === selectedItemId.value)))

  if (!geoSection)
    return null

  const day = props.days.find(d => d.id === geoSection.dayId)

  return day?.activities.find(a => a.id === geoSection.activityId) || null
})
const activityDayId = computed(() => selectedRide.value?.dayId
  ?? props.days.find(day => day.activities.some(activity => activity.id === selectedActivity.value?.id))?.id)
const isActivityDayOnly = computed(() => selectedDayId.value === activityDayId.value)
const dayFilterLabel = computed(() => isActivityDayOnly.value ? 'Показать все дни' : 'Показать только день активности')
const detailsPanelStyle = computed(() => {
  if (isLargeScreen.value)
    return { width: `${detailsWidth.value}px` }

  if (isSmallScreen.value)
    return {}

  return {
    height: detailsHeight.value ? `${detailsHeight.value}px` : undefined,
    maxHeight: detailsHeight.value ? '60%' : undefined,
    left: isSidebarVisible.value ? `${sidebarWidth.value + 24}px` : undefined,
  }
})
const mapCenter = computed((): [number, number] => {
  if (allPoints.value.length > 0)
    return allPoints.value[0].coordinates

  const firstRoute = allRoutes.value[0] ?? visibleRides.value[0]?.route

  if (firstRoute?.geometry?.length)
    return firstRoute.geometry[0]

  if (firstRoute?.points?.length)
    return firstRoute.points[0].coordinates

  return [37.6176, 55.7558] // Moscow
})

const geolocationMapPoints = computed<MapPoint[]>(() => {
  const routePoints = filteredRoutes.value.flatMap(route =>
    route.points.filter(point => point.type !== 'connect').map(point => withRouteColor(point, route)))

  const stations = visibleRides.value.flatMap(ride => ride.route.points)

  const points = [...filteredPoints.value, ...routePoints]

  if (!showActivityLabels.value)
    return [...points, ...stations]

  const titles = new Map<string, string>()

  for (const { section, activityTitle, dayId } of allGeoSections.value) {
    if (selectedDayId.value !== 'all' && selectedDayId.value !== dayId)
      continue

    for (const point of section.points)
      titles.set(point.id, activityTitle.trim())

    for (const route of section.routes) {
      for (const point of route.points)
        titles.set(point.id, stationLabel(route, point) || activityTitle.trim())
    }
  }

  return [...points.map(point => ({ ...point, activityLabel: titles.get(point.id) })), ...stations]
})
const routingStatus = computed(() => {
  if (isRouting.value)
    return 'Строим маршруты'

  if (hasUnresolvedRoutes.value)
    return isOnline.value ? 'Пунктиром показан путь по прямой' : 'Ждём подключения к сети'

  return ''
})

watch(showMetro, () => {
  selectedItemId.value = null
})
// The catalog and the map load independently. Fit after both are ready,
// including on days with no standalone geolocation sections.
watch([mapController, selectedDayId, () => visibleRides.value.length, () => pending.size], ([controller, , count, loading]) => {
  if (controller && count && !loading && !selectedItemId.value) {
    controller.fitToContent(geolocationMapPoints.value, geolocationMapRoutes.value, {
      padding: 60,
      maxZoom: 15,
      duration: 0,
    })
  }
}, { flush: 'post' })

function selectSidebarDay() {
  previousView = undefined
  selectedItemId.value = null
}
async function toggleActivityDay() {
  const controller = mapController.value
  const map = controller?.mapInstance.value
  const day = activityDayId.value

  if (!day || !map || !controller)
    return

  map.stop()

  if (isActivityDayOnly.value) {
    selectedDayId.value = 'all'

    if (previousView)
      map.easeTo({ ...previousView, duration: 400 })

    previousView = undefined

    return
  }

  previousView = {
    center: map.getCenter().toArray(),
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
  }
  selectedDayId.value = day
  await nextTick()

  const panel = detailsPanelRef.value

  if (!panel || selectedDayId.value !== day)
    return

  controller.fitToContent(geolocationMapPoints.value, geolocationMapRoutes.value, {
    padding: getDayPadding(map.getContainer(), panel),
    maxZoom: 16,
  })
}

function getDayPadding(container: HTMLElement, panel: HTMLElement) {
  const { clientWidth, clientHeight } = container
  const left = isSidebarVisible.value ? sidebarWidth.value + 36 : 32
  const right = isLargeScreen.value ? panel.offsetWidth + 136 : 56
  const bottom = isLargeScreen.value ? 32 : panel.offsetHeight + 84

  return {
    left,
    right: Math.max(16, Math.min(right, clientWidth - left - 64)),
    top: 48,
    bottom: Math.max(16, Math.min(bottom, clientHeight - 112)),
  }
}

async function openActivityDay() {
  const day = activityDayId.value
  const activity = selectedActivity.value?.id

  if (!day)
    return

  if (isFullscreen.value)
    await handleToggleFullscreen()

  await router.push({ query: { day, view: 'plan', activity } })
}
function stationLabel(route: MapRoute, point: MapPoint) {
  if (route.transportMode === 'transit' || route.transportMode === 'cable')
    return point.address !== route.title ? point.address : undefined
}

function withRouteColor(point: MapPoint, route: MapRoute): MapPoint {
  return { ...point, style: { ...point.style, color: getRouteColor(route) } }
}
async function handleToggleFullscreen() {
  if (isFullscreenSupported.value) {
    try {
      await toggleNativeFullscreen()
      isCustomFullscreen.value = false
    }
    catch {
      isCustomFullscreen.value = !isCustomFullscreen.value
    }
  }
  else {
    isCustomFullscreen.value = !isCustomFullscreen.value
  }

  nextTick(() => {
    mapController.value?.mapInstance.value?.resize()
  })
}
function startSidebarResize(e: MouseEvent) {
  isSidebarResizing.value = true
  const startX = e.clientX
  const startWidth = sidebarWidth.value

  const doResize = (moveEvent: MouseEvent) => {
    if (!isSidebarResizing.value)
      return

    const newWidth = startWidth + (moveEvent.clientX - startX)

    if (newWidth > 200 && newWidth < 600) {
      sidebarWidth.value = newWidth
    }
  }

  const stopResize = () => {
    isSidebarResizing.value = false
    document.removeEventListener('mousemove', doResize)
    document.removeEventListener('mouseup', stopResize)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }

  document.addEventListener('mousemove', doResize)
  document.addEventListener('mouseup', stopResize)
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
}
function startDetailsResize(e: MouseEvent) {
  if (!detailsPanelRef.value)
    return

  isDetailsResizing.value = true
  const startX = e.clientX
  const startY = e.clientY
  const isSideMode = isLargeScreen.value
  const startSize = isSideMode ? detailsWidth.value : detailsPanelRef.value.offsetHeight

  const doResize = (moveEvent: MouseEvent) => {
    if (!isDetailsResizing.value)
      return

    if (isSideMode) {
      const diff = startX - moveEvent.clientX
      const newWidth = startSize + diff

      if (newWidth > 300 && newWidth < 1000) {
        detailsWidth.value = newWidth
      }
    }
    else {
      const diff = startY - moveEvent.clientY
      const newHeight = startSize + diff

      if (newHeight > 150 && newHeight < 600) {
        detailsHeight.value = newHeight
      }
    }
  }

  const stopResize = () => {
    isDetailsResizing.value = false
    document.removeEventListener('mousemove', doResize)
    document.removeEventListener('mouseup', stopResize)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }

  document.addEventListener('mousemove', doResize)
  document.addEventListener('mouseup', stopResize)
  document.body.style.cursor = isSideMode ? 'col-resize' : 'row-resize'
  document.body.style.userSelect = 'none'
}
function onMapReady(controller: ReturnType<typeof useGeolocationMap>) {
  mapController.value = controller
}
function handleMapClick(coords: [number, number]) {
  const controller = mapController.value
  const map = controller?.mapInstance.value

  if (!map || !controller)
    return

  const id = controller.getStaticItemId(map.project(coords))
  const ride = visibleRides.value.find(ride => ride.route.points.some(point => point.id === id))

  selectedItemId.value = ride?.route.id ?? id

  if (selectedItemId.value && isSmallScreen.value)
    isSidebarVisible.value = false
}
function focusRoute(item: MapRoute) {
  if (item.isMetro) {
    mapController.value?.fitToContent([], [item], { padding: 72, maxZoom: 15 })

    return
  }

  const start = item.geometry?.[0] || item.points[0]?.coordinates

  if (start)
    mapController.value?.flyToLocation(start[0], start[1], 13)
}
function focusOnItem(item: MapPoint | MapRoute) {
  selectedItemId.value = item.id

  if ('coordinates' in item) { // MapPoint
    mapController.value?.flyToLocation(item.coordinates[0], item.coordinates[1], 14)
  }
  else {
    focusRoute(item)
  }

  if (isSmallScreen.value) {
    isSidebarVisible.value = false
  }
}
</script>

<template>
  <div ref="mapSectionWrapperRef" class="trip-map-section-wrapper" :class="{ 'is-fullscreen': isFullscreen }">
    <div class="trip-map-section">
      <main class="map-view">
        <Transition name="slide-left">
          <aside
            v-show="isSidebarVisible"
            class="sidebar"
            :style="{ width: !isSmallScreen ? `${sidebarWidth}px` : undefined }"
          >
            <div class="resizer sidebar-resizer" @mousedown.prevent="startSidebarResize" />

            <div class="sidebar-header">
              <KitSelectWithSearch
                v-model="selectedDayId"
                :items="dayOptions"
                :icon="isMobile ? 'mdi:calendar-outline' : undefined"
                :clearable="false"
                size="sm"
                @update:model-value="selectSidebarDay"
              >
                <template #item="{ item }">
                  <div class="day-option-content">
                    <div v-if="(item).dayNumber" class="day-number-badge">
                      {{ (item).dayNumber }}
                    </div>
                    <span>{{ item.label }}</span>
                  </div>
                </template>
              </KitSelectWithSearch>
              <KitBtn
                :variant="isRoutingExpanded ? 'tonal' : 'text'"
                :color="isRoutingExpanded ? 'primary' : 'secondary'"
                size="sm"
                icon="mdi:tune-variant"
                aria-label="Настройки маршрута"
                :aria-expanded="isRoutingExpanded"
                title="Настройки маршрута"
                @click="isRoutingExpanded = !isRoutingExpanded"
              />
              <KitBtn
                variant="text"
                size="sm"
                :icon="isMobile ? 'mdi:close' : 'mdi:chevron-left'"
                aria-label="Скрыть панель"
                title="Скрыть панель"
                class="close-sidebar-btn"
                @click="isSidebarVisible = false"
              />
            </div>
            <div class="sidebar-routing">
              <label v-if="isRoutingExpanded" class="road-route-switch">
                <span>По дорогам и тропам</span>
                <KitSwitch v-model="useRoadRoutes" size="sm" />
              </label>
              <label v-if="isRoutingExpanded" class="road-route-switch">
                <span>Названия активностей</span>
                <KitSwitch v-model="showActivityLabels" size="sm" />
              </label>
              <label v-if="isRoutingExpanded && hasMetro" class="road-route-switch metro-switch">
                <span>Метро</span>
                <KitSwitch v-model="showMetro" size="sm" />
              </label>
              <div v-if="showMetro && hasMetro && (isRoutingExpanded || pending.size || hasError || incomplete)" class="metro-status" role="status">
                <div v-if="pending.size" class="routing-note">
                  Загружаем станции…
                </div>
                <div v-else-if="hasError" class="routing-note">
                  Не все линии загружены
                  <KitBtn size="sm" variant="text" @click="reload">
                    Повторить
                  </KitBtn>
                </div>
                <div v-else-if="incomplete" class="routing-note">
                  Для части поездок нет координат станций
                </div>
                <div v-else class="routing-note">
                  Линии метро показаны схематично
                </div>
              </div>
              <div v-if="routingStatus && (isRoutingExpanded || isRouting || !isOnline)" class="routing-note" role="status">
                <span>{{ routingStatus }}</span>
                <span v-if="isRouting" class="routing-count">{{ completed }} / {{ total }}</span>
              </div>
              <progress
                v-if="isRouting"
                class="routing-progress"
                aria-label="Построение маршрутов"
                :value="completed"
                :max="total"
              />
            </div>
            <div class="sidebar-content">
              <div v-if="timelineActivities.length > 0" class="timeline-list">
                <section v-for="activity in timelineActivities" :key="activity.id" class="timeline-activity">
                  <p v-if="selectedDayId === 'all'" class="timeline-day">
                    День {{ activity.dayNumber }} · {{ activity.dayTitle }}
                  </p>
                  <div class="timeline-activity-header">
                    <span class="timeline-time">{{ activity.startTime }}–{{ activity.endTime }}</span>
                    <span class="timeline-title">{{ activity.title }}</span>
                  </div>
                  <div class="timeline-items">
                    <TripMapSidebarItem
                      v-for="entry in activity.items"
                      :key="`${entry.type}-${entry.item.id}`"
                      :item="entry.item"
                      :type="entry.type"
                      :active="selectedItemId === entry.item.id"
                      @click="focusOnItem(entry.item)"
                    />
                  </div>
                </section>
              </div>
              <div v-else class="empty-state">
                <Icon icon="mdi:map-marker-off-outline" />
                <p>Нет данных для отображения.</p>
              </div>
            </div>
            <div v-if="hasResolvedRoutes" class="map-credits">
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>
              <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Исправить карту</a>
            </div>
          </aside>
        </Transition>

        <KitBtn
          v-show="!isSidebarVisible"
          class="sidebar-open-btn"
          icon="mdi:menu"
          variant="solid"
          size="xs"
          color="secondary"
          title="Показать список"
          @click="isSidebarVisible = true"
        />

        <GeolocationMap
          class="trip-map-canvas"
          :is-loading="false"
          :points="geolocationMapPoints"
          :routes="geolocationMapRoutes"
          use-static-renderer
          :readonly="true"
          :center="mapCenter"
          height="100%"
          mode="pan"
          :with-panel="false"
          with-fullscreen-control
          :is-fullscreen="isFullscreen"
          :active-item-id="selectedItemId"
          @map-ready="onMapReady"
          @map-click="handleMapClick"
          @toggle-fullscreen="handleToggleFullscreen"
        />

        <Transition name="slide-up">
          <div
            v-if="selectedActivity"
            ref="detailsPanelRef"
            class="details-panel"
            :class="{ 'is-side-panel': isLargeScreen }"
            :style="detailsPanelStyle"
          >
            <div class="details-resizer" @mousedown.prevent="startDetailsResize" />
            <div v-if="activityDayId" class="activity-day-actions">
              <KitBtn
                :icon="isActivityDayOnly ? 'mdi:calendar-check' : 'mdi:calendar-filter-outline'"
                :color="isActivityDayOnly ? 'primary' : 'secondary'"
                :aria-label="dayFilterLabel"
                :title="dayFilterLabel"
                :aria-pressed="isActivityDayOnly"
                @click="toggleActivityDay"
              />
              <KitBtn
                icon="mdi:calendar-arrow-right"
                color="secondary"
                aria-label="Открыть план дня"
                title="Открыть план дня"
                @click="openActivityDay"
              />
            </div>
            <TripMapDetailsItem
              :key="selectedActivity.id"
              :activity="selectedActivity"
              @close="selectedItemId = null"
            >
              <div v-if="selectedRide" class="metro-details">
                <strong>
                  <Icon icon="mdi:subway-variant" :color="selectedRide.route.color" />
                  {{ selectedRide.line }} · ~{{ selectedRide.minutes }} мин
                </strong>
                <span>{{ selectedRide.direction }}</span>
                <span>{{ selectedRide.route.points.map(point => point.address).join(' → ') }}</span>
              </div>
            </TripMapDetailsItem>
          </div>
        </Transition>
      </main>
    </div>
  </div>
</template>

<style scoped lang="scss">
.trip-map-section-wrapper {
  display: flex;
  justify-content: center;
  width: 100%;
  position: relative;
  z-index: 6;
}

.is-fullscreen,
&:fullscreen {
  position: fixed;
  top: var(--safe-area-inset-top) !important;
  left: 0;
  width: 100vw;
  height: calc(100vh - var(--safe-area-inset-top)) !important;
  z-index: 100;
  padding: 0;
  background-color: var(--bg-primary-color);
}

.trip-map-section {
  width: 100%;
  position: relative;
  display: flex;
  flex-direction: column;

  .is-fullscreen &,
  :fullscreen & {
    max-width: 100%;
  }
}

.map-view {
  position: relative;
  width: 100%;
  height: 100%;
  flex: 1;
  background-color: var(--bg-primary-color);
  overflow: hidden;
}

.trip-map-canvas {
  isolation: isolate;
}

.sidebar {
  position: absolute;
  top: 12px;
  left: 12px;
  bottom: 12px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  background-color: rgba(var(--bg-secondary-color-rgb), 0.85);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border-radius: var(--r-m);
  border: 1px solid var(--border-secondary-color);
  box-shadow: var(--s-l);
  min-width: 200px;
  max-width: 80vw;
}

.resizer {
  position: absolute;
  z-index: 21;
  background-color: transparent;
  transition: background-color 0.2s;

  &:hover,
  &:active {
    background-color: var(--primary-color);
    opacity: 0.5;
  }
}

.sidebar-resizer {
  top: 0;
  right: 0;
  width: 5px;
  height: 100%;
  cursor: col-resize;
}

.sidebar-header {
  padding: 10px 10px 0;
  background: var(--bg-secondary-color);
  border-radius: var(--r-m) var(--r-m) 0 0;
  display: flex;
  gap: 8px;
  align-items: center;
  flex-shrink: 0;

  :deep(.kit-select-with-search) {
    flex-grow: 1;
    min-width: 0;
  }
  :deep(.dropdown-panel) {
    width: calc(50vh);
    max-width: calc(50vh);
    max-height: calc(50vh);
  }
  :deep(.day-option-content) {
    display: flex;
    align-items: center;
    gap: 8px;
  }
}

.day-number-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background-color: var(--bg-tertiary-color);
  color: var(--fg-secondary-color);
  font-size: 0.75rem;
  font-weight: 600;
  flex-shrink: 0;
}

.close-sidebar-btn {
  flex-shrink: 0;
  color: var(--fg-secondary-color);
  &:hover {
    color: var(--fg-primary-color);
  }
}

.sidebar-open-btn {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 7;
  box-shadow: var(--s-m);
}

.sidebar-content {
  padding: 8px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  flex: 1;

  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    background-color: var(--border-primary-color);
    border-radius: 4px;
  }
}

.metro-details {
  display: grid;
  gap: 4px;
  padding: 10px 12px;
  border-radius: var(--r-s);
  background: var(--bg-secondary-color);
  font-size: 0.875rem;
  line-height: 1.5;

  strong {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .iconify {
    flex-shrink: 0;
    font-size: 1.25rem;
  }
}

.sidebar-routing {
  background: var(--bg-secondary-color);
  padding: 2px 14px 6px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--border-secondary-color);
}

.road-route-switch {
  display: flex;
  min-height: 40px;
  font-weight: 500;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  font-size: 0.875rem;
}

.routing-note,
.map-credits {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  color: var(--fg-secondary-color);
  font-size: 0.75rem;
}

.routing-note {
  padding-bottom: 5px;
}

.routing-count {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.routing-progress {
  display: block;
  width: 100%;
  height: 4px;
  margin-bottom: 6px;
  border: none;
  border-radius: var(--r-full);
  overflow: hidden;
  appearance: none;
  background: var(--bg-tertiary-color);

  &::-webkit-progress-bar {
    background: var(--bg-tertiary-color);
  }
  &::-webkit-progress-value {
    background: var(--fg-accent-color);
  }
  &::-moz-progress-bar {
    background: var(--fg-accent-color);
  }
}

.map-credits {
  flex-shrink: 0;
  flex-wrap: wrap;
  justify-content: center;
  padding: 5px 8px;
  background: var(--bg-secondary-color);
  border-top: 1px solid var(--border-secondary-color);
  border-radius: 0 0 var(--r-m) var(--r-m);

  a {
    color: inherit;
    text-decoration: none;
    line-height: 24px;

    &:hover,
    &:focus-visible {
      text-decoration: underline;
    }
  }
}

.timeline-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.timeline-activity {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: var(--r-s);
  background-color: rgba(var(--bg-tertiary-color-rgb), 0.45);
  border: 1px solid var(--border-secondary-color);
}

.timeline-day {
  margin: 0 0 2px;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--fg-tertiary-color);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.timeline-activity-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.timeline-time {
  flex-shrink: 0;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  color: var(--fg-accent-color);
}

.timeline-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--fg-primary-color);
}

.timeline-items {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.details-panel {
  position: absolute;
  z-index: 15;
  bottom: 12px;
  left: 12px;
  right: 12px;
  max-width: 760px;
  margin-inline: auto;
  max-height: min(45%, 360px);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  background: var(--bg-primary-color);
  box-shadow: var(--s-xl);

  &.is-side-panel {
    top: 12px;
    bottom: auto;
    right: 60px;
    left: auto;
    max-width: none;
    max-height: calc(100% - 24px);
  }
}

.activity-day-actions {
  display: flex;
  gap: 8px;
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;

  > button {
    box-sizing: border-box;
    flex: none;
    width: 46px;
    height: 46px;
    padding: 0;
    border-radius: 50%;
    box-shadow: var(--s-xl);

    &:not([aria-pressed='true']) {
      background-color: var(--bg-primary-color);
      color: var(--fg-primary-color);
    }
  }
}

.details-panel.is-side-panel .activity-day-actions {
  flex-direction: column;
  bottom: auto;
  top: 0;
  left: auto;
  right: calc(100% + 8px);
}

.details-resizer {
  position: absolute;
  z-index: 1;
  top: 0;
  left: 0;
  width: 100%;
  height: 12px;
  display: grid;
  place-items: center;
  cursor: row-resize;

  &::after {
    content: '';
    width: 36px;
    height: 4px;
    border-radius: var(--r-full);
    background: var(--border-primary-color);
  }

  &:hover::after,
  &:active::after {
    background: var(--fg-accent-color);
  }

  .is-side-panel & {
    width: 12px;
    height: 100%;
    cursor: col-resize;

    &::after {
      width: 4px;
      height: 36px;
    }
  }
}

.empty-state {
  text-align: center;
  padding: 2rem 1rem;
  color: var(--fg-tertiary-color);
  display: flex;
  flex-direction: column;
  align-items: center;

  .iconify {
    font-size: 2.5rem;
    margin-bottom: 0.5rem;
    opacity: 0.7;
  }

  p {
    margin: 0;
    font-size: 0.85rem;
  }
}

.slide-left-enter-active,
.slide-left-leave-active {
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.5, 1);
}
.slide-left-enter-from,
.slide-left-leave-to {
  transform: translateX(-100%);
  opacity: 0;
}

.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.5, 1);
}
.slide-up-enter-from,
.slide-up-leave-to {
  transform: translateY(100%);
  opacity: 0;
}

@media (max-width: 1200px) {
  .resizer,
  .details-resizer {
    display: none;
  }
  .sidebar {
    width: 320px !important;
  }
  .details-panel {
    max-height: 45%;
  }
}

@media (max-width: 768px) {
  .trip-map-section-wrapper {
    padding: 0;
  }
  .map-view {
    border-radius: 0;
    border: none;
  }
  .sidebar {
    width: calc(100% - 60px) !important;
    max-height: 100%;

    .sidebar-content {
      order: -2;
    }

    .sidebar-header {
      padding: 6px 8px;
      gap: 4px;
      container-type: inline-size;
      border-top: 1px solid var(--border-secondary-color);
      border-radius: 0 0 var(--r-m) var(--r-m);

      :deep(.dropdown-panel) {
        width: 100cqw;
        max-width: none;
      }
    }

    &:has(.map-credits) .sidebar-header {
      border-radius: 0;
    }

    .sidebar-routing {
      order: -1;
      display: flex;
      flex-direction: column;
      padding: 4px 12px;
      border-top: 1px solid var(--border-secondary-color);
      border-bottom: none;

      &:empty {
        display: none;
      }
    }

    .road-route-switch {
      min-height: 36px;
      font-size: 0.8125rem;
    }

    .metro-switch,
    .metro-status {
      order: 1;
    }

    .routing-note {
      padding: 0 0 4px;
      line-height: 1.35;
    }

    .routing-progress {
      margin: 2px 0 4px;
    }

    .map-credits {
      padding: 0 8px 2px;
      border-top: none;
      font-size: 0.6875rem;
    }
  }
  .details-panel {
    inset: auto 8px 8px;
    max-height: 50%;
  }
}
</style>

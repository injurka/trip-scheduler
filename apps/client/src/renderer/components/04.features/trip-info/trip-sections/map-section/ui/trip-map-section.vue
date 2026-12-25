<script setup lang="ts">
import type { Mode, Row } from '../lib/journey'
import type { Pin } from '../lib/views'
import type { useGeolocationMap } from '~/components/03.domain/trip-info/geolocation-section/composables/use-geolocation-map'
import type { Coordinate, MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { IDay } from '~/components/04.features/trip-info/trip-plan/models/types'
import { Icon } from '@iconify/vue'
import { useMediaQuery, useStorage } from '@vueuse/core'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { useMapFullscreen } from '~/components/01.kit/kit-map/composables/use-map-fullscreen'
import { KitSelectWithSearch } from '~/components/01.kit/kit-select-with-search'
import { KitSlider } from '~/components/01.kit/kit-slider'
import { KitSwitch } from '~/components/01.kit/kit-switch'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { getRouteColor } from '~/components/03.domain/trip-info/geolocation-section/constant/route-color'
import GeolocationMap from '~/components/03.domain/trip-info/geolocation-section/ui/geolocation-map.vue'
import { getRoutingInput } from '~/components/03.domain/trip-info/lib/road-routes'
import { useCurrentTime } from '~/shared/composables/use-current-time'
import { useModuleStore } from '../../../composables/use-trip-info-module'
import { useJourneyPlayer, useTracks } from '../composables/use-journey-player'
import { useRoadRoutesPreference, useTripMapRoadRoutes } from '../composables/use-trip-map-road-routes'
import { useTripMetro } from '../composables/use-trip-metro'
import { exportOverview } from '../lib/export-overview'
import { buildRows, crossesView, describe, km, line, minutes, mode, modes, pairedRoutes, playbackLayers, rowPoints, summary } from '../lib/journey'
import { ordered } from '../lib/segments'
import { clusterPins, overviewLines, overviewStops, placeLabels, todayPlan } from '../lib/views'
import { TripMapDetailsItem } from './details'
import JourneyActivityPreview from './journey-activity-preview.vue'
import JourneyPhotos from './journey-photos.vue'
import MapPlaceMenu from './map-place-menu.vue'
import OverviewPanel from './overview-panel.vue'
import TodayPanel from './today-panel.vue'
import TripMapSidebarItem from './trip-map-sidebar-item.vue'

interface Props {
  days: IDay[]
}

const props = defineProps<Props>()

const router = useRouter()
const isMobile = useMediaQuery('(max-width: 768px)')
const isSmallScreen = useMediaQuery('(max-width: 1200px)')
const isLargeScreen = useMediaQuery('(min-width: 1920px)')
const useRoadRoutes = useRoadRoutesPreference()
const showActivityLabels = useStorage('trip-map:activity-labels', true)
const showMetro = useStorage('trip-map:metro', true)
const { plan } = useModuleStore(['plan'])
const route = useRoute()
const currentTime = useCurrentTime()

const views = { plan: 'План', overview: 'Обзор', today: 'Сегодня' }
const view = ref<keyof typeof views>('plan')

const {
  rides,
  hasMetro,
  hasError,
  incomplete,
  pending,
  reload,
} = useTripMetro(() => props.days, () => showMetro.value || view.value !== 'plan')

const prepareAll = ref(false)
const exportError = ref(false)
const mapSectionWrapperRef = ref<HTMLElement | null>(null)

const { isFullscreen, toggleFullscreen: handleToggleFullscreen } = useMapFullscreen(mapSectionWrapperRef)

const mapController = shallowRef<ReturnType<typeof useGeolocationMap>>()
const selectedDayId = ref('all')
const selectedItemId = ref<string | null>(null)
const isRoutingExpanded = ref(false)
const isSidebarVisible = ref(!isSmallScreen.value)
const sidebarPanel = ref<HTMLElement>()
const panelBelowControls = ref(false)
const sidebarWidth = ref(400)
const isSidebarResizing = ref(false)
const detailsPanelRef = ref<HTMLElement | null>(null)
const detailsWidth = ref(480)
const detailsHeight = ref<number>()
const isDetailsResizing = ref(false)
const visibleOnly = ref(false)
const showPlan = ref(true)
const showPlaces = ref(true)
const showHotels = ref(true)
const showPhotos = ref(false)
const showGps = ref(false)
const colorMode = ref<'transport' | 'day' | 'status'>('transport')
const disabled = ref(new Set<Mode>())
const expandedDays = ref(new Set<string>())
const expanded = ref(new Set<string>())
const hover = ref<string | null>(null)
const sheet = ref(1)
const camera = ref(0)
const zoom = ref(12)
const moving = ref(false)
const sidebar = ref<HTMLElement>()
const choices = ref<string[]>([])
const info = ref('')
const pane = ref<'list' | 'legend' | 'stats'>('list')
const anchor = ref({ x: 0, y: 0 })
const modeIcons = {
  flight: 'mdi:airplane',
  foot: 'mdi:walk',
  car: 'mdi:car',
  bike: 'mdi:bike',
  metro: 'mdi:subway-variant',
  transit: 'mdi:train',
  cable: 'mdi:gondola',
}
const modeColors = {
  flight: '#6441cf',
  foot: '#15803d',
  car: '#2563eb',
  bike: '#d65a08',
  metro: '#0d9488',
  transit: '#7c3aed',
  cable: '#c2410c',
}
const colors = { transport: 'Транспорт', day: 'Дни', status: 'Статус' } as const
const routeStatuses = {
  completed: { label: 'Посещено', color: '#15803d' },
  current: { label: 'Сейчас', color: '#db5500' },
  planned: { label: 'План', color: '#2563eb' },
  skipped: { label: 'Пропущено', color: '#777777' },
} as const
let manual = false
const selectedVisit = ref<string>()
const previousPlanDay = ref('all')

const map = computed(() => mapController.value?.mapInstance.value)
const days = computed(() => props.days.filter(d => selectedDayId.value === 'all' || d.id === selectedDayId.value))

const { tracks, loading: trackLoading, errors: trackErrors, refresh } = useTracks(
  days,
  computed(() => showGps.value && view.value === 'plan'),
  computed(() => String(route.query.shareSlug ?? route.params.slug ?? route.params.id ?? '')),
  computed(() => plan.trip?.timeZone ?? undefined),
  computed(() => plan.trip?.cityRefs ?? []),
)

const base = computed(() => buildRows(
  props.days,
  rides.value,
  plan.trip?.cityRefs,
  plan.trip?.timeZone,
))
const schedule = computed(() => todayPlan(base.value, currentTime.value))
const activeDays = computed<Row[]>((previous) => {
  const current = view.value === 'today' ? schedule.value.today : base.value.filter(r => selectedDayId.value === 'all' || r.day.id === selectedDayId.value)

  return previous?.length === current.length && current.every((r, i) => previous[i] === r) ? previous : current
})
const filtered = computed(() => {
  if (view.value !== 'plan')
    return activeDays.value

  return activeDays.value.map(r => ({
    ...r,
    points: (r.icon === 'mdi:bed' ? showHotels.value : showPlaces.value) ? r.points : [],
    routes: showPlan.value ? r.routes.filter(t => !disabled.value.has(mode(t))) : [],
  }))
})
const roadInput = computed(() => filtered.value.flatMap(r => r.routes.filter(t => !t.isMetro && !t.isFlight)))
const fetchEnabled = computed(() => view.value === 'today' || (view.value === 'plan' && (prepareAll.value || selectedDayId.value !== 'all' || roadInput.value.length <= 20)))

const roads = useTripMapRoadRoutes(
  roadInput,
  useRoadRoutes,
  'cache-first',
  priority,
  fetchEnabled,
  () => plan.trip?.id,
)

const {
  isRouting,
  completed,
  total,
  hasResolvedRoutes,
  hasUnresolvedRoutes,
  isOnline,
} = roads

const resolved = computed(() => new Map(roads.displayRoutes.value.map((t, i) => {
  const original = roadInput.value[i]

  if (original === t)
    return [t.id, t] as const

  const key = getRoutingInput(original)?.key

  return [t.id, { ...t, source: 'road' as const, ...(key && roads.metrics.get(key)) }] as const
})))
const live = computed(() => activeDays.value.find(r => r.start <= currentTime.value.getTime() && r.end > currentTime.value.getTime() && r.activity.status === 'none'))
const rows = computed(() => filtered.value.map(r => ({
  ...r,
  routes: r.routes.map(t => resolved.value.get(t.id) ?? t),
})).filter(r => r.points.length || r.routes.length))

const {
  open: player,
  gps,
  speed,
  position,
  legs,
  current,
  marker,
  toggle,
  pause,
  isActive,
  played,
} = useJourneyPlayer(rows, tracks, map)

const stops = computed(() => overviewStops(base.value, plan.trip?.cityRefs ?? []))
const places = computed(() => [...new Map(stops.value.map(stop => [stop.placeId, stop])).values()])
const overviewStats = computed(() => summary(rows.value))
const overviewTitle = computed(() => `${props.days.length} дн. · ${places.value.length} мест · ≈ ${km(overviewStats.value.distance)}`)
const focusedVisit = computed(() => stops.value.find(s => s.id === selectedVisit.value))
const overviewRoutes = computed(() => {
  const visit = focusedVisit.value

  if (!visit)
    return overviewLines(rows.value)

  const ids = new Set(visit.points.map(p => p.id))

  return rows.value.flatMap(row => row.routes.filter(t => t.points.length && t.points.every(p => p.type === 'connect' || p.stationRole === 'stop' || ids.has(p.id))))
})
const overviewPoints = computed<MapPoint[]>(() => focusedVisit.value?.points ?? places.value.map(s => ({ id: s.placeId, coordinates: s.point, type: 'poi', style: { color: '#6441cf' } })))
const todayFocus = computed(() => view.value !== 'today' ? [] : [schedule.value.current, schedule.value.next].flatMap(r => r ? [r.activity.id] : []))
const allItems = computed(() => {
  const items = new Map<string, { row: Row, item: MapPoint | MapRoute }>()

  for (const row of rows.value) {
    for (const item of [...rowPoints(row), ...row.routes]) items.set(item.id, { row, item })
  }

  return items
})
const selected = computed(() => allItems.value.get(selectedItemId.value ?? ''))
const selectedActivity = computed(() => selected.value?.row.activity)
const selectedRide = computed(() => rides.value.find(r => r.route.id === selectedItemId.value))
const activityDayId = computed(() => selected.value?.row.day.id)
const multipleZones = computed(() => {
  const first = new Map<string, string>()

  for (const { day, zone } of activeDays.value) {
    if (first.has(day.id) && first.get(day.id) !== zone)
      return true

    first.set(day.id, zone)
  }

  return false
})
const isActivityDayOnly = computed(() => selectedDayId.value === activityDayId.value)
const dayFilterLabel = computed(() => isActivityDayOnly.value ? 'Показать все дни' : 'Показать только день активности')
const dayOptions = computed(() => [{ value: 'all', label: 'Все дни', dayNumber: 0 }, ...props.days.map((d, i) => ({ value: d.id, label: d.title || `День ${i + 1}`, dayNumber: i + 1 }))])
const listRows = computed(() => {
  if (!visibleOnly.value || !map.value)
    return rows.value

  void camera.value

  const b = map.value.getBounds()
  const bounds: [number, number, number, number] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]

  return rows.value.filter(r => r.points.some(p => b.contains(p.coordinates)) || r.routes.some(t => crossesView(line(t), bounds)))
})
const groups = computed(() => days.value.map(day => ({ day, entries: listRows.value.filter(r => r.day.id === day.id) })).filter(g => g.entries.length))
const counters = computed(() => {
  const count = new Map<string, number>()
  const numbers = new Map<string, number>()

  for (const r of base.value) {
    if (r.points.length || r.routes.length) {
      const n = (numbers.get(r.day.id) ?? 0) + 1
      numbers.set(r.day.id, n)
      count.set(r.activity.id, n)
    }
  }

  return count
})
const partialPlan = computed(() => disabled.value.size || !showPlan.value || !showMetro.value || visibleOnly.value || selected.value)
const comparisons = computed(() => {
  if (partialPlan.value)
    return []

  const logged = new Map<string, number>()

  for (const t of tracks.value) {
    if (t.dayId)
      logged.set(t.dayId, (logged.get(t.dayId) ?? 0) + (t.distance ?? 0))
  }

  return groups.value.flatMap((g) => {
    const actual = logged.get(g.day.id)

    if (actual == null)
      return []

    const { distance } = summary(g.entries)

    return [{ number: g.entries[0].number, actual, planned: distance }]
  })
})
const stats = computed(() => {
  const target = selected.value

  return summary(target && 'points' in target.item ? [{ ...target.row, routes: [target.item] }] : listRows.value)
})
const playbackDayId = computed(() => player.value ? current.value?.dayId : undefined)
const mapLayers = computed(() => playbackLayers(rows.value, tracks.value, playbackDayId.value))
const pointRows = computed(() => (player.value ? mapLayers.value.rows : filtered.value).flatMap(r => rowPoints(r).map((p, index) => {
  const t = r.routes.find(t => t.points.some(q => q.id === p.id))
  const label = p.stationRole || t?.isFlight ? p.address : index === 0 ? r.activity.title : undefined

  return { row: r, index, point: { ...p, dayId: r.day.id, style: { ...p.style, color: color(r, t) ?? p.style?.color }, activityLabel: showActivityLabels.value ? label : undefined } }
})))
const geolocationMapPoints = computed<MapPoint[]>(() => view.value === 'overview' ? overviewPoints.value : pointRows.value.map(p => p.point))
const pairs = computed(() => pairedRoutes(mapLayers.value.rows.flatMap(r => r.routes)))
const routeLines = computed(() => mapLayers.value.rows.flatMap(row => row.routes.map(t => ({
  ...t,
  faded: view.value === 'today' && !!todayFocus.value.length && !todayFocus.value.includes(row.activity.id),
  dayId: row.day.id,
  paired: pairs.value.has(t.id),
  separate: pairs.value.has(t.id) && (selectedDayId.value !== 'all' || selectedItemId.value !== null),
  displayColor: color(row, t),
}))))
const geolocationMapRoutes = computed<MapRoute[]>(() => [
  ...(view.value === 'overview' ? overviewRoutes.value : routeLines.value),
  ...mapLayers.value.tracks,
].map(t => ({ ...t, faded: player.value ? !played.value.has(t.id) && current.value?.id !== t.id : t.faded || (!!tracks.value.length && t.overlay !== 'gps') })))
const mapCenter = computed<Coordinate>(() => geolocationMapPoints.value[0]?.coordinates ?? lineOfFirst() ?? [37.6176, 55.7558])
const routingStatus = computed(() => isRouting.value ? 'Строим маршруты' : hasUnresolvedRoutes.value ? isOnline.value ? fetchEnabled.value ? 'Часть путей по прямой' : 'По прямой до выбора дня' : 'Нет сети · часть путей по прямой' : '')
const detailsPanelStyle = computed(() => {
  if (isLargeScreen.value)
    return { width: `${detailsWidth.value}px` }

  if (isSmallScreen.value)
    return {}

  return { height: detailsHeight.value ? `${detailsHeight.value}px` : undefined, maxHeight: detailsHeight.value ? '60%' : undefined, left: isSidebarVisible.value ? `${sidebarWidth.value + 24}px` : undefined }
})
const gridSize = computed(() => zoom.value < 7 ? 74 : zoom.value < 11 ? 52 : 32)
const pins = computed(() => {
  void camera.value
  const m = map.value

  if (!m || moving.value || player.value || view.value === 'overview')
    return []

  const candidates: Pin[] = []
  const size = gridSize.value
  const bounds = m.getBounds()

  pointRows.value.forEach(({ row, point, index }) => {
    if (point.stationRole === 'stop' || !bounds.contains(point.coordinates))
      return

    const { x, y } = m.project(point.coordinates)

    if (!index || zoom.value < 11 || row.routes.some(t => t.isFlight)) {
      candidates.push({
        x,
        y,
        ids: [point.id],
        city: row.city,
        icon: point.stationRole ? 'mdi:subway' : row.icon,
        label: selectedDayId.value === 'all' || index ? '' : String(counters.value.get(row.activity.id)),
        color: point.style.color || '#334155',
      })
    }
  })

  return clusterPins(candidates, Math.max(36, size)).map(g => ({ ...g, ids: distinctActivities(g.ids) })).filter(g => g.ids.length > 1 || g.label || zoom.value >= 12 || zoom.value < 9)
})
const menuItems = computed(() => choices.value.map((id) => {
  const entry = allItems.value.get(id)

  if (!entry) {
    return {
      id,
      day: 0,
      title: geolocationMapRoutes.value.find(t => t.id === id)?.title ?? 'GPS',
      icon: 'mdi:map-marker',
      order: 0,
    }
  }

  const { row, item } = entry

  return {
    id,
    day: row.number,
    time: row.activity.startTime,
    title: row.activity.title,
    detail: 'points' in item ? item.title : item.comment || item.address,
    icon: row.icon,
    order: row.start,
  }
}).sort((a, b) => a.day - b.day || a.order - b.order))
const playingItem = computed(() => gps.value ? undefined : allItems.value.get(current.value?.id ?? ''))
const playingRow = computed(() => playingItem.value?.row)
const compactPanel = computed(() => isMobile.value && view.value !== 'plan' && isSidebarVisible.value)

const overviewLabels = computed(() => {
  void camera.value
  const m = map.value

  if (!m || moving.value || view.value !== 'overview' || focusedVisit.value)
    return []

  const box = m.getContainer()

  return placeLabels(places.value.map((stop) => {
    const { x, y } = m.project(stop.point)

    return { x, y, id: stop.placeId, name: stop.name }
  }), box.clientWidth, box.clientHeight * (compactPanel.value ? 0.55 : 1))
})

watch([compactPanel, sidebarPanel], ([compact, panel], _, onCleanup) => {
  const wrapper = mapSectionWrapperRef.value

  if (!compact || !panel || !wrapper)
    return

  const controls = wrapper.querySelector('.trip-map-canvas .kit-map-controls')
  const measurePanel = () => {
    panelBelowControls.value = !controls || panel.getBoundingClientRect().top >= controls.getBoundingClientRect().bottom + 8
  }

  measurePanel()
  const observer = new ResizeObserver(measurePanel)
  observer.observe(wrapper)
  observer.observe(panel)

  if (controls)
    observer.observe(controls)

  onCleanup(() => observer.disconnect())
}, { flush: 'post' })

watch(isSidebarVisible, () => {
  if (focusedVisit.value)
    nextTick(() => focusVisit(selectedVisit.value!))
  else if (!manual && !selectedItemId.value)
    nextTick(fitAll)
})
watch([isRoutingExpanded, pane], () => {
  if (sidebar.value)
    sidebar.value.scrollTop = 0
})
watch([() => pending.size, () => tracks.value.length, () => base.value.length], () => {
  if (!manual && !selectedItemId.value && !pending.size)
    nextTick(fitAll)
})
watch([selectedDayId, showPlan, showMetro, showPlaces, showHotels, () => [...disabled.value].join()], () => {
  pause()
  position.value = 0
  choices.value = []

  if (!selected.value)
    selectedItemId.value = null
})
watch(showGps, (enabled) => {
  if (!enabled)
    gps.value = false
})
watch(player, (enabled) => {
  if (enabled) {
    selectedItemId.value = null
    choices.value = []
    info.value = ''
    hover.value = null
    gps.value = !rows.value.length && !!tracks.value.length
    isSidebarVisible.value = false
  }
  else {
    nextTick(fitAll)
  }
})
watch(map, (m, _, cleanup) => {
  if (!m)
    return

  m.setMinZoom(0)
  const update = () => {
    camera.value++
    zoom.value = m.getZoom()
    moving.value = false
  }
  function move(e: { originalEvent?: unknown }) {
    moving.value = true
    closeMenu()

    if (e.originalEvent)
      manual = true
  }
  function over(e: { point: { x: number, y: number } }) {
    if (!player.value)
      hover.value = mapController.value?.getStaticItemId(e.point) ?? null
  }
  function leave() {
    hover.value = null
  }
  update()
  function resize() {
    update()

    if (!manual && !selectedItemId.value)
      nextTick(fitAll)
  }
  m.on('movestart', move)
  m.on('moveend', update)
  m.on('resize', resize)
  m.on('mousemove', over)
  m.on('mouseout', leave)
  cleanup(() => {
    m.off('movestart', move)
    m.off('moveend', update)
    m.off('resize', resize)
    m.off('mousemove', over)
    m.off('mouseout', leave)
  })
})
watch(() => todayFocus.value.join(','), () => {
  if (view.value === 'today' && !manual && !selectedItemId.value)
    nextTick(fitAll)
})

async function downloadOverview() {
  if (!map.value)
    return

  exportError.value = false

  try {
    const visit = focusedVisit.value
    const title = visit ? visit.name : `Обзор путешествия · ${overviewTitle.value}`
    await exportOverview(map.value, title, overviewLabels.value)
  }
  catch {
    exportError.value = true
  }
}
function setView(next: keyof typeof views) {
  if (next === view.value)
    return

  if (view.value === 'plan')
    previousPlanDay.value = selectedDayId.value

  selectedVisit.value = undefined
  view.value = next
  selectedDayId.value = next === 'plan' ? previousPlanDay.value : 'all'

  if (sidebar.value)
    sidebar.value.scrollTop = 0

  selectSidebarDay()
  pane.value = 'list'
  visibleOnly.value = false
  isRoutingExpanded.value = false
  isSidebarVisible.value = !isSmallScreen.value || next !== 'plan'
}
function focusVisit(id: string) {
  const visit = stops.value.find(s => s.id === id)
  const box = map.value?.getContainer()

  if (!visit || !box)
    return

  selectedVisit.value = id
  manual = true
  mapController.value?.fitToContent(visit.points, overviewRoutes.value, { padding: fitPadding(box), maxZoom: 11, duration: 480 })
}
function canRetry(t: MapRoute) {
  return isOnline.value && useRoadRoutes.value && !isRouting.value && !!getRoutingInput(t)
}
function routeDescription(t: MapRoute) {
  if (!fetchEnabled.value && canRetry(t))
    return 'По прямой · можно уточнить'

  if (canRetry(t))
    return 'Не удалось построить · по прямой'

  return describe(t)
}
function inside(p: Coordinate) {
  return map.value?.getBounds().contains(p) ?? true
}
function priority(t: MapRoute) {
  return t.id === selectedItemId.value || t.points.some(p => inside(p.coordinates))
}
function dayColor(n: number) {
  return `hsl(${(n * 137 + 68) % 360}, 72%, 42%)`
}
function color(row: Row, t?: MapRoute) {
  if (colorMode.value === 'day')
    return dayColor(row.number)

  if (colorMode.value === 'status') {
    const { status, id } = row.activity

    if (status === 'completed' || status === 'skipped')
      return routeStatuses[status].color

    return live.value?.activity.id === id ? routeStatuses.current.color : routeStatuses.planned.color
  }

  return t ? getRouteColor(t) : undefined
}
function lineOfFirst() {
  const t = geolocationMapRoutes.value[0]

  return t && line(t)[0]
}
function fit(points = geolocationMapPoints.value, routes = geolocationMapRoutes.value) {
  const box = map.value?.getContainer()

  if (!box || player.value)
    return

  const padding = fitPadding(box)
  mapController.value?.fitToContent(points, routes, { padding, maxZoom: 16, duration: 380 })
}
function fitPaddingStart(box: HTMLElement, overlayTop: number) {
  const sidebarSize = isSidebarVisible.value ? sidebarPanel.value?.offsetWidth ?? 0 : 0
  const left = sidebarSize && (overlayTop || !isSmallScreen.value) ? sidebarSize + 36 : 24
  const top = overlayTop ? overlayTop + 16 : isMobile.value ? 72 : 36

  return { left: Math.min(left, box.clientWidth / 2), top: Math.min(top, box.clientHeight * 0.3) }
}
function fitPadding(box: HTMLElement) {
  const overlayTop = isFullscreen.value ? 0 : Number.parseFloat(getComputedStyle(box).getPropertyValue('--trip-map-overlay-top'))
  const panel = detailsPanelRef.value
  const width = isLargeScreen.value && panel ? panel.offsetWidth + 96 : overlayTop ? 68 : 56
  const height = panel && !isLargeScreen.value ? panel.offsetHeight + 70 : compactPanel.value ? box.clientHeight * 0.44 : 40

  return { ...fitPaddingStart(box, overlayTop), right: width, bottom: Math.min(box.clientHeight * 0.6, height) }
}
function fitAll() {
  selectedVisit.value = undefined
  manual = false

  if (view.value === 'today' && todayFocus.value.length) {
    const focused = rows.value.filter(r => todayFocus.value.includes(r.activity.id))

    if (focused.length)
      return fit(focused.flatMap(rowPoints), focused.flatMap(r => r.routes))
  }

  fit()
}
function selectSidebarDay() {
  selectedItemId.value = null
  choices.value = []
  info.value = ''
  player.value = false

  if (isSmallScreen.value)
    isSidebarVisible.value = false

  nextTick(fitAll)
}
function stepDay(delta: number) {
  const options = dayOptions.value
  const i = options.findIndex(d => d.value === selectedDayId.value)
  selectedDayId.value = options[(i + delta + options.length) % options.length].value
  selectSidebarDay()
}
function toggleActivityDay() {
  view.value = 'plan'
  selectedDayId.value = isActivityDayOnly.value ? 'all' : activityDayId.value ?? 'all'
  nextTick(fitAll)
}
function change(set: Set<string>, id: string) {
  if (set.has(id))
    set.delete(id)
  else set.add(id)
}
function onMapReady(controller: ReturnType<typeof useGeolocationMap>) {
  mapController.value = controller
  nextTick(fitAll)
}
function handleMapClick(coords: Coordinate) {
  if (view.value === 'overview')
    return

  if (player.value || !map.value)
    return

  anchor.value = map.value.project(coords)
  pick(mapController.value?.getStaticItemIds(anchor.value) ?? [])
}
function openPane(next: 'legend' | 'stats') {
  isRoutingExpanded.value = false
  pane.value = pane.value === next ? 'list' : next
}
function closeMenu() {
  choices.value = []
  info.value = ''
}
function distinctActivities(ids: string[]) {
  const seen = new Set<string>()

  return ids.filter((id) => {
    const key = allItems.value.get(id)?.row.activity.id ?? id

    if (seen.has(key))
      return false

    seen.add(key)

    return true
  })
}
function pick(ids: string[]) {
  info.value = ''
  const unique = distinctActivities(ids.map(id => rides.value.find(r => r.route.points.some(p => p.id === id))?.route.id ?? id))
  choices.value = unique.length > 1 ? unique : []

  if (unique.length > 1) {
    selectedItemId.value = null

    if (isSmallScreen.value)
      isSidebarVisible.value = false

    return
  }

  const id = unique[0]
  const target = allItems.value.get(id)

  if (target) {
    focusOnItem(target.item, false)
  }
  else {
    selectedItemId.value = null
    const t = geolocationMapRoutes.value.find(t => t.id === id)

    if (t)
      info.value = t.overlay === 'gps' ? `${t.title} · ${km(t.distance ?? 0)} · ${minutes((t.duration ?? 0) / 60)}` : t.title
  }
}
function choiceTitle(id: string) {
  const entry = allItems.value.get(id)

  if (!entry)
    return geolocationMapRoutes.value.find(t => t.id === id)?.title

  const { row, item } = entry

  return `День ${row.number} · ${row.activity.startTime} · ${row.activity.title} · ${'points' in item ? item.title : item.address || item.comment || item.type}`
}
function focusOnItem(item: MapRoute | MapPoint, fly = true) {
  if (!item)
    return

  player.value = false
  pane.value = 'list'
  selectedItemId.value = item.id
  info.value = ''
  choices.value = []
  hover.value = null

  if (isSmallScreen.value)
    isSidebarVisible.value = false

  sheet.value = 1
  const target = allItems.value.get(item.id)

  if (target) {
    expandedDays.value.add(target.row.day.id)

    if ('coordinates' in item)
      expanded.value.add(target.row.activity.id)
  }

  nextTick(() => {
    if (fly) {
      if ('coordinates' in item)
        fit([item], [])
      else fit([], [resolved.value.get(item.id) ?? item])
    }

    const root = sidebar.value
    const active = root?.querySelector('.is-active')

    if (root && active) {
      const top = active.getBoundingClientRect().top - root.getBoundingClientRect().top
      root.scrollBy({ top: top - root.clientHeight / 2, behavior: 'smooth' })
    }
  })
}
function adjacent(delta: number) {
  const i = rows.value.findIndex(r => r.activity.id === selectedActivity.value?.id)
  const r = rows.value[i + delta]

  if (r)
    focusOnItem(ordered(r)[0])
}
function pinClick(pin: typeof pins.value[number]) {
  const m = map.value

  if (!m)
    return

  if (zoom.value < 9 && pin.ids.length > 1 && selectedDayId.value === 'all') {
    m.easeTo({ center: m.unproject([pin.x, pin.y]), zoom: zoom.value + 3 })

    return
  }

  anchor.value = { x: pin.x, y: pin.y }
  pick(pin.ids)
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
function startSidebarResize(e: MouseEvent) {
  isSidebarResizing.value = true
  const startX = e.clientX
  const startWidth = sidebarWidth.value

  const doResize = (moveEvent: MouseEvent) => {
    if (!isSidebarResizing.value)
      return

    const newWidth = startWidth + (moveEvent.clientX - startX)

    if (newWidth > 266 && newWidth < 600) {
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
</script>

<template>
  <div ref="mapSectionWrapperRef" class="trip-map-section-wrapper" :class="{ 'is-fullscreen': isFullscreen }">
    <div class="trip-map-section">
      <div class="map-view">
        <Transition name="slide-left">
          <aside
            v-show="isSidebarVisible"
            ref="sidebarPanel"
            class="sidebar"
            aria-label="Маршрут на карте"
            :class="{ compact: view !== 'plan', wide: panelBelowControls }"
            :style="{ width: !isSmallScreen ? `${sidebarWidth}px` : undefined }"
          >
            <div class="resizer sidebar-resizer" @mousedown.prevent="startSidebarResize" />

            <div class="view-tabs">
              <div class="modes" role="group" aria-label="Режим карты">
                <KitBtn
                  v-for="(label, key) in views"
                  :key="key"
                  size="sm"
                  variant="text"
                  color="secondary"
                  :aria-pressed="view === key"
                  @click="setView(key)"
                >
                  {{ label }}
                </KitBtn>
              </div>
              <KitBtn
                variant="text"
                color="secondary"
                size="sm"
                :icon="isMobile ? 'mdi:close' : 'mdi:chevron-left'"
                aria-label="Свернуть панель маршрута"
                data-kit-tooltip="Свернуть панель маршрута"
                class="close-sidebar-btn"
                @click="isSidebarVisible = false"
              />
            </div>
            <div v-if="view === 'plan'" class="sidebar-header">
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
                data-kit-tooltip="Настройки маршрута"
                @click="pane = 'list'; isRoutingExpanded = !isRoutingExpanded"
              />
            </div>
            <div v-if="view === 'plan'" class="tools">
              <div class="actions">
                <KitBtn
                  variant="text"
                  size="sm"
                  color="secondary"
                  icon="mdi:map-search-outline"
                  :aria-pressed="visibleOnly"
                  @click="visibleOnly = !visibleOnly; pane = 'list'"
                >
                  В кадре
                </KitBtn>
                <KitBtn
                  variant="text"
                  size="sm"
                  color="secondary"
                  icon="mdi:layers-outline"
                  data-kit-tooltip="Легенда и фильтры"
                  aria-label="Легенда и фильтры"
                  :aria-pressed="pane === 'legend'"
                  @click="openPane('legend')"
                />
                <KitBtn
                  variant="text"
                  size="sm"
                  color="secondary"
                  icon="mdi:chart-bar"
                  data-kit-tooltip="Статистика"
                  aria-label="Статистика"
                  :aria-pressed="pane === 'stats'"
                  @click="openPane('stats')"
                />
                <KitBtn
                  size="sm"
                  variant="text"
                  color="secondary"
                  icon="mdi:play-circle-outline"
                  data-kit-tooltip="Воспроизвести путешествие"
                  aria-label="Воспроизвести путешествие"
                  :disabled="!legs.length && !tracks.length"
                  @click="player = true"
                />
              </div>
            </div>
            <div ref="sidebar" class="sidebar-content">
              <OverviewPanel
                v-if="view === 'overview'"
                :stops="stops"
                :days="props.days.length"
                :distance="overviewStats.distance"
                :estimated="overviewStats.estimated"
                :selected="selectedVisit"
                :busy="moving || !map"
                :error="exportError"
                @focus="focusVisit"
                @reset="fitAll"
                @download="downloadOverview"
              />
              <TodayPanel
                v-if="view === 'today'"
                :schedule="schedule"
                :rows="rows"
                :now="currentTime"
                @focus="focusOnItem(ordered($event)[0])"
                @plan="setView('plan')"
              />
              <div v-if="isRoutingExpanded" class="box">
                <label class="road-route-switch">
                  <span>По дорогам и тропам</span>
                  <KitSwitch v-model="useRoadRoutes" size="sm" />
                </label>
                <label class="road-route-switch">
                  <span>Названия активностей</span>
                  <KitSwitch v-model="showActivityLabels" size="sm" />
                </label>
                <label v-if="hasMetro" class="road-route-switch">
                  <span>Метро</span>
                  <KitSwitch v-model="showMetro" size="sm" />
                </label>
                <div v-if="showMetro && hasMetro" role="status">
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
                    Метро показано схематично. Время оценено по длине перегонов без ожидания поезда.
                  </div>
                </div>
                <div v-if="routingStatus" class="routing-note" role="status">
                  <span>{{ routingStatus }}</span>
                  <span v-if="isRouting" class="routing-count">{{ completed }} / {{ total }}</span>
                </div>
                <KitBtn
                  v-if="!fetchEnabled && isOnline && hasUnresolvedRoutes"
                  variant="text"
                  size="xs"
                  @click="prepareAll = true"
                >
                  Построить все маршруты
                </KitBtn>
                <progress
                  v-if="isRouting"
                  class="routing-progress"
                  aria-label="Построение маршрутов"
                  :value="completed"
                  :max="total"
                />
                <strong>Цвет маршрутов</strong>
                <div class="bar">
                  <KitBtn
                    v-for="(label, key) in colors"
                    :key="key"
                    size="xs"
                    :variant="colorMode === key ? 'tonal' : 'text'"
                    :aria-pressed="colorMode === key"
                    @click="colorMode = key"
                  >
                    {{ label }}
                  </KitBtn>
                </div>
                <div class="color-legend">
                  <span v-if="colorMode !== 'status'">
                    {{ colorMode === 'day' ? 'У каждого дня поездки свой цвет.' : 'Цвет линии показывает вид транспорта.' }}
                  </span>
                  <div class="status-legend" :aria-hidden="colorMode !== 'status'">
                    <span v-for="status in routeStatuses" :key="status.label">
                      <Icon icon="mdi:circle" :color="status.color" />
                      {{ status.label }}
                    </span>
                  </div>
                </div>
                <label><KitSwitch v-model="showPlan" size="sm" /> Маршруты по плану</label>
                <label><KitSwitch v-model="showPlaces" size="sm" /> Места</label>
                <label><KitSwitch v-model="showHotels" size="sm" /> Гостиницы</label>
                <label><KitSwitch v-model="showPhotos" size="sm" /> Фото из плана</label>
                <label><KitSwitch v-model="showGps" size="sm" /> GPS-трек</label>
                <span v-if="showGps">{{ trackLoading ? 'Загружаем треки…' : tracks.length ? `GPS · ${km(tracks.reduce((n, t) => n + (t.distance || 0), 0))}` : 'Нет записей GPS' }}</span>
                <KitBtn
                  v-if="trackErrors"
                  size="sm"
                  variant="text"
                  @click="refresh++"
                >
                  Недоступно дней {{ trackErrors }} · повторить
                </KitBtn>
              </div>
              <section v-if="pane !== 'list'" class="inspector">
                <header>
                  <h3>{{ pane === 'legend' ? 'Легенда и фильтры' : 'Маршруты' }}</h3>
                  <KitBtn
                    variant="text"
                    size="xs"
                    icon="mdi:close"
                    color="secondary"
                    aria-label="Вернуться к списку"
                    @click="pane = 'list'"
                  />
                </header>
                <template v-if="pane === 'legend'">
                  <div class="legend-heading">
                    Транспорт
                    <KitBtn
                      v-if="disabled.size"
                      variant="text"
                      size="xs"
                      @click="disabled.clear()"
                    >
                      Показать всё
                    </KitBtn>
                  </div>
                  <KitBtn
                    v-for="(label, key) in modes"
                    :key="key"
                    class="mode"
                    variant="text"
                    color="secondary"
                    :aria-pressed="!disabled.has(key)"
                    @click="change(disabled, key)"
                  >
                    <Icon :icon="modeIcons[key]" :color="modeColors[key]" />
                    <span>{{ label }}</span>
                    <Icon :icon="disabled.has(key) ? 'mdi:eye-off-outline' : 'mdi:eye-outline'" />
                  </KitBtn>
                  <div class="legend-heading">
                    На карте
                  </div>
                  <div class="key">
                    <i />По дороге или треку
                  </div>
                  <div class="key direct">
                    <i />По прямой
                  </div>
                  <div class="key metro">
                    <i />Метро · схема линии
                  </div>
                  <div class="key gps">
                    <i />Записанный GPS-трек
                  </div>
                </template>
                <template v-else>
                  <div class="metrics">
                    <div><small>Активности</small><strong>{{ minutes(stats.planned) }}</strong></div>
                    <div><small>Всего</small><strong>{{ stats.estimated ? '≈ ' : '' }}{{ km(stats.distance) }}</strong></div>
                  </div>
                  <p>{{ selected && 'points' in selected.item ? selected.item.title : `Активностей на карте · ${listRows.length}` }}</p>
                  <div v-for="[key, value] in stats.totals" :key="key" class="measure">
                    <Icon :icon="modeIcons[key]" :color="modeColors[key]" />
                    <span>{{ modes[key] }}<small v-if="value.direct">По прямой · {{ value.direct }}</small></span>
                    <b>{{ value.distance ? km(value.distance) : '—' }}<small v-if="value.stops">{{ value.stops }} ост.</small><small v-if="value.seconds">≈ {{ minutes(value.seconds / 60) }}</small></b>
                  </div>
                  <p>По дорогам и трекам · {{ km(stats.calculated) }}</p>
                  <p v-if="stats.estimated">
                    Метро, перелёты и прямые участки · ≈ {{ km(stats.estimated) }}
                  </p>
                  <p>Время активностей включает остановки и посещения. Время в пути оценено для {{ stats.timed }} из {{ stats.count }} участков.</p>
                  <template v-if="tracks.length">
                    <div class="legend-heading">
                      GPS · {{ km(tracks.reduce((n, t) => n + (t.distance ?? 0), 0)) }} · {{ minutes(tracks.reduce((n, t) => n + (t.duration ?? 0), 0) / 60) }}
                    </div>
                    <div v-if="comparisons.length" class="compare">
                      <span>День</span><span>План</span><span>GPS</span>
                    </div>
                    <div v-for="c in comparisons" :key="c.number" class="compare">
                      <span>{{ c.number }}</span><span>{{ km(c.planned) }}</span><span>{{ km(c.actual) }}</span>
                    </div>
                  </template>
                </template>
              </section>
              <div v-else-if="view !== 'overview' && groups.length" class="timeline-list">
                <section v-for="g in groups" :key="g.day.id">
                  <div class="day-heading">
                    <KitBtn
                      class="day-head"
                      size="sm"
                      variant="text"
                      color="secondary"
                      :aria-expanded="expandedDays.has(g.day.id)"
                      @click="change(expandedDays, g.day.id)"
                    >
                      <Icon v-if="colorMode === 'day'" icon="mdi:circle" :color="dayColor(g.entries[0].number)" />
                      {{ g.entries[0].number }} · {{ g.day.title || g.day.date }}
                    </KitBtn>
                  </div>
                  <div v-if="expandedDays.has(g.day.id)">
                    <article
                      v-for="r in g.entries"
                      :key="r.activity.id"
                      class="timeline-activity"
                      :class="{ lit: allItems.get(hover ?? '')?.row.activity.id === r.activity.id }"
                    >
                      <div class="timeline-activity-header">
                        <span :data-kit-tooltip="r.zone" class="timeline-time">{{ r.activity.startTime }}–{{ r.activity.endTime }}</span>
                        <span class="timeline-title" :data-kit-tooltip="r.activity.title">{{ selectedDayId !== 'all' ? `${counters.get(r.activity.id)}. ` : '' }}{{ r.activity.title }}</span>
                      </div>
                      <small v-if="multipleZones" class="zone">{{ r.zone }}</small>
                      <div class="timeline-items">
                        <template v-for="t in ordered(r)" :key="t.id">
                          <TripMapSidebarItem
                            v-if="'coordinates' in t"
                            :item="t"
                            type="point"
                            :active="selectedItemId === t.id"
                            @mouseenter="hover = t.id"
                            @mouseleave="hover = null"
                            @click="focusOnItem(t)"
                          />
                          <template v-else>
                            <div class="route-row">
                              <TripMapSidebarItem
                                :item="{ ...t, color: color(r, t) }"
                                type="route"
                                :subtitle="routeDescription(t)"
                                :active="selectedItemId === t.id"
                                @mouseenter="hover = t.id"
                                @mouseleave="hover = null"
                                @click="focusOnItem(t)"
                              />
                              <KitBtn
                                v-if="t.points.length"
                                size="xs"
                                variant="text"
                                aria-label="Остановки"
                                :icon="expanded.has(r.activity.id) ? 'mdi:chevron-up' : 'mdi:chevron-down'"
                                @click="change(expanded, r.activity.id)"
                              />
                            </div>
                            <template v-if="expanded.has(r.activity.id)">
                              <TripMapSidebarItem
                                v-for="p in t.points.filter(p => p.type !== 'connect')"
                                :key="p.id"
                                :item="p"
                                type="point"
                                :active="selectedItemId === p.id"
                                @click="focusOnItem(p)"
                              />
                            </template>
                          </template>
                        </template>
                      </div>
                    </article>
                  </div>
                </section>
              </div>
              <div v-else-if="view === 'plan'" class="empty-state">
                Нет мест по этим условиям
              </div>
            </div>
            <div v-if="hasResolvedRoutes || hasUnresolvedRoutes" class="map-credits">
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>
              <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Исправить карту</a>
            </div>
          </aside>
        </Transition>

        <KitBtn
          v-show="!isSidebarVisible && !player"
          class="sidebar-open-btn"
          icon="mdi:format-list-bulleted"
          variant="solid"
          size="xs"
          color="secondary"
          aria-label="Открыть панель маршрута"
          data-kit-tooltip="Открыть панель маршрута"
          @click="isSidebarVisible = true"
        >
          <span class="sidebar-open-label">Маршрут</span>
        </KitBtn>

        <div v-if="view === 'plan' && isMobile && !isSidebarVisible && !player" class="stepper">
          <KitBtn
            variant="text"
            size="sm"
            icon="mdi:chevron-left"
            aria-label="Предыдущий день"
            @click="stepDay(-1)"
          />
          <span>{{ selectedDayId === 'all' ? 'Все дни' : `День ${dayOptions.find(d => d.value === selectedDayId)?.dayNumber}` }}</span>
          <KitBtn
            variant="text"
            size="sm"
            icon="mdi:chevron-right"
            aria-label="Следующий день"
            @click="stepDay(1)"
          />
        </div>
        <span
          v-for="label in overviewLabels"
          :key="label.id"
          class="overview-label"
          :data-kit-tooltip="label.name"
          :style="{ left: `${label.x}px`, top: `${label.y}px` }"
        >{{ label.name }}</span>
        <KitBtn
          v-for="pin in pins"
          :key="pin.ids[0]"
          class="pin"
          :class="{ cluster: pin.ids.length > 1, dim: (hover ?? selectedItemId) && !pin.ids.includes(hover ?? selectedItemId ?? '') }"
          :style="{ left: `${pin.x}px`, top: `${pin.y}px`, backgroundColor: pin.color }"
          size="xs"
          :aria-label="pin.ids.length > 1 ? `Группа активностей · ${pin.ids.length}` : choiceTitle(pin.ids[0])"
          @mouseenter="hover = pin.ids[0]"
          @mouseleave="hover = null"
          @click="pinClick(pin)"
        >
          <span v-if="zoom < 7 && pin.city" class="city-label">{{ pin.city }}</span>
          <template v-if="pin.ids.length > 1">
            ×{{ pin.ids.length }}
          </template>
          <template v-else-if="pin.label">
            {{ pin.label }}
          </template>
          <Icon v-else :icon="pin.icon" />
        </KitBtn>
        <JourneyPhotos
          v-if="view === 'plan' && showPhotos && map && !player && zoom >= 9"
          :map="map"
          :rows="filtered"
          :camera="camera"
          :moving="moving"
          @select="focusOnItem($event)"
        />
        <MapPlaceMenu
          v-if="choices.length || info"
          :anchor="anchor"
          :left="isSidebarVisible ? (isSmallScreen ? 320 : sidebarWidth) + 32 : 12"
          :items="menuItems"
          :info="info"
          @close="closeMenu"
          @choose="pick([$event])"
        />
        <div v-if="view === 'plan' && !geolocationMapPoints.length && !geolocationMapRoutes.length && !pending.size && !trackLoading" class="no-data">
          Нет мест на карте · проверьте день и фильтры
        </div>
        <template v-if="player">
          <JourneyActivityPreview
            v-if="playingItem"
            :key="playingItem.row.activity.id"
            :row="playingItem.row"
            :item="playingItem.item"
            @pointerdown.capture="pause()"
            @wheel.capture.passive="pause()"
            @keydown.capture="pause()"
          />
          <span v-if="marker" class="cursor" />
          <section class="floating player">
            <div class="now">
              <KitBtn
                class="play"
                size="sm"
                :disabled="!legs.length"
                :icon="isActive ? 'mdi:pause' : 'mdi:play'"
                aria-label="Пуск или пауза"
                @click="toggle"
              />
              <div class="track">
                <small v-if="playingRow">День {{ playingRow.number }} <time>{{ playingRow.activity.startTime }}</time></small>
                <small v-else>GPS-трек</small>
                <strong>{{ playingRow?.activity.title ?? current?.title ?? 'Нет участков' }}</strong>
              </div>
              <KitBtn
                size="xs"
                color="secondary"
                variant="text"
                icon="mdi:close"
                aria-label="Закрыть плеер"
                @click="player = false"
              />
            </div>
            <KitSlider
              v-if="legs.length"
              v-model="position"
              label="Позиция"
              :max="legs.length"
              :step="0.001"
            />
            <div class="controls">
              <span>{{ Math.min(Math.floor(position) + 1, legs.length) }} / {{ legs.length }}</span>
              <KitBtn
                size="xs"
                color="secondary"
                variant="text"
                icon="mdi:skip-previous"
                aria-label="Предыдущий участок"
                @click="position = Math.max(0, Math.floor(position) - 1)"
              />
              <KitBtn
                size="xs"
                color="secondary"
                variant="text"
                icon="mdi:skip-next"
                aria-label="Следующий участок"
                @click="position = Math.min(legs.length, Math.floor(position) + 1)"
              />
              <KitBtn
                v-if="tracks.length"
                size="xs"
                color="secondary"
                variant="text"
                @click="gps = !gps"
              >
                {{ gps ? 'GPS' : 'План' }}
              </KitBtn>
              <KitBtn
                size="xs"
                variant="text"
                color="secondary"
                aria-label="Скорость"
                @click="speed = speed === 4 ? 1 : speed * 2"
              >
                {{ speed }}×
              </KitBtn>
            </div>
          </section>
        </template>
        <GeolocationMap
          class="trip-map-canvas"
          :is-loading="false"
          :points="geolocationMapPoints"
          :routes="geolocationMapRoutes"
          use-static-renderer
          journey
          :readonly="true"
          :center="mapCenter"
          height="100%"
          mode="pan"
          :with-panel="false"
          with-fullscreen-control
          :is-fullscreen="isFullscreen"
          :fit-override="fitAll"
          :active-item-id="hover ?? selectedItemId"
          @map-ready="onMapReady"
          @map-click="handleMapClick"
          @toggle-fullscreen="handleToggleFullscreen"
        />

        <Transition name="slide-up">
          <div
            v-if="selectedActivity"
            ref="detailsPanelRef"
            class="details-panel"
            :class="{ 'is-side-panel': isLargeScreen, 'mini': isMobile && sheet === 0, 'tall': isMobile && sheet === 2 }"
            :style="detailsPanelStyle"
          >
            <div class="details-resizer" @mousedown.prevent="startDetailsResize" />
            <div v-if="activityDayId" class="activity-day-actions">
              <KitTooltip :text="dayFilterLabel">
                <KitBtn
                  :icon="isActivityDayOnly ? 'mdi:calendar-check' : 'mdi:calendar-filter-outline'"
                  :color="isActivityDayOnly ? 'primary' : 'secondary'"
                  :aria-label="dayFilterLabel"
                  :aria-pressed="isActivityDayOnly"
                  @click="toggleActivityDay"
                />
              </KitTooltip>
              <KitTooltip text="Открыть план дня">
                <KitBtn
                  icon="mdi:calendar-arrow-right"
                  color="secondary"
                  aria-label="Открыть план дня"
                  @click="openActivityDay"
                />
              </KitTooltip>
            </div>
            <div v-if="isMobile" class="bar sheet">
              <KitBtn
                size="xs"
                variant="text"
                icon="mdi:skip-previous"
                aria-label="Предыдущая активность"
                @click="adjacent(-1)"
              />
              <KitBtn size="xs" variant="text" @click="sheet = (sheet + 1) % 3">
                {{ ['Развернуть', 'На весь экран', 'Свернуть'][sheet] }}
              </KitBtn>
              <KitBtn
                size="xs"
                variant="text"
                icon="mdi:skip-next"
                aria-label="Следующая активность"
                @click="adjacent(1)"
              />
            </div>
            <TripMapDetailsItem
              :key="selectedActivity.id"
              :activity="selectedActivity"
              @close="selectedItemId = null"
            >
              <small v-if="selected && 'points' in selected.item">{{ routeDescription(selected.item) }} · {{ selected?.row.zone }}</small>
              <KitBtn
                v-if="selected && 'points' in selected.item && canRetry(selected.item)"
                size="sm"
                variant="text"
                @click="roads.retry(selected.item.id)"
              >
                {{ fetchEnabled ? 'Построить заново' : 'Построить по дорогам' }}
              </KitBtn>
              <small v-else-if="multipleZones">{{ selected?.row.zone }}</small>
              <div v-if="selectedRide" class="metro-details">
                <strong>
                  <Icon icon="mdi:subway-variant" :color="selectedRide.route.color" />
                  {{ selectedRide.line }} {{ selectedRide.minutes ? `· ~${selectedRide.minutes} мин` : '' }}
                </strong>
                <span>{{ selectedRide.direction }}</span>
                <span>{{ selectedRide.route.points.map(point => point.address).join(' → ') }}</span>
              </div>
            </TripMapDetailsItem>
          </div>
        </Transition>
      </div>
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

  &:not(.is-fullscreen) {
    --map-panel-top: var(--trip-map-overlay-top, 12px);
  }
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
  top: var(--map-panel-top, 12px);
  left: 12px;
  bottom: 12px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  background-color: var(--bg-secondary-color);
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
  padding: 10px 10px 6px;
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
  top: var(--map-panel-top, 12px);
  left: 12px;
  z-index: 7;
  box-shadow: var(--s-m);
}

.sidebar-open-label {
  display: none;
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

.routing-note,
.map-credits {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  color: var(--fg-secondary-color);
  font-size: 0.75rem;
}

.routing-count {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.routing-progress {
  display: block;
  width: 100%;
  height: 4px;
  margin: 0;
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
    top: var(--map-panel-top, 12px);
    bottom: auto;
    right: 60px;
    left: auto;
    max-width: none;
    max-height: calc(100% - var(--map-panel-top, 12px) - 12px);
  }
}

.activity-day-actions {
  display: flex;
  gap: 8px;
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;

  :deep(button) {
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
  transition:
    transform 0.3s cubic-bezier(0.25, 0.8, 0.5, 1),
    opacity 0.3s;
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

@media (min-width: 960px) {
  .trip-map-canvas {
    border-radius: 0;
  }

  .trip-map-section-wrapper:not(.is-fullscreen) :deep(.kit-map-controls) {
    --controls-top: var(--map-panel-top);
  }

  .sidebar {
    bottom: auto;
    max-height: calc(100% - var(--map-panel-top, 12px) - 16px);
    border-radius: var(--r-l);
  }

  .sidebar-open-btn.kit-btn {
    height: 40px;
    padding-inline: 14px;
    color: var(--fg-primary-color);
    background: var(--bg-secondary-color);
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-full);
  }

  .sidebar-open-label {
    display: inline;
  }

  .trip-map-canvas :deep(.kit-map-controls .kit-btn) {
    width: 40px;
    height: 40px;
    box-shadow: var(--s-m);
    border-radius: var(--r-full);
  }

  .trip-map-canvas :deep(.zoom-controls) {
    gap: 0;
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-full);
    background: var(--bg-secondary-color);
    box-shadow: var(--s-m);

    .kit-btn {
      width: 38px;
      height: 36px;
      border: 0;
      box-shadow: none;
    }
  }
}

@media (max-width: 768px) {
  .trip-map-section-wrapper {
    padding: 0;
  }
  .map-view {
    --map-button-size: 40px;
    --map-inset: 12px;
    border-radius: 0;
    border: none;
  }

  .sidebar-open-btn {
    top: var(--map-inset);
    left: var(--map-inset);
  }

  .trip-map-canvas :deep(.kit-map-controls) {
    // The fullscreen wrapper already accounts for the top safe area.
    --controls-top: var(--map-inset);
  }

  .sidebar-open-btn.kit-btn,
  .trip-map-canvas :deep(.kit-map-controls .kit-btn),
  .stepper,
  .trip-map-canvas :deep(.zoom-controls) {
    background-color: var(--bg-primary-color);
    color: var(--fg-primary-color);
    border: 0;
    border-radius: var(--r-full);
    box-shadow: var(--s-m);
  }

  .sidebar-open-btn.kit-btn,
  .trip-map-canvas :deep(.kit-map-controls .kit-btn),
  .stepper .kit-btn {
    width: var(--map-button-size);
    height: var(--map-button-size);
    padding: 0;
  }

  .sidebar-open-btn :deep(.kit-btn-icon),
  .trip-map-canvas :deep(.kit-map-controls .kit-btn-icon),
  .stepper :deep(.kit-btn-icon) {
    font-size: 20px;
  }

  .trip-map-canvas :deep(.kit-map-controls .zoom-controls .kit-btn) {
    box-shadow: none;
  }

  .sidebar {
    width: calc(100% - 2 * var(--map-inset) - var(--map-button-size) - 8px) !important;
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

    .routing-note {
      line-height: 1.35;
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
.tools {
  padding: 0 10px 0;
  background: var(--bg-secondary-color);
  border-bottom: 1px solid var(--border-secondary-color);
}
.bar,
.route-row,
.box label {
  display: flex;
  align-items: center;
  gap: 5px;
}
.bar {
  justify-content: space-between;
  flex-wrap: wrap;
}
.box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  font-size: 0.82rem;
  background: var(--bg-primary-color);
  border-radius: var(--r-m);

  .road-route-switch {
    min-height: 32px;
    justify-content: space-between;
    gap: 8px;
    cursor: pointer;
  }
}
.color-legend {
  display: grid;
  align-items: center;
  font-size: 0.76rem;
  > * {
    grid-area: 1 / 1;
  }
  > span {
    color: var(--fg-secondary-color);
  }
}
.status-legend {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 4px 8px;
  &[aria-hidden='true'] {
    visibility: hidden;
  }
  span {
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
}
.day-heading {
  position: sticky;
  top: -8px;
  z-index: 2;
  background: var(--bg-secondary-color);
}
.day-head {
  width: 100%;
  height: auto;
  min-height: 38px;
  padding-inline: 4px;
  justify-content: flex-start;
  text-align: left;

  &:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: -2px;
  }
}
.day-head,
.floating {
  :deep(.kit-btn-content) {
    white-space: normal;
    text-align: left;
  }
}
.timeline-activity {
  margin-top: 6px;
  padding: 8px;
  gap: 5px;
}
.lit {
  outline: 2px solid var(--fg-accent-color);
}
.no-data,
.cursor,
.floating {
  position: absolute;
  z-index: 5;
  transform: translate(-50%, -50%);
}
.zone {
  color: var(--fg-secondary-color);
  font-size: 0.72rem;
}
.city-label {
  position: absolute;
  top: 28px;
  background: var(--bg-primary-color);
  color: var(--fg-primary-color);
  padding: 2px 6px;
  border-radius: var(--r-s);
}
.pin.dim {
  opacity: 0.38;
}
.view-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 6px 6px 10px;
  order: -4;
  flex-shrink: 0;
}
.modes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  flex: 1;
  padding: 3px;
  background: color-mix(in srgb, var(--fg-primary-color) 7%, transparent);
  border-radius: 12px;
  .kit-btn {
    height: 32px;
    padding: 0;
    font-size: 0.81rem;
    color: var(--fg-secondary-color);
    border-radius: 9px;
    font-weight: 500;
    &[aria-pressed='true'] {
      color: var(--fg-primary-color);
      background: var(--bg-primary-color);
      box-shadow: 0 1px 4px #0002;
      font-weight: 650;
    }
    &:focus-visible {
      outline: 2px solid var(--fg-accent-color);
    }
  }
}
.overview-label {
  position: absolute;
  z-index: 4;
  translate: -50% -125%;
  background: var(--bg-primary-color);
  padding: 4px 8px;
  border-radius: var(--r-m);
  box-shadow: var(--s-m);
  pointer-events: none;
  font-size: 13px;
  max-width: 120px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pin.cluster {
  width: auto;
  min-width: 32px;
  padding: 0 4px;
  border-radius: 12px;
  outline: 2px solid #334155;
  background: #334155 !important;
}
.pin {
  position: absolute;
  z-index: 5;
  translate: -50% -50%;
  color: white;
  border-radius: 50%;
  padding: 0;
  width: 28px;
  min-width: 28px;
  height: 28px;
  border: 2px solid white;
  box-shadow: var(--s-m);
}
.no-data,
.cursor,
.floating {
  left: 50%;
  top: 50%;
}
.cursor {
  border: 4px solid white;
  background: #e64913;
  border-radius: 50%;
  width: 22px;
  height: 22px;
  box-shadow: var(--s-m);
  pointer-events: none;
}
.no-data {
  background: var(--bg-primary-color);
  padding: 6px 12px;
  border-radius: var(--r-l);
  font-size: 0.85rem;
}
.stepper {
  position: absolute;
  z-index: 5;
  top: var(--map-inset);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  font-size: 0.875rem;
  font-weight: 500;
  white-space: nowrap;

  > span {
    min-width: 5rem;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
}
.floating {
  z-index: 25;
  max-height: 60%;
  overflow-y: auto;
  width: min(340px, 85%);
  box-shadow: var(--s-xl);
}
.player {
  top: auto;
  bottom: 24px;
  transform: translateX(-50%);
}
.sheet {
  padding: 4px 12px;
}
.details-panel.mini {
  height: 108px;
}
.details-panel.tall {
  max-height: 76%;
  height: 76%;
}
.sidebar-content {
  min-height: 0;
}
@media (max-width: 768px) {
  .tools {
    order: -3;
  }
  .sidebar.compact {
    top: auto;
    max-height: 42%;

    &.wide {
      width: calc(100% - 2 * var(--map-inset)) !important;
    }
  }
  .sidebar {
    max-width: none;
  }
  .sidebar-header :deep(.dropdown-panel) {
    max-height: 45vh;
  }
}
.details-panel,
.floating {
  background: color-mix(in srgb, var(--bg-primary-color) 97%, transparent);
  backdrop-filter: blur(10px);
  border-radius: var(--r-l, 16px);
}
.actions,
.inspector header,
.legend-heading,
.now,
.controls,
.key,
.box label {
  display: flex;
  align-items: center;
  gap: 8px;
}
.actions {
  padding: 6px 0;
  gap: 4px;
  > :first-child {
    margin-right: auto;
  }
  button {
    border-radius: 10px;
    min-height: 34px;
  }
  button[aria-pressed='true'] {
    background: var(--bg-accent-color);
    color: var(--fg-accent-color);
  }
  :deep(.kit-btn-icon) {
    font-size: 18px;
  }
}
.box label {
  flex-direction: row-reverse;
  justify-content: space-between;
  min-height: 30px;
}
.inspector {
  padding: 4px;
  font-size: 0.84rem;
  font-variant-numeric: tabular-nums;
  header,
  .legend-heading {
    justify-content: space-between;
  }
  h3 {
    margin: 0 4px;
    font-size: 1rem;
    font-weight: 650;
  }
  small,
  p {
    color: var(--fg-secondary-color);
    font-size: 0.74rem;
    line-height: 1.45;
    font-weight: 400;
  }
  small {
    display: block;
  }
  p {
    margin: 10px 4px 2px;
  }
}
.legend-heading {
  margin: 12px 4px 5px;
  padding-top: 12px;
  border-top: 1px solid var(--border-secondary-color);
  font-size: 0.77rem;
  font-weight: 600;
  color: var(--fg-secondary-color);

  header + & {
    padding-top: 0;
    border-top: 0;
  }
}
.mode {
  width: 100%;
  padding: 0 5px;
  border-radius: 9px;
  font-weight: 500;
  text-align: left;
}
.mode[aria-pressed='false'] {
  opacity: 0.5;
}
.mode :deep(.kit-btn-content),
.measure {
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) auto;
  gap: 9px;
  align-items: center;
  width: 100%;
  min-height: 40px;
  font-size: 0.84rem;
  color: var(--fg-primary-color);
  svg {
    font-size: 19px;
  }
}
.mode :deep(.kit-btn-content svg:last-child) {
  color: var(--fg-secondary-color);
  font-size: 16px;
}
.key {
  padding: 6px 5px;
  gap: 12px;
  font-size: 0.8rem;
}
.key i {
  width: 22px;
  border-top: 3px solid #2563eb;
}
.key.direct i {
  border-top: 2px dashed currentColor;
}
.key.gps i {
  border-color: #c02679;
}
.key.metro i {
  position: relative;
  border-color: #0d9488;
}
.key.metro i::after {
  content: '';
  position: absolute;
  left: 6px;
  top: -6px;
  background: white;
  border: 2px solid #0d9488;
  border-radius: 50%;
  width: 6px;
  height: 6px;
}
.metrics {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 12px 0 0;
}
.metrics div {
  padding: 10px;
  background: var(--bg-tertiary-color);
  border-radius: 11px;
}
.metrics strong {
  display: block;
  margin-top: 3px;
  font-size: 1rem;
  letter-spacing: -0.02em;
}
.measure {
  padding: 8px 4px;
  box-sizing: border-box;
  border-bottom: 1px solid var(--border-secondary-color);
}
.measure b {
  font-weight: 600;
  text-align: right;
}
.compare {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 4px;
  padding: 4px;
  font-size: 0.78rem;
}
.player {
  width: min(390px, calc(100% - 24px));
  padding: 16px 18px 10px;
  box-sizing: border-box;
  box-shadow: 0 5px 25px #14213526;
  border: 1px solid var(--border-secondary-color);
  .play {
    flex: none;
    border-radius: 50%;
    width: 42px;
    height: 42px;
    box-shadow: none;
    background: var(--fg-accent-color);
    color: white;
  }
  .now {
    gap: 12px;
  }
  .track {
    min-width: 0;
    flex: 1;
  }
  small,
  .controls {
    color: var(--fg-secondary-color);
    font-size: 0.76rem;
    font-variant-numeric: tabular-nums;
  }
  time {
    margin-left: 7px;
    color: var(--fg-accent-color);
  }
  strong {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 0.94rem;
    line-height: 1.3;
    margin-top: 3px;
  }
  :deep(.kit-slider-header) {
    display: none;
  }
  :deep(.kit-slider-wrapper) {
    margin: 9px 0 0;
  }
  :deep(.kit-slider-track) {
    height: 4px;
  }
  :deep(.kit-slider-thumb) {
    width: 12px;
    height: 12px;
  }
  .controls {
    gap: 4px;
  }
  .controls span {
    margin-right: auto;
  }
  .controls button {
    min-width: 32px;
    min-height: 30px;
    border-radius: 8px;
  }
  .controls :deep(.kit-btn-icon) {
    font-size: 18px;
  }
}
</style>

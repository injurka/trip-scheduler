<script setup lang="ts">
import type { MapTarget } from '../lib/mapsme-export'
import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import type { MapRoute } from '~/components/03.domain/trip-info/geolocation-section'
import type { ActivitySectionGeolocation, MapPoint } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { TransportLeg } from '~/components/03.domain/trip-info/lib/transport-leg'
import type { IDay } from '~/components/04.features/trip-info/trip-plan/models/types'
import type { OfflineDownloadOptions } from '~/shared/store/offline.store'
import type { Trip, TripSection, TripWeatherPayload } from '~/shared/types/models/trip'
import type { RouterOutput } from '~/shared/types/trpc'
import { Icon } from '@iconify/vue'
import { getErrorMessage } from '@injurka/type-utils'
import { DropdownMenuItem } from 'reka-ui'
import { KitAnimatedTooltip } from '~/components/01.kit/kit-animated-tooltip'
import { KitAvatar } from '~/components/01.kit/kit-avatar'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitMarkdownViewer } from '~/components/01.kit/kit-markdown-viewer'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { OfflineDownloadDialog } from '~/components/02.shared/offline-manager'
import { useTripClock } from '~/components/04.features/trip-info/composables/use-trip-clock'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { useTripPermissions } from '~/components/04.features/trip-info/composables/use-trip-permissions'
import { ETripPlanKeys } from '~/components/04.features/trip-info/trip-plan/store/trip-plan.store'
import { useRequest, useRequestStatusByPrefix } from '~/plugins/request'
import { AppRoutePaths } from '~/shared/constants/routes'
import { vRipple } from '~/shared/directives/ripple'
import { useConnectivity } from '~/shared/lib/connectivity'
import { isMobileApp } from '~/shared/lib/env'
import { calculateTripBoundingBox } from '~/shared/lib/tile-calc'
import { useOfflineStore } from '~/shared/store/offline.store'
import { EActivitySectionType, EActivityTag } from '~/shared/types/models/activity'
import { TripStatus } from '~/shared/types/models/trip'
import CountdownWidget from './content/countdown-widget.vue'
import TripMapWidget from './content/map-widget.vue'
import SectionCard from './content/section-card.vue'
import StatsWidget from './content/stats-widget.vue'
import TripFocus from './content/trip-focus.vue'
import TripStatisticsWidget from './content/trip-statistics-widget.vue'
import WeatherWidget from './content/weather-widget.vue'
import {
  AttractionsListDialog,
  CitiesListDialog,
  DaysListDialog,
  ExportTripDialog,
  ParticipantsListDialog,
  ShareTripDialog,
} from './dialogs'

interface Props {
  trip: Trip | null
  sections: TripSection[]
  days: IDay[]
  transportLegs?: TransportLeg[]
}
type SectionSummary = RouterOutput['trip']['sectionSummary']

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'edit'): void
  (e: 'delete'): void
}>()

const router = useRouter()
const confirm = useConfirm()
const toast = useToast()
const appStore = useAppStore(['auth', 'notif'])
const { today } = useTripClock()
const { canEdit, canDelete } = useTripPermissions()
const offlineStore = useOfflineStore()
const { isOnline } = useConnectivity()
const moduleStore = useModuleStore(['plan', 'ui'])
const isDeleting = useRequestStatusByPrefix(ETripPlanKeys.DELETE_TRIP)

const mapExport = shallowRef<AbortController>()
const exportTarget = ref('')
const exportProgress = ref<{ text: string, count?: { done: number, total: number } }>({ text: '' })
const { isViewMode } = storeToRefs(moduleStore.ui)
const isMoreMenuOpen = ref(false)
const isDaysDialogVisible = ref(false)
const isCitiesDialogVisible = ref(false)
const isParticipantsDialogVisible = ref(false)
const isAttractionsDialogVisible = ref(false)
const isExportDialogVisible = ref(false)
const isOfflineDownloadDialogVisible = ref(false)
const isShareDialogVisible = ref(false)
const shareDialogInitialSlug = ref('')
const isDescriptionExpanded = ref(false)
const isMobileTagsOpen = ref(false)
const menuActionHandlers: Record<string, () => void | Promise<void>> = {
  share: shareTripFromMenu,
  subscribe_trip: subscribeToTrip,
  unsubscribe_trip: unsubscribeFromTrip,
  sign_in_to_subscribe_trip: signInToSubscribe,
  edit: handleEditTrip,
  delete: deleteTripIfAllowed,
  export: () => { isExportDialogVisible.value = true },
  export_mapsme: () => exportMap('mapsme'),
  export_earth: () => exportMap('earth'),
  save_offline: showOfflineDownloadDialog,
  update_offline: showOfflineDownloadDialog,
  downloading: openOfflineProgressDialog,
}
const sectionSummary = shallowRef<Partial<SectionSummary>>({})
const loadingSummary = ref(false)

const isEditable = computed(() => canEdit.value && !isViewMode.value)
const hasExpandableDescription = computed(() => !!props.trip?.descriptionShort && !!props.trip?.description)
const isTripUpcoming = computed(() => {
  if (!props.trip)
    return false

  return props.trip.status === TripStatus.PLANNED && new Date(props.trip.startDate) > new Date()
})
const isSubscribedToCurrentTrip = computed(() => {
  return props.trip ? appStore.notif.isSubscribedToTrip(props.trip.id) : false
})
const isWebPushAvailable = computed(() =>
  !import.meta.env.DEV
  && !isMobileApp
  && window.isSecureContext
  && 'serviceWorker' in navigator
  && 'PushManager' in window
  && 'Notification' in window
  && !!import.meta.env.VITE_VAPID_PUBLIC_KEY)
const formattedDates = computed(() => {
  if (!props.trip)
    return ''

  const start = new Date(props.trip.startDate)
  const end = new Date(props.trip.endDate)

  const formatter = new Intl.DateTimeFormat('ru', {
    day: 'numeric',
    month: 'long',
  })

  if (start.getFullYear() === end.getFullYear())
    return `${formatter.format(start)} - ${formatter.format(end)} ${start.getFullYear()}`

  return `${formatter.format(start)} ${start.getFullYear()} - ${formatter.format(end)} ${end.getFullYear()}`
})
const tripDurationDays = computed(() => {
  if (!props.trip)
    return 0

  const start = new Date(props.trip.startDate)
  const end = new Date(props.trip.endDate)
  const diffTime = Math.abs(end.getTime() - start.getTime())
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1

  return diffDays
})
const formattedDuration = computed(() => {
  if (!tripDurationDays.value)
    return ''

  const label = getRussianPlural(tripDurationDays.value, ['день', 'дня', 'дней'])

  return `${tripDurationDays.value} ${label}`
})
const displayCityLabels = computed(() => {
  if (!props.trip)
    return []

  const entries = [...(props.trip.cityRefs ?? []).map(place => ({
    position: place.position,
    name: place.name,
    countryName: place.countryName,
  }))].sort((a, b) => a.position - b.position)

  const counts = new Map<string, number>()

  for (const entry of entries)
    counts.set(entry.name, (counts.get(entry.name) ?? 0) + 1)

  return entries.map(entry => (counts.get(entry.name) ?? 0) > 1 && entry.countryName
    ? `${entry.name} · ${entry.countryName}`
    : entry.name)
})
const formattedCities = computed(() => displayCityLabels.value.join(' · '))
const citiesSummary = computed(() => {
  if (!displayCityLabels.value.length)
    return { first: '', count: 0, hasMore: false }

  const first = displayCityLabels.value[0]
  const count = displayCityLabels.value.length

  return {
    first,
    count,
    hasMore: count > 1,
    moreCount: count - 1,
  }
})
const overviewCalendarDays = computed(() =>
  props.days
    .filter(d => !!d.date)
    .sort((a, b) => new Date(a.date!).getTime() - new Date(b.date!).getTime()))
const overviewDraftDays = computed(() =>
  props.days.filter(d => !d.date))
const attractionCount = computed(() => {
  if (!props.days)
    return 0

  return props.days.reduce((total, day) => {
    return total + day.activities.filter(activity => activity.tag === EActivityTag.ATTRACTION).length
  }, 0)
})
const allGeoSections = computed(() => {
  const sections: { section: ActivitySectionGeolocation, activityTag: string | null }[] = []
  props.days.forEach((day) => {
    day.activities.forEach((activity) => {
      activity.sections?.forEach((section) => {
        if (section.type === EActivitySectionType.GEOLOCATION) {
          sections.push({ section, activityTag: activity.tag || null })
        }
      })
    })
  })

  return sections
})
const allPoints = computed<MapPoint[]>(() =>
  allGeoSections.value.flatMap(s =>
    (s.section.points || []).map(p => ({ ...p, activityTag: s.activityTag }))))
const allRoutes = computed<MapRoute[]>(() =>
  allGeoSections.value.flatMap(s => s.section.routes || []))
const hasCoordinates = computed(() => {
  if (!props.trip)
    return false

  return (
    allPoints.value.length > 0
    || allRoutes.value.length > 0
    || Boolean(calculateTripBoundingBox({
      ...props.trip,
      days: props.days,
      sections: props.sections,
    }))
  )
})
const visibleParticipants = computed(() => props.trip?.participants.slice(0, 5) || [])
const hiddenParticipantsCount = computed(() => Math.max(0, (props.trip?.participants.length || 0) - 5))
const statusInfo = computed(() => {
  if (!props.trip)
    return {}

  switch (props.trip.status) {
    case 'completed':
      return { text: 'Завершено', class: 'completed', icon: 'mdi:check-circle-outline' }
    case 'planned':
      return { text: 'Запланировано', class: 'planned', icon: 'mdi:calendar-check-outline' }
    default:
      return { text: 'Черновик', class: 'draft', icon: 'mdi:pencil-circle-outline' }
  }
})
const visibilityInfo = computed(() => {
  if (!props.trip)
    return { icon: 'mdi:lock-outline', label: 'Приватное' }

  switch (props.trip.visibility) {
    case 'public':
      return { icon: 'mdi:earth', label: 'Публичное путешествие' }
    case 'private':
      return { icon: 'mdi:account-multiple-outline', label: 'Доступно по ссылке' }
    default:
      return { icon: 'mdi:lock-outline', label: 'Приватное путешествие' }
  }
})
const formattedBudget = computed(() => {
  if (!props.trip || !props.trip.budget || !props.trip.currency)
    return null

  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: props.trip.currency,
    minimumFractionDigits: 0,
  }).format(props.trip.budget)
})
const isCached = computed(() => props.trip && offlineStore.isTripCached(props.trip.id))
const isDownloading = computed(() => props.trip && offlineStore.isTripDownloading(props.trip.id))
const progress = computed(() => props.trip ? offlineStore.getDownloadProgress(props.trip.id) : 0)
const moreMenuItems = computed((): KitDropdownItem<string>[] => {
  const items: KitDropdownItem<string>[] = [
    { value: 'export', label: 'Экспорт', icon: 'mdi:export-variant' },
    { value: 'export_earth', label: 'Экспорт в Google Earth', icon: 'mdi:earth', disabled: !!mapExport.value },
    { value: 'export_mapsme', label: 'Экспорт в Maps.me', icon: 'mdi:map-legend', disabled: !!mapExport.value },
    { value: 'share', label: 'Поделиться', icon: 'mdi:share-variant-outline' },
  ]

  if (isDownloading.value) {
    items.push({
      value: 'downloading',
      label: `Загрузка ${progress.value}%...`,
      icon: 'mdi:loading',
    })
  }
  else if (isCached.value) {
    items.push({ value: 'update_offline', label: 'Обновить копию', icon: 'mdi:cloud-refresh', disabled: !isOnline.value })
  }
  else {
    items.push({ value: 'save_offline', label: 'Сохранить офлайн', icon: 'mdi:cloud-download-outline' })
  }

  if (isSubscribedToCurrentTrip.value) {
    items.push({
      value: 'unsubscribe_trip',
      label: 'Не следить',
      icon: 'mdi:bell-off-outline',
      disabled: appStore.notif.loading,
    })
  }
  else if (!appStore.auth.isAuthenticated) {
    items.push({
      value: 'sign_in_to_subscribe_trip',
      label: 'Войти, чтобы следить',
      icon: 'mdi:login',
    })
  }
  else if (!isMobileApp && !isWebPushAvailable.value) {
    items.push({
      value: 'trip_push_unavailable',
      label: 'Уведомления недоступны',
      icon: 'mdi:bell-off-outline',
      disabled: true,
    })
  }
  else {
    items.push({
      value: 'subscribe_trip',
      label: 'Следить',
      icon: 'mdi:bell-plus-outline',
      disabled: appStore.notif.loading,
    })
  }

  if (canEdit.value) {
    items.unshift({ value: 'edit', label: 'Редактировать', icon: 'mdi:pencil-outline' })
  }

  if (canDelete.value) {
    if (isDeleting.value) {
      items.push({ value: 'deleting', label: 'Удаление…', icon: 'mdi:loading' })
    }
    else {
      items.push({ value: 'delete', label: 'Удалить', icon: 'mdi:trash-can-outline', isDestructive: true })
    }
  }

  return items
})
const offlineDialogTrip = computed(() => props.trip ? { ...props.trip, days: props.days, sections: props.sections } : undefined)
const savedOfflineEntry = computed(() => props.trip ? offlineStore.savedTrips[props.trip.id] : undefined)
const offlineIncomplete = computed(() => !!(savedOfflineEntry.value?.mapPending || savedOfflineEntry.value?.unavailableCount))

watch(() => props.trip?.id, () => {
  mapExport.value?.abort()
  isMobileTagsOpen.value = false
  isDescriptionExpanded.value = false
})
watch([() => moduleStore.plan.isShowingSavedTrip ? undefined : props.trip?.id, () => appStore.auth.user?.id], ([tripId, userId]) => {
  if (tripId && userId)
    void appStore.notif.checkTripSubscription(tripId)
}, { immediate: true })
watch([() => props.sections.find(section => hasSummary(section.type))?.tripId, () => moduleStore.plan.isShowingSavedTrip], async ([tripId, saved], _, onCleanup) => {
  let active = true
  onCleanup(() => {
    active = false
  })
  sectionSummary.value = {}
  loadingSummary.value = false

  if (!tripId)
    return

  if (offlineStore.isTripCached(tripId))
    sectionSummary.value = { notes: loadNotes(tripId), documents: loadDocuments(tripId), memories: loadMemories(tripId) }

  if (saved || !isOnline.value)
    return

  loadingSummary.value = true
  const result = await useRequest({
    key: `overview:sections:${tripId}`,
    fn: db => db.trips.sectionSummary(tripId),
  })

  if (!active)
    return

  if (result)
    sectionSummary.value = result

  loadingSummary.value = false
}, { immediate: true })

const isToday = (day: IDay) => day.id === today.value?.id
function formatTag(tag: string): string {
  if (!tag)
    return ''

  return tag.charAt(0).toUpperCase() + tag.slice(1).toLowerCase()
}
function getRussianPlural(count: number, titles: [string, string, string]): string {
  const cases = [2, 0, 1, 1, 1, 2]
  const index = count % 100 > 4 && count % 100 < 20 ? 2 : cases[count % 10 < 5 ? count % 10 : 5]

  return titles[index]
}
function navigateToDay(dayId: string) {
  router.push({ query: { day: dayId } })
}
function loadNotes(tripId: string) {
  const data = offlineStore.savedTrips[tripId]?.notes

  if (data) {
    const notes = data.filter(note => note.type !== 'folder').sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))

    return { value: notes.length, detail: notes[0]?.title || 'Пока нет заметок' }
  }
}
function loadDocuments(tripId: string) {
  const docs = offlineStore.savedTrips[tripId]?.documents

  if (docs) {
    const tickets = docs.filter(doc => doc.metadata.category === 'tickets').length

    return { value: docs.length, detail: tickets ? `Билеты · ${tickets}` : docs[0]?.metadata.title || docs[0]?.originalName || 'Пока нет документов' }
  }
}
function loadMemories(tripId: string) {
  const data = offlineStore.savedTrips[tripId]?.memories

  if (data) {
    const media = data.filter(m => m.imageId).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    const photos = media.flatMap(({ image }) => image?.variants?.small && image.mediaType !== 'video' ? [image.variants?.small] : []).slice(0, 4)

    return { value: media.length, photos, detail: media.length ? 'Фото и видео' : 'Пока нет медиа' }
  }
}
function hasSummary(type: string): type is keyof SectionSummary {
  return type === 'notes' || type === 'documents' || type === 'memories'
}
function navigateToSection(sectionId: string) {
  router.push({ query: { section: sectionId } })
}
function navigateToProfile(userId: string) {
  router.push(AppRoutePaths.User.Profile(userId))
}
function handleEditTrip() {
  emit('edit')
}
async function handleDeleteTrip() {
  if (!canDelete.value || isDeleting.value)
    return

  const isConfirmed = await confirm({
    title: 'Удалить путешествие?',
    description: 'Это действие необратимо. Все дни, планы и воспоминания будут удалены.',
    type: 'danger',
    confirmText: 'Удалить',
  })

  if (isConfirmed)
    await emit('delete')
}
function handleWeatherUpdated(data: TripWeatherPayload) {
  if (moduleStore.plan.trip) {
    moduleStore.plan.trip.weatherByPlaceId = data.weatherByPlaceId
  }
}
async function shareTripFromMenu() {
  const trip = props.trip

  if (!trip)
    return

  if (!canEdit.value) {
    shareDialogInitialSlug.value = trip.shareSlug || trip.id
    isShareDialogVisible.value = true

    return
  }

  const shareSlug = await useRequest({
    key: `trip-overview:share:${trip.id}`,
    fn: db => db.trips.getOrCreateShareSlug(trip.id),
  })

  if (!shareSlug)
    return

  shareDialogInitialSlug.value = shareSlug
  isShareDialogVisible.value = true
}
async function subscribeToTrip() {
  if (props.trip)
    await appStore.notif.subscribeToTrip(props.trip.id)
}
async function unsubscribeFromTrip() {
  if (props.trip)
    await appStore.notif.unsubscribeFromTrip(props.trip.id)
}
async function signInToSubscribe() {
  await router.push({
    path: AppRoutePaths.Auth.SignIn,
    query: { returnUrl: router.currentRoute.value.fullPath },
  })
}
async function deleteTripIfAllowed() {
  if (canDelete.value)
    await handleDeleteTrip()
}
async function exportMap(target: MapTarget) {
  if (!props.trip || mapExport.value)
    return

  const controller = new AbortController()
  mapExport.value = controller
  isMoreMenuOpen.value = false
  exportTarget.value = ({ earth: 'Google Earth', mapsme: 'Maps.me' })[target]
  exportProgress.value = { text: 'Подготовка карты' }

  try {
    const { exportTripMap } = await import('../lib/map-export')
    controller.signal.throwIfAborted()
    const result = await exportTripMap(
      props.trip,
      props.days,
      props.transportLegs ?? [],
      target,
      {
        signal: controller.signal,
        progress: (text, count) => { exportProgress.value = { text, count } },
      },
    )
    const summary = [
      result.message,
      `Маршрутов в файле — ${result.count}`,
      result.diagrams && `Из них схематично — ${result.diagrams}`,
      result.missing && `Без координат пропущено — ${result.missing}`,
    ].filter(Boolean).join('. ')

    if (result.missing + result.diagrams > 0)
      toast.warn(summary, { expire: 10000 })
    else
      toast.success(summary)
  }
  catch (error) {
    if (!controller.signal.aborted)
      toast.error(getErrorMessage(error) || 'Не удалось экспортировать карту')
  }
  finally {
    mapExport.value = undefined
  }
}
function showOfflineDownloadDialog() {
  isOfflineDownloadDialogVisible.value = true
}
function openOfflineProgressDialog() {
  if (props.trip?.id) {
    offlineStore.openProgressDialog(props.trip.id)
  }
  else {
    offlineStore.openProgressDialog()
  }
}
async function handleMenuAction(action: string) {
  await menuActionHandlers[action]?.()

  isMoreMenuOpen.value = false
}
async function handleConfirmOfflineDownload(options: OfflineDownloadOptions) {
  if (props.trip && isCached.value) {
    await offlineStore.saveTripByIdForOffline(props.trip.id, options)

    return
  }

  if (moduleStore.plan.trip) {
    const fullTripData = {
      ...moduleStore.plan.trip,
      days: moduleStore.plan.offlineDays,
      sections: props.sections,
    }
    await offlineStore.saveTripForOffline(fullTripData, options)
  }
}

onBeforeUnmount(() => mapExport.value?.abort())
</script>

<template>
  <div v-if="trip" class="trip-overview">
    <div v-if="mapExport" class="map-export-progress">
      <div class="export-details">
        <strong>Экспорт в {{ exportTarget }}</strong>
        <div class="export-stage">
          <span role="status">{{ exportProgress.text }}</span>
          <span v-if="exportProgress.count">{{ exportProgress.count.done }} из {{ exportProgress.count.total }}</span>
        </div>
        <progress
          v-if="exportProgress.count"
          :aria-label="exportProgress.text"
          :value="exportProgress.count.done"
          :max="exportProgress.count.total"
        />
      </div>
      <KitBtn
        v-if="exportProgress.text !== 'Сохранение карты'"
        size="sm"
        variant="text"
        @click="mapExport.abort()"
      >
        Отменить
      </KitBtn>
    </div>
    <TripFocus :cached="!!isCached" :downloading="!!isDownloading" @download="showOfflineDownloadDialog" />
    <div class="overview-banner">
      <KitImage
        v-if="trip.imageUrl"
        :src="trip.imageUrl"
        :alt="trip.title"
        smooth-loading
        class="banner-image"
      />
      <div v-else class="cover-placeholder">
        <Icon icon="mdi:map-legend" />
      </div>
      <div class="banner-overlay" />

      <!-- Верхняя панель: статус приватности слева, меню действий справа -->
      <div class="header-actions-wrapper">
        <KitTooltip :text="visibilityInfo.label">
          <div class="card-visibility-pill">
            <Icon :icon="visibilityInfo.icon" class="visibility-icon" />
            <span class="visibility-text">{{ visibilityInfo.label }}</span>
          </div>
        </KitTooltip>

        <div class="card-actions" @click.stop>
          <KitTooltip text="Еще">
            <KitDropdown
              v-model:open="isMoreMenuOpen"
              align="end"
            >
              <template #trigger>
                <button class="action-btn" aria-label="Еще действия">
                  <Icon icon="mdi:dots-vertical" />
                </button>
              </template>
              <DropdownMenuItem
                v-for="item in moreMenuItems"
                :key="item.value"
                class="kit-dropdown-item"
                :class="{ 'is-destructive': item.isDestructive }"
                :disabled="item.disabled || item.value === 'deleting'"
                @click="handleMenuAction(item.value)"
              >
                <Icon
                  v-if="item.icon"
                  :icon="item.icon"
                  class="item-icon"
                  :class="{ 'spin-icon': item.value === 'downloading' || item.value === 'deleting' }"
                />
                <span class="item-label">{{ item.label }}</span>
              </DropdownMenuItem>
            </KitDropdown>
          </KitTooltip>
        </div>
      </div>

      <!-- Главный информационный блок: заголовок, метаданные, статусы, теги и участники -->
      <div class="banner-body">
        <!-- Название путешествия -->
        <h1 class="trip-title">
          {{ trip.title }}
        </h1>

        <!-- Мета-информация: даты, длительность, города, бюджет -->
        <div class="trip-meta-row">
          <div class="meta-item meta-item--dates">
            <Icon icon="mdi:calendar-month-outline" />
            <span>{{ formattedDates }}</span>
            <span v-if="formattedDuration" class="duration-badge">
              {{ formattedDuration }}
            </span>
          </div>

          <div
            v-if="displayCityLabels.length"
            class="meta-item meta-item--cities"
            :class="{ 'is-clickable': citiesSummary.hasMore }"
            @click="citiesSummary.hasMore && (isCitiesDialogVisible = true)"
          >
            <Icon icon="mdi:map-marker-outline" />
            <span class="cities-text" :data-kit-tooltip="displayCityLabels.join(', ')">
              <span class="cities-full">{{ formattedCities }}</span>
              <span class="cities-compact">{{ citiesSummary.first }}</span>
            </span>
            <span v-if="citiesSummary.hasMore" class="cities-more-badge">
              +{{ citiesSummary.moreCount }}
            </span>
          </div>

          <div v-if="formattedBudget" class="meta-item meta-item--budget">
            <Icon icon="mdi:wallet-outline" />
            <span>{{ formattedBudget }}</span>
          </div>
        </div>

        <!-- Нижний ряд: Статусы и Теги слева, Аватары участников справа -->
        <div class="banner-bottom-row">
          <div class="banner-bottom-left">
            <!-- Статусы: Запланировано / Оффлайн / Загрузка -->
            <div class="banner-status-line">
              <div class="status-pill" :class="statusInfo.class">
                <Icon v-if="statusInfo.icon" :icon="statusInfo.icon" class="status-icon" />
                <span>{{ statusInfo.text }}</span>
              </div>

              <KitTooltip v-if="isCached && !isDownloading" :text="isOnline ? 'Обновить план или скачать дополнительные файлы' : 'План доступен без интернета'">
                <button
                  type="button"
                  class="status-pill status-pill--offline"
                  :disabled="!isOnline"
                  :aria-label="isOnline ? 'Обновить копию на устройстве' : 'План сохранён на устройстве'"
                  @click="showOfflineDownloadDialog"
                >
                  <Icon :icon="offlineIncomplete ? 'mdi:cloud-alert-outline' : isOnline ? 'mdi:sync' : 'mdi:cloud-check'" />
                  <span>{{ offlineIncomplete ? 'Сохранено частично' : 'На устройстве' }}</span>
                </button>
              </KitTooltip>

              <KitTooltip v-if="isDownloading" text="Нажмите, чтобы открыть статус загрузки">
                <div
                  role="button"
                  tabindex="0"
                  class="status-pill status-pill--downloading"
                  @click="openOfflineProgressDialog"
                  @keydown.enter="openOfflineProgressDialog"
                >
                  <Icon icon="mdi:loading" class="spin-icon" />
                  <span>Загрузка {{ progress }}%</span>
                </div>
              </KitTooltip>
            </div>

            <!-- Мобильная кнопка показа тегов: справа от статусов -->
            <button
              v-if="trip.tags?.length"
              type="button"
              class="mobile-tags-toggle-btn"
              :class="{ 'is-active': isMobileTagsOpen }"
              :aria-expanded="isMobileTagsOpen"
              @click.stop="isMobileTagsOpen = !isMobileTagsOpen"
            >
              <span>Теги</span>
              <Icon :icon="isMobileTagsOpen ? 'mdi:minus' : 'mdi:plus'" class="toggle-icon" />
            </button>

            <div v-if="trip.tags?.length" class="trip-tags">
              <span
                v-for="tag in trip.tags"
                :key="tag"
                v-ripple
                class="tag"
              >#{{ formatTag(tag) }}</span>
            </div>
          </div>

          <div v-if="trip.participants.length" class="trip-participants">
            <KitAnimatedTooltip
              v-for="participant in visibleParticipants"
              :key="participant.id"
              :name="participant.name"
              :offset="10"
            >
              <KitAvatar
                :name="participant.name"
                :src="participant.avatarUrl"
                :size="28"
                class="clickable-avatar"
                @click.stop="navigateToProfile(participant.id)"
              />
            </KitAnimatedTooltip>
            <KitAvatar
              v-if="hiddenParticipantsCount > 0"
              is-more
              :size="28"
            >
              +{{ hiddenParticipantsCount }}
            </KitAvatar>
          </div>
        </div>
      </div>
    </div>

    <!-- Мобильная полоса тегов вне баннера, если они есть и раскрыты -->
    <Transition name="tags-expand">
      <div v-if="trip.tags?.length && isMobileTagsOpen" class="mobile-trip-tags">
        <span
          v-for="tag in trip.tags"
          :key="tag"
          v-ripple
          class="tag"
        >#{{ formatTag(tag) }}</span>
      </div>
    </Transition>

    <div
      v-if="trip.descriptionShort || trip.description"
      class="trip-description-summary"
    >
      <KitMarkdownViewer
        :markdown="trip.descriptionShort || trip.description || ''"
        class="description-md-view description-md-view--short"
      />

      <Transition name="description-expand">
        <div v-if="isDescriptionExpanded" class="description-expand-container">
          <div class="description-full-wrapper">
            <div class="description-separator" />
            <KitMarkdownViewer
              :markdown="trip.description || ''"
              class="description-md-view description-md-view--full"
            />
          </div>
        </div>
      </Transition>

      <button
        v-if="hasExpandableDescription"
        type="button"
        :aria-expanded="isDescriptionExpanded"
        class="description-toggle-btn"
        @click="isDescriptionExpanded = !isDescriptionExpanded"
      >
        <span>{{ isDescriptionExpanded ? 'Свернуть' : 'Подробнее' }}</span>
        <Icon
          :icon="isDescriptionExpanded ? 'mdi:chevron-up' : 'mdi:chevron-down'"
          class="toggle-icon"
        />
      </button>
    </div>

    <div class="info-widgets">
      <StatsWidget
        :duration-days="tripDurationDays"
        :city-count="displayCityLabels.length"
        :participant-count="trip.participants.length"
        :attraction-count="attractionCount"
        @show-days="isDaysDialogVisible = true"
        @show-cities="isCitiesDialogVisible = true"
        @show-participants="isParticipantsDialogVisible = true"
        @show-attractions="isAttractionsDialogVisible = true"
      />
      <WeatherWidget
        v-if="displayCityLabels.length > 0"
        :city-refs="trip.cityRefs"
        :start-date="trip.startDate"
        :trip-id="trip.id"
        :weather-by-place-id="trip.weatherByPlaceId"
        :is-editable="isEditable"
        @weather-updated="handleWeatherUpdated"
      />
    </div>

    <div class="overview-grid">
      <div class="overview-section">
        <h2 class="section-title">
          <Icon icon="mdi:calendar-month-outline" />
          <span>Дни путешествия</span>
        </h2>
        <ul v-if="overviewCalendarDays.length" class="items-list">
          <li
            v-for="(day, index) in overviewCalendarDays"
            :key="day.id"
            v-ripple
            class="list-item day-item"
            :class="{ 'is-today': isToday(day) }"
            @click="navigateToDay(day.id)"
          >
            <div class="item-main-info">
              <span class="day-number">{{ index + 1 }}</span>
              <div class="item-content">
                <span class="item-title">{{ day.title || `День ${index + 1}` }}</span>
                <span class="item-meta">{{ new Date(day.date!).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' }) }}</span>
              </div>
            </div>
            <Icon icon="mdi:chevron-right" class="chevron-icon" />
          </li>
        </ul>
        <div v-else class="empty-list-placeholder">
          <p>Календарные дни еще не добавлены в это путешествие.</p>
        </div>

        <template v-if="overviewDraftDays.length">
          <h2 class="section-title drafts-overview-title">
            <Icon icon="mdi:file-document-edit-outline" />
            <span>Черновики и варианты</span>
          </h2>
          <ul class="items-list">
            <li
              v-for="(day, index) in overviewDraftDays"
              :key="day.id"
              v-ripple
              class="list-item day-item day-item--draft"
              @click="navigateToDay(day.id)"
            >
              <div class="item-main-info">
                <span class="day-number day-number--draft">
                  <Icon icon="mdi:map-marker-path" />
                </span>
                <div class="item-content">
                  <span class="item-title">{{ day.title || `Черновик ${index + 1}` }}</span>
                  <span class="item-meta">Без даты (Черновик)</span>
                </div>
              </div>
              <Icon icon="mdi:chevron-right" class="chevron-icon" />
            </li>
          </ul>
        </template>
      </div>

      <div class="overview-section">
        <h2 class="section-title">
          <Icon icon="mdi:file-document-multiple-outline" />
          <span>Разделы</span>
        </h2>
        <div v-if="sections.length" class="section-grid">
          <SectionCard
            v-for="section in sections"
            :key="section.id"
            :section="section"
            :remote="hasSummary(section.type) ? sectionSummary[section.type] : undefined"
            :loading="hasSummary(section.type) && !sectionSummary[section.type] && loadingSummary"
            @click="navigateToSection(section.id)"
          />
        </div>
        <div v-else class="empty-list-placeholder">
          <p>Дополнительные разделы еще не созданы.</p>
        </div>
      </div>
    </div>

    <TripMapWidget
      v-if="allPoints.length > 0 || allRoutes.length > 0 || displayCityLabels.length > 0"
      :trip-id="trip.id"
      :points="allPoints"
      :routes="allRoutes"
      :city-refs="trip.cityRefs"
    />

    <KitDivider v-if="isTripUpcoming">
      <Icon icon="mdi:star-four-points-outline" />
    </KitDivider>
    <CountdownWidget
      v-if="isTripUpcoming"
      :target-date="trip.startDate"
      class="countdown"
    />

    <TripStatisticsWidget
      :key="trip.id"
      :trip-id="trip.id"
      :share-slug="trip.shareSlug"
      :can-edit="isEditable"
      :start-date="trip.startDate"
      :end-date="trip.endDate"
    />

    <DaysListDialog v-model:visible="isDaysDialogVisible" :days="days" @navigate="navigateToDay" />
    <CitiesListDialog v-model:visible="isCitiesDialogVisible" :city-refs="trip.cityRefs" />
    <ParticipantsListDialog v-model:visible="isParticipantsDialogVisible" :participants="trip.participants" />
    <ShareTripDialog
      v-model:visible="isShareDialogVisible"
      :trip="trip"
      :initial-slug="shareDialogInitialSlug"
      :can-edit="canEdit"
    />
    <AttractionsListDialog v-model:visible="isAttractionsDialogVisible" :days="days" @navigate="navigateToDay" />
    <ExportTripDialog
      v-model:visible="isExportDialogVisible"
      :trip="trip"
      :days="days"
      :sections="sections"
    />
    <OfflineDownloadDialog
      v-model:visible="isOfflineDownloadDialogVisible"
      :trip-title="trip?.title"
      :has-coordinates="hasCoordinates"
      :trip="offlineDialogTrip"
      :initial-extras="savedOfflineEntry?.selectedExtras"
      :initial-map-options="savedOfflineEntry?.mapOptions"
      :saved-map-coverage="savedOfflineEntry?.mapCoverage"
      :incomplete="offlineIncomplete"
      @resume="trip && offlineStore.resumeOfflineDownload(trip.id)"
      @confirm="handleConfirmOfflineDownload"
    />
  </div>

  <Teleport to="body">
    <Transition name="deleting-overlay-fade">
      <div
        v-if="isDeleting"
        class="trip-deleting-overlay"
        role="status"
        aria-live="polite"
      >
        <div class="trip-deleting-overlay__card">
          <Icon icon="mdi:loading" class="trip-deleting-overlay__spinner" />
          <span>Удаляем путешествие…</span>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.clickable-avatar {
  cursor: pointer;
}
.info-widget-card {
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  padding: 1rem;
}

@keyframes overview-enter {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
}

.map-export-progress {
  display: flex;
  align-items: center;
  align-self: center;
  box-sizing: border-box;
  width: min(100%, 28rem);
  gap: 12px;
  padding: 10px 8px 10px 14px;
  background: var(--bg-secondary-color);
  border-radius: 12px;
  font-size: 0.875rem;

  .export-details {
    flex: 1;
    display: grid;
    gap: 4px;
  }

  .export-stage {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    column-gap: 6px;
    color: var(--fg-secondary-color);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }

  progress {
    width: 100%;
    height: 5px;
    accent-color: var(--accent);
  }
}

.trip-overview {
  padding: 1rem 0;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

@media (prefers-reduced-motion: no-preference) {
  .trip-focus,
  .overview-banner,
  .banner-body > *,
  .trip-description-summary,
  .info-widgets,
  .overview-grid,
  .trip-map-widget,
  .countdown,
  .trip-statistics {
    animation: overview-enter 460ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  .banner-body > .trip-title {
    animation-delay: 70ms;
  }

  .banner-body > .trip-meta-row,
  .trip-description-summary {
    animation-delay: 120ms;
  }

  .banner-body > .banner-bottom-row,
  .info-widgets {
    animation-delay: 160ms;
  }

  .overview-grid,
  .trip-map-widget,
  .countdown,
  .trip-statistics {
    animation-delay: 200ms;
  }
}

.overview-banner {
  position: relative;
  min-height: 400px;
  border-radius: var(--r-l);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-sizing: border-box;
  border: 1px solid rgba(255, 255, 255, 0.08);

  .banner-image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  @media (prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine) {
    &:hover .banner-image :deep(.image) {
      transform: scale(1.04);
    }
  }

  .cover-placeholder {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at 50% 40%, var(--bg-secondary-color) 0%, var(--bg-tertiary-color) 100%);
    color: var(--fg-secondary-color);
    font-size: 72px;
    opacity: 0.6;
  }

  /* Cinematic Scrim Gradient: soft dark vignettes for editorial photography (reduced darkness by 10%) */
  .banner-overlay {
    position: absolute;
    inset: 0;
    background:
      linear-gradient(180deg, rgba(0, 0, 0, 0.55) 0%, rgba(0, 0, 0, 0.12) 30%, transparent 50%),
      linear-gradient(0deg, rgba(0, 0, 0, 0.82) 0%, rgba(0, 0, 0, 0.6) 35%, rgba(0, 0, 0, 0.25) 65%, transparent 100%);
    pointer-events: none;
    z-index: 1;
  }

  /* Top Toolbar Actions */
  .header-actions-wrapper {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1.25rem 1.5rem;
    width: 100%;
    box-sizing: border-box;
  }

  .card-visibility-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    background: rgba(15, 15, 20, 0.55);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(255, 255, 255, 0.15);
    border-radius: var(--r-full);
    color: rgba(255, 255, 255, 0.9);
    font-size: 0.8rem;
    font-weight: 500;
    letter-spacing: 0.02em;
    cursor: default;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
    transition:
      background-color 0.2s ease,
      border-color 0.2s ease;

    .visibility-icon {
      font-size: 1rem;
      opacity: 0.9;
    }

    &:hover {
      background: rgba(25, 25, 35, 0.75);
      border-color: rgba(255, 255, 255, 0.25);
    }
  }

  .card-actions {
    display: flex;

    .action-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 38px;
      height: 38px;
      background: rgba(15, 15, 20, 0.55);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.15);
      color: rgba(255, 255, 255, 0.9);
      border-radius: var(--r-full);
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);

      @include hover {
        & {
          background: rgba(40, 40, 55, 0.85);
          border-color: rgba(255, 255, 255, 0.35);
          color: #ffffff;
        }
      }
    }
  }

  /* Main Editorial Body */
  .banner-body {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 1.5rem 1.75rem 1.5rem;
  }

  /* Status badges line */
  .banner-status-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 10px;
    box-sizing: border-box;
    border-radius: var(--r-full);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
    line-height: 1;

    .status-icon,
    .iconify {
      font-size: 0.95rem;
      flex-shrink: 0;
    }

    &.completed {
      color: #4ade80;
      background: rgba(34, 197, 94, 0.2);
      border: 1px solid rgba(74, 222, 128, 0.35);
    }

    &.planned {
      color: #fbbf24;
      background: rgba(245, 158, 11, 0.2);
      border: 1px solid rgba(251, 191, 36, 0.35);
    }

    &.draft {
      color: #cbd5e1;
      background: rgba(148, 163, 184, 0.2);
      border: 1px solid rgba(203, 213, 225, 0.3);
    }

    &--offline {
      &:enabled {
        cursor: pointer;
      }

      &:focus-visible {
        outline: 2px solid currentColor;
        outline-offset: 2px;
      }

      color: #38bdf8;
      background: rgba(14, 165, 233, 0.2);
      border: 1px solid rgba(56, 189, 248, 0.35);
    }

    &--downloading {
      color: #f472b6;
      background: rgba(236, 72, 153, 0.2);
      border: 1px solid rgba(244, 114, 182, 0.35);
      cursor: pointer;
      user-select: none;
      transition:
        opacity 0.2s,
        transform 0.2s;

      &:hover {
        opacity: 0.9;
        transform: translateY(-1px);
      }

      &:active {
        transform: translateY(0);
      }

      &:focus-visible {
        outline: 2px solid #f472b6;
        outline-offset: 2px;
      }

      .spin-icon {
        animation: spin 1s linear infinite;
      }
    }
  }

  .mobile-tags-toggle-btn {
    display: none;
    align-items: center;
    gap: 4px;
    height: 28px;
    padding: 0 10px;
    box-sizing: border-box;
    border-radius: var(--r-full);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
    background: rgba(255, 255, 255, 0.15);
    border: 1px solid rgba(255, 255, 255, 0.25);
    color: #ffffff;
    cursor: pointer;
    font-family: inherit;
    line-height: 1;
    transition: all 0.2s ease;
    user-select: none;

    .toggle-icon {
      font-size: 0.85rem;
      flex-shrink: 0;
      transition: transform 0.2s ease;
    }

    &.is-active {
      background: rgba(255, 255, 255, 0.28);
      border-color: rgba(255, 255, 255, 0.45);
    }

    &:active {
      transform: scale(0.95);
    }
  }

  /* Editorial Title */
  .trip-title {
    font-size: 2.25rem;
    line-height: 1.15;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: #ffffff;
    margin: 0;
    word-break: break-word;
    text-shadow: 0 2px 14px rgba(0, 0, 0, 0.6);
  }

  /* Meta Row: Dates, Duration, Cities, Budget */
  .trip-meta-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem 1.5rem;
    color: rgba(255, 255, 255, 0.92);

    .meta-item {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.92rem;
      font-weight: 500;
      letter-spacing: 0.01em;

      svg {
        flex-shrink: 0;
        font-size: 1.1rem;
        opacity: 0.85;
      }

      .duration-badge {
        display: inline-flex;
        align-items: center;
        margin-left: 0.25rem;
        padding: 2px 8px;
        background: rgba(255, 255, 255, 0.16);
        border: 1px solid rgba(255, 255, 255, 0.25);
        border-radius: var(--r-full);
        font-size: 0.75rem;
        font-weight: 600;
        color: #ffffff;
        letter-spacing: 0.02em;
      }

      &--budget {
        background: rgba(255, 255, 255, 0.12);
        padding: 3px 10px;
        border-radius: var(--r-s);
        border: 1px solid rgba(255, 255, 255, 0.18);
        font-weight: 600;
        color: #ffffff;
        margin-left: auto;
      }

      &--cities {
        .cities-compact {
          display: none;
        }

        .cities-full {
          display: inline;
        }

        .cities-text {
          max-width: 380px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        &.is-clickable {
          cursor: pointer;
          transition: opacity 0.2s ease;

          &:hover {
            opacity: 0.85;
          }
        }

        .cities-more-badge {
          display: none;
          align-items: center;
          padding: 1px 7px;
          background: rgba(255, 255, 255, 0.16);
          border: 1px solid rgba(255, 255, 255, 0.25);
          border-radius: var(--r-full);
          font-size: 0.72rem;
          font-weight: 600;
          color: #ffffff;
        }
      }
    }
  }

  /* Bottom Row: Statuses, Tags and Participants */
  .banner-bottom-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.25rem;
    margin-top: 4px;
    padding-top: 10px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
  }

  .banner-bottom-left {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    flex: 1;
    min-width: 0;
  }

  .trip-tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;

    .tag {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 28px;
      padding: 0 10px;
      box-sizing: border-box;
      background: rgba(255, 255, 255, 0.12);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      border: 1px solid rgba(255, 255, 255, 0.15);
      color: rgba(255, 255, 255, 0.9);
      border-radius: var(--r-full);
      font-size: 0.72rem;
      font-weight: 600;
      letter-spacing: 0.02em;
      line-height: 1;
      transition: all 0.2s ease;

      @include hover {
        & {
          background: rgba(255, 255, 255, 0.22);
          color: #ffffff;
          border-color: rgba(255, 255, 255, 0.3);
        }
      }
    }
  }

  .trip-participants {
    display: flex;
    align-items: center;
    flex-shrink: 0;

    :deep(.kit-avatar) {
      width: 28px;
      height: 28px;
      margin-left: -8px;
      border: 2px solid rgba(20, 20, 25, 0.85);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
      box-sizing: border-box;
      transition:
        transform 0.2s ease,
        border-color 0.2s ease;

      &:first-child {
        margin-left: 0;
      }

      @include hover {
        & {
          transform: translateY(-3px) scale(1.08);
          border-color: #ffffff;
          z-index: 10;
        }
      }
    }
  }
}

.kit-dropdown-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--r-xs);
  cursor: pointer;
  transition: background-color 0.2s ease;
  outline: none;
  font-size: 0.95rem;
  color: var(--fg-primary-color);

  &:hover,
  &[data-highlighted] {
    background-color: var(--bg-hover-color);
  }

  &.is-destructive {
    color: var(--fg-error-color);
    .item-icon {
      color: var(--fg-error-color);
    }
    &:hover,
    &[data-highlighted] {
      background-color: var(--bg-error-color);
      color: var(--fg-error-color);
      .item-icon {
        color: var(--fg-error-color);
      }
    }
  }

  &[disabled] {
    opacity: 0.6;
    cursor: default;
    &:hover {
      background: transparent;
    }
  }
}

.item-icon {
  color: var(--fg-secondary-color);
  font-size: 1.1rem;
}

.spin-icon {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.mobile-trip-tags {
  display: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;

  .tag {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 28px;
    padding: 0 10px;
    box-sizing: border-box;
    background-color: var(--bg-secondary-color);
    border: 1px solid var(--border-secondary-color);
    color: var(--fg-secondary-color);
    border-radius: var(--r-full);
    font-size: 0.75rem;
    font-weight: 500;
    line-height: 1;
  }
}

.tags-expand-enter-active,
.tags-expand-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.tags-expand-enter-from,
.tags-expand-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.trip-description-summary {
  padding: 1rem;
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-m);
  border: 1px solid var(--border-secondary-color);
  display: flex;
  flex-direction: column;
}

.description-md-view {
  :deep(.kit-markdown-viewer__content) {
    min-width: 0;
  }
}

.description-md-view--short {
  :deep(p) {
    color: var(--fg-secondary-color);
    font-size: 0.95rem;
    line-height: 1.6;
    margin: 0;
  }
}

.description-md-view--full {
  :deep(p) {
    color: var(--fg-primary-color);
    font-size: 0.9rem;
    line-height: 1.7;
    margin: 0;
  }
}

.description-separator {
  height: 1px;
  background-color: var(--border-secondary-color);
  margin: 0.25rem 0;
}

.description-toggle-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 0.25rem;
  padding: 0;
  background: none;
  border: none;
  color: var(--fg-accent-color);
  font-size: 0.85rem;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition: opacity 0.2s ease;
  align-self: flex-start;
  margin-left: auto;

  &:hover {
    opacity: 0.75;
  }

  .toggle-icon {
    font-size: 1rem;
    transition: transform 0.25s ease;
  }
}

.description-expand-container {
  display: grid;
  grid-template-rows: 1fr;
}

.description-full-wrapper {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.description-expand-enter-active {
  transition:
    grid-template-rows 0.3s cubic-bezier(0.4, 0, 0.2, 1),
    opacity 0.3s ease;
}

.description-expand-leave-active {
  transition:
    grid-template-rows 0.25s cubic-bezier(0.4, 0, 0.2, 1),
    opacity 0.25s ease;
}

.description-expand-enter-from,
.description-expand-leave-to {
  grid-template-rows: 0fr;
  opacity: 0;
}

.description-expand-enter-to,
.description-expand-leave-from {
  grid-template-rows: 1fr;
  opacity: 1;
}

.info-widgets {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.overview-grid {
  display: grid;
  gap: 1.5rem;
  align-items: start;
}

.overview-section {
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  padding: 1rem;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 1.25rem;
  font-weight: 600;
  margin: 0.5rem 0.5rem 1.5rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--border-secondary-color);
  color: var(--fg-primary-color);

  .iconify {
    color: var(--fg-accent-color);
  }
}

.items-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.list-item {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 1rem;
  padding: 12px 8px;
  border-radius: var(--r-m);
  cursor: pointer;
  transition: all 0.2s ease-in-out;
  border: 1px solid transparent;

  @include hover {
    & {
      background-color: var(--bg-hover-color);
      border-color: var(--border-primary-color);
      transform: translateX(4px);
    }
  }
}

.item-main-info {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.item-content {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
}

.item-title {
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.day-number {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--r-s);
  background-color: var(--bg-tertiary-color);
  color: var(--fg-secondary-color);
  font-weight: 600;
  flex-shrink: 0;

  &--draft {
    background-color: transparent;
    border: 1px dashed var(--border-secondary-color);
    color: var(--fg-secondary-color);
  }
}

.day-item.is-today .day-number {
  background-color: var(--fg-success-color);
  color: var(--fg-inverted-color);
  box-shadow:
    0 0 0 2px var(--bg-secondary-color),
    0 0 0 3px var(--fg-success-color);
}

.drafts-overview-title {
  margin-top: 1.5rem;
}

.item-meta {
  font-size: 0.85rem;
  color: var(--fg-secondary-color);
  white-space: nowrap;
  margin-left: auto;
  padding-left: 1rem;
  flex-shrink: 0;
}

.overview-section {
  container-type: inline-size;
}

.section-grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(3, minmax(0, 1fr));

  @container (width < 790px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @container (width < 520px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
}

.chevron-icon {
  color: var(--fg-tertiary-color);
}

.empty-list-placeholder {
  text-align: center;
  padding: 2rem;
  color: var(--fg-secondary-color);
  font-size: 0.9rem;
}

@include media-down(md) {
  .trip-overview {
    padding-top: 0;
    gap: 1rem;
  }

  .trip-focus.is-finished + .overview-banner {
    order: -1;
  }
  .overview-banner {
    min-height: 380px;

    .header-actions-wrapper {
      padding: 1rem;
    }

    .card-visibility-pill {
      width: 38px;
      height: 38px;
      padding: 0;
      justify-content: center;

      .visibility-text {
        display: none;
      }
    }

    .banner-body {
      padding: 1.25rem 1rem 1rem;
      gap: 10px;
    }

    .trip-title {
      font-size: 1.75rem;
      line-height: 1.2;
    }

    .trip-meta-row {
      display: grid;
      grid-template-columns: 1fr auto;
      align-items: center;
      gap: 0.5rem 0.75rem;

      .meta-item {
        font-size: 0.85rem;
      }

      .meta-item--dates {
        grid-column: 1 / -1;

        .duration-badge {
          margin-left: auto;
        }
      }

      .meta-item--cities {
        grid-column: 1 / 2;
        min-width: 0;

        .cities-full {
          display: none;
        }

        .cities-compact {
          display: inline;
        }

        .cities-more-badge {
          display: inline-flex;
        }
      }

      .meta-item--budget {
        grid-column: 2 / 3;
        margin-left: 0;
      }
    }

    .banner-bottom-row {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }

    .banner-bottom-left {
      flex: 1;
      min-width: 0;
      gap: 6px 10px;
    }

    .trip-tags {
      display: none;
    }

    .mobile-tags-toggle-btn {
      display: inline-flex;
    }

    .trip-participants {
      flex-shrink: 0;
    }
  }

  .mobile-trip-tags {
    display: flex;
  }

  .info-widgets,
  .overview-grid {
    grid-template-columns: 1fr;
    gap: 1rem;
  }
  .overview-section {
    padding: 0.75rem;
  }
  .section-title {
    font-size: 1.1rem;
    margin: 0.25rem 0.25rem 1rem;
    padding-bottom: 0.75rem;
  }
  .list-item {
    padding: 10px 6px;
    gap: 0.5rem;
  }
  .item-content {
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }
  .item-title {
    width: 100%;
  }
  .item-meta {
    font-size: 0.8rem;
    margin-left: 0;
    padding-left: 0;
  }
}

.trip-deleting-overlay {
  position: fixed;
  inset: 0;
  z-index: 9998;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(10, 10, 15, 0.55);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);

  &__card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 16px 24px;
    border-radius: var(--r-l);
    background-color: var(--bg-secondary-color);
    border: 1px solid var(--border-primary-color);
    box-shadow: var(--s-xl);
    color: var(--fg-primary-color);
    font-size: 1rem;
    font-weight: 500;
  }

  &__spinner {
    font-size: 1.5rem;
    color: var(--fg-accent-color);
    animation: spin 1s linear infinite;
  }
}

.deleting-overlay-fade-enter-active,
.deleting-overlay-fade-leave-active {
  transition: opacity 0.2s ease;
}

.deleting-overlay-fade-enter-from,
.deleting-overlay-fade-leave-to {
  opacity: 0;
}
</style>

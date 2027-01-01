import type { UpdateTripInput } from '~/shared/types/models/trip'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { AppRouteNames } from '~/shared/constants/routes'
import { useConnectivity } from '~/shared/lib/connectivity'
import { useContentView } from '~/shared/services/telemetry/content'
import { TripSectionType } from '~/shared/types/models/trip'

export const SECTION_SLUG_MAP: Record<string, TripSectionType> = {
  bookings: TripSectionType.BOOKINGS,
  finances: TripSectionType.FINANCES,
  checklist: TripSectionType.CHECKLIST,
  documents: TripSectionType.DOCUMENTS,
  gallery: TripSectionType.MEMORIES,
  notes: TripSectionType.NOTES,
}

export const SECTION_TYPE_MAP: Record<string, string> = Object.entries(SECTION_SLUG_MAP).reduce((acc, [slug, type]) => {
  acc[type] = slug

  return acc
}, {} as Record<string, string>)

function sectionScreen(type: TripSectionType) {
  if (type !== TripSectionType.CUSTOM && type !== TripSectionType.MAP)
    return type === TripSectionType.MEMORIES ? 'gallery' : type
}

export function useTripRoute() {
  const route = useRoute()
  const { sections } = useModuleStore(['sections'])
  const sectionQuery = computed(() => {
    const section = route.query.section

    return typeof section === 'string' && section !== 'overview' ? section : undefined
  })
  const dayId = computed(() => !sectionQuery.value && typeof route.query.day === 'string' ? route.query.day : undefined)
  const resolvedSectionId = computed(() => {
    const query = sectionQuery.value

    if (!query || query === 'map')
      return query ?? null

    const type = query === 'memories' ? TripSectionType.MEMORIES : SECTION_SLUG_MAP[query]

    return sections.sections.find(s => type ? s.type === type : s.id === query)?.id ?? query
  })
  const tabId = computed(() => {
    if (dayId.value)
      return 'daily-route'

    if (sectionQuery.value === 'map')
      return 'trip-map'

    return resolvedSectionId.value || 'overview'
  })

  return { sectionQuery, dayId, resolvedSectionId, tabId }
}

export function useTripInfoView() {
  const route = useRoute()
  const router = useRouter()

  const {
    plan,
    ui,
    sections,
    memories,
    routeGallery,
  } = useModuleStore([
    'plan',
    'ui',
    'routeGallery',
    'memories',
    'sections',
  ])

  const routeTripId = computed(() => route.name === AppRouteNames.TripInfo ? route.params.id as string : '')
  const loadedTrip = ref<string>()
  const tripId = computed(() => {
    if (plan.trip && plan.currentTripId !== routeTripId.value)
      return plan.trip.id

    return routeTripId.value
  })
  const { sectionQuery, dayId, resolvedSectionId } = useTripRoute()
  const viewQuery = computed(() => route.query.view)

  const isMapView = computed(() => sectionQuery.value === 'map')

  useContentView('trip-info', () => {
    if (plan.isLoading || plan.isLoadingNewDay || plan.fetchError || loadedTrip.value !== plan.trip?.id)
      return

    return loadedTrip.value
  }, (id) => {
    if (dayId.value) {
      const day = plan.getSelectedDay

      if (day?.id === dayId.value && day.tripId === id)
        return { screen: 'day', dayId: day.id, memories: ui.activeView === 'memories' }

      return
    }

    if (!sectionQuery.value)
      return { screen: 'overview' }

    if (resolvedSectionId.value === 'map')
      return { screen: 'map' }

    const section = sections.sections.find(item => item.id === resolvedSectionId.value && item.tripId === id)

    const screen = section && sectionScreen(section.type)

    if (screen)
      return { screen }
  })

  function fetchData() {
    const requested = routeTripId.value

    if (!plan.isShowingSavedTrip || loadedTrip.value !== plan.trip?.id)
      loadedTrip.value = undefined

    if (!requested)
      return

    void plan.fetchTripDetails(requested, dayId.value, (loadedSections) => {
      if (routeTripId.value !== requested)
        return

      sections.setSections(loadedSections)
      // The public route can contain a share slug. Only the completed lookup has the trip UUID.
      loadedTrip.value = plan.trip?.id

      if (dayId.value && plan.trip && !plan.isShowingSavedTrip && !plan.days.some(day => day.id === dayId.value))
        void router.replace({ query: { ...route.query, day: undefined } })
    })
  }

  const { isOnline } = useConnectivity()
  watch(isOnline, (online) => {
    if (online && (plan.isShowingSavedTrip || !plan.trip))
      fetchData()
  })

  watch(routeTripId, (requested, previous) => {
    if (previous && requested !== previous)
      memories.reset()

    fetchData()
  }, { immediate: true })

  watch(() => plan.currentDayId, (newDayId, oldDayId) => {
    if (newDayId && newDayId !== oldDayId) {
      ui.clearCollapsedState()
      ui.lastDayByTrip[routeTripId.value] = newDayId
      nextTick(() => {
        window.scrollTo({ top: 0, behavior: 'instant' })
      })
    }

    if (newDayId && newDayId !== route.query.day) {
      router.replace({
        query: {
          ...route.query,
          day: newDayId,
          section: undefined,
        },
      })
    }
    else if (!newDayId && route.query.day) {
      const newQuery = { ...route.query }
      delete newQuery.day
      router.replace({ query: newQuery })
    }
  })

  watch(dayId, (newDayId) => {
    if (newDayId && loadedTrip.value && !plan.isRefreshingTrip && !plan.days.some(day => day.id === newDayId)) {
      void router.replace({ query: { ...route.query, day: undefined } })

      return
    }

    if (newDayId && newDayId !== plan.currentDayId) {
      plan.setCurrentDay(newDayId)
    }
    else if (!newDayId && plan.currentDayId) {
      plan.setCurrentDay('')
    }
  }, { immediate: true })

  watch(() => ui.activeView, (view) => {
    if (dayId.value && route.query.view && route.query.view !== view)
      void router.replace({ query: { ...route.query, view } })
  })

  watch(viewQuery, (view) => {
    if (view === 'plan' || view === 'memories')
      ui.setActiveView(view)
  }, { immediate: true })

  watch([() => ui.activeView, tripId], ([view, tId]) => {
    if (view === 'memories' && tId) {
      memories.fetchMemories(tId)
    }
  }, { immediate: true })

  onUnmounted(() => {
    plan.reset()
    memories.reset()
    sections.reset()
    routeGallery.reset()
    ui.reset()
  })

  return {
    tripId,
    retry: fetchData,
    dayId,
    sectionQuery,
    resolvedSectionId,
    isMapView,
    handleSaveTrip: (updatedData: UpdateTripInput) => plan.updateTrip(updatedData),
  }
}

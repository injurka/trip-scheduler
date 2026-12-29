import type { RemovableRef } from '@vueuse/core'
import type { ActiveView, InteractionMode } from '~/components/03.domain/trip-info/models/types'
import { useStorage } from '@vueuse/core'
import { isAppOnline, useConnectivity } from '~/shared/lib/connectivity'
import { createGalleryState } from './gallery-state'

export interface ITripInfoUiState {
  gallery: ReturnType<typeof createGalleryState>
  quickAction: 'note' | 'activity' | null
  quickExpense: { title: string, date?: string, sourceActivityId?: string } | null
  lastDayByTrip: Record<string, string>
  isDaysPanelOpen: boolean
  isDaysPanelPinned: boolean
  isAddSectionDialogOpen: boolean
  isPossibleActivitiesDrawerOpen: boolean
  isParallelPlanView: boolean
  /** Открыт ли плеер «Маршрут дня» в воспоминаниях (живёт в сторе — иначе ремонт дня закрывает его) */
  isMemoriesTrackPlayerOpen: boolean
  activeView: RemovableRef<ActiveView>
  interactionMode: RemovableRef<InteractionMode>
  collapsedActivities: Set<string>
  collapsedMemoryGroups: Set<string>
}

export const useTripInfoUiStore = defineStore('tripInfoUi', {
  state: (): ITripInfoUiState => ({
    gallery: createGalleryState(),
    quickAction: null,
    quickExpense: null,
    lastDayByTrip: {},
    isDaysPanelOpen: false,
    isDaysPanelPinned: false,
    isAddSectionDialogOpen: false,
    isPossibleActivitiesDrawerOpen: false,
    isParallelPlanView: false,
    isMemoriesTrackPlayerOpen: false,
    activeView: useStorage<ActiveView>('trip-active-view', 'plan'),
    interactionMode: useStorage<InteractionMode>('tripinfo-interaction-mode', 'view'),
    collapsedActivities: new Set<string>(),
    collapsedMemoryGroups: new Set<string>(),
  }),

  getters: {
    isViewMode: (state): boolean => {
      const { isOnline } = useConnectivity()

      if (!isOnline.value || !isAppOnline())
        return true

      return state.interactionMode === 'view'
    },
    areAllActivitiesCollapsed: state => (allIds: string[]) => {
      if (allIds.length === 0)
        return false

      return allIds.every(id => state.collapsedActivities.has(id))
    },
    areAllMemoryGroupsCollapsed: state => (allGroupKeys: string[]) => {
      if (allGroupKeys.length > 0)
        return allGroupKeys.every(key => state.collapsedMemoryGroups.has(key))

      return false
    },
  },

  actions: {
    toggleParallelPlanView() {
      this.isParallelPlanView = !this.isParallelPlanView
    },
    toggleMemoriesTrackPlayer() {
      this.isMemoriesTrackPlayerOpen = !this.isMemoriesTrackPlayerOpen
    },
    closeMemoriesTrackPlayer() {
      this.isMemoriesTrackPlayerOpen = false
    },
    openPossibleActivitiesDrawer() {
      this.isPossibleActivitiesDrawerOpen = true
    },
    closePossibleActivitiesDrawer() {
      this.isPossibleActivitiesDrawerOpen = false
    },
    openAddSectionDialog() {
      this.isAddSectionDialogOpen = true
    },
    closeAddSectionDialog() {
      this.isAddSectionDialogOpen = false
    },
    openDaysPanel() {
      this.isDaysPanelOpen = true
    },
    closeDaysPanel() {
      this.isDaysPanelOpen = false
    },
    toggleDaysPanelPinned() {
      this.isDaysPanelPinned = !this.isDaysPanelPinned
    },
    setInteractionMode(mode: 'view' | 'edit') {
      this.interactionMode = mode
    },

    setActiveView(view: ActiveView) {
      this.activeView = view

      if (view !== 'plan') {
        this.isParallelPlanView = false
      }
    },

    toggleActivityCollapsed(id: string) {
      if (this.collapsedActivities.has(id))
        this.collapsedActivities.delete(id)
      else
        this.collapsedActivities.add(id)
    },

    toggleAllActivities(allIds: string[]) {
      const allCollapsed = allIds.length > 0 && allIds.every(id => this.collapsedActivities.has(id))

      if (allCollapsed)
        allIds.forEach(id => this.collapsedActivities.delete(id))
      else
        allIds.forEach(id => this.collapsedActivities.add(id))
    },

    toggleMemoryGroupCollapsed(key: string) {
      if (this.collapsedMemoryGroups.has(key))
        this.collapsedMemoryGroups.delete(key)
      else
        this.collapsedMemoryGroups.add(key)
    },

    toggleAllMemoryGroups(allGroupKeys: string[]) {
      const allCollapsed = allGroupKeys.length > 0 && allGroupKeys.every(key => this.collapsedMemoryGroups.has(key))

      if (allCollapsed)
        allGroupKeys.forEach(key => this.collapsedMemoryGroups.delete(key))
      else
        allGroupKeys.forEach(key => this.collapsedMemoryGroups.add(key))
    },

    clearCollapsedState() {
      this.collapsedActivities.clear()
      this.collapsedMemoryGroups.clear()
    },

    reset() {
      Object.assign(this.gallery, createGalleryState())
      this.quickAction = null
      this.quickExpense = null
      this.isDaysPanelOpen = false
      this.isDaysPanelPinned = false
      this.isParallelPlanView = false
      this.isMemoriesTrackPlayerOpen = false
      this.activeView = 'plan'
      this.interactionMode = 'view'
      this.clearCollapsedState()
    },
  },
})

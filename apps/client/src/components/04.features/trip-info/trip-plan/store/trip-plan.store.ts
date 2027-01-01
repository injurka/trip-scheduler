import type { MarkdownLibrary } from '@injurka/trip-contract/markdown'
import type { IActivity, IDay } from '../models/types'
import type { OfflineTripEntry } from '~/shared/store/offline.store'
import type { Trip, TripSection, TripWithDays, UpdateTripInput } from '~/shared/types/models/trip'
/* eslint-disable no-console */
import { getErrorStatus } from '@injurka/type-utils'
import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import { sanitizeActivity } from '~/components/03.domain/trip-info/lib/helpers'
import { applySchedule, reorder, scheduleChanges } from '~/components/03.domain/trip-info/lib/schedule'
import { useRequest, useRequestError, useRequestStatus, useRequestStatusByPrefix, useRequestStore } from '~/plugins/request'
import { createApiErrorHandler } from '~/plugins/request/lib/error-handler'
import { isAppOnline } from '~/shared/lib/connectivity'
import { getOfflineAccountId } from '~/shared/lib/offline-cache'
import { withTripSessionRetry } from '~/shared/services/trpc/trip-session'
import { useOfflineStore } from '~/shared/store/offline.store'
import { useActivityDiff } from '../composables/use-activity-diff'
import { useDayNotesStore } from './day-notes.store'

export enum ETripPlanKeys {
  FETCH_TRIP_DETAILS = 'trip-plan:fetch-details',
  ADD_DAY = 'trip-plan:add-day',
  UPDATE_DAY = 'trip-plan:update-day',
  DELETE_DAY = 'trip-plan:delete-day',
  ADD_ACTIVITY = 'trip-plan:add-activity',
  RESCHEDULE = 'trip-plan:reschedule',
  UPDATE_ACTIVITY = 'trip-plan:update-activity',
  REMOVE_ACTIVITY = 'trip-plan:remove-activity',
  UPDATE_TRIP = 'trip-plan:update-trip',
  DELETE_TRIP = 'trip-plan:delete-trip',
  ADD_PARTICIPANT = 'trip-plan:add-participant',
  GENERATE_WEATHER = 'trip-plan:generate-weather',
}

export interface IDeletedActivityRecord {
  dayId: string
  activity: IActivity
  index: number
  deletedAt: number
}

export interface ITripPlanState {
  trip: Trip | null
  isShowingSavedTrip: boolean
  days: IDay[]
  currentTripId: string | null
  currentDayId: string | null
  /** Draft-версии конкретных активностей (activityId -> proposed Activity) */
  savingDrafts: Set<string>
  activityDrafts: Map<string, IActivity>
  deletedDraftsCache: Map<string, Map<string, IActivity>>
  lastDeletedActivities: IDeletedActivityRecord[]
  previewDayId: string | null
}

function copyAcceptedActivityFields(target: IActivity, source: IActivity, fields: string[]) {
  if (fields.includes('title'))
    target.title = source.title

  if (fields.includes('time')) {
    target.startTime = source.startTime
    target.endTime = source.endTime
  }

  if (fields.includes('tag'))
    target.tag = source.tag

  if (fields.includes('sections'))
    target.sections = source.sections ? JSON.parse(JSON.stringify(source.sections)) : []
}

export function sortDaysList(days: IDay[]): IDay[] {
  return [...days].sort((a, b) => {
    if (a.date && b.date) {
      return new Date(a.date).getTime() - new Date(b.date).getTime()
    }

    if (a.date && !b.date)
      return -1

    if (!a.date && b.date)
      return 1

    return 0
  })
}

/**
 * Стор для управления ДАННЫМИ о маршруте путешествия,
 * включая его дни и активности.
 */
export const useTripPlanStore = defineStore('tripPlan', {
  state: (): ITripPlanState => ({
    trip: null,
    isShowingSavedTrip: false,
    days: [],
    currentTripId: null,
    currentDayId: null,
    savingDrafts: new Set(),
    activityDrafts: new Map(),
    deletedDraftsCache: new Map(),
    lastDeletedActivities: [],
    previewDayId: null,
  }),

  getters: {
    isLoading: state => !state.trip && useRequestStatus(ETripPlanKeys.FETCH_TRIP_DETAILS).value,
    isRefreshingTrip: state => state.isShowingSavedTrip && useRequestStatus(ETripPlanKeys.FETCH_TRIP_DETAILS).value,
    fetchError: (state) => {
      // If trip data was loaded (e.g., from offline store), don't block UI with error placeholder
      if (state.trip)
        return null

      if (!isAppOnline()) {
        const offlineStore = useOfflineStore()

        if (!offlineStore.isTripCached(state.currentTripId || '')) {
          return {
            isOffline: true,
            customMessage: 'Это путешествие не сохранено для работы без интернета',
          }
        }
      }

      return useRequestError(ETripPlanKeys.FETCH_TRIP_DETAILS).value
    },
    isLoadingUpdateDay: () => useRequestStatusByPrefix(ETripPlanKeys.UPDATE_DAY).value,
    isLoadingNewDay: () => useRequestStatus(ETripPlanKeys.ADD_DAY).value,
    isRescheduling: () => useRequestStatusByPrefix(ETripPlanKeys.RESCHEDULE).value,
    isLoadingUpdateActivity: () => useRequestStatusByPrefix(ETripPlanKeys.UPDATE_ACTIVITY).value,
    isAddingParticipant: () => useRequestStatus(ETripPlanKeys.ADD_PARTICIPANT).value,
    isGeneratingWeather: () => useRequestStatus(ETripPlanKeys.GENERATE_WEATHER).value,

    getAllDays(state): IDay[] {
      return state.days
    },

    offlineDays(state): IDay[] {
      const { notes } = useDayNotesStore()

      return state.days.map(day => notes.has(day.id) ? { ...day, note: notes.get(day.id) } : day)
    },

    calendarDays(state): IDay[] {
      return state.days
        .filter(day => !!day.date)
        .sort((a, b) => new Date(a.date!).getTime() - new Date(b.date!).getTime())
    },

    draftDays(state): IDay[] {
      return state.days.filter(day => !day.date)
    },

    getSelectedDay(state): IDay | null {
      if (!state.currentDayId)
        return null

      return state.days.find(day => day.id === state.currentDayId) ?? null
    },

    isPreviewMode(state): boolean {
      return !!state.currentDayId && state.previewDayId === state.currentDayId && this.hasDraftForDay
    },

    getActivitiesForSelectedDay(state): IActivity[] {
      const day = this.getSelectedDay

      if (!day)
        return []

      const activities = day.activities.map(a => this.isPreviewMode ? state.activityDrafts.get(a.id) ?? a : a)

      if (this.isPreviewMode) {
        for (const draft of state.activityDrafts.values()) {
          if (draft.dayId === day.id && draft.id.startsWith('new-ai-') && !state.savingDrafts.has(draft.id))
            activities.push(draft)
        }
      }

      return activities.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))
    },

    hasDraftForDay(state): boolean {
      return [...state.activityDrafts.values()].some(draft => draft.dayId === state.currentDayId)
    },

    /** Получить черновик для конкретной активности */
    getDraftForActivity: state => (activityId: string): IActivity | null => {
      return state.activityDrafts.get(activityId) ?? null
    },

    currentDayIndex(state): number {
      if (!state.currentDayId || !state.days)
        return -1

      return state.days.findIndex(day => day.id === state.currentDayId)
    },

    currentCalendarDayIndex(state): number {
      const selectedDay = state.days.find(d => d.id === state.currentDayId)

      if (!selectedDay || !selectedDay.date)
        return -1

      const calDays = state.days
        .filter(d => !!d.date)
        .sort((a, b) => new Date(a.date!).getTime() - new Date(b.date!).getTime())

      return calDays.findIndex(day => day.id === state.currentDayId)
    },

    isCurrentDayDraft(state): boolean {
      const selectedDay = state.days.find(d => d.id === state.currentDayId)

      return !!selectedDay && !selectedDay.date
    },

    getPreviousDayId(): string | null {
      if (this.currentDayIndex > 0)
        return this.days[this.currentDayIndex - 1].id

      return null
    },

    getNextDayId(): string | null {
      if (this.currentDayIndex !== -1 && this.currentDayIndex < this.days.length - 1)
        return this.days[this.currentDayIndex + 1].id

      return null
    },

    getNoteForCurrentDay(state): string | null {
      if (!state.currentDayId)
        return null

      return useDayNotesStore().notes.get(state.currentDayId) ?? null
    },

    canUndoActivityChange(state): boolean {
      return state.lastDeletedActivities.length > 0
    },

    lastDeletedActivity(state): IDeletedActivityRecord | null {
      return state.lastDeletedActivities.at(-1) ?? null
    },
  },

  actions: {
    setCurrentDay(dayId: string): void {
      this.currentDayId = dayId
    },

    /** Сохранить черновик для конкретной активности */
    setActivityDraft(activityId: string, draft: IActivity) {
      this.activityDrafts.set(activityId, sanitizeActivity(draft))
    },

    /** Принять черновик активности — применить к реальным данным */
    async acceptActivityDraft(dayId: string, activityId: string) {
      const draft = this.activityDrafts.get(activityId)

      if (!draft || draft.dayId !== dayId || this.savingDrafts.has(activityId))
        return

      this.savingDrafts.add(activityId)

      try {
        const { id, ...newActivity } = draft
        const saved = id.startsWith('new-ai-')
          ? await this.addActivity(dayId, newActivity)
          : await this.updateActivity(dayId, draft)

        if (saved && this.activityDrafts.get(id) === draft)
          this.activityDrafts.delete(id)
      }
      finally {
        this.savingDrafts.delete(activityId)
      }
    },

    discardActivityDraft(activityId: string) {
      if (!this.savingDrafts.has(activityId))
        this.activityDrafts.delete(activityId)
    },

    /** Принять все черновики дня */
    acceptAllDraftsForDay(dayId: string) {
      for (const draft of this.activityDrafts.values()) {
        if (draft.dayId === dayId)
          void this.acceptActivityDraft(dayId, draft.id)
      }
    },

    discardAllDraftsForDay(dayId: string) {
      const cache = new Map<string, IActivity>()

      for (const [id, draft] of this.activityDrafts) {
        if (draft.dayId === dayId && !this.savingDrafts.has(id)) {
          cache.set(id, draft)
          this.activityDrafts.delete(id)
        }
      }

      this.deletedDraftsCache.set(dayId, cache)
    },

    undoDiscardAllDraftsForDay(dayId: string) {
      const cache = this.deletedDraftsCache.get(dayId)

      if (!cache)
        return

      for (const [key, draft] of cache) {
        if (!this.activityDrafts.has(key))
          this.activityDrafts.set(key, draft)
      }

      this.deletedDraftsCache.delete(dayId)
    },

    selectNextDay() {
      if (this.getNextDayId)
        this.setCurrentDay(this.getNextDayId)
    },

    selectPreviousDay() {
      if (this.getPreviousDayId)
        this.setCurrentDay(this.getPreviousDayId)
    },

    applyTripData(result: TripWithDays, dayId?: string | null) {
      const { days, sections, ...trip } = result
      this.trip = trip as Trip
      this.currentTripId = trip.id
      this.days = sortDaysList(days ?? [])
      this.currentDayId = dayId && this.days.some(day => day.id === dayId) ? dayId : null

      const notes = useDayNotesStore()

      for (const day of this.days) {
        if (day.note !== undefined && !notes.status.has(day.id))
          notes.notes.set(day.id, day.note ?? '')
      }
    },

    openTripSnapshot(
      id: string,
      entry: OfflineTripEntry | undefined,
      dayId?: string,
      onSectionsLoad?: (sections: TripSection[]) => void,
    ) {
      if (this.trip?.id === id)
        return

      this.reset()
      this.currentTripId = id

      if (!entry) {
        onSectionsLoad?.([])

        return
      }

      // Never bind mutable plan/section state directly to the offline snapshot.
      const saved: TripWithDays = JSON.parse(JSON.stringify(entry.data))
      this.isShowingSavedTrip = true
      this.applyTripData(saved, dayId)

      // A link can point to a day added since this copy was saved.
      if (dayId && isAppOnline())
        this.currentDayId = dayId

      onSectionsLoad?.(saved.sections ?? [])
    },

    async fetchTripDetails(tripId: string, initialDayIdFromQuery: string | undefined, onSectionsLoad?: (sections: TripSection[]) => void) {
      const key = ETripPlanKeys.FETCH_TRIP_DETAILS
      const offline = useOfflineStore()
      const account = getOfflineAccountId()
      useRequestStore().reset(key)

      if (!offline.isInitialized || offline.accountId !== account) {
        this.currentTripId = tripId
        await offline.initStorage()

        if (this.currentTripId !== tripId || getOfflineAccountId() !== account)
          return
      }

      const entry = offline.getSavedTripByRoute(tripId)
      const id = entry?.id ?? tripId
      this.openTripSnapshot(
        id,
        entry,
        initialDayIdFromQuery,
        onSectionsLoad,
      )

      if (!isAppOnline())
        return

      const isCurrent = () => this.currentTripId === id && getOfflineAccountId() === account

      await useRequest({
        key,
        abortOnUnmount: true,
        fn: (db, signal) => {
          const request = entry ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : signal

          return withTripSessionRetry(() => db.trips.getByIdWithDays(tripId, request), request)
        },
        onSuccess: (result) => {
          if (!isCurrent() || (entry && !isAppOnline()))
            return

          if (!result) {
            if (!this.trip)
              useToast().error('Путешествие не найдено.')

            return
          }

          // Navigation remains usable during a slow refresh. Keep the user's
          // current selection, including a return to the overview.
          const day = this.trip ? this.currentDayId : initialDayIdFromQuery
          this.isShowingSavedTrip = false
          this.applyTripData(result, day)
          onSectionsLoad?.(result.sections ?? [])

          if (entry)
            void offline.refreshSavedPlan(entry, result)
        },
        onError: ({ error }) => {
          if (!isCurrent() || (entry && !isAppOnline()))
            return

          const status = getErrorStatus(error)

          if (this.trip && status !== 403 && status !== 404)
            return

          this.isShowingSavedTrip = false
          this.trip = null
          this.days = []
          this.currentDayId = null
          onSectionsLoad?.([])

          if (isAppOnline())
            useToast().error(`Ошибка при загрузке данных: ${error.customMessage}`)
        },
      })
    },

    async loadMarkdownSources() {
      const trips = await useRequest({
        key: 'markdown-style-sources',
        fn: db => db.trips.getAll({ tab: 'my' }),
      })

      return trips?.flatMap(({ id, title, markdownLibrary }) =>
        id !== this.trip?.id && markdownLibrary ? [{ id, title, markdownLibrary }] : [])
    },

    async saveMarkdownLibrary(library: MarkdownLibrary) {
      const id = this.trip?.id

      if (!id)
        return false

      const result = await useRequest({
        key: `markdown-library:${id}`,
        fn: db => db.trips.update(id, { markdownLibrary: library }),
      })

      if (!result?.markdownLibrary || this.trip?.id !== id)
        return false

      this.trip.markdownLibrary = result.markdownLibrary
      await useOfflineStore().syncSavedTripPlan(id, { markdownLibrary: result.markdownLibrary })

      return true
    },

    async updateTrip(details: UpdateTripInput) {
      if (!this.trip)
        return

      const originalTrip = { ...this.trip }
      Object.assign(this.trip, details)

      await useRequest({
        key: `${ETripPlanKeys.UPDATE_TRIP}:${this.trip.id}`,
        fn: db => db.trips.update(this.trip!.id, details),
        onSuccess: (updatedTripFromServer) => {
          if (this.trip)
            this.trip = { ...this.trip, ...updatedTripFromServer }

          useToast().success('Информация о путешествии обновлена.')
        },
        onError: createApiErrorHandler({
          handlers: {
            custom: () => {
              this.trip = originalTrip
            },
          },
        }),
      })
    },

    async addParticipant(userId: string) {
      if (!this.trip)
        return

      await useRequest({
        key: ETripPlanKeys.ADD_PARTICIPANT,
        fn: db => db.trips.addParticipant(this.trip!.id, userId),
        onSuccess: () => {
          useToast().success(`Участник успешно добавлен в путешествие`)
          this.fetchTripDetails(this.trip!.id, this.currentDayId!, () => { })
        },
      })
    },

    async generateWeather(params: { placeId?: string, placeIds?: string[], forceRefresh?: boolean } = {}) {
      if (!this.trip)
        return null

      return await useRequest({
        key: ETripPlanKeys.GENERATE_WEATHER,
        fn: db => db.trips.generateWeather({
          tripId: this.trip!.id,
          ...params,
        }),
        onSuccess: (result) => {
          if (this.trip) {
            this.trip.weatherByPlaceId = result.weatherByPlaceId
          }

          if (result.fromCache) {
            useToast().success('Климатический контекст получен из базы данных!')
          }
          else {
            useToast().success('Климатический контекст успешно сгенерирован через AI!')
          }
        },
        onError: () => {
          useToast().error('Не удалось сгенерировать контекст погоды.')
        },
      })
    },

    updateDayDetails(dayId: string, details: Partial<Pick<IDay, 'title' | 'description' | 'date' | 'meta' | 'note'>>) {
      const dayIndex = this.days.findIndex(d => d.id === dayId)

      if (dayIndex === -1) {
        console.error('Не удалось найти день для обновления:', dayId)
        useToast().error(`Не удалось найти день для обновления`)

        return
      }

      const originalDay = { ...this.days[dayIndex] }

      Object.assign(this.days[dayIndex], details)

      if (details.date !== undefined)
        this.days = sortDaysList(this.days)

      useRequest({
        key: `${ETripPlanKeys.UPDATE_DAY}:${dayId}`,
        fn: db => db.days.updateDayDetails(dayId, details),
        onSuccess: (updatedDayFromServer) => {
          if (details.meta)
            void useOfflineStore().syncSavedTripPlan(originalDay.tripId, { dayId, meta: updatedDayFromServer.meta ?? details.meta })

          const finalDayIndex = this.days.findIndex(d => d.id === dayId)

          if (finalDayIndex !== -1)
            this.days[finalDayIndex] = { ...this.days[finalDayIndex], ...updatedDayFromServer }
        },
        onError: ({ error }) => {
          const dayToRevertIndex = this.days.findIndex(d => d.id === dayId)

          if (dayToRevertIndex !== -1)
            this.days[dayToRevertIndex] = originalDay

          if (details.date !== undefined)
            this.days = sortDaysList(this.days)

          console.error(`Ошибка при обновлении дня ${dayId}: `, error)
          useToast().error(`Ошибка при обновлении дня: ${error.customMessage}`)
        },
      })
    },

    addActivity(dayId: string, activityData: Omit<IActivity, 'id'>) {
      const day = this.days.find(d => d.id === dayId)

      if (!day) {
        console.error('Не удалось найти день для добавления активности:', dayId)
        useToast().error(`Не удалось найти день для добавления активности`)

        return
      }

      const sanitizedData = sanitizeActivity(activityData)
      const tempId = `temp-activity-${uuidv4()}`
      const optimisticActivity: IActivity = {
        ...sanitizedData,
        id: tempId,
      }

      day.activities.push(optimisticActivity)

      return useRequest({
        key: `${ETripPlanKeys.ADD_ACTIVITY}:${tempId}`,
        fn: db => db.activities.create(sanitizedData),
        onSuccess: (createdActivityFromServer) => {
          const tempActivity = day.activities.find(a => a.id === tempId)

          if (tempActivity) {
            Object.assign(tempActivity, createdActivityFromServer)
          }

          console.log(`Активность ${createdActivityFromServer.id} успешно создана.`)
        },
        onError: ({ error }) => {
          const activityIndex = day.activities.findIndex(a => a.id === tempId)

          if (activityIndex !== -1) {
            day.activities.splice(activityIndex, 1)
          }

          console.error(`Ошибка при создании активности: `, error)
          useToast().error(`Ошибка при создании активности: ${error.customMessage}`)
        },
      })
    },

    removeActivity(dayId: string, activityId: string) {
      const day = this.days.find(d => d.id === dayId)

      if (!day) {
        console.error('Не удалось найти день для удаления активности:', dayId)
        useToast().error(`Не удалось найти день для удаления активности.`)

        return
      }

      const activityIndex = day.activities.findIndex(a => a.id === activityId)

      if (activityIndex === -1) {
        console.error('Не удалось найти активность для удаления:', activityId)
        useToast().error(`Не удалось найти активность для удаления.`)

        return
      }

      const removedActivity = day.activities.splice(activityIndex, 1)[0]
      this.lastDeletedActivities.push({
        dayId,
        activity: JSON.parse(JSON.stringify(removedActivity)),
        index: activityIndex,
        deletedAt: Date.now(),
      })

      if (this.lastDeletedActivities.length > 10)
        this.lastDeletedActivities.shift()

      useRequest({
        key: `${ETripPlanKeys.REMOVE_ACTIVITY}:${activityId}`,
        fn: db => db.activities.remove(activityId),
        onSuccess: () => {
          console.log(`Активность ${activityId} успешно удалена с сервера.`)
        },
        onError: ({ error }) => {
          if (day)
            day.activities.splice(activityIndex, 0, removedActivity)

          this.lastDeletedActivities = this.lastDeletedActivities.filter(item => item.activity.id !== activityId)

          console.error(`Ошибка при удалении активности ${activityId}: `, error)
          useToast().error(`Ошибка при удалении активности: ${error.customMessage}`)
        },

      })
    },

    undoLastActivityChange() {
      const record = this.lastDeletedActivities.pop()

      if (!record)
        return

      const { dayId, activity } = record
      const { id: _removedId, ...activityData } = activity
      this.addActivity(dayId, activityData)
      useToast().success(`Активность «${activity.title || 'Без названия'}» восстановлена.`)
    },

    dismissLastDeletedActivity() {
      this.lastDeletedActivities.pop()
    },

    updateActivity(dayId: string, updatedActivity: IActivity) {
      const day = this.days.find(d => d.id === dayId)

      if (!day)
        return

      const activityIndex = day.activities.findIndex(a => a.id === updatedActivity.id)

      if (activityIndex === -1)
        return

      const sanitizedActivity = sanitizeActivity(updatedActivity)
      const originalActivity = JSON.parse(JSON.stringify(day.activities[activityIndex]))
      day.activities[activityIndex] = sanitizedActivity

      return useRequest({
        key: `${ETripPlanKeys.UPDATE_ACTIVITY}:${sanitizedActivity.id}`,
        fn: db => db.activities.update(sanitizedActivity),
        onSuccess: (activityFromServer) => {
          const finalIndex = day.activities.findIndex(a => a.id === activityFromServer.id)

          if (finalIndex !== -1)
            day.activities[finalIndex] = activityFromServer
        },
        onError: ({ error }) => {
          const revertIndex = day.activities.findIndex(a => a.id === sanitizedActivity.id)

          if (revertIndex !== -1)
            day.activities[revertIndex] = originalActivity

          console.error(`Ошибка при обновлении активности ${sanitizedActivity.id}: `, error)
          useToast().error(`Ошибка при обновлении активности: ${error.customMessage}`)
        },
      })
    },

    addNewDay() {
      if (!this.currentTripId) {
        console.error('Невозможно добавить день: ID путешествия не установлен.')
        useToast().error(`Невозможно добавить день: ID путешествия не установлен.`)

        return
      }

      const calDays = this.days
        .filter(d => !!d.date)
        .sort((a, b) => new Date(`${a.date!.slice(0, 10)}T00:00:00Z`).getTime() - new Date(`${b.date!.slice(0, 10)}T00:00:00Z`).getTime())
      const lastDay = calDays[calDays.length - 1]
      const now = new Date()
      const fallbackDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const baseDateStr = lastDay?.date
        ? lastDay.date.slice(0, 10)
        : (this.trip?.startDate ? this.trip.startDate.slice(0, 10) : fallbackDateStr)
      const newDate = new Date(`${baseDateStr}T00:00:00Z`)

      if (lastDay)
        newDate.setUTCDate(newDate.getUTCDate() + 1)

      const newDayData: Omit<IDay, 'id'> = {
        tripId: this.currentTripId,
        title: `День ${calDays.length + 1}`,
        description: '',
        date: newDate.toISOString().split('T')[0],
        activities: [],
      }

      const tempId = `temp-day-${Date.now()}`
      const dayWithTempId = { ...newDayData, id: tempId }

      this.days.push(dayWithTempId as IDay)
      this.days = sortDaysList(this.days)
      this.currentDayId = tempId

      useRequest({
        key: ETripPlanKeys.ADD_DAY,
        fn: db => db.days.createNewDay(newDayData),
        onSuccess: (createdDay) => {
          const tempDayIndex = this.days.findIndex(d => d.id === tempId)

          if (tempDayIndex !== -1) {
            this.days[tempDayIndex] = { ...this.days[tempDayIndex], ...createdDay } as IDay

            if (this.currentDayId === tempId)
              this.currentDayId = createdDay.id
          }
        },
        onError: ({ error }) => {
          const tempDayIndex = this.days.findIndex(d => d.id === tempId)

          if (tempDayIndex !== -1)
            this.days.splice(tempDayIndex, 1)

          if (this.currentDayId === tempId)
            this.currentDayId = this.days.length > 0 ? this.days[this.days.length - 1].id : null

          console.error('Ошибка при добавлении нового дня:', error)
          useToast().error(`Ошибка при добавлении нового дня: ${error.customMessage}`)
        },
      })
    },

    addNewDraftDay() {
      if (!this.currentTripId) {
        console.error('Невозможно добавить черновик: ID путешествия не установлен.')
        useToast().error(`Невозможно добавить черновик: ID путешествия не установлен.`)

        return
      }

      const draftCount = this.days.filter(d => !d.date).length
      const newDayData: Omit<IDay, 'id'> = {
        tripId: this.currentTripId,
        title: `Черновик ${draftCount + 1}`,
        description: '',
        date: null,
        activities: [],
      }

      const tempId = `temp-day-${Date.now()}`
      const dayWithTempId = { ...newDayData, id: tempId }

      this.days.push(dayWithTempId as IDay)
      this.days = sortDaysList(this.days)
      this.currentDayId = tempId

      useRequest({
        key: ETripPlanKeys.ADD_DAY,
        fn: db => db.days.createNewDay(newDayData),
        onSuccess: (createdDay) => {
          const tempDayIndex = this.days.findIndex(d => d.id === tempId)

          if (tempDayIndex !== -1) {
            this.days[tempDayIndex] = { ...this.days[tempDayIndex], ...createdDay } as IDay

            if (this.currentDayId === tempId)
              this.currentDayId = createdDay.id
          }

          useToast().success('Черновик дня создан')
        },
        onError: ({ error }) => {
          const tempDayIndex = this.days.findIndex(d => d.id === tempId)

          if (tempDayIndex !== -1)
            this.days.splice(tempDayIndex, 1)

          if (this.currentDayId === tempId)
            this.currentDayId = this.days.length > 0 ? this.days[0].id : null

          console.error('Ошибка при добавлении черновика дня:', error)
          useToast().error(`Ошибка при добавлении черновика: ${error.customMessage}`)
        },
      })
    },

    deleteDay() {
      if (!this.currentDayId) {
        console.error('Невозможно удалить день: день не выбран.')
        useToast().error(`Невозможно удалить день: день не выбран.`)

        return
      }

      const dayIdToDelete = this.currentDayId
      const dayIndex = this.days.findIndex(d => d.id === dayIdToDelete)

      if (dayIndex === -1) {
        console.error('Не удалось найти день для удаления:', dayIdToDelete)
        useToast().error(`Не удалось найти день для удаления.`)

        return
      }

      const deletedDay = this.days[dayIndex]
      const originalCurrentDayId = this.currentDayId

      this.days.splice(dayIndex, 1)

      if (this.days.length > 0) {
        const newIndex = Math.min(dayIndex, this.days.length - 1)
        this.currentDayId = this.days[newIndex].id
      }
      else {
        this.currentDayId = null
      }

      useRequest({
        key: ETripPlanKeys.DELETE_DAY,
        fn: db => db.days.deleteDay(dayIdToDelete),
        onSuccess: () => {
          console.log(`День ${dayIdToDelete} успешно удален с сервера.`)
        },
        onError: ({ error }) => {
          this.days.splice(dayIndex, 0, deletedDay)
          this.currentDayId = originalCurrentDayId

          console.error(`Ошибка при удалении дня ${dayIdToDelete}: `, error)
          useToast().error(`Ошибка при удалении дня: ${error.customMessage}`)
        },
      })
    },

    async deleteCurrentTrip() {
      if (!this.trip)
        return

      const tripId = this.trip.id

      return useRequest({
        key: `${ETripPlanKeys.DELETE_TRIP}:${tripId}`,
        fn: async (db) => {
          await db.trips.delete(tripId)

          return true
        },
        onSuccess: () => {
          useToast().success('Путешествие успешно удалено.')
          const offlineStore = useOfflineStore()

          if (offlineStore.isTripCached(tripId)) {
            offlineStore.removeOfflineTrip(tripId)
          }
        },
        onError: ({ error }) => {
          useToast().error(`Не удалось удалить путешествие: ${error.customMessage}`)
        },
      })
    },

    reorderActivities(order: IActivity[]) {
      try {
        return this.saveSchedule(reorder(order))
      }
      catch (error) {
        useToast().error((error as Error).message)

        return false
      }
    },

    async saveSchedule(proposed: IActivity[]) {
      const day = this.getSelectedDay

      if (!day || this.isRescheduling || this.isLoadingUpdateActivity || this.hasDraftForDay)
        return false

      const changes = scheduleChanges(day.activities, proposed)

      if (!changes) {
        useToast().error('Дождитесь сохранения активностей.')

        return false
      }

      if (!changes.length)
        return true

      // Commit only after the whole schedule was accepted. Retain all non-schedule edits.
      const result = await useRequest({
        key: `${ETripPlanKeys.RESCHEDULE}:${day.id}`,
        fn: db => db.activities.reschedule({ dayId: day.id, changes }),
        onError: ({ error }) => { useToast().error(`Расписание не сохранено. ${error.customMessage}`) },
      })

      if (!result)
        return false

      const updated = this.days.find(d => d.id === day.id)

      if (updated)
        applySchedule(updated.activities, changes)

      return true
    },

    setPreviewMode(value: boolean) {
      this.previewDayId = value ? this.currentDayId : null
    },

    async acceptActivityDraftFields(dayId: string, activityId: string, fields: string[]) {
      if (activityId.startsWith('new-ai-')) {
        this.acceptActivityDraft(dayId, activityId)

        return
      }

      const day = this.days.find(d => d.id === dayId)

      if (!day)
        return

      const originalActivity = day.activities.find(a => a.id === activityId)

      if (!originalActivity)
        return

      const rawDraft = this.activityDrafts.get(activityId)

      if (!rawDraft)
        return

      const draft = sanitizeActivity(rawDraft)
      const updatedActivity = { ...originalActivity }
      copyAcceptedActivityFields(updatedActivity, draft, fields)

      const finalSanitized = sanitizeActivity(updatedActivity)

      if (!await this.updateActivity(dayId, finalSanitized) || this.activityDrafts.get(activityId) !== rawDraft)
        return

      const updatedDraft = { ...draft }
      copyAcceptedActivityFields(updatedDraft, finalSanitized, fields)

      // Recalculate remaining diff
      const diff = useActivityDiff(finalSanitized, updatedDraft)

      if (!diff.hasChanges) {
        this.activityDrafts.delete(activityId)
      }
      else {
        this.activityDrafts.set(activityId, updatedDraft)
      }

      if (this.activityDrafts.size === 0) {
        this.previewDayId = null
      }
    },

    reset() {
      this.isShowingSavedTrip = false
      this.trip = null
      this.days = []
      this.currentTripId = null
      this.currentDayId = null
      useDayNotesStore().$reset()
      this.activityDrafts.clear()
      this.deletedDraftsCache.clear()
      this.lastDeletedActivities = []
      this.previewDayId = null

      const requestStore = useRequestStore()
      Object.values(ETripPlanKeys).forEach(key => requestStore.reset(key))
    },
  },
})

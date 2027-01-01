import type { Ref } from 'vue'
import type { GallerySort, GalleryState } from '../../../store/gallery-state'
import type { Day } from '~/shared/types/models/activity'
import type { Memory } from '~/shared/types/models/memory'
import type { TripMedia } from '~/shared/types/models/trip'
import { useStorage } from '@vueuse/core'
import { computed, toRefs } from 'vue'
import { isVideoMedia } from '~/components/03.domain/trip-info/lib/helpers'
import { formatDate } from '~/shared/lib/date-time'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'

export type GalleryMemory = Memory & { image: TripMedia }

export interface GroupedMemory {
  date: string
  title: string
  weekday?: string
  items: GalleryMemory[]
  countLabel: string
  cover?: TripMedia
}

export interface GalleryDayOption {
  value: string
  count: number
  total: number
  cover?: TripMedia
  label: string
  dateLabel?: string
  weekday?: string
  countLabel: string
}

export type MemoriesGridSize = 'sm' | 'md' | 'lg'

export function useMemoriesGridSize() {
  return useStorage<MemoriesGridSize>('trip-scheduler-memories-grid-size', 'md')
}

export function memoryComment(item: GalleryMemory) {
  return item.comment?.trim() || item.image.metadata?.iptc?.caption?.trim()
}

export function mediaLocation({ latitude: lat, longitude: lon }: TripMedia) {
  const coords = [lon, lat]

  if (isValidCoordinate(coords))
    return { lon: coords[0], lat: coords[1] }
}

export function coverUrl(media?: TripMedia) {
  const versions = media?.variants

  return versions?.poster || versions?.small || versions?.medium
}

function galleryDay(timestamp: string | null) {
  const day = timestamp?.slice(0, 10)

  return day && Number.isFinite(Date.parse(day)) ? day : 'no-date'
}

function dateLabels(date: string, day?: Day) {
  if (date === 'no-date')
    return { label: 'Без даты' }

  return {
    label: day?.title?.trim() || '',
    weekday: formatDate(date, { weekday: 'short', timeZone: 'UTC' }),
    dateLabel: formatDate(date, { day: 'numeric', month: 'long', timeZone: 'UTC' }),
  }
}

function countLabel(total: number, videos: number) {
  const photos = total - videos

  if (!videos)
    return `${photos} фото`

  return photos ? `${photos} фото · ${videos} видео` : `${videos} видео`
}

function compareMemories(a: GalleryMemory, b: GalleryMemory, sort: GallerySort) {
  if (sort === 'rating-asc' || sort === 'rating-desc') {
    const difference = (a.rating ?? 0) - (b.rating ?? 0)

    if (difference)
      return sort === 'rating-asc' ? difference : -difference
  }

  if (!a.timestamp || !b.timestamp)
    return 0

  const difference = Date.parse(a.timestamp) - Date.parse(b.timestamp)

  return sort === 'date-asc' ? difference : -difference
}

export function useMemoriesView(memories: Ref<Memory[]>, days: Ref<Day[]>, state: GalleryState) {
  const {
    sortType,
    filterDay,
    filterRating,
    videosOnly,
    withComment,
    withGeo,
  } = toRefs(state)
  const gridSize = useMemoriesGridSize()

  const sortOptions = [
    { value: 'date-asc', label: 'По дате ↑', icon: 'mdi:sort-calendar-ascending' },
    { value: 'date-desc', label: 'По дате ↓', icon: 'mdi:sort-calendar-descending' },
    { value: 'rating-desc', label: 'По рейтингу внутри дня ↓', icon: 'mdi:star' },
    { value: 'rating-asc', label: 'По рейтингу внутри дня ↑', icon: 'mdi:star-outline' },
  ]

  function matchesFilters(memory: GalleryMemory) {
    return (memory.rating ?? 0) >= filterRating.value
      && (!withComment.value || !!memoryComment(memory))
      && (!withGeo.value || !!mediaLocation(memory.image))
  }

  const planByDate = computed(() => new Map(days.value.map(day => [day.date?.slice(0, 10), day])))

  // The day selector must still list other days and days with zero matches.
  const byDay = computed(() => {
    const groups = new Map<string, { items: GalleryMemory[], total: number, videos: number }>()

    for (const memory of memories.value) {
      if (!isGalleryMemory(memory))
        continue

      const date = galleryDay(memory.timestamp)
      const group = groups.get(date) ?? { items: [] as GalleryMemory[], total: 0, videos: 0 }
      groups.set(date, group)
      group.total++

      if (!matchesFilters(memory))
        continue

      const video = isVideoMedia(memory.image)

      if (videosOnly.value && !video)
        continue

      if (video)
        group.videos++

      group.items.push(memory)
    }

    return groups
  })

  const availableDays = computed<GalleryDayOption[]>(() => {
    let total = 0
    let count = 0
    let videos = 0
    const dates = new Set(byDay.value.keys())

    // A linked plan day can still be empty. Always show its date in the selector.
    if (filterDay.value !== 'all' && filterDay.value !== 'no-date')
      dates.add(filterDay.value)

    const options = [...dates].sort().map((date) => {
      const group = byDay.value.get(date) ?? { total: 0, items: [], videos: 0 }
      total += group.total
      count += group.items.length
      videos += group.videos

      return {
        value: date,
        ...dateLabels(date, planByDate.value.get(date)),
        count: group.items.length,
        total: group.total,
        countLabel: countLabel(group.items.length, group.videos),
        cover: group.items.find(item => coverUrl(item.image))?.image ?? group.items[0]?.image,
      }
    })

    return [{
      value: 'all',
      label: 'Все дни',
      total,
      count,
      countLabel: countLabel(count, videos),
    }, ...options]
  })

  const orderedDays = computed(() => {
    const dates = availableDays.value.filter(day => day.count && day.value !== 'all' && day.value !== 'no-date')

    if (sortType.value !== 'date-asc')
      dates.reverse()

    const undated = availableDays.value.find(day => day.value === 'no-date' && day.count)

    if (undated)
      dates.push(undated)

    return dates
  })

  const groupedMemories = computed<GroupedMemory[]>(() => orderedDays.value
    .filter(day => filterDay.value === 'all' || filterDay.value === day.value)
    .map((day) => {
      const group = byDay.value.get(day.value)!
      const items = [...group.items].sort((a, b) => compareMemories(a, b, sortType.value))

      return {
        date: day.value,
        weekday: day.weekday ? formatDate(day.value, { weekday: 'long', timeZone: 'UTC' }) : undefined,
        title: day.dateLabel || day.label,
        items,
        cover: day.cover,
        countLabel: day.countLabel,
      }
    }))

  const selectedIndex = computed(() => orderedDays.value.findIndex(day => day.value === filterDay.value))
  const hasMediaFilters = computed(() => !!filterRating.value || videosOnly.value || withComment.value || withGeo.value)
  const hasFilters = computed(() => filterDay.value !== 'all' || hasMediaFilters.value)
  const selectedDay = computed(() => availableDays.value.find(day => day.value === filterDay.value))
  const count = computed(() => selectedDay.value?.count ?? 0)
  const total = computed(() => hasMediaFilters.value ? selectedDay.value?.total ?? 0 : availableDays.value[0].total)

  function resetFilters() {
    filterDay.value = 'all'
    filterRating.value = 0
    videosOnly.value = false
    withComment.value = false
    withGeo.value = false
  }

  return {
    gridSize,
    sortType,
    filterDay,
    filterRating,
    videosOnly,
    withComment,
    withGeo,
    hasFilters,
    count,
    total,
    planByDate,
    availableDays,
    selectedDay,
    orderedDays,
    previousDay: computed(() => orderedDays.value[selectedIndex.value - 1]),
    nextDay: computed(() => selectedIndex.value < 0 ? undefined : orderedDays.value[selectedIndex.value + 1]),
    sortOptions,
    groupedMemories,
    hasMedia: computed(() => byDay.value.size > 0),
    resetFilters,
  }
}

function isGalleryMemory(memory: Memory): memory is GalleryMemory {
  return !!(memory.imageId && memory.image?.url?.trim())
}

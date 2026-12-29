import type { Ref } from 'vue'
import type { Day } from '~/shared/types/models/activity'
import type { Memory } from '~/shared/types/models/memory'
import type { TripMedia } from '~/shared/types/models/trip'
import { useStorage } from '@vueuse/core'
import { computed, ref } from 'vue'
import { isVideoMedia } from '~/components/03.domain/trip-info/lib/helpers'
import { formatDate } from '~/shared/lib/date-time'

export type GalleryMemory = Memory & { image: TripMedia }

export interface GroupedMemory {
  date: string
  title: string
  weekday?: string
  items: GalleryMemory[]
  countLabel: string
  highRatedCount: number
}

export interface GalleryDayOption {
  value: string
  label: string
  dateLabel?: string
  weekday?: string
  countLabel: string
}

export type SortType = 'date-desc' | 'date-asc' | 'rating-desc' | 'rating-asc'
export type MemoriesGridSize = 'sm' | 'md' | 'lg'

export function useMemoriesGridSize() {
  return useStorage<MemoriesGridSize>('trip-scheduler-memories-grid-size', 'md')
}

function countLabel(items: GalleryMemory[]) {
  const videos = items.filter(item => isVideoMedia(item.image)).length
  const photos = items.length - videos

  if (!videos)
    return `${photos} фото`

  return photos ? `${photos} фото · ${videos} видео` : `${videos} видео`
}

function compareMemories(a: GalleryMemory, b: GalleryMemory, sort: SortType) {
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

export function useMemoriesView(memories: Ref<Memory[]>, days: Ref<Day[]>) {
  const sortType = ref<SortType>('date-asc')
  const filterDay = ref('all')
  const filterRating = ref(0)
  const gridSize = useMemoriesGridSize()

  const sortOptions = [
    { value: 'date-asc', label: 'По дате ↑', icon: 'mdi:sort-calendar-ascending' },
    { value: 'date-desc', label: 'По дате ↓', icon: 'mdi:sort-calendar-descending' },
    { value: 'rating-desc', label: 'По рейтингу внутри дня ↓', icon: 'mdi:star' },
    { value: 'rating-asc', label: 'По рейтингу внутри дня ↑', icon: 'mdi:star-outline' },
  ]

  // Keep days with zero matches selectable. A day filter must not affect its own menu.
  const byDay = computed(() => {
    const groups = new Map<string, GalleryMemory[]>()

    for (const memory of memories.value) {
      if (!isGalleryMemory(memory))
        continue

      const date = memory.timestamp?.slice(0, 10) || 'no-date'
      const items = groups.get(date) ?? []

      if ((memory.rating ?? 0) >= filterRating.value)
        items.push(memory)

      groups.set(date, items)
    }

    return groups
  })

  const availableDays = computed<GalleryDayOption[]>(() => {
    const options = [...byDay.value.keys()].sort().map(date => ({
      value: date,
      label: date === 'no-date' ? 'Без даты' : days.value.find(day => day.date?.slice(0, 10) === date)?.title?.trim() || '',
      weekday: date === 'no-date' ? undefined : formatDate(date, { weekday: 'short', timeZone: 'UTC' }),
      dateLabel: date === 'no-date' ? undefined : formatDate(date, { day: 'numeric', month: 'long', timeZone: 'UTC' }),
      countLabel: countLabel(byDay.value.get(date)!),
    }))

    return [{ value: 'all', label: 'Все дни', countLabel: countLabel([...byDay.value.values()].flat()) }, ...options]
  })

  const groupedMemories = computed<GroupedMemory[]>(() => {
    const dates = [...byDay.value.keys()].filter(date => date !== 'no-date').sort()

    if (sortType.value !== 'date-asc')
      dates.reverse()

    if (byDay.value.has('no-date'))
      dates.push('no-date')

    return dates
      .filter(date => byDay.value.get(date)!.length && (filterDay.value === 'all' || filterDay.value === date))
      .map((date) => {
        const items = [...byDay.value.get(date)!].sort((a, b) => compareMemories(a, b, sortType.value))

        return {
          date,
          weekday: date === 'no-date' ? undefined : formatDate(date, { weekday: 'long', timeZone: 'UTC' }),
          title: date === 'no-date'
            ? 'Без даты'
            : formatDate(date, { day: 'numeric', month: 'long', timeZone: 'UTC' }),
          items,
          countLabel: countLabel(items),
          highRatedCount: items.filter(item => (item.rating ?? 0) >= 4).length,
        }
      })
  })

  function resetFilters() {
    filterDay.value = 'all'
    filterRating.value = 0
  }

  return {
    gridSize,
    sortType,
    filterDay,
    filterRating,
    availableDays,
    sortOptions,
    groupedMemories,
    hasMedia: computed(() => byDay.value.size > 0),
    resetFilters,
  }
}

function isGalleryMemory(memory: Memory): memory is GalleryMemory {
  return !!(memory.imageId && memory.image?.url?.trim())
}

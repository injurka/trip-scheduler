import type { Ref } from 'vue'
import type { ImageViewerImage } from '~/components/01.kit/kit-image-viewer'
import type { Day } from '~/shared/types/models/activity'
import type { Memory } from '~/shared/types/models/memory'
import { useStorage } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { memoryToViewerImage } from '~/components/03.domain/trip-info/lib/helpers'
import { usePagination } from '~/shared/composables/use-pagination'
import { formatDate } from '~/shared/lib/date-time'

export interface GroupedMemory {
  date: string
  title: string
  items: Memory[]
}

export type SortType = 'date-desc' | 'date-asc' | 'rating-desc' | 'rating-asc'
export type MemoriesGridSize = 'sm' | 'md' | 'lg'

export function useMemoriesGridSize() {
  return useStorage<MemoriesGridSize>('trip-scheduler-memories-grid-size', 'md')
}

function compareMemoryDates(a: Memory, b: Memory, direction: 1 | -1): number {
  return (new Date(a.timestamp ?? 0).getTime() - new Date(b.timestamp ?? 0).getTime()) * direction
}

function compareMemoryRatings(a: Memory, b: Memory, direction: 1 | -1): number {
  const ratingDifference = ((a.rating ?? 0) - (b.rating ?? 0)) * direction

  return ratingDifference || compareMemoryDates(a, b, -1)
}

function compareMemories(a: Memory, b: Memory, sortType: SortType): number {
  if (sortType.startsWith('date'))
    return compareMemoryDates(a, b, sortType === 'date-asc' ? 1 : -1)

  if (sortType.startsWith('rating'))
    return compareMemoryRatings(a, b, sortType === 'rating-asc' ? 1 : -1)

  return 0
}

export function useMemoriesView(memories: Ref<Memory[]>, days: Ref<Day[]>) {
  const sortType = ref<SortType>('date-asc')
  const filterDay = ref<string>('all')
  const filterRating = ref<number>(0)
  const gridSize = useMemoriesGridSize()

  const sortOptions = [
    { value: 'date-asc', label: 'По дате ↑', icon: 'mdi:sort-calendar-ascending' },
    { value: 'date-desc', label: 'По дате ↓', icon: 'mdi:sort-calendar-descending' },
    { value: 'rating-desc', label: 'По рейтингу ↓', icon: 'mdi:star' },
    { value: 'rating-asc', label: 'По рейтингу ↑', icon: 'mdi:star-outline' },
  ]

  const availableDays = computed(() => {
    const dates = new Set<string>()
    memories.value.forEach((m) => {
      if (m.timestamp)
        dates.add(m.timestamp.split('T')[0])
    })
    const sortedDays = Array.from(dates).sort()
    const options = sortedDays.map(date => ({
      value: date,
      label: days.value.find(day => day.date?.slice(0, 10) === date)?.title
        || formatDate(date, { day: 'numeric', month: 'long' }),
    }))

    return [{ value: 'all', label: 'Все дни' }, ...options]
  })

  const allFilteredMemories = computed(() => {
    let result = [...memories.value.filter(m => !!m.imageId)]

    if (filterDay.value !== 'all')
      result = result.filter(m => m.timestamp && m.timestamp.startsWith(filterDay.value))

    if (filterRating.value > 0)
      result = result.filter(m => (m.rating ?? 0) >= filterRating.value)

    result.sort((a, b) => compareMemories(a, b, sortType.value))

    return result
  })

  const {
    visibleItems: visibleMemories,
    hasMore,
    loadMore,
    reset: resetPagination,
  } = usePagination(allFilteredMemories, 50)

  const groupedMemories = computed<GroupedMemory[]>(() => {
    const groups: Record<string, Memory[]> = {}

    visibleMemories.value.forEach((memory) => {
      const dateKey = memory.timestamp ? memory.timestamp.split('T')[0] : 'no-date'

      if (!groups[dateKey])
        groups[dateKey] = []

      groups[dateKey].push(memory)
    })

    const sortedKeys = Object.keys(groups).sort((a, b) => {
      if (a === 'no-date')
        return 1

      if (b === 'no-date')
        return -1

      const timeA = new Date(a).getTime()
      const timeB = new Date(b).getTime()

      return sortType.value === 'date-asc' ? timeA - timeB : timeB - timeA
    })

    return sortedKeys.map(date => ({
      date,
      title: date === 'no-date'
        ? 'Без даты'
        : formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' }),
      items: groups[date],
    }))
  })

  const viewerImages = computed<ImageViewerImage[]>(() =>
    allFilteredMemories.value
      .map(memoryToViewerImage)
      .filter((img): img is ImageViewerImage => !!img))

  watch([filterDay, sortType, filterRating], resetPagination)
  watch([filterDay, sortType], () => {
    setTimeout(() => document.querySelector('.memories-section')?.scrollIntoView({ behavior: 'smooth' }), 50)
  })

  return {
    gridSize,
    sortType,
    filterDay,
    filterRating,
    availableDays,
    sortOptions,
    groupedMemories,
    viewerImages,
    allFilteredMemories,
    visibleMemories,
    hasMore,
    loadMore,
  }
}

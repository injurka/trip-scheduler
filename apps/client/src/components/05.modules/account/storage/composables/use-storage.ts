import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import type { TripMedia } from '~/shared/types/models/trip'
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { useRequest, useRequestError, useRequestStatus } from '~/plugins/request'
import { useQuerySync } from '~/shared/composables/use-query-sync'
import { useToast } from '~/shared/composables/use-toast'
import { useAuthStore } from '~/shared/store/auth.store'
import { TripMediaPlacement } from '~/shared/types/models/trip'

interface SimpleTrip {
  id: string
  title: string
}

export interface TripMediaWithTrip extends TripMedia {
  trip?: SimpleTrip
}

export type TripImageWithTrip = TripMediaWithTrip

type StorageSortKey = keyof TripImageWithTrip | 'trip.title' | 'placement'

interface StorageFilterState {
  search: string
  tripId: string | null
  sizeMin: number | null
  sizeMax: number | null
  extension: string | null
  placement: TripMediaPlacement | ''
}

function filterStorageFiles(files: TripImageWithTrip[], filters: StorageFilterState): TripImageWithTrip[] {
  let result = [...files]

  const query = filters.search.trim().toLowerCase()

  if (query) {
    result = result.filter(file => file.originalName?.toLowerCase().includes(query) || file.trip?.title.toLowerCase().includes(query))
  }

  if (filters.tripId === 'no-trip')
    result = result.filter(file => !file.trip)
  else if (filters.tripId)
    result = result.filter(file => file.trip?.id === filters.tripId)

  if (filters.extension)
    result = result.filter(file => file.originalName?.toLowerCase().endsWith(`.${filters.extension}`))

  if (filters.placement)
    result = result.filter(file => file.placement === filters.placement)

  if (filters.sizeMin !== null && filters.sizeMin >= 0) {
    const minBytes = filters.sizeMin * 1024 * 1024
    result = result.filter(file => file.sizeBytes >= minBytes)
  }

  if (filters.sizeMax !== null && filters.sizeMax >= 0) {
    const maxBytes = filters.sizeMax * 1024 * 1024
    result = result.filter(file => file.sizeBytes <= maxBytes)
  }

  return result
}

const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })

function parseSize(value: string | string[]) {
  const size = Number(value)

  return !Array.isArray(value) && Number.isFinite(size) && size >= 0 ? size : null
}

function compareStorageFiles(a: TripImageWithTrip, b: TripImageWithTrip, key: StorageSortKey): number {
  if (key === 'sizeBytes')
    return a.sizeBytes - b.sizeBytes

  if (key === 'createdAt')
    return Date.parse(a.createdAt) - Date.parse(b.createdAt)

  if (key === 'trip.title')
    return collator.compare(a.trip?.title ?? '', b.trip?.title ?? '')

  return collator.compare(String(a[key] ?? ''), String(b[key] ?? ''))
}

export enum EStorageKeys {
  FETCH_FILES = 'storage:fetch-files',
  DELETE_FILE = 'storage:delete-file',
}

export function useStorageModule() {
  const authStore = useAuthStore()
  const toast = useToast()

  const loaded = ref(false)
  const deletingId = ref<string | null>(null)
  const files = shallowRef<TripImageWithTrip[]>([])

  const search = useQuerySync<string>('search', '', { parse: value => Array.isArray(value) ? value[0] ?? '' : value })
  const tripId = useQuerySync<string | null>('tripId', '')
  const sizeMin = useQuerySync<number | null>('sizeMin', null, { parse: parseSize })
  const sizeMax = useQuerySync<number | null>('sizeMax', null, { parse: parseSize })
  const extension = useQuerySync<string | null>('extension', '')
  const placement = useQuerySync<TripMediaPlacement | ''>('placement', '')

  // Реактивный прокси для v-model в UI
  const filters = reactive({
    search,
    tripId,
    sizeMin,
    sizeMax,
    extension,
    placement,
  })

  const sortKey = useQuerySync<keyof TripImageWithTrip | 'trip.title' | 'placement'>('sortKey', 'createdAt')
  const sortOrder = useQuerySync<'asc' | 'desc'>('sortOrder', 'desc')

  const sortBy = reactive({
    key: sortKey,
    order: sortOrder,
  })

  const viewMode = useQuerySync<'grid' | 'list'>('view', 'grid', { parse: value => value === 'list' ? 'list' : 'grid' })
  const activeChart = useQuerySync<'byTrip' | 'byPlacement'>('chart', 'byTrip')

  const currentPage = useQuerySync<number>('page', 1, { parse: value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 1 })
  const itemsPerPage = useQuerySync<number>('limit', 24, { parse: value => [24, 48, 96].includes(Number(value)) ? Number(value) : 24 })

  const isLoading = useRequestStatus(EStorageKeys.FETCH_FILES)
  const error = useRequestError(EStorageKeys.FETCH_FILES)

  const fetchFiles = async () => {
    await useRequest({
      key: EStorageKeys.FETCH_FILES,
      fn: db => db.files.getAllUserFiles(),
      onSuccess: (data) => {
        files.value = data as TripImageWithTrip[]
        loaded.value = true
      },
    })
  }

  const deleteFile = async (fileId: string) => {
    const file = files.value.find(item => item.id === fileId)

    if (!file || deletingId.value)
      return

    deletingId.value = fileId

    try {
      await useRequest({
        key: `${EStorageKeys.DELETE_FILE}:${fileId}`,
        fn: db => db.files.deleteFile(fileId),
        onSuccess: () => {
          files.value = files.value.filter(item => item.id !== fileId)
          authStore.decrementStorageUsage(file.sizeBytes)
          toast.success('Файл удалён.')
        },
        onError: () => {
          toast.error('Не удалось удалить файл.')
        },
      })
    }
    finally {
      deletingId.value = null
    }
  }

  function setSort(key: keyof TripImageWithTrip | 'trip.title' | 'placement') {
    if (sortBy.key === key) {
      sortBy.order = sortBy.order === 'asc' ? 'desc' : 'asc'
    }
    else {
      sortBy.key = key
      sortBy.order = 'desc'
    }
  }

  const filteredAndSortedFiles = computed(() => {
    const result = filterStorageFiles(files.value, filters)

    const { key, order } = sortBy
    const direction = order === 'asc' ? 1 : -1

    return result.sort((a, b) => compareStorageFiles(a, b, key) * direction)
  })

  const paginatedFiles = computed(() => {
    const start = (currentPage.value - 1) * itemsPerPage.value
    const end = start + itemsPerPage.value

    return filteredAndSortedFiles.value.slice(start, end)
  })

  const pageSettings = computed(() => ({ ...filters, ...sortBy, limit: itemsPerPage.value }))

  watch([pageSettings, loaded, currentPage, () => filteredAndSortedFiles.value.length], ([settings, ready, page, count], [previous]) => {
    if (settings !== previous) {
      currentPage.value = 1

      return
    }

    const last = Math.max(1, Math.ceil(count / settings.limit))

    if (ready && page > last)
      currentPage.value = last
  })

  const totalStorageUsed = computed(() => {
    return files.value.reduce((acc, file) => acc + (file.sizeBytes || 0), 0)
  })

  const tripsForFilter = computed(() => {
    const tripsMap = new Map<string, string>()
    let hasFilesWithoutTrip = false
    files.value.forEach((file) => {
      if (file.trip) {
        tripsMap.set(file.trip.id, file.trip.title)
      }
      else {
        hasFilesWithoutTrip = true
      }
    })
    const tripOptions = Array.from(tripsMap.entries()).map(([id, title]) => ({ value: id, label: title }))

    if (hasFilesWithoutTrip) {
      tripOptions.push({ value: 'no-trip', label: 'Без путешествия' })
    }

    return [{ value: '', label: 'Все путешествия' }, ...tripOptions]
  })

  const fileExtensionsForFilter = computed(() => {
    const extensions = new Set<string>()
    files.value.forEach((file) => {
      const name = file.originalName || ''
      const parts = name.split('.')

      if (parts.length > 1) {
        extensions.add(parts.pop()!.toLowerCase())
      }
    })
    const extOptions = Array.from(extensions).sort().map(ext => ({ value: ext, label: `.${ext}` }))

    return [{ value: '', label: 'Все расширения' }, ...extOptions]
  })

  const placementsForFilter: KitDropdownItem<'' | TripMediaPlacement>[] = [
    { value: '', label: 'Все секции' },
    { value: TripMediaPlacement.MEMORIES, label: 'Воспоминания' },
    { value: TripMediaPlacement.ROUTE, label: 'Маршрут' },
    { value: TripMediaPlacement.NOTES, label: 'Заметки' },
    { value: TripMediaPlacement.DOCUMENTS, label: 'Документы' },
  ]

  const storageByTrip = computed(() => {
    const tripStorage: Record<string, { name: string, size: number }> = {}
    files.value.forEach((file) => {
      const tripId = file.trip?.id || 'no-trip'
      const tripName = file.trip?.title || 'Без путешествия'

      if (!tripStorage[tripId]) {
        tripStorage[tripId] = { name: tripName, size: 0 }
      }

      tripStorage[tripId].size += file.sizeBytes || 0
    })

    const sortedTrips = Object.values(tripStorage).sort((a, b) => b.size - a.size)

    const labels = sortedTrips.map(t => t.name)
    const data = sortedTrips.map(t => t.size)

    const backgroundColors = [
      '#4A90E2',
      '#50E3C2',
      '#F5A623',
      '#F8E71C',
      '#BD10E0',
      '#9013FE',
      '#B8E986',
      '#7ED321',
      '#E6194B',
      '#4363D8',
      '#FABEBE',
      '#008080',
    ]

    return {
      labels,
      datasets: [{
        label: 'Размер файлов',
        data,
        backgroundColor: labels.map((_, i) => backgroundColors[i % backgroundColors.length]),
      }],
    }
  })

  const sections = computed(() => {
    const groups = placementsForFilter.slice(1).map(({ value, label }) => ({ value, label, count: 0, size: 0 }))

    for (const file of files.value) {
      const group = groups.find(item => item.value === file.placement)

      if (group) {
        group.count++
        group.size += file.sizeBytes || 0
      }
    }

    return groups.filter(group => group.count)
  })

  const storageByPlacement = computed(() => ({
    labels: sections.value.map(group => group.label),
    datasets: [{
      label: 'Размер файлов',
      data: sections.value.map(group => group.size),
      backgroundColor: ['#4A90E2', '#50E3C2', '#F5A623', '#BD10E0'],
    }],
  }))

  return {
    files,
    deletingId,
    sections,
    filters,
    sortBy,
    viewMode,
    isLoading,
    error,
    fetchFiles,
    deleteFile,
    setSort,
    filteredAndSortedFiles,
    totalStorageUsed,
    tripsForFilter,
    fileExtensionsForFilter,
    placementsForFilter,
    storageByTrip,
    storageByPlacement,
    activeChart,
    currentPage,
    itemsPerPage,
    paginatedFiles,
  }
}

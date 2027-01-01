import type { Country, DestinationReview } from '~/shared/types/models/destination-review'
import { ref, watch } from 'vue'
import { useRequest, useRequestError, useRequestStatus } from '~/plugins/request'
import { useConfirm } from '~/shared/composables/use-confirm'
import { useQuerySync } from '~/shared/composables/use-query-sync'
import { useToast } from '~/shared/composables/use-toast'

export enum EDestinationReviewKeys {
  FETCH_COUNTRIES = 'destination-reviews:fetch-countries',
  FETCH_REVIEWS = 'destination-reviews:fetch-reviews',
  CREATE_REVIEW = 'destination-reviews:create',
  UPDATE_REVIEW = 'destination-reviews:update',
  DELETE_REVIEW = 'destination-reviews:delete',
  UPLOAD_COVER = 'destination-reviews:upload-cover',
}

export type DestinationMetricKey = 'safety' | 'culture' | 'infrastructure' | 'food' | 'prices' | 'nature' | 'vibe' | 'climate' | 'people' | 'entertainment'

export const METRIC_KEYS: DestinationMetricKey[] = ['safety', 'culture', 'infrastructure', 'food', 'prices', 'nature', 'vibe', 'climate', 'people', 'entertainment']

export const METRIC_LABELS: Record<DestinationMetricKey, string> = {
  safety: 'Безопасность',
  culture: 'Культура',
  infrastructure: 'Инфраструктура',
  food: 'Еда',
  prices: 'Цены',
  nature: 'Природа',
  vibe: 'Атмосфера',
  climate: 'Климат',
  people: 'Люди',
  entertainment: 'Развлечения',
}

export interface MetricPreset {
  id: string
  label: string
  icon: string
  metrics: DestinationMetricKey[]
}

export const METRIC_PRESETS: MetricPreset[] = [
  { id: 'all', label: 'Все', icon: 'mdi:all-inclusive', metrics: [...METRIC_KEYS] },
  { id: 'nature', label: 'Природа и релакс', icon: 'mdi:pine-tree', metrics: ['nature', 'climate', 'vibe'] },
  { id: 'urban', label: 'Город и шопинг', icon: 'mdi:city', metrics: ['infrastructure', 'prices', 'food', 'entertainment'] },
  { id: 'culture', label: 'Культура и история', icon: 'mdi:bank-outline', metrics: ['culture', 'safety', 'people', 'vibe'] },
  { id: 'nomad', label: 'Digital Nomad', icon: 'mdi:laptop', metrics: ['safety', 'infrastructure', 'prices', 'climate', 'food', 'people'] },
]

export function useDestinationReviews(userId: string) {
  const toast = useToast()
  const confirm = useConfirm()

  const reviews = ref<DestinationReview[]>([])
  const totalItems = ref(0)
  const countries = ref<Country[]>([])

  // Фильтры, сортировка и пагинация
  const page = useQuerySync('page', 1)
  const limit = 24
  const selectedCountry = useQuerySync<string | null>('country', null)
  const selectedCityId = useQuerySync<string | null>('cityId', null)
  const sortBy = useQuerySync<string>('sortBy', 'createdAt')
  const sortOrder = useQuerySync<'asc' | 'desc'>('sortOrder', 'desc')

  // Кастомизация оценки (Пресеты)
  const activePreset = useQuerySync<string>('preset', 'all')
  const selectedMetrics = useQuerySync<DestinationMetricKey[]>('metrics', [...METRIC_KEYS], {
    parse: val => Array.isArray(val) ? val as DestinationMetricKey[] : [val as DestinationMetricKey],
  })

  const areReviewsLoading = useRequestStatus([EDestinationReviewKeys.FETCH_REVIEWS])
  const areCountriesLoading = useRequestStatus([EDestinationReviewKeys.FETCH_COUNTRIES])
  const reviewsError = useRequestError(EDestinationReviewKeys.FETCH_REVIEWS)

  function applyPreset(presetId: string) {
    const preset = METRIC_PRESETS.find(p => p.id === presetId)

    if (preset) {
      selectedMetrics.value = [...preset.metrics]
      activePreset.value = preset.id

      // Проверяем, валидна ли еще текущая сортировка
      if (sortBy.value !== 'createdAt' && sortBy.value !== 'rating') {
        if (!preset.metrics.includes(sortBy.value as DestinationMetricKey)) {
          sortBy.value = 'rating'
          sortOrder.value = 'desc'
        }
      }
    }
  }

  function toggleMetric(metric: DestinationMetricKey) {
    let next: DestinationMetricKey[]

    if (selectedMetrics.value.includes(metric)) {
      if (selectedMetrics.value.length === 1)
        return // Запрещаем отключать последний пункт

      next = selectedMetrics.value.filter(m => m !== metric)

      // Сброс сортировки, если мы отключили метрику по которой отсортировано
      if (sortBy.value === metric) {
        sortBy.value = 'rating'
        sortOrder.value = 'desc'
      }
    }
    else {
      next = [...selectedMetrics.value, metric]
    }

    selectedMetrics.value = next

    if (next.length === METRIC_KEYS.length) {
      activePreset.value = 'all'
    }
    else {
      const matchedPreset = METRIC_PRESETS.find(p =>
        p.id !== 'all'
        && p.metrics.length === next.length
        && p.metrics.every(m => next.includes(m)))
      activePreset.value = matchedPreset ? matchedPreset.id : 'custom'
    }
  }

  async function fetchCountries() {
    if (countries.value.length > 0)
      return

    const result = await useRequest({
      key: EDestinationReviewKeys.FETCH_COUNTRIES,
      force: false,
      fn: db => db.destinationReviews.getCountries(),
    })

    if (result)
      countries.value = result
  }

  async function fetchReviews() {
    await useRequest({
      key: EDestinationReviewKeys.FETCH_REVIEWS,
      fn: db => db.destinationReviews.getUserReviews({
        userId,
        page: page.value,
        limit,
        countryId: selectedCountry.value || undefined,
        geoPlaceId: selectedCityId.value || undefined,
        sortBy: sortBy.value === 'createdAt' || sortBy.value === 'rating' ? sortBy.value : METRIC_KEYS.find(key => key === sortBy.value) ?? 'createdAt',
        sortOrder: sortOrder.value,
        selectedMetrics: selectedMetrics.value.length === METRIC_KEYS.length ? undefined : selectedMetrics.value,
      }),
      onSuccess: (data) => {
        reviews.value = data.items
        totalItems.value = data.total
      },
    })
  }

  // Сброс страницы при изменении фильтров (включая метрики, чтобы бекенд пересчитал)
  watch([selectedCountry, selectedCityId, sortBy, sortOrder, selectedMetrics], () => {
    if (page.value !== 1) {
      page.value = 1
    }
    else {
      fetchReviews()
    }
  }, { deep: true })

  // Запрос при изменении страницы
  watch(page, () => {
    fetchReviews()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  })

  function onReviewSaved(review: DestinationReview) {
    // Обновляем карточку сразу, затем синхронизируем порядок и фильтры с сервером.
    const index = reviews.value.findIndex(item => item.id === review.id)

    if (index >= 0)
      reviews.value[index] = review

    void fetchReviews()
  }

  async function deleteReview(id: string) {
    const isConfirmed = await confirm({
      title: 'Удалить впечатление?',
      description: 'Это действие нельзя будет отменить. Ваши оценки и отзыв будут удалены.',
      type: 'danger',
      confirmText: 'Да, удалить',
    })

    if (!isConfirmed)
      return

    await useRequest({
      key: EDestinationReviewKeys.DELETE_REVIEW,
      fn: db => db.destinationReviews.delete({ id }),
      onSuccess: () => {
        reviews.value = reviews.value.filter(review => review.id !== id)
        totalItems.value--

        if (!reviews.value.length && page.value > 1)
          page.value--
        else if (totalItems.value > reviews.value.length)
          void fetchReviews()

        toast.success('Впечатление удалено')
      },
      onError: ({ error }) => {
        toast.error(error.customMessage || 'Ошибка удаления')
      },
    })
  }

  return {
    reviews,
    reviewsError,
    totalItems,
    page,
    limit,
    countries,
    selectedCountry,
    selectedCityId,
    sortBy,
    sortOrder,
    activePreset,
    selectedMetrics,
    METRIC_PRESETS,
    METRIC_KEYS,
    areReviewsLoading,
    areCountriesLoading,
    applyPreset,
    toggleMetric,
    fetchCountries,
    fetchReviews,
    onReviewSaved,
    deleteReview,
  }
}

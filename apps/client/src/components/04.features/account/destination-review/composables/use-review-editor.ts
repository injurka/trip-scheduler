import type { DestinationMetricKey } from './use-destination-reviews'
import type { CreateDestinationReviewInput, DestinationReview } from '~/shared/types/models/destination-review'
import type { GeoPlaceRef } from '~/shared/types/models/geo-place'
import { computed, reactive, ref, shallowRef } from 'vue'
import { useRequest } from '~/plugins/request'
import { useToast } from '~/shared/composables/use-toast'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'
import { useAuthStore } from '~/shared/store/auth.store'
import { prepareReviewCover } from '../lib/prepare-review-cover'
import { EDestinationReviewKeys, METRIC_KEYS } from './use-destination-reviews'
import { useCityTripLinks } from './use-review-trips'

function cityFromReview(review: DestinationReview | null): GeoPlaceRef | null {
  if (!review?.geoPlaceId)
    return null

  const place = review.geoPlace ?? {
    primaryName: '',
    countryCode: '',
    kind: 'settlement' as const,
    latitude: review.latitude,
    longitude: review.longitude,
    regionName: null,
    timezone: null,
    retired: false,
  }

  return {
    id: review.geoPlaceId,
    name: review.city || place.primaryName,
    countryId: review.countryId,
    countryCode: review.country?.sourceCode || place.countryCode,
    countryName: review.country?.name || '',
    regionName: place.regionName,
    kind: place.kind,
    latitude: place.latitude,
    longitude: place.longitude,
    timezone: place.timezone,
    retired: place.retired,
  }
}

function createRatings(source: DestinationReview['metrics'] = {}) {
  const metrics = {} as Record<DestinationMetricKey, number>
  const comments: Partial<Record<DestinationMetricKey, string>> = {}

  for (const key of METRIC_KEYS) {
    const score = source[key]
    const comment = source[`${key}_comment`]
    metrics[key] = typeof score === 'number' ? score : 3

    if (typeof comment === 'string')
      comments[key] = comment
  }

  return { metrics, comments }
}

function createForm(review: DestinationReview | null) {
  return {
    type: review ? review.type : 'city' as const,
    countryId: review ? review.countryId : '',
    city: cityFromReview(review),
    latitude: review ? review.latitude : '',
    longitude: review ? review.longitude : '',
    coverUrl: review ? review.coverUrl : null,
    coverVariants: review ? review.coverVariants : null,
    content: review?.content ?? '',
    ...createRatings(review?.metrics),
  }
}

export function useReviewEditor(review: DestinationReview | null) {
  const auth = useAuthStore()
  const toast = useToast()
  const form = reactive(createForm(review))
  const { trips, changedLinks } = useCityTripLinks(() => form.city?.id, review)
  const file = shallowRef<File | null>(null)
  const coverError = ref('')
  const operation = ref<'preparing' | 'uploading' | 'saving' | null>(null)

  const coordinates = computed<[number, number] | null>(() => {
    if (!String(form.latitude).trim() || !String(form.longitude).trim())
      return null

    const point = [Number(form.longitude), Number(form.latitude)]

    return isValidCoordinate(point) ? point : null
  })
  const hasPlace = computed(() => Boolean(form.countryId && (form.type === 'country' || form.city?.id)))
  const canSave = computed(() => Boolean(hasPlace.value && coordinates.value && !operation.value && !coverError.value))
  const initial = JSON.stringify(payload())
  const hasChanges = computed(() => Boolean(file.value) || initial !== JSON.stringify(payload())
    || (hasPlace.value && !coordinates.value))

  function selectCountry(value: string | string[] | null) {
    const countryId = typeof value === 'string' ? value : ''

    if (countryId === form.countryId)
      return

    form.countryId = countryId
    selectCity(null)
  }

  function selectCity(value: GeoPlaceRef | GeoPlaceRef[] | null) {
    const city = Array.isArray(value) ? value[0] ?? null : value

    if (city && city.id === form.city?.id)
      return

    form.city = city
    form.latitude = city ? city.latitude : ''
    form.longitude = city ? city.longitude : ''

    if (city?.countryId)
      form.countryId = city.countryId
  }

  function setPin([longitude, latitude]: [number, number]) {
    // На карте с повторяющимися копиями мира долгота может выходить за ±180°.
    const lon = ((longitude + 180) % 360 + 360) % 360 - 180
    form.longitude = Number(lon.toFixed(6))
    form.latitude = Number(latitude.toFixed(6))
  }

  async function chooseCover(input: File | null) {
    if (operation.value)
      return

    coverError.value = ''

    if (!input) {
      file.value = null
      form.coverUrl = null
      form.coverVariants = null

      return
    }

    operation.value = 'preparing'

    try {
      file.value = await prepareReviewCover(input)
    }
    catch (error) {
      coverError.value = error instanceof Error ? error.message : 'Не удалось обработать фото.'
    }
    finally {
      operation.value = null
    }
  }

  function restoreCover() {
    file.value = null
    coverError.value = ''
    form.coverUrl = review?.coverUrl ?? null
    form.coverVariants = review?.coverVariants ?? null
  }

  function payload(): CreateDestinationReviewInput {
    const metrics: CreateDestinationReviewInput['metrics'] = { ...review?.metrics, ...form.metrics }

    for (const key of METRIC_KEYS) {
      const comment = form.comments[key]?.trim()

      if (comment)
        metrics[`${key}_comment`] = comment
      else
        delete metrics[`${key}_comment`]
    }

    return {
      trips: changedLinks.value,
      type: form.type,
      countryId: form.countryId,
      geoPlaceId: form.city?.id ?? null,
      city: form.city?.name ?? null,
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      coverUrl: form.coverUrl,
      coverVariants: form.coverVariants,
      content: form.content.trim() ? form.content : null,
      metrics,
    }
  }

  async function uploadCover(cover: File) {
    const userId = auth.user?.id

    if (!userId) {
      toast.error('Войдите в аккаунт, чтобы загрузить фото.')

      return false
    }

    operation.value = 'uploading'
    const result = await useRequest({
      key: EDestinationReviewKeys.UPLOAD_COVER,
      fn: db => db.files.uploadFile(
        cover,
        userId,
        'review',
        'cover',
      ),
      onError: ({ error }) => {
        toast.error(error.data?.message || 'Не удалось загрузить фото. Проверьте соединение и попробуйте снова.')
      },
    })

    if (!result?.url)
      return false

    // Если запись не сохранится, при повторной попытке используем уже загруженную обложку.
    form.coverUrl = result.url
    form.coverVariants = result.variants ?? null
    file.value = null

    return true
  }

  async function save() {
    if (!canSave.value)
      return null

    try {
      if (file.value && !await uploadCover(file.value))
        return null

      operation.value = 'saving'
      const data = payload()
      const saved = await useRequest({
        key: review ? EDestinationReviewKeys.UPDATE_REVIEW : EDestinationReviewKeys.CREATE_REVIEW,
        fn: db => review
          ? db.destinationReviews.update({ id: review.id, ...data })
          : db.destinationReviews.create(data),
        onError: ({ error }) => { toast.error(error.customMessage || 'Не удалось сохранить впечатление.') },
      })

      if (saved)
        toast.success(review ? 'Изменения сохранены' : 'Впечатление добавлено', { expire: 2000 })

      return saved
    }
    finally {
      operation.value = null
    }
  }

  return {
    form,
    trips,
    file,
    coverError,
    operation,
    coordinates,
    hasPlace,
    canSave,
    hasChanges,
    selectCountry,
    selectCity,
    setPin,
    chooseCover,
    restoreCover,
    save,
  }
}

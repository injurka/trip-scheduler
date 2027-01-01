import type { Memory } from '~/shared/types/models/memory'
import type { TripWithDays } from '~/shared/types/models/trip'
import { computed, inject, ref } from 'vue'
import { useToast } from '~/shared/composables/use-toast'
import { isAppOnline } from '~/shared/lib/connectivity'
import { stripAuthTokenFromUrl } from '~/shared/lib/url'
import { useOfflineStore } from '~/shared/store/offline.store'

export interface CachableImage {
  url: string
  mediaType?: string
  variants?: {
    small?: string
    medium?: string
    large?: string
  } | null
}

export type ImageQuality = 'small' | 'medium' | 'large' | 'original'

export function galleryFileUrls(images: CachableImage[], quality: ImageQuality) {
  const urls = new Set<string>()

  for (const image of images) {
    if (image.mediaType === 'video' || /\.(?:mp4|webm|mov|mkv|avi|ogg|quicktime)(?:[?#]|$)/i.test(image.url))
      continue

    // A vault URL already points to a native file and must not go to the API.
    const url = quality === 'original' ? image.url : image.variants?.[quality] || image.url

    if (url && !/^(?:trip-scheduler-vault|blob|data|file):/i.test(url))
      urls.add(stripAuthTokenFromUrl(url))
  }

  return [...urls]
}

export function useImageCacher() {
  const store = useOfflineStore()
  const toast = useToast()
  const activeTrip = inject<() => TripWithDays | null>('activeOfflineTrip', () => null)
  const target = ref<string>()
  const isCaching = computed(() => !!target.value && store.isTripDownloading(target.value))
  const status = computed(() => target.value ? store.getDownloadStatus(target.value) : undefined)

  async function startCaching(images: CachableImage[], memories: Memory[], quality: ImageQuality = 'large') {
    const trip = activeTrip()

    if (!trip)
      return

    if (!isAppOnline()) {
      toast.info('Для загрузки фотографий нужен интернет.')

      return
    }

    const urls = galleryFileUrls(images, quality)

    if (!urls.length) {
      toast.info('На странице нет фотографий для загрузки.')

      return
    }

    if (store.isTripDownloading(trip.id)) {
      store.openProgressDialog(trip.id)

      return
    }

    target.value = trip.id

    try {
      await store.saveTripForOffline(store.getSavedTripByRoute(trip.id)?.data ?? trip, {
        includeMedia: false,
        includeNotes: false,
        includeDocuments: false,
      }, { gallery: { urls, memories } })
    }
    finally {
      target.value = undefined
    }
  }

  function stopCaching() {
    if (target.value)
      store.cancelOfflineDownload(target.value)
  }

  return {
    isCaching,
    cachedCount: computed(() => status.value?.loaded ?? 0),
    totalToCache: computed(() => status.value?.total ?? 0),
    startCaching,
    stopCaching,
  }
}

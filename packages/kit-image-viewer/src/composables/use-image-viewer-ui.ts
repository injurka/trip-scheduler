import type { Ref } from 'vue'
import type { ImageQuality, ImageViewerImage } from '../models/types'
import { tryOnUnmounted, useFullscreen, useStorage } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'

export interface UseImageViewerUiOptions {
  currentImage: Readonly<Ref<ImageViewerImage | null>>
  containerRef: Ref<HTMLElement | null>
  thumbnailsRef: Ref<HTMLElement | null>
  qualityModel?: Ref<ImageQuality | undefined>
  qualityLabels?: Record<string, string>
  onQualityChange?: (quality: ImageQuality) => void
  onDownload?: (image: ImageViewerImage, quality: ImageQuality) => void
  resolveUrl?: (url: string) => string
}

const DEFAULT_QUALITY_ORDER = [
  'thumbnail',
  'thumb',
  'small',
  'preview',
  'medium',
  'hd',
  'large',
  'fhd',
  '2k',
  '4k',
  'original',
  'raw',
]

const DEFAULT_QUALITY_LABELS: Record<string, string> = {
  'thumbnail': 'Миниатюра',
  'thumb': 'Миниатюра',
  'small': 'Быстрый просмотр',
  'preview': 'Предпросмотр',
  'medium': 'Стандартное',
  'hd': 'HD (720p)',
  'large': 'Высокое',
  'fhd': 'Full HD (1080p)',
  '2k': '2K (QHD)',
  '4k': '4K (Ultra HD)',
  'original': 'Оригинал',
  'raw': 'RAW',
}

const DEFAULT_QUALITY_ICONS: Record<string, string> = {
  'thumbnail': 'mdi:image-size-select-small',
  'thumb': 'mdi:image-size-select-small',
  'small': 'mdi:image-size-select-small',
  'preview': 'mdi:image-size-select-small',
  'medium': 'mdi:image-size-select-small',
  'hd': 'mdi:high-definition',
  'large': 'mdi:image-size-select-large',
  'fhd': 'mdi:image-filter-hdr',
  '2k': 'mdi:image-size-select-actual',
  '4k': 'mdi:image-filter-hdr',
  'original': 'mdi:image-size-select-actual',
  'raw': 'mdi:raw',
}

export function useImageViewerUi(options: UseImageViewerUiOptions) {
  const {
    currentImage,
    containerRef,
    thumbnailsRef,
    qualityModel,
    qualityLabels,
    onQualityChange,
  } = options

  // --- Quality ---
  const storedQuality = useStorage<ImageQuality>('viewer-quality-preference', 'large')

  // --- UI visibility ---
  const isUiVisible = useStorage<boolean>('viewer-ui-visible-preference', true)

  const selectedQuality = computed<ImageQuality>({
    get: () => qualityModel?.value ?? storedQuality.value,
    set: (val) => {
      storedQuality.value = val
      onQualityChange?.(val)
    },
  })

  const qualityItems = computed(() => {
    const image = currentImage.value
    if (!image)
      return []

    const keys = new Set<string>()
    if (image.variants) {
      for (const [k, v] of Object.entries(image.variants)) {
        if (k !== 'thumbhash' && v && typeof v === 'string')
          keys.add(k)
      }
    }
    if (image.url && !keys.has('original')) {
      keys.add('original')
    }

    const sortedKeys = Array.from(keys).sort((a, b) => {
      const idxA = DEFAULT_QUALITY_ORDER.indexOf(a)
      const idxB = DEFAULT_QUALITY_ORDER.indexOf(b)
      if (idxA !== -1 && idxB !== -1)
        return idxA - idxB
      if (idxA !== -1)
        return -1
      if (idxB !== -1)
        return 1
      return a.localeCompare(b)
    })

    return sortedKeys.map((key) => {
      const label = qualityLabels?.[key] || DEFAULT_QUALITY_LABELS[key] || (key.charAt(0).toUpperCase() + key.slice(1))
      const size = key === 'original' ? image.meta : image.meta?.variantDimensions?.[key]
      const resolution = size?.width && size.height ? ` (${size.width}×${size.height})` : ''
      const icon = DEFAULT_QUALITY_ICONS[key] || 'mdi:image-outline'
      return {
        value: key as ImageQuality,
        label: label + resolution,
        icon,
        available: true,
      }
    })
  })

  function resolveImageUrl(image: ImageViewerImage, quality: ImageQuality): string {
    const { variants, url } = image
    let rawUrl = ''

    if (variants && variants[quality])
      rawUrl = variants[quality]!
    else if (quality === 'original' && url)
      rawUrl = url
    else
      rawUrl = variants?.large || variants?.medium || variants?.small || url || ''

    return options.resolveUrl ? options.resolveUrl(rawUrl) : rawUrl
  }

  const displayUrl = computed(() => {
    const image = currentImage.value
    if (!image)
      return ''

    return resolveImageUrl(image, selectedQuality.value)
  })

  // --- Caption ---
  const isCaptionEditing = ref(false)
  const captionDraft = ref('')

  function startCaptionEdit() {
    captionDraft.value = currentImage.value?.caption ?? ''
    isCaptionEditing.value = true
  }

  function cancelCaptionEdit() {
    isCaptionEditing.value = false
    captionDraft.value = ''
  }

  // --- Metadata panel ---
  const isMetadataPanelOpen = ref(false)

  const hasMetadata = computed(() => {
    const meta = currentImage.value?.meta
    if (!meta)
      return false
    return !!(meta.camera?.make || meta.camera?.model || meta.takenAt || meta.latitude)
  })

  function toggleMetadataPanel() {
    if (!hasMetadata.value)
      return
    isMetadataPanelOpen.value = !isMetadataPanelOpen.value
  }

  function closeMetadataPanel() {
    isMetadataPanelOpen.value = false
  }

  // --- Thumbnails ---
  const isThumbnailsVisible = ref(true)

  function toggleThumbnails() {
    isThumbnailsVisible.value = !isThumbnailsVisible.value
  }

  function scrollThumbnailIntoView(index: number, behavior: ScrollBehavior = 'smooth') {
    nextTick(() => {
      const strip = thumbnailsRef.value
      if (!strip)
        return
      const isMobile = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 959px)')?.matches
      const itemPitch = (isMobile ? 44 : 56) + 10
      const targetScrollLeft = index * itemPitch

      strip.scrollTo({
        left: targetScrollLeft,
        behavior,
      })
    })
  }

  // --- Fullscreen ---
  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen(containerRef)

  // --- Download ---
  const isDownloading = ref(false)

  const DOWNLOAD_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'heic', 'mp4', 'webm', 'mov'])

  function resolveDownloadExtension(image: ImageViewerImage): string {
    const pathExt = image.url.split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase()
    const metaExt = image.meta?.technical?.format?.toLowerCase()
    const ext = [pathExt, metaExt].find(value => value && DOWNLOAD_EXTENSIONS.has(value)) ?? 'jpg'
    return ext === 'jpeg' ? 'jpg' : ext
  }

  function buildDownloadFilename(image: ImageViewerImage): string {
    const ext = resolveDownloadExtension(image)
    const prefix = image.mediaType === 'video' ? 'video' : 'photo'
    const takenAt = image.meta?.takenAt ? new Date(image.meta.takenAt) : null

    if (takenAt && !Number.isNaN(takenAt.getTime())) {
      const pad = (value: number) => String(value).padStart(2, '0')
      const stamp = `${takenAt.getFullYear()}-${pad(takenAt.getMonth() + 1)}-${pad(takenAt.getDate())}_${pad(takenAt.getHours())}-${pad(takenAt.getMinutes())}-${pad(takenAt.getSeconds())}`
      return `${prefix}-${stamp}.${ext}`
    }

    const alt = image.alt?.trim().replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80)
    return `${alt || `${prefix}-${Date.now()}`}.${ext}`
  }

  async function downloadCurrentImage(quality?: ImageQuality) {
    const image = currentImage.value
    if (!image || isDownloading.value || typeof document === 'undefined')
      return

    isDownloading.value = true
    try {
      const response = await fetch(resolveImageUrl(image, quality ?? selectedQuality.value))
      if (!response.ok)
        throw new Error(`HTTP ${response.status}`)

      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)

      const a = document.createElement('a')
      a.href = objectUrl
      a.download = buildDownloadFilename(image)
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    }
    catch (e) {
      console.error('[ImageViewer] Download failed:', e)
    }
    finally {
      isDownloading.value = false
    }
  }

  // --- Image loading state ---
  const isImageLoaded = ref(false)
  const isImageError = ref(false)
  const showLoaderDelayed = ref(false)
  let loaderTimeout: ReturnType<typeof setTimeout> | null = null
  let loadStateTimeout: ReturnType<typeof setTimeout> | null = null

  function clearLoaderTimeout() {
    if (loaderTimeout) {
      clearTimeout(loaderTimeout)
      loaderTimeout = null
    }
  }

  function clearLoadStateTimeout() {
    if (loadStateTimeout) {
      clearTimeout(loadStateTimeout)
      loadStateTimeout = null
    }
  }

  function onImageLoad() {
    clearLoadStateTimeout()
    isImageLoaded.value = true
    isImageError.value = false
    showLoaderDelayed.value = false
    clearLoaderTimeout()
  }

  function onImageError() {
    clearLoadStateTimeout()
    isImageLoaded.value = false
    isImageError.value = true
    showLoaderDelayed.value = false
    clearLoaderTimeout()
  }

  watch(currentImage, () => {
    clearLoadStateTimeout()

    // Даем микро-задержку перед сбросом isImageLoaded. Если новое фото уже есть в кеше
    // браузера (что почти всегда так после предзагрузки в соседнем preview),
    // onImageLoad сработает мгновенно и opacity не упадет до 0. Идеально для плавных свайпов.
    loadStateTimeout = setTimeout(() => {
      isImageLoaded.value = false
    }, 50)

    isImageError.value = false
    showLoaderDelayed.value = false
    clearLoaderTimeout()

    loaderTimeout = setTimeout(() => {
      if (!isImageLoaded.value && !isImageError.value) {
        showLoaderDelayed.value = true
      }
    }, 1000)

    if (isCaptionEditing.value)
      cancelCaptionEdit()

    if (!hasMetadata.value)
      isMetadataPanelOpen.value = false
  }, { immediate: true })

  tryOnUnmounted(() => {
    clearLoadStateTimeout()
    clearLoaderTimeout()
  })

  // --- Util ---
  const isTextInputFocused = computed(() => isCaptionEditing.value)

  return {
    // Quality
    selectedQuality,
    qualityItems,
    displayUrl,

    // UI visibility
    isUiVisible,

    // Caption
    isCaptionEditing,
    captionDraft,
    startCaptionEdit,
    cancelCaptionEdit,

    // Metadata
    isMetadataPanelOpen,
    hasMetadata,
    toggleMetadataPanel,
    closeMetadataPanel,

    // Thumbnails
    isThumbnailsVisible,
    toggleThumbnails,
    scrollThumbnailIntoView,

    // Fullscreen
    isFullscreen,
    toggleFullscreen,

    // Download
    isDownloading,
    downloadCurrentImage,

    // Image state
    isImageLoaded,
    isImageError,
    showLoaderDelayed,
    onImageLoad,
    onImageError,

    // Util
    isTextInputFocused,
  }
}

export type ImageViewerUi = ReturnType<typeof useImageViewerUi>

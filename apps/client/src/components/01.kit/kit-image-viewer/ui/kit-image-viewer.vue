<script setup lang="ts">
import type { IImageViewerImageMeta, ImageQuality, ImageViewerImage } from '@limiteddissolve/kit-image-viewer'
import type { Component } from 'vue'
import { KitImageViewer as BaseKitImageViewer } from '@limiteddissolve/kit-image-viewer'
import { computed, shallowRef, watch } from 'vue'
import { KitMap } from '~/components/01.kit/kit-map'
import { useConnectivity } from '~/shared/lib/connectivity'
import { resolveApiUrl } from '~/shared/lib/url'
import { trpc } from '~/shared/services/trpc/trpc.service'
import { useViewerOfflineUrls } from '../composables/use-viewer-offline-urls'

interface Props {
  visible: boolean
  images: ImageViewerImage[]
  currentIndex?: number
  quality?: ImageQuality
  showCounter?: boolean
  enableThumbnails?: boolean
  closeOnOverlayClick?: boolean
  enableKeyboard?: boolean
  maxZoom?: number
  minZoom?: number
  zoomStep?: number
  enableTouch?: boolean
  animationDuration?: number
  showQualitySelector?: boolean
  showInfoButton?: boolean
  hasNextPage?: boolean
  hasPrevPage?: boolean
  isFetching?: boolean
  resolveUrl?: (url: string) => string
  fetchMetadata?: (image: ImageViewerImage) => Promise<IImageViewerImageMeta | null | void>
  mapComponent?: Component
  qualityLabels?: Record<string, string>
}
interface Emits {
  (e: 'update:visible', value: boolean): void
  (e: 'update:currentIndex', value: number): void
  (e: 'update:quality', value: ImageQuality): void
  (e: 'close'): void
  (e: 'imageLoad', image: ImageViewerImage): void
  (e: 'imageError', error: Event): void
  (e: 'nextPage'): void
  (e: 'prevPage'): void
  (e: 'fetchMetadata', image: ImageViewerImage): void
}

const props = withDefaults(defineProps<Props>(), {
  currentIndex: 0,
  showCounter: true,
  enableThumbnails: false,
  closeOnOverlayClick: true,
  enableKeyboard: true,
  maxZoom: 4,
  minZoom: 1,
  zoomStep: 0.5,
  enableTouch: true,
  animationDuration: 300,
  showQualitySelector: true,
  showInfoButton: true,
  resolveUrl: (url: string) => resolveApiUrl(url),
  mapComponent: () => KitMap,
})
const emit = defineEmits<Emits>()

const { blobs, update } = useViewerOfflineUrls()
const { isOnline } = useConnectivity()
const visibleUrls = shallowRef<string[]>([])

// A user can save just one quality per photo. Let both the preview and
// full-screen view use it without issuing a network request while offline.
const variants = computed(() => {
  const byUrl = new Map<string, string[]>()

  if (isOnline.value || !props.visible)
    return byUrl

  for (const image of props.images) {
    if (image.mediaType === 'video')
      continue

    const sources = [image.variants?.large, image.variants?.medium, image.variants?.small, image.url]
      .filter((source): source is string => !!source)

    for (const source of sources)
      byUrl.set(source, sources)
  }

  return byUrl
})

watch([visibleUrls, variants], ([urls, byUrl]) => {
  update(urls.flatMap(url => byUrl.get(url) ?? [url]))
}, { flush: 'sync' })

function resolveViewerUrl(url: string) {
  if (isOnline.value)
    return blobs.get(url) || props.resolveUrl(url)

  if (/^(?:blob|data|file|asset|trip-scheduler-vault):/i.test(url))
    return url

  const alternatives = variants.value.get(url) ?? []

  return blobs.get(url) || alternatives.map(source => blobs.get(source)).find(Boolean) || ''
}

async function handleFetchMetadata(image: ImageViewerImage): Promise<IImageViewerImageMeta | null | void> {
  if (props.fetchMetadata) {
    return props.fetchMetadata(image)
  }

  const imageId = (image.meta)?.imageId

  if (imageId) {
    try {
      return await trpc.image.getMetadata.query({ id: imageId })
    }
    catch (e) {
      console.error('[KitImageViewer] Failed to fetch image metadata:', e)

      return null
    }
  }

  return null
}
</script>

<template>
  <BaseKitImageViewer
    :visible="visible"
    :images="images"
    :current-index="currentIndex"
    :quality="quality"
    :show-counter="showCounter"
    :enable-thumbnails="enableThumbnails"
    :close-on-overlay-click="closeOnOverlayClick"
    :enable-keyboard="enableKeyboard"
    :max-zoom="maxZoom"
    :min-zoom="minZoom"
    :zoom-step="zoomStep"
    :enable-touch="enableTouch"
    :animation-duration="animationDuration"
    :show-quality-selector="showQualitySelector"
    :show-info-button="showInfoButton"
    :has-next-page="hasNextPage"
    :has-prev-page="hasPrevPage"
    :is-fetching="isFetching"
    :resolve-url="resolveViewerUrl"
    :fetch-metadata="handleFetchMetadata"
    :map-component="mapComponent"
    :quality-labels="qualityLabels"
    @visible-urls-change="visibleUrls = $event"
    @update:visible="emit('update:visible', $event)"
    @update:current-index="emit('update:currentIndex', $event)"
    @update:quality="emit('update:quality', $event)"
    @close="emit('close')"
    @image-load="emit('imageLoad', $event)"
    @image-error="emit('imageError', $event)"
    @next-page="emit('nextPage')"
    @prev-page="emit('prevPage')"
    @fetch-metadata="emit('fetchMetadata', $event)"
  >
    <template v-for="(_, slotName) in $slots" #[slotName]="slotProps">
      <slot :name="slotName" v-bind="slotProps || {}" />
    </template>
  </BaseKitImageViewer>
</template>

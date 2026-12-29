<script setup lang="ts">
import type { Map as LibreMap } from 'maplibre-gl'
import type { Row } from '../lib/journey'
import type { ImageViewerImage } from '~/components/01.kit/kit-image-viewer'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitImageViewer } from '~/components/01.kit/kit-image-viewer'
import { tripMediaToViewerImage } from '~/components/03.domain/trip-info/lib/helpers'
import { resolveApiUrl } from '~/shared/lib/url'
import { useModuleStore } from '../../../composables/use-trip-info-module'
import { planPhotos } from '../lib/plan-photos'

interface Props { map: LibreMap, camera: number, moving: boolean, rows: Row[] }

const props = defineProps<Props>()
const emit = defineEmits<{ select: [item: Row['points'][number] | Row['routes'][number]] }>()

const { routeGallery, plan } = useModuleStore(['routeGallery', 'plan'])

const index = ref(0)
const visible = ref(false)
const failedPreviews = reactive(new Set<string>())

const mediaByUrl = computed(() => {
  const lookup = new Map<string, typeof routeGallery.tripImages[number]>()

  for (const media of routeGallery.tripImages) {
    if (media.tripId !== plan.currentTripId)
      continue

    lookup.set(resolveApiUrl(media.url), media)

    for (const [key, url] of Object.entries(media.variants ?? {})) {
      if (key !== 'thumbhash' && typeof url === 'string' && url)
        lookup.set(resolveApiUrl(url), media)
    }
  }

  return lookup
})
const photos = computed(() => props.rows.flatMap(planPhotos).flatMap(({ url, ...anchor }) => {
  const media = mediaByUrl.value.get(resolveApiUrl(url))

  if (media?.mediaType === 'video' || /\.(?:mp4|webm|mov)(?:[?#]|$)/i.test(url))
    return []

  const image: ImageViewerImage = media ? tripMediaToViewerImage(media) : { url, alt: anchor.title }
  image.caption ||= anchor.title

  return [{ ...anchor, image }]
}))

const gallery = shallowRef<typeof photos.value>([])

const groups = computed(() => {
  void props.camera
  const grid = new Map<string, { x: number, y: number, items: typeof photos.value }>()

  for (const photo of photos.value) {
    if (!props.map.getBounds().contains(photo.coords))
      continue

    const { x, y } = props.map.project(photo.coords)
    const key = `${Math.floor(x / 68)}/${Math.floor(y / 68)}`
    const group = grid.get(key) ?? { x, y, items: [] }
    group.items.push(photo)
    grid.set(key, group)
  }

  return [...grid.values()]
})
const target = computed(() => gallery.value[index.value])

watch(() => plan.currentTripId, (id) => {
  if (!id)
    return

  routeGallery.setTripId(id)
  void routeGallery.fetchTripImages()
}, { immediate: true })

function previewUrl(image: ImageViewerImage) {
  const small = image.variants?.small

  return small && !failedPreviews.has(small) ? small : image.url
}
function select() {
  if (target.value)
    emit('select', target.value.item)

  visible.value = false
  gallery.value = []
}
</script>

<template>
  <KitBtn
    v-for="group in groups"
    v-show="!moving"
    :key="group.items[0].coords.join()"
    class="photo"
    :style="{ left: `${group.x}px`, top: `${group.y}px` }"
    size="xs"
    variant="text"
    @click.stop="gallery = group.items; index = 0; visible = true"
  >
    <KitImage
      :src="previewUrl(group.items[0].image)"
      :thumbhash="group.items[0].image.variants?.thumbhash"
      :alt="group.items[0].title"
      loading="eager"
      show-loading-indicator
      object-fit="cover"
      @error.capture="failedPreviews.add(previewUrl(group.items[0].image))"
    />
    <b>{{ group.items.length }}</b>
  </KitBtn>
  <KitImageViewer
    v-model:visible="visible"
    v-model:current-index="index"
    :images="gallery.map(p => p.image)"
    :show-counter="true"
    enable-thumbnails
  />
  <KitBtn
    v-if="!visible && target"
    class="jump"
    size="sm"
    @click="select"
  >
    {{ target.title }} →
  </KitBtn>
</template>

<style scoped lang="scss">
.photo,
.jump {
  position: absolute;
  z-index: 6;
}
.photo {
  translate: -50% -145%;
  transition: box-shadow 0.15s ease;
  width: 54px;
  height: 42px;
  padding: 0;
  border: 0;
  border-radius: 9px;
  box-shadow: 0 1px 5px #0005;
  :deep(.kit-image-container) {
    --kit-image-fade-duration: 0ms;
  }
  :deep(.kit-btn-content) {
    width: 100%;
    height: 100%;
    overflow: hidden;
    border-radius: inherit;
  }
  b {
    position: absolute;
    right: -5px;
    bottom: -6px;
    border-radius: 10px;
    padding: 2px 6px;
    background: #27324a;
    color: white;
  }
}
.jump {
  bottom: 24px;
  left: 50%;
  translate: -50% 0;
}
</style>

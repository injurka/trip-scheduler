<script setup lang="ts">
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { MapPhoto } from '../lib/map-photos'
import type { ImageViewerImage } from '~/components/01.kit/kit-image-viewer'
import { Icon } from '@iconify/vue'
import { LngLatBounds } from 'maplibre-gl'
import { KitImageViewer } from '~/components/01.kit/kit-image-viewer'
import { KitMap } from '~/components/01.kit/kit-map'
import { groupPhotos } from '../lib/map-photos'

interface Props {
  photos: MapPhoto[]
}

const props = defineProps<Props>()

const root = ref<HTMLElement>()
const groups = shallowRef<ReturnType<typeof groupPhotos>>([])
const selection = shallowRef<ImageViewerImage[]>([])
const visible = ref(false)
const index = ref(0)
let map: MapLibreMap | undefined

watch(() => props.photos, fit)

function vPosition(el: HTMLElement, { value }: { value: { x: number, y: number } }) {
  el.style.translate = `${value.x}px ${value.y}px`
}
function refresh() {
  const view = map

  if (view)
    groups.value = groupPhotos(props.photos, coords => view.project(coords))
}
function fit() {
  visible.value = false

  if (!map || !props.photos.length)
    return

  const bounds = new LngLatBounds()
  props.photos.forEach(photo => bounds.extend(photo.coords))
  map.fitBounds(bounds, { padding: { left: 40, right: 92, top: 50, bottom: 44 }, maxZoom: 16, duration: 0 })
  refresh()
}
function ready(view: MapLibreMap) {
  map = view
  map.on('move', refresh)
  fit()
}
async function open(images: ImageViewerImage[]) {
  if (map && document.fullscreenElement === map.getContainer())
    await document.exitFullscreen()

  selection.value = images
  index.value = 0
  visible.value = true
}

onMounted(() => root.value?.scrollIntoView({ block: 'nearest' }))
onBeforeUnmount(() => map?.off('move', refresh))
</script>

<template>
  <div ref="root" class="memories-map">
    <KitMap
      :center="photos[0].coords"
      height="clamp(300px, 46dvh, 420px)"
      :auto-pan="false"
      :fit-content="fit"
      fit-label="Показать все фотографии"
      @map-ready="ready"
    >
      <button
        v-for="group in groups"
        :key="String(group.cover.image.meta?.memoryId)"
        v-position="group"
        type="button"
        class="photo"
        :aria-label="`Открыть галерею · ${group.images.length}`"
        @click.stop="open(group.images)"
        @mousedown.stop
        @touchstart.stop
      >
        <Icon icon="mdi:image-outline" />
        <img
          v-if="group.cover.preview"
          :key="group.cover.preview"
          :src="group.cover.preview"
          alt=""
          loading="lazy"
          @error="($event.target as HTMLImageElement).hidden = true"
        >
        <Icon v-if="group.cover.image.mediaType === 'video'" class="play" icon="mdi:play-circle" />
        <strong v-if="group.images.length > 1">{{ group.images.length }}</strong>
      </button>
    </KitMap>
    <KitImageViewer
      v-if="visible"
      v-model:visible="visible"
      v-model:current-index="index"
      :images="selection"
    />
  </div>
</template>

<style scoped lang="scss">
.memories-map {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}

.photo {
  position: absolute;
  z-index: 3;
  top: -26px;
  left: -26px;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  padding: 0;
  background: #39404b;
  color: white;
  border: 3px solid white;
  border-radius: 14px;
  box-shadow: 0 2px 9px #0005;
  cursor: pointer;

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 11px;
  }

  .play {
    position: absolute;
    font-size: 24px;
    filter: drop-shadow(0 1px 3px #0009);
  }

  strong {
    position: absolute;
    top: -10px;
    right: -11px;
    min-width: 22px;
    padding: 0 5px;
    border-radius: 20px;
    background: #242832;
    border: 2px solid white;
    font: 700 12px/19px system-ui;
  }
}
</style>

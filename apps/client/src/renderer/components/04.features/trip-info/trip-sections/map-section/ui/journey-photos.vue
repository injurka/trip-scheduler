<script setup lang="ts">
import type { Map as LibreMap } from 'maplibre-gl'
import type { Row } from '../lib/journey'
import type { TripMedia } from '~/shared/types/models/trip'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitImageViewer } from '~/components/01.kit/kit-image-viewer'
import { tripMediaToViewerImage } from '~/components/03.domain/trip-info/lib/helpers'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'
import { useModuleStore } from '../../../composables/use-trip-info-module'
import { rowPoints } from '../lib/journey'

interface Props { map: LibreMap, camera: number, moving: boolean, rows: Row[], all: boolean }

const props = defineProps<Props>()
const emit = defineEmits<{ locations: [points: Row['points']], select: [item: Row['points'][number] | Row['routes'][number]] }>()

const router = useRouter()
const { routeGallery, memories, plan } = useModuleStore(['routeGallery', 'memories', 'plan'])

const index = ref(0)
const visible = ref(false)

const photos = computed(() => {
  const sources = new Map<string, { media: TripMedia, row?: Row }>()
  const byUrl = new Map(routeGallery.tripImages.map(m => [m.url, m]))

  function collect(row: Row) {
    for (const section of row.activity.sections ?? []) {
      if (section.type !== 'gallery')
        continue

      for (const url of section.imageUrls ?? []) {
        const media = byUrl.get(url)

        if (media)
          sources.set(media.id, { media, row })
      }
    }
  }

  props.rows.forEach(collect)

  for (const memory of memories.memories) {
    const row = props.rows.find(r => r.activity.id === memory.sourceActivityId)

    if (memory.image && (row || props.all))
      sources.set(memory.image.id, { media: memory.image, row })
  }

  return [...sources.values()].flatMap(({ media, row }) => {
    if (media.tripId !== plan.currentTripId || media.mediaType === 'video')
      return []

    const exact = [media.longitude, media.latitude]
    const coords = isValidCoordinate(exact) ? exact : row && rowPoints(row)[0]?.coordinates

    if (!coords)
      return []

    const approximate = exact !== coords
    const image = tripMediaToViewerImage(media)

    if (approximate)
      image.caption = `Примерно · по месту активности ${row?.activity.title ?? ''}`

    return [{ image, coords, approximate, row }]
  })
})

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
const target = computed(() => gallery.value[index.value]?.row)

watch(photos, items => emit('locations', items.map(({ image, coords }) => ({
  id: image.url,
  type: 'poi',
  coordinates: coords,
}))), { immediate: true })
watch(() => plan.currentTripId, (id) => {
  if (!id)
    return

  memories.fetchMemories(id)
  routeGallery.setTripId(id)
  void routeGallery.fetchTripImages()
}, { immediate: true })

function select() {
  const row = target.value

  if (row) {
    const item = row.routes[0] ?? row.points[0]

    if (item)
      emit('select', item)
    else void router.push({ query: { day: row.day.id, view: 'plan', activity: row.activity.id } })
  }

  visible.value = false
  gallery.value = []
}
</script>

<template>
  <template v-if="!moving">
    <KitBtn
      v-for="group in groups"
      :key="group.items[0].image.url"
      class="photo"
      :style="{ left: `${group.x}px`, top: `${group.y}px` }"
      size="xs"
      @click="gallery = group.items; index = 0; visible = true"
    >
      <KitImage :src="group.items[0].image.variants?.small || group.items[0].image.url" alt="Фото" object-fit="cover" />
      <b>{{ group.items.some(p => p.approximate) ? '~' : '' }}{{ group.items.length }}</b>
    </KitBtn>
  </template>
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
    {{ gallery[index]?.approximate ? 'Примерно · ' : '' }}{{ target.activity.title }} →
  </KitBtn>
</template>

<style scoped lang="scss">
.photo,
.jump {
  position: absolute;
  z-index: 6;
}
.photo {
  transform: translate(-50%, -145%);
  width: 42px;
  height: 42px;
  padding: 2px;
  background: white;
  :deep(.kit-btn-content) {
    width: 100%;
    height: 100%;
    overflow: hidden;
    border-radius: 6px;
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
  transform: translateX(-50%);
}
</style>

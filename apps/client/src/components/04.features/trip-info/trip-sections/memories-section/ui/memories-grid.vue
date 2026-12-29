<script setup lang="ts">
import type { GroupedMemory, MemoriesGridSize } from '../composables/use-memories-view'
import type { TripMedia } from '~/shared/types/models/trip'
import { Icon } from '@iconify/vue'
import { useIntersectionObserver, useResizeObserver } from '@vueuse/core'
import { computed, nextTick, onMounted, reactive, ref, useTemplateRef, watch } from 'vue'
import { KitImage } from '~/components/01.kit/kit-image'
import { isVideoMedia } from '~/components/03.domain/trip-info/lib/helpers'
import { memoryComment } from '../composables/use-memories-view'

interface Props {
  group: GroupedMemory
  lastViewedId?: string
  gridSize: MemoriesGridSize
  scrollRoot: HTMLElement | null
}

const props = defineProps<Props>()
defineEmits<{ clickImage: [id: string] }>()
defineExpose({ reveal })

const grid = useTemplateRef('grid')

const rows = ref<HTMLElement[]>([])
const columns = ref(0)
const visibleRows = reactive(new Set<number>())

const { isSupported } = useIntersectionObserver(rows, (entries) => {
  for (const entry of entries) {
    const row = Number(entry.target.getAttribute('data-row'))

    if (entry.isIntersecting)
      visibleRows.add(row)
    else
      visibleRows.delete(row)
  }
}, { root: () => props.scrollRoot, rootMargin: '400px 0px' })

const focusedRow = ref<number>()

const rowCount = computed(() => columns.value ? Math.ceil(props.group.items.length / columns.value) : 0)

watch(() => props.gridSize, measureColumns, { flush: 'post' })

// CSS owns the responsive breakpoints. Empty rows reserve the exact height even offscreen.
function measureColumns() {
  if (grid.value)
    columns.value = getComputedStyle(grid.value).gridTemplateColumns.split(' ').length
}
function rowItems(row: number) {
  if (isSupported.value && !visibleRows.has(row) && focusedRow.value !== row)
    return []

  return props.group.items.slice((row - 1) * columns.value, row * columns.value)
}
function preview(media: TripMedia) {
  const { poster, medium, small, large } = media.variants ?? {}

  if (isVideoMedia(media))
    return poster || medium || small

  return (props.gridSize === 'sm' && small) || medium || large || small || media.url
}
function scrollRowIntoView(target: HTMLElement) {
  const bounds = target.getBoundingClientRect()
  const { top, bottom } = props.scrollRoot?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight }
  const header = grid.value?.previousElementSibling?.getBoundingClientRect()

  if (bounds.top < Math.max(top, header?.bottom ?? 0) || bounds.bottom > bottom)
    target.scrollIntoView({ block: 'center', behavior: 'instant' })
}
async function reveal(index: number, focus: boolean) {
  measureColumns()

  if (!columns.value)
    return

  const row = Math.floor(index / columns.value) + 1
  await nextTick()
  const target = rows.value.find(el => Number(el.dataset.row) === row)

  if (!target)
    return

  scrollRowIntoView(target)

  if (focus) {
    // A keyboard jump can land in a row the intersection observer hasn't mounted yet.
    visibleRows.add(row)
    await nextTick()
    target.querySelector<HTMLElement>('[aria-current="true"]')?.focus({ preventScroll: true })
  }
}

useResizeObserver(grid, measureColumns)

onMounted(measureColumns)
</script>

<template>
  <div ref="grid" class="photos-grid" :class="`is-size-${gridSize}`">
    <div
      v-for="row in rowCount"
      :key="row"
      ref="rows"
      class="photo-row"
      :data-row="row"
      @focusin="focusedRow = row"
      @focusout="focusedRow = undefined"
    >
      <div
        v-for="(item, column) in rowItems(row)"
        :key="item.id"
        class="photo-card"
        :data-memory-id="item.id"
      >
        <KitImage
          v-if="preview(item.image)"
          :src="preview(item.image)"
          :thumbhash="item.image.variants?.thumbhash || item.image.metadata?.thumbhash"
          show-loading-indicator
          object-fit="cover"
          class="photo-img"
        />
        <span v-if="isVideoMedia(item.image)" class="video-badge" aria-hidden="true">
          <Icon icon="mdi:play" />
        </span>
        <button
          type="button"
          class="open-media"
          :aria-current="item.id === lastViewedId ? true : undefined"
          :aria-label="`${isVideoMedia(item.image) ? 'Видео' : 'Фото'} ${(row - 1) * columns + column + 1} из ${group.items.length}, ${group.title}${memoryComment(item) ? `, ${memoryComment(item)}` : ''}`"
          @click="$emit('clickImage', item.id)"
        />
        <div v-if="memoryComment(item) || item.rating" class="photo-overlay" aria-hidden="true">
          <Icon v-if="memoryComment(item)" class="overlay-icon" icon="mdi:comment-text-outline" />
          <div v-if="item.rating" class="overlay-rating">
            <Icon icon="mdi:star" class="rating-star" />
            <span>{{ item.rating }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.photos-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--cell-size, 190px), 1fr));
  gap: var(--grid-gap, 8px);
  grid-auto-rows: var(--cell-size, 190px);

  &.is-size-sm {
    --cell-size: 130px;
    --grid-gap: 6px;
  }

  &.is-size-md {
    --cell-size: 190px;
    --grid-gap: 8px;
  }

  &.is-size-lg {
    --cell-size: 290px;
    --grid-gap: 12px;
  }
}

.photo-row {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: inherit;
  grid-template-rows: minmax(0, 1fr);
  column-gap: inherit;
}

.open-media {
  position: absolute;
  inset: 0;
  z-index: 1;
  cursor: pointer;
  border-radius: inherit;
  background: transparent;
  border: none;

  &[aria-current='true'] {
    box-shadow:
      inset 0 0 0 2px var(--fg-accent-color),
      inset 0 0 0 4px var(--bg-primary-color);
  }

  &:focus-visible {
    outline: 3px solid var(--fg-accent-color);
    outline-offset: -3px;
  }
}

.video-badge {
  position: absolute;
  inset: 0;
  margin: auto;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  font-size: 1.6rem;
  border-radius: var(--r-full);
  color: white;
  background: rgb(0 0 0 / 55%);
}

.photo-card {
  position: relative;
  border-radius: var(--r-m);
  overflow: hidden;
  cursor: pointer;
  background-color: var(--bg-tertiary-color);
  scroll-margin-top: calc(var(--memories-group-header-top, 16px) + 80px);
  transition: transform 0.2s;

  &:focus-within .photo-overlay {
    opacity: 1;
  }

  @include hover {
    & {
      transform: scale(0.98);
      .photo-overlay {
        opacity: 1;
      }
    }
  }
}

.photo-img {
  width: 100%;
  height: 100%;
  display: block;
}

.photo-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.6) 0%, transparent 40%);
  opacity: 0;
  transition: opacity 0.2s;
  pointer-events: none;

  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding: 8px;

  @media (hover: none) {
    opacity: 1;
  }

  .photo-card:has(.image-load-status) & {
    padding-right: 42px;
  }
}

.overlay-icon {
  color: white;
  font-size: 1.1rem;
}

.overlay-rating {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: #fbbf24;
  font-size: 0.8rem;
  font-weight: 600;
  background: rgba(0, 0, 0, 0.45);
  padding: 2px 6px;
  border-radius: var(--r-full);
  margin-left: auto;

  .rating-star {
    font-size: 0.85rem;
  }
}

@media (max-width: 600px) {
  .photos-grid {
    &.is-size-sm {
      grid-template-columns: repeat(3, 1fr);
      grid-auto-rows: 110px;
      gap: 4px;
    }

    &.is-size-md {
      grid-template-columns: repeat(2, 1fr);
      grid-auto-rows: 140px;
      gap: 6px;
    }

    &.is-size-lg {
      grid-template-columns: 1fr;
      grid-auto-rows: 230px;
      gap: 10px;
    }
  }
}
</style>

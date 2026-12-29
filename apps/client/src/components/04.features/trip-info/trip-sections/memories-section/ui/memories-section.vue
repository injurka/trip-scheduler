<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { onKeyStroke, useIntersectionObserver, useScrollLock } from '@vueuse/core'
import { computed, onBeforeMount, onBeforeUnmount, ref, watch } from 'vue'
import { KitImageViewer, useImageViewer } from '~/components/01.kit/kit-image-viewer'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { useAppStore } from '~/shared/composables/use-store'
import { useMemoriesView } from '../composables/use-memories-view'
import MemoriesFilters from './memories-filters.vue'
import MemoriesGalleryStatus from './memories-gallery-status.vue'
import MemoriesGroup from './memories-group.vue'

const store = useModuleStore(['memories', 'plan'])
const appStore = useAppStore(['layout'])
const route = useRoute()
const router = useRouter()
const imageViewer = useImageViewer()
const isBodyScrollLocked = useScrollLock(typeof document !== 'undefined' ? document.body : null)
const isHtmlScrollLocked = useScrollLock(typeof document !== 'undefined' ? document.documentElement : null)

const { memories, isLoadingMemories } = storeToRefs(store.memories)
const { days } = storeToRefs(store.plan)

const {
  gridSize,
  filterDay,
  sortType,
  availableDays,
  sortOptions,
  groupedMemories,
  viewerImages,
  allFilteredMemories,
  visibleMemories,
  filterRating,
  hasMore,
  loadMore,
} = useMemoriesView(memories, days)

const { isHeaderVisible } = storeToRefs(appStore.layout)
const isFullscreen = ref(false)
const loadMoreTrigger = ref<HTMLElement | null>(null)
const isLoadingGallery = computed(() => isLoadingMemories.value && memories.value.length === 0)
const hasPhotos = computed(() => memories.value.some(memory => !!memory.imageId))

watch(isFullscreen, (val) => {
  isBodyScrollLocked.value = val
  isHtmlScrollLocked.value = val
})

function openViewer(memoryId: string) {
  const index = allFilteredMemories.value.findIndex(m => m.id === memoryId)

  if (index !== -1) {
    imageViewer.open(viewerImages.value, index)
  }
}
function getMatchedDay(date: string) {
  if (!date || date === 'no-date')
    return undefined

  return days.value.find(day => day.date?.slice(0, 10) === date)
}
function handleToggleFilterDay(date: string) {
  filterDay.value = filterDay.value === date ? 'all' : date
}
function handleGoToDayPlan(dayId: string) {
  isFullscreen.value = false
  const query = { ...route.query }
  delete query.section
  query.day = dayId
  router.push({ query })
}

onKeyStroke('Escape', (event) => {
  if (!event.defaultPrevented && !imageViewer.isOpen.value && isFullscreen.value) {
    isFullscreen.value = false
  }
})
useIntersectionObserver(loadMoreTrigger, (entries) => {
  const entry = entries.at(-1)

  if (entry?.isIntersecting && entry.target === loadMoreTrigger.value && hasMore.value) {
    loadMore()
  }
}, {
  rootMargin: '200px',
})

onBeforeUnmount(() => {
  isBodyScrollLocked.value = false
  isHtmlScrollLocked.value = false
})
onBeforeMount(() => {
  if (store.plan.currentTripId) {
    store.memories.fetchMemories(store.plan.currentTripId)
  }
})
</script>

<template>
  <Teleport to="body" :disabled="!isFullscreen">
    <div
      class="memories-section"
      :class="{ 'is-fullscreen': isFullscreen, 'is-header-hidden': !isHeaderVisible }"
    >
      <MemoriesFilters
        v-model:filter-day="filterDay"
        v-model:filter-rating="filterRating"
        v-model:sort-order="sortType"
        v-model:is-fullscreen="isFullscreen"
        v-model:grid-size="gridSize"
        :available-days="availableDays"
        :sort-options="sortOptions"
      />

      <div class="gallery-body" :aria-busy="isLoadingGallery">
        <Transition name="gallery-view">
          <MemoriesGalleryStatus
            v-if="isLoadingGallery || allFilteredMemories.length === 0"
            :loading="isLoadingGallery"
            :has-photos="hasPhotos"
          />

          <div v-else class="gallery-content">
            <MemoriesGroup
              v-for="group in groupedMemories"
              :key="group.date"
              :group="group"
              :matched-day="getMatchedDay(group.date)"
              :current-filter-day="filterDay"
              :grid-size="gridSize"
              @click-image="openViewer"
              @play-group="openViewer"
              @toggle-filter-day="handleToggleFilterDay"
              @go-to-day-plan="handleGoToDayPlan"
            />

            <!-- Порция может целиком попасть в свёрнутый день. Новый элемент заново проверит видимость. -->
            <div
              v-if="hasMore"
              :key="visibleMemories.length"
              ref="loadMoreTrigger"
              class="load-trigger"
            >
              <span class="loading-text">
                <Icon icon="mdi:loading" class="spin" />
                Загрузка фото...
              </span>
            </div>
          </div>
        </Transition>
      </div>

      <KitImageViewer
        v-if="imageViewer.isOpen.value"
        v-model:visible="imageViewer.isOpen.value"
        v-model:current-index="imageViewer.currentIndex.value"
        :images="viewerImages"
        :show-counter="true"
        :enable-thumbnails="true"
      />
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.memories-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 400px;
  --memories-group-header-top: calc(var(--header-height, 60px) + 12px);

  // Шапка уезжает вверх при скролле — не оставляем липкую плашку дня на её высоте.
  &:not(.is-fullscreen).is-header-hidden {
    --memories-group-header-top: calc(var(--safe-area-inset-top, 0px) + 12px);
  }

  &.is-fullscreen {
    position: fixed;
    inset: 0;
    top: var(--safe-area-inset-top, 0px);
    z-index: 995;
    background-color: var(--bg-primary-color);
    padding: 16px 24px;
    overflow-y: auto;
    // Keyboard-Aware: нижняя граница — край видимой области над клавиатурой
    bottom: var(--keyboard-inset-height, 0px);
    height: auto;
    --memories-group-header-top: 12px;

    @media (max-width: 768px) {
      padding: 12px 12px calc(12px + var(--safe-area-inset-bottom, 0px));
      --memories-group-header-top: 8px;
    }
  }
}

.gallery-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;

  > * {
    grid-area: 1 / 1;
  }
}

.gallery-view-leave-active {
  pointer-events: none;
}

@media (prefers-reduced-motion: no-preference) {
  .gallery-view-enter-active,
  .gallery-view-leave-active {
    transition: opacity 240ms ease;
  }

  .gallery-view-enter-from,
  .gallery-view-leave-to {
    opacity: 0;
  }
}

.gallery-content {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.load-trigger {
  min-height: 60px;
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  padding-bottom: 20px;
}

.loading-text {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--fg-tertiary-color);
  font-size: 0.9rem;
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>

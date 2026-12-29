<script setup lang="ts">
import { useEventListener, useScrollLock } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { useDialogHistory, waitForDialogHistory } from '~/components/01.kit/kit-dialog-with-close'
import { KitImageViewer } from '~/components/01.kit/kit-image-viewer'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { useAppStore } from '~/shared/composables/use-store'
import { useConnectivity } from '~/shared/lib/connectivity'
import { useGalleryViewer } from '../composables/use-gallery-viewer'
import { useMemoriesView } from '../composables/use-memories-view'
import MemoriesFilters from './memories-filters.vue'
import MemoriesGalleryStatus from './memories-gallery-status.vue'
import MemoriesGroup from './memories-group.vue'

interface Props {
  readonly?: boolean
}

defineProps<Props>()

const store = useModuleStore(['memories', 'plan'])
const appStore = useAppStore(['layout'])
const route = useRoute()
const router = useRouter()
const { isOnline } = useConnectivity()
const isBodyScrollLocked = useScrollLock(typeof document !== 'undefined' ? document.body : null)
const isHtmlScrollLocked = useScrollLock(typeof document !== 'undefined' ? document.documentElement : null)
const gallery = useTemplateRef('gallery')
const filters = useTemplateRef('filters')

const { memories, isLoadingMemories, hasMemoriesError } = storeToRefs(store.memories)
const { days, currentTripId } = storeToRefs(store.plan)

const {
  gridSize,
  filterDay,
  sortType,
  availableDays,
  sortOptions,
  groupedMemories,
  filterRating,
  hasMedia,
  resetFilters,
} = useMemoriesView(memories, days)
const {
  viewerOpen,
  viewerDay,
  nextViewerDay,
  viewerIndex,
  viewerImages,
  viewerDate,
  openViewer,
} = useGalleryViewer(groupedMemories)

const { isHeaderVisible } = storeToRefs(appStore.layout)
const isFullscreen = ref(false)

const isLoadingGallery = computed(() => !currentTripId.value || (isLoadingMemories.value && !hasMedia.value))

watch(currentTripId, () => {
  viewerOpen.value = false
  isFullscreen.value = false
  resetFilters()
  sortType.value = 'date-asc'
  loadGallery()
}, { immediate: true })
watch(isOnline, (online) => {
  if (online && store.memories.loadedTripId !== currentTripId.value)
    loadGallery()
})
watch(isFullscreen, (value) => {
  isBodyScrollLocked.value = value
  isHtmlScrollLocked.value = value
})
watch([filterDay, sortType, filterRating], () => {
  if (isFullscreen.value)
    gallery.value?.scrollTo({ top: 0, behavior: 'instant' })
  else if (gallery.value && gallery.value.getBoundingClientRect().top < 0)
    gallery.value.scrollIntoView({ block: 'start', behavior: 'instant' })
}, { flush: 'post' })

function loadGallery() {
  if (currentTripId.value)
    void store.memories.fetchMemories(currentTripId.value)
}
function getMatchedDay(date: string) {
  return days.value.find(day => day.date?.slice(0, 10) === date)
}
async function handleGoToDayPlan(dayId: string) {
  isFullscreen.value = false
  await waitForDialogHistory()
  const query = { ...route.query }
  delete query.section
  query.day = dayId
  await router.push({ query })
}

useDialogHistory('gallery-fullscreen', isFullscreen, {
  canClose: () => {
    if (!filters.value?.hasOpenMenu)
      return true

    filters.value.closeMenus()

    return false
  },
})
useEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.defaultPrevented && !filters.value?.hasOpenMenu && !viewerOpen.value && isFullscreen.value) {
    event.preventDefault()
    isFullscreen.value = false
  }
}, { capture: true })

onBeforeUnmount(() => {
  isBodyScrollLocked.value = false
  isHtmlScrollLocked.value = false
})
</script>

<template>
  <Teleport to="body" :disabled="!isFullscreen">
    <div
      ref="gallery"
      class="memories-section"
      :class="{ 'is-fullscreen': isFullscreen, 'is-header-hidden': !isHeaderVisible }"
    >
      <MemoriesFilters
        ref="filters"
        v-model:filter-day="filterDay"
        v-model:filter-rating="filterRating"
        v-model:sort-order="sortType"
        v-model:is-fullscreen="isFullscreen"
        v-model:grid-size="gridSize"
        :available-days="availableDays"
        :sort-options="sortOptions"
      />

      <div class="gallery-body" :aria-busy="isLoadingGallery">
        <MemoriesGalleryStatus
          v-if="isLoadingGallery || hasMemoriesError || !groupedMemories.length"
          :loading="isLoadingGallery"
          :error="hasMemoriesError"
          :has-media="hasMedia"
          :readonly="readonly"
          @retry="loadGallery"
          @reset="resetFilters"
        />

        <div v-else :key="currentTripId ?? undefined" class="gallery-content">
          <MemoriesGroup
            v-for="group in groupedMemories"
            :key="group.date"
            :group="group"
            :matched-day="getMatchedDay(group.date)"
            :current-filter-day="filterDay"
            :grid-size="gridSize"
            :scroll-root="isFullscreen ? gallery : null"
            @click-image="openViewer"
            @play-group="openViewer(group.items[0].id, group.date)"
            @toggle-filter-day="filterDay = filterDay === $event ? 'all' : $event"
            @go-to-day-plan="handleGoToDayPlan"
          />
        </div>
      </div>
    </div>
  </Teleport>

  <KitImageViewer
    v-if="viewerOpen"
    :key="viewerDay"
    v-model:visible="viewerOpen"
    v-model:current-index="viewerIndex"
    :images="viewerImages"
    enable-thumbnails
  >
    <template #counter>
      <span class="viewer-date">{{ viewerDate }}</span>
      {{ viewerIndex + 1 }} / {{ viewerImages.length }}
      <KitBtn
        v-if="nextViewerDay"
        class="viewer-next-day"
        size="sm"
        color="secondary"
        @click.stop="openViewer(nextViewerDay.items[0].id, nextViewerDay.date)"
      >
        Далее · {{ nextViewerDay.title }} →
      </KitBtn>
    </template>
  </KitImageViewer>
</template>

<style scoped lang="scss">
.memories-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 400px;
  scroll-margin-top: calc(var(--header-height, 60px) + 12px);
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

.gallery-content {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.viewer-date {
  margin-right: 10px;

  @media (max-width: 600px) {
    display: block;
    margin-right: 0;
    font-size: 0.75rem;
  }
}

.viewer-next-day {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
}
</style>

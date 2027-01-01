<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useEventListener, useScrollLock } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { useDialogHistory, waitForDialogHistory } from '~/components/01.kit/kit-dialog-with-close'
import { KitImageViewer } from '~/components/01.kit/kit-image-viewer'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { useAppStore } from '~/shared/composables/use-store'
import { useConnectivity } from '~/shared/lib/connectivity'
import { createGalleryState } from '../../../store/gallery-state'
import { useGalleryNavigation } from '../composables/use-gallery-navigation'
import { useGalleryViewer } from '../composables/use-gallery-viewer'
import { useMemoriesView } from '../composables/use-memories-view'
import MemoriesFilters from './memories-filters.vue'
import MemoriesGalleryStatus from './memories-gallery-status.vue'
import MemoriesGroup from './memories-group.vue'
import MemoriesQuickFilters from './memories-quick-filters.vue'
import MemoriesSidebar from './memories-sidebar.vue'
import MemoriesViewerDetails from './memories-viewer-details.vue'
import MemoriesViewerMap from './memories-viewer-map.vue'

interface Props {
  readonly?: boolean
}

defineOptions({ inheritAttrs: false })
defineProps<Props>()

const store = useModuleStore(['memories', 'plan', 'ui'])
const appStore = useAppStore(['layout'])
const route = useRoute()
const router = useRouter()
const { isOnline } = useConnectivity()
const isBodyScrollLocked = useScrollLock(typeof document !== 'undefined' ? document.body : null)
const isHtmlScrollLocked = useScrollLock(typeof document !== 'undefined' ? document.documentElement : null)
const gallery = useTemplateRef('gallery')
const filters = useTemplateRef('filters')
const content = useTemplateRef('content')
const dayRefs = useTemplateRef<InstanceType<typeof MemoriesGroup>[]>('dayRefs')

const session = store.ui.gallery
const isFullscreen = ref(false)
const mapOpen = ref(false)
const { memories, isLoadingMemories, hasMemoriesError } = storeToRefs(store.memories)
const { days, currentTripId } = storeToRefs(store.plan)

const {
  gridSize,
  filterDay,
  sortType,
  availableDays,
  selectedDay,
  sortOptions,
  groupedMemories,
  filterRating,
  videosOnly,
  withComment,
  withGeo,
  hasFilters,
  count,
  total,
  planByDate,
  orderedDays,
  previousDay,
  nextDay,
  hasMedia,
  resetFilters,
} = useMemoriesView(memories, days, session)
const {
  viewerOpen,
  viewerDay,
  nextViewerDay,
  viewerIndex,
  viewerImages,
  frame,
  openViewer,
} = useGalleryViewer(groupedMemories)
const {
  desktop,
  sidebarOpen,
  allCollapsed,
  lastFrame,
  toggleDay,
  toggleAll,
  jumpToDay,
  revealLastFrame,
} = useGalleryNavigation(
  session,
  groupedMemories,
  dayRefs,
  gallery,
  isFullscreen,
)

const { isHeaderVisible } = storeToRefs(appStore.layout)

const showSidebar = computed(() => desktop.value && sidebarOpen.value && hasMedia.value && !hasMemoriesError.value)
const collapseLabel = computed(() => allCollapsed.value ? 'Развернуть все' : 'Свернуть все')
const isLoadingGallery = computed(() => !currentTripId.value || (isLoadingMemories.value && !hasMedia.value))

watch(currentTripId, () => {
  viewerOpen.value = false
  isFullscreen.value = false

  if (currentTripId.value !== session.tripId)
    Object.assign(session, createGalleryState(currentTripId.value))

  loadGallery()
}, { immediate: true })
// Gallery days are calendar dates. The separate "day" query selects a plan UUID.
watch([currentTripId, () => route.query.galleryDay], ([, date], previous) => {
  if (date === undefined && previous?.[1] && route.query.section === 'gallery') {
    filterDay.value = 'all'

    return
  }

  if (typeof date !== 'string' || date === filterDay.value)
    return

  if (date !== 'no-date' && !isGalleryDate(date))
    return

  resetFilters()
  session.collapsedDays.delete(date)
  filterDay.value = date
}, { immediate: true })
// Keep a shared date link accurate without adding history entries for filter changes.
watch(filterDay, (day) => {
  if (route.query.section !== 'gallery' || !route.query.galleryDay || day === route.query.galleryDay)
    return

  void router.replace({ query: { ...route.query, galleryDay: day === 'all' ? undefined : day } })
})
watch(isOnline, (online) => {
  if (online && store.memories.loadedTripId !== currentTripId.value)
    loadGallery()
})
watch(isFullscreen, (value) => {
  isBodyScrollLocked.value = value
  isHtmlScrollLocked.value = value
})
watch(() => viewerOpen.value && frame.value?.memory.id, (id) => {
  mapOpen.value = false

  if (id)
    session.lastViewedId = id
})
watch(viewerOpen, async (open) => {
  if (open)
    return

  mapOpen.value = false
  await waitForDialogHistory()

  if (!viewerOpen.value && !viewerDay.value)
    await revealLastFrame(true)
})

function isGalleryDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false

  const date = new Date(value)

  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
}
function loadGallery() {
  if (currentTripId.value)
    void store.memories.fetchMemories(currentTripId.value)
}
async function handleGoToDayPlan(dayId: string) {
  if (viewerOpen.value) {
    viewerOpen.value = false
    await waitForDialogHistory()
  }

  isFullscreen.value = false
  await waitForDialogHistory()
  const query = { ...route.query }
  delete query.section
  delete query.galleryDay

  if (store.ui.activeView !== 'plan' || query.view)
    query.view = 'plan'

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
      :class="{ 'is-fullscreen': isFullscreen, 'is-header-hidden': !isHeaderVisible, 'has-sidebar': showSidebar }"
    >
      <MemoriesSidebar
        v-if="showSidebar"
        :days="orderedDays"
        :all="availableDays[0]"
        :content="content"
        :selected="filterDay"
        :scroll-root="isFullscreen ? gallery : null"
        @jump="jumpToDay"
        @close="sidebarOpen = false"
      />
      <div class="gallery-main">
        <MemoriesFilters
          ref="filters"
          v-model:filter-day="filterDay"
          v-model:filter-rating="filterRating"
          v-model:sort-order="sortType"
          v-model:is-fullscreen="isFullscreen"
          v-model:grid-size="gridSize"
          :available-days="availableDays"
          :sort-options="sortOptions"
        >
          <template #layout>
            <KitBtn
              v-if="desktop && !sidebarOpen && hasMedia"
              variant="text"
              size="sm"
              icon="mdi:page-layout-sidebar-left"
              aria-label="Показать панель дней"
              data-kit-tooltip="Показать панель дней"
              @click="sidebarOpen = true"
            />
            <button
              v-if="hasMedia"
              type="button"
              class="overview-toggle"
              :disabled="!groupedMemories.length"
              :class="{ 'has-day': filterDay !== 'all' }"
              :aria-label="collapseLabel"
              :data-kit-tooltip="collapseLabel"
              @click="toggleAll"
            >
              <Icon :icon="allCollapsed ? 'mdi:chevron-double-down' : 'mdi:chevron-double-up'" />
              <span>{{ collapseLabel }}</span>
            </button>
          </template>
        </MemoriesFilters>

        <MemoriesQuickFilters
          v-if="hasMedia && !hasMemoriesError"
          v-model:day="filterDay"
          v-model:rating="filterRating"
          v-model:video="videosOnly"
          v-model:comments="withComment"
          v-model:location="withGeo"
          :has-filters="hasFilters"
          :has-undated="availableDays.some(day => day.value === 'no-date')"
          :previous-day="previousDay"
          :next-day="nextDay"
          :count="count"
          :total="total"
          :can-resume="!!lastFrame"
          @reset="resetFilters"
          @resume="lastFrame && openViewer(lastFrame.id)"
        />

        <div class="gallery-body" :aria-busy="isLoadingGallery">
          <MemoriesGalleryStatus
            v-if="isLoadingGallery || hasMemoriesError || !groupedMemories.length"
            :loading="isLoadingGallery"
            :error="hasMemoriesError"
            :has-media="hasMedia"
            :empty-day="selectedDay?.total === 0 ? selectedDay.dateLabel : undefined"
            :readonly="readonly"
            @retry="loadGallery"
            @reset="resetFilters"
          />

          <div
            v-else
            :key="currentTripId ?? undefined"
            ref="content"
            class="gallery-content"
          >
            <MemoriesGroup
              v-for="group in groupedMemories"
              :key="group.date"
              ref="dayRefs"
              :group="group"
              :last-viewed-id="lastFrame?.date === group.date ? lastFrame.id : undefined"
              :is-collapsed="session.collapsedDays.has(group.date)"
              :matched-day="planByDate.get(group.date)"
              :current-filter-day="filterDay"
              :grid-size="gridSize"
              :scroll-root="isFullscreen ? gallery : null"
              @toggle="toggleDay(group.date)"
              @click-image="openViewer"
              @play-group="openViewer(group.items[0].id, group.date)"
              @toggle-filter-day="filterDay = filterDay === $event ? 'all' : $event"
              @go-to-day-plan="handleGoToDayPlan"
            />
          </div>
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
    :enable-keyboard="!mapOpen"
    enable-thumbnails
  >
    <template #counter>
      <span class="viewer-date">{{ frame?.date }}</span>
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
    <template #footer="{ transform }">
      <MemoriesViewerDetails
        v-if="frame && transform.scale <= 1"
        :memory="frame.memory"
        :day="planByDate.get(frame.day)"
        :time-zone="store.plan.trip?.timeZone"
        :has-thumbnails="viewerImages.length > 1"
        @map="mapOpen = true"
        @plan="handleGoToDayPlan"
      />
    </template>
  </KitImageViewer>
  <MemoriesViewerMap v-if="viewerOpen && frame" v-model:visible="mapOpen" :memory="frame.memory" />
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

.overview-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 34px;
  min-width: 32px;
  padding: 5px;
  color: var(--fg-secondary-color);
  background: transparent;
  border: none;
  border-radius: var(--r-m);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;

  &:disabled {
    visibility: hidden;
  }

  &:hover {
    color: var(--fg-primary-color);
    background-color: var(--bg-hover-color);
  }

  svg {
    font-size: 1.125rem;
  }

  @media (max-width: 1240px) {
    span {
      display: none;
    }
  }
}

@container gallery-filters (max-width: 910px) {
  .overview-toggle.has-day span {
    display: none;
  }
}

.gallery-main {
  container: gallery / inline-size;
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 12px;
}

.memories-section.has-sidebar {
  --panel-width: clamp(228px, 19vw, 292px);
  display: grid;
  align-content: start;
  grid-template-columns: var(--panel-width) minmax(0, 1fr);
  gap: 20px;
}

.memories-section.has-sidebar:not(.is-fullscreen) {
  // Use the available left gutter before narrowing the photo grid.
  margin-inline-start: calc(-1 * min(var(--panel-width) + 20px, max(0px, (100vw - 100%) / 2 - 32px)));
}

.gallery-content {
  min-width: 0;
  display: flex;
  flex-direction: column;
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

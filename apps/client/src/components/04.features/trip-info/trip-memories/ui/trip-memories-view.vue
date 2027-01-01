<script setup lang="ts">
import type { Time } from '@internationalized/date'
import type { ImageQuality } from '../composables/use-image-cacher'
import type { ImageViewerImage } from '~/components/01.kit/kit-image-viewer'
import type { Activity } from '~/shared/types/models/activity'
import { Icon } from '@iconify/vue'
import { onKeyStroke, useDropZone, useFileDialog, useScrollLock } from '@vueuse/core'
import { KitDialogMount } from '~/components/01.kit/kit-dialog-with-close'
import { useDialogHistory } from '~/components/01.kit/kit-dialog-with-close/composables/use-dialog-history'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { AsyncStateWrapper } from '~/components/02.shared/async-state-wrapper'
import { getTagInfo } from '~/components/03.domain/trip-info/lib/helpers'
import { DayTrackDrawer } from '~/components/04.features/day-track-player'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { ETripMemoriesKeys } from '~/components/04.features/trip-info/trip-memories/store/trip-memories.store'
import { useRequestError } from '~/plugins/request'
import { useDisplay } from '~/shared/composables/use-display'
import { useFullscreenBackground } from '~/shared/composables/use-fullscreen-background'
import { useNotificationStore } from '~/shared/store/notification.store'
import { useImageCacher } from '../composables/use-image-cacher'
import { useTripMemoriesVault } from '../composables/use-trip-memories-vault'
import { getTimelineGroupKey, resolveMemoryImageSource } from '../lib'
import AddActivityDialog from './dialogs/add-activity-dialog.vue'
import AddNoteDialog from './dialogs/add-note-dialog.vue'
import GenerateMemoriesDialog from './dialogs/generate-memories-dialog.vue'
import MemoriesList from './memories-list.vue'
import DownloadStatusBanner from './state/download-status-banner.vue'
import MemoriesEmpty from './state/memories-empty.vue'
import MemoriesError from './state/memories-error.vue'
import MemoriesSkeleton from './state/memories-skeleton.vue'

const { mdAndUp } = useDisplay()
const { ui, memories, plan: tripData } = useModuleStore(['ui', 'memories', 'plan'])
const { open: openFileDialog, onChange, reset } = useFileDialog({ accept: '*', multiple: true })
const fetchError = useRequestError(ETripMemoriesKeys.FETCH)
const notificationStore = useNotificationStore()
const confirm = useConfirm()
const {
  vaultStore,
  handleDownloadVault,
  isNative,
  syncState,
} = useTripMemoriesVault()
const imageCacher = useImageCacher()
const isBodyScrollLocked = useScrollLock(typeof document !== 'undefined' ? document.body : null)
const isHtmlScrollLocked = useScrollLock(typeof document !== 'undefined' ? document.documentElement : null)

const {
  memoriesForSelectedDay,
  getProcessingMemories,
  isLoadingMemories,
} = storeToRefs(memories)
const { areAllMemoryGroupsCollapsed, isViewMode, activeView, isMemoriesTrackPlayerOpen } = storeToRefs(ui)
const { getActivitiesForSelectedDay, getSelectedDay } = storeToRefs(tripData)
const dropZoneRef = ref<HTMLDivElement | null>(null)

const { isOverDropZone } = useDropZone(dropZoneRef, { onDrop })

const { timelineGroupsForSelectedDay: timelineGroups } = storeToRefs(memories)
const cacheQualityOptions = [
  { label: 'Кеш: Низкое', value: 'small', icon: 'mdi:image-size-select-small' },
  { label: 'Кеш: Среднее', value: 'medium', icon: 'mdi:image-size-select-actual' },
  { label: 'Кеш: Высокое', value: 'large', icon: 'mdi:image-size-select-large' },
  { label: 'Кеш: Оригинал', value: 'original', icon: 'mdi:image-outline' },
]
const isFullScreen = ref(false)
const isGenerateDialogVisible = ref(false)
const isAddNoteDialogVisible = ref(false)
const isAddActivityDialogVisible = ref(false)
const isNotifyLoading = ref(false)
// ─── Маршрут подвижности дня ──────────────────────────────────────────────────
// Открытие плеера держим в ui-сторе, а не локально: смена дня перемонтирует
// TripMemoriesView (в trip-info.vue блок `<div :key="currentDayId">`), и локальный
// ref сбрасывался — карта закрывалась прямо при переключении дня.

const DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/

const isProcessing = computed(() => getProcessingMemories.value.length > 0)
const memoriesData = computed(() => {
  if (memoriesForSelectedDay.value.length > 0 || isProcessing.value)
    return memoriesForSelectedDay.value

  return null
})
const galleryImages = computed<ImageViewerImage[]>(() => {
  const currentDayId = getSelectedDay.value?.id

  return memoriesForSelectedDay.value
    .filter(memory => memory.image)
    .map((memory) => {
      const image = memory.image!
      const { url, variants } = resolveMemoryImageSource(
        image,
        vaultStore,
        tripData.currentTripId,
        currentDayId,
      )
      const isVideo = image.mediaType === 'video' || /\.(?:mp4|webm|mov|mkv|avi|ogg|quicktime)$/i.test(image.url)
      const mediaType: 'video' | 'image' = isVideo ? 'video' : 'image'
      const meta = {
        ...image.metadata,
        mediaType,
        latitude: image.latitude,
        longitude: image.longitude,
        takenAt: image.takenAt,
        width: image.width,
        height: image.height,
        imageId: image.id,
        memoryId: memory.id,
      }

      return {
        url,
        variants,
        mediaType,
        alt: memory.comment || (isVideo ? 'Trip Video' : 'Trip Image'),
        caption: memory.comment ?? null,
        meta,
      }
    })
})
const allMemoryGroupKeys = computed(() =>
  timelineGroups.value.map(getTimelineGroupKey))
const allMemoryBlocksCollapsed = computed(() =>
  areAllMemoryGroupsCollapsed.value(allMemoryGroupKeys.value))
const collapseMemoriesIcon = computed(() =>
  allMemoryBlocksCollapsed.value ? 'mdi:chevron-double-down' : 'mdi:chevron-double-up')
const cachingPercent = computed(() => {
  const total = Math.max(1, imageCacher.totalToCache.value)

  return Math.round((imageCacher.cachedCount.value / total) * 100)
})
const importOptions = computed(() => {
  const existingSourceIds = new Set(memories.memories.map(m => m.sourceActivityId).filter(Boolean))

  return getActivitiesForSelectedDay.value
    .filter(act => !existingSourceIds.has(act.id))
    .map(activity => ({
      value: activity,
      label: `${activity.startTime} - ${activity.title}`,
      icon: getTagInfo(activity.tag)?.icon,
    }))
})
/**
 * Дни поездки: плеер «Маршрут дня» ограничен ими, а смена дня внутри плеера
 * переключает выбранный день секции. Без этого плеер менял только свою дату —
 * воспоминания оставались на прежнем дне, и фото на карте не обновлялись.
 * Берём только валидные YYYY-MM-DD — битая дата ломает запрос dayUtc на сервере.
 */
const tripDayDates = computed(() =>
  Array.from(new Set((tripData.getAllDays ?? [])
    .map(day => day.date?.split('T')[0])
    .filter((date): date is string => !!date && DAY_REGEX.test(date)))).sort())
/** Дата выбранного дня для плеера; невалидную не пропускаем */
const playerDayUtc = computed<string | undefined>(() => {
  const date = getSelectedDay.value?.date

  if (!date)
    return undefined

  const datePart = date.split('T')[0]

  return DAY_REGEX.test(datePart) ? datePart : undefined
})

watch(() => ui.quickAction, async (action) => {
  if (action === 'note' && !ui.isViewMode) {
    await nextTick()
    ui.quickAction = null
    isAddNoteDialogVisible.value = true
  }
}, { immediate: true })
watch(isFullScreen, (val) => {
  isBodyScrollLocked.value = val
  isHtmlScrollLocked.value = val
})

function onDrop(files: File[] | null) {
  if (!files || activeView.value !== 'memories' || isViewMode.value)
    return

  const mediaFiles = files.filter(file => file.type.startsWith('image/') || file.type.startsWith('video/'))

  if (mediaFiles.length > 0)
    memories.enqueueFilesForUpload(mediaFiles)
}
function handleToggleAllMemories() {
  ui.toggleAllMemoryGroups(allMemoryGroupKeys.value)
}
function handleCacheAll(quality: string | number | object | symbol) {
  void imageCacher.startCaching(galleryImages.value, memories.memories, quality as ImageQuality)
}
function toggleFullScreen() {
  isFullScreen.value = !isFullScreen.value
}
function handleAddTextNote() {
  isAddNoteDialogVisible.value = true
}
function handleAddActivity() {
  isAddActivityDialogVisible.value = true
}
function handleSaveNote(text: string, time: Time) {
  if (!tripData.currentTripId || !getSelectedDay.value?.date)
    return

  const datePart = getSelectedDay.value.date.split('T')[0]
  const h = time.hour.toString().padStart(2, '0')
  const m = time.minute.toString().padStart(2, '0')
  memories.createMemory({
    tripId: tripData.currentTripId,
    comment: text,
    timestamp: `${datePart}T${h}:${m}:00.000Z`,
  })
}
function handleSaveActivity(title: string, time: Time) {
  if (!tripData.currentTripId || !getSelectedDay.value?.date)
    return

  const datePart = getSelectedDay.value.date.split('T')[0]
  const h = time.hour.toString().padStart(2, '0')
  const m = time.minute.toString().padStart(2, '0')
  memories.createMemory({
    tripId: tripData.currentTripId,
    title,
    timestamp: `${datePart}T${h}:${m}:00.000Z`,
  })
}
function handleImport(activity: Activity) {
  if (activity)
    memories.importActivityFromPlan(activity)
}
function handlePlayerDayChange(day: string) {
  const target = (tripData.getAllDays ?? []).find(d => d.date?.split('T')[0] === day)

  if (target && target.id !== tripData.currentDayId)
    tripData.setCurrentDay(target.id)
}
async function handleNotifyParticipants() {
  if (!tripData.currentTripId || !getSelectedDay.value)
    return

  const isConfirmed = await confirm({
    title: 'Уведомить участников?',
    description: 'Push-уведомления будут отправлены всем участникам поездки.',
    confirmText: 'Отправить',
    type: 'default',
  })

  if (!isConfirmed)
    return

  isNotifyLoading.value = true

  try {
    await notificationStore.notifyAboutMemoryUpdate(tripData.currentTripId, getSelectedDay.value.id)
  }
  finally {
    isNotifyLoading.value = false
  }
}

useDialogHistory('memories-fullscreen', isFullScreen)
useFullscreenBackground(isFullScreen)
onKeyStroke('Escape', (e) => {
  if (isFullScreen.value && !isAddNoteDialogVisible.value && !isAddActivityDialogVisible.value && !isGenerateDialogVisible.value && !isMemoriesTrackPlayerOpen.value) {
    e.preventDefault()
    isFullScreen.value = false
  }
})
onChange((files) => {
  if (!files || files.length === 0)
    return

  memories.enqueueFilesForUpload(Array.from(files))
  reset()
})

onBeforeUnmount(() => {
  isBodyScrollLocked.value = false
  isHtmlScrollLocked.value = false
})
</script>

<template>
  <Teleport to="body" :disabled="!isFullScreen">
    <div ref="dropZoneRef" class="memories-view" :class="{ 'is-fullscreen-mode': isFullScreen }">
      <DownloadStatusBanner :progress="syncState" />

      <div class="divider-with-action">
        <KitDivider
          v-if="!isFullScreen"
          :is-loading="isLoadingMemories || memories.isCreatingMemory || memories.isMutateMemory"
        />
        <div class="controls-wrapper">
          <KitTooltip v-if="!isViewMode && getSelectedDay?.date" text="Создать воспоминания по рассказу">
            <button class="control-btn" aria-label="Создать воспоминания по рассказу" @click="isGenerateDialogVisible = true">
              <Icon icon="mdi:auto-fix" />
            </button>
          </KitTooltip>
          <template v-if="isNative">
            <KitTooltip
              v-if="memoriesForSelectedDay.some(memory => memory.image)"
              :text="syncState.isDownloading ? 'Скачивание...' : 'Скачать оригиналы воспоминаний на устройство'"
            >
              <button
                class="control-btn sync-btn"
                aria-label="Скачать оригиналы воспоминаний на устройство"
                :class="{ 'is-active': syncState.isDownloading }"
                :disabled="syncState.isDownloading"
                @click="handleDownloadVault"
              >
                <Icon
                  :icon="syncState.isDownloading ? 'mdi:loading' : 'mdi:download-network-outline'"
                  :class="{ spin: syncState.isDownloading }"
                />
              </button>
            </KitTooltip>
          </template>

          <KitTooltip
            v-if="memoriesForSelectedDay.length > 0"
            :text="imageCacher.isCaching.value ? `Кеширование (${cachingPercent}%). Нажмите для остановки` : 'Сохранить фото страницы для просмотра офлайн'"
          >
            <button
              v-if="imageCacher.isCaching.value"
              class="control-btn cache-btn is-active"
              @click="imageCacher.stopCaching()"
            >
              <div class="progress-circle-wrapper">
                <svg class="progress-circle" viewBox="0 0 36 36">
                  <path
                    class="circle-bg"
                    d="M18 2.0845
                    a 15.9155 15.9155 0 0 1 0 31.831
                    a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    class="circle"
                    :stroke-dasharray="`${cachingPercent}, 100`"
                    d="M18 2.0845
                    a 15.9155 15.9155 0 0 1 0 31.831
                    a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <span class="progress-text">{{ cachingPercent }}</span>
              </div>
            </button>
            <KitDropdown
              v-else
              :items="cacheQualityOptions"
              @update:model-value="handleCacheAll"
            >
              <template #trigger>
                <button class="control-btn cache-btn" aria-label="Сохранить фото страницы офлайн">
                  <Icon icon="mdi:download-box-outline" />
                </button>
              </template>
            </KitDropdown>
          </KitTooltip>

          <KitTooltip text="Маршрут дня (подвижность)">
            <button
              class="control-btn track-route-btn"
              :class="{ 'is-active': isMemoriesTrackPlayerOpen }"
              @click="ui.toggleMemoriesTrackPlayer()"
            >
              <Icon icon="mdi:map-marker-path" />
            </button>
          </KitTooltip>

          <KitTooltip v-if="!isViewMode && memoriesForSelectedDay.length > 0" text="Уведомить участников">
            <button
              class="control-btn notify-btn"
              :class="{ 'is-loading': isNotifyLoading }"
              :disabled="isNotifyLoading"
              @click="handleNotifyParticipants"
            >
              <Icon
                :icon="isNotifyLoading ? 'mdi:loading' : 'mdi:bell-ring-outline'"
                :class="{ spin: isNotifyLoading }"
              />
            </button>
          </KitTooltip>

          <KitTooltip v-if="mdAndUp && memoriesForSelectedDay.length > 0" :text="isFullScreen ? 'Свернуть' : 'На весь экран'">
            <button
              class="control-btn fullscreen-btn"
              :class="{ 'is-active': isFullScreen }"
              @click="toggleFullScreen"
            >
              <Icon :icon="isFullScreen ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'" />
            </button>
          </KitTooltip>

          <KitTooltip v-if="allMemoryGroupKeys.length > 0" :text="allMemoryBlocksCollapsed ? 'Развернуть все группы' : 'Свернуть все группы'">
            <button
              class="control-btn collapse-btn"
              @click="handleToggleAllMemories"
            >
              <Icon :icon="collapseMemoriesIcon" />
            </button>
          </KitTooltip>
        </div>
      </div>

      <div class="memories-content-scroll">
        <AsyncStateWrapper
          class="async-wrapper"
          :loading="isLoadingMemories && !isProcessing && !memoriesData"
          :error="fetchError"
          :data="memoriesData"
          :retry-handler="() => memories.fetchMemories(tripData.currentTripId!)"
        >
          <template #loading>
            <MemoriesSkeleton />
          </template>

          <template #error="{ error, retry }">
            <MemoriesError :error="error" :retry="retry" />
          </template>

          <template #success>
            <MemoriesList
              :memories="memoriesForSelectedDay"
              :gallery-images="galleryImages"
              :import-options="importOptions"
              :is-view-mode="isViewMode"
              :is-processing="isProcessing"
              :processing-memories="getProcessingMemories"
              :is-full-screen="isFullScreen"
              @upload="openFileDialog"
              @add-note="handleAddTextNote"
              @add-activity="handleAddActivity"
              @import="handleImport"
            />
          </template>

          <template #empty>
            <MemoriesEmpty
              :is-view-mode="isViewMode"
              :import-options="importOptions"
              @upload="openFileDialog"
              @add-note="handleAddTextNote"
              @add-activity="handleAddActivity"
              @import="handleImport"
            />
          </template>
        </AsyncStateWrapper>

        <div v-if="isOverDropZone && !isViewMode" class="drop-overlay">
          <div class="drop-overlay-content">
            <Icon icon="mdi:upload-multiple" />
            <span>Отпустите, чтобы загрузить</span>
          </div>
        </div>
      </div>

      <KitDialogMount :open="isGenerateDialogVisible">
        <GenerateMemoriesDialog
          v-if="getSelectedDay"
          v-model:visible="isGenerateDialogVisible"
          :day-id="getSelectedDay.id"
          :existing="memoriesForSelectedDay"
          :trip-title="tripData.trip?.title"
          :day-title="getSelectedDay.title"
          @saved="memories.memories = $event"
        />
      </KitDialogMount>

      <AddNoteDialog
        v-model:visible="isAddNoteDialogVisible"
        @save="handleSaveNote"
      />

      <AddActivityDialog
        v-model:visible="isAddActivityDialogVisible"
        @save="handleSaveActivity"
      />

      <DayTrackDrawer
        :trip-id="tripData.currentTripId || undefined"
        :open="isMemoriesTrackPlayerOpen"
        :day-utc="playerDayUtc"
        mode="memories"
        :day-dates="tripDayDates"
        :show-today-button="false"
        :memories="memoriesForSelectedDay"
        :gallery-images="galleryImages"
        @close="ui.closeMemoriesTrackPlayer()"
        @day-change="handlePlayerDayChange"
      />
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.memories-view {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  position: relative;

  &.is-fullscreen-mode {
    position: fixed;
    inset: 0;
    z-index: 995;
    background-color: var(--bg-primary-color);
    overflow-y: auto;
    padding: calc(8px + var(--safe-area-inset-top, 0px)) calc(8px + var(--safe-area-inset-right, 0px))
      calc(8px + var(--safe-area-inset-bottom, 0px)) calc(8px + var(--safe-area-inset-left, 0px));

    .divider-with-action {
      z-index: 20;
      flex: 0 0 40px;
      margin-bottom: -40px;
      justify-content: flex-end;
      pointer-events: none;
    }

    .controls-wrapper > * {
      pointer-events: auto;
    }

    .memories-content-scroll {
      min-height: 0;
      padding-top: 40px;
    }
  }
}

.divider-with-action {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  min-height: 40px;

  :deep(.divider) {
    flex-grow: 1;
  }
}

.controls-wrapper {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.control-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: var(--r-s);
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  color: var(--fg-secondary-color);
  cursor: pointer;
  font-size: 1.1rem;
  transition: all 0.2s ease;

  &:hover:not(:disabled) {
    background-color: var(--bg-hover-color);
    border-color: var(--border-primary-color);
    color: var(--fg-primary-color);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &.is-active {
    background-color: color-mix(in srgb, var(--fg-accent-color) 15%, transparent);
    color: var(--fg-accent-color);
    border-color: var(--fg-accent-color);
  }
}

.memories-content-scroll {
  flex-grow: 1;
  position: relative;
  overflow-y: auto;
}

.async-wrapper {
  height: 100%;
}

.drop-overlay {
  position: absolute;
  inset: 0;
  background-color: color-mix(in srgb, var(--fg-accent-color) 10%, transparent);
  border: 2px dashed var(--fg-accent-color);
  border-radius: var(--r-l);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10;
  pointer-events: none;
}

.drop-overlay-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  color: var(--fg-accent-color);
  font-size: 1.1rem;
  font-weight: 600;

  .iconify {
    font-size: 3rem;
  }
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

.progress-circle-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
}

.progress-circle {
  width: 24px;
  height: 24px;
  transform: rotate(-90deg);

  .circle-bg {
    fill: none;
    stroke: var(--bg-hover-color);
    stroke-width: 3;
  }

  .circle {
    fill: none;
    stroke: var(--fg-accent-color);
    stroke-width: 3;
    stroke-linecap: round;
    transition: stroke-dasharray 0.3s ease;
  }
}

.progress-text {
  position: absolute;
  font-size: 0.55rem;
  font-weight: 600;
  color: var(--fg-accent-color);
}
</style>

<script setup lang="ts">
import type { IProcessingMemory } from '../types'
import type { ImageViewerImage } from '~/components/01.kit/kit-image-viewer'
import type { IMemory } from '~/components/03.domain/trip-info/models/types'
import type { Activity } from '~/shared/types/models/activity'
import { Icon } from '@iconify/vue'
import { useMediaQuery } from '@vueuse/core'
import { KitBottomSheet } from '~/components/01.kit/kit-bottom-sheet'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { locatePhotos } from '../lib/map-photos'
import MemoriesMap from './memories-map.vue'
import ProcessingQueue from './processing/processing-queue.vue'
import UploadingIndicator from './processing/uploading-indicator.vue'
import MemoriesTimeline from './timeline/memories-timeline.vue'

interface Props {
  memories: IMemory[]
  galleryImages: ImageViewerImage[]
  importOptions: { value: Activity, label: string, icon?: string }[]
  isViewMode: boolean
  isProcessing: boolean
  processingMemories: IProcessingMemory[]
  isFullScreen?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  isFullScreen: false,
})
const emit = defineEmits<{
  (e: 'upload'): void
  (e: 'addNote'): void
  (e: 'addActivity'): void
  (e: 'import', activity: Activity): void
}>()

const { memories: memoriesStore } = useModuleStore(['memories'])
const isMobile = useMediaQuery('(max-width: 768px)')

const { memoriesToProcess } = storeToRefs(memoriesStore)
const isMapVisible = ref(false)
const showImportSheet = ref(false)

const photos = computed(() => locatePhotos(props.galleryImages))

const mapPreviews = computed(() => {
  const covers = photos.value.filter(photo => photo.preview)

  if (covers.length <= 3)
    return covers

  return [covers[0], covers[Math.floor(covers.length / 2)], covers[covers.length - 1]]
})

function handleImportSelect(activity: Activity) {
  emit('import', activity)
  showImportSheet.value = false
}
</script>

<template>
  <div class="memories-list" :class="{ 'fullscreen-layout': isFullScreen }">
    <div v-if="!isViewMode" class="upload-section">
      <div class="panel-header">
        <span class="panel-title">Добавить в этот день</span>
        <Icon icon="mdi:plus" class="panel-header-icon" aria-hidden="true" />
      </div>

      <button class="upload-button" :disabled="isProcessing" @click="emit('upload')">
        <Icon :icon="isProcessing ? 'mdi:loading' : 'mdi:camera-outline'" class="upload-icon" :class="{ spin: isProcessing }" />
        <span>{{ isProcessing ? `Загрузка (${processingMemories.length})...` : 'Загрузить медиа' }}</span>
      </button>

      <div class="secondary-actions-group">
        <button class="secondary-action-btn" @click="emit('addActivity')">
          <Icon icon="mdi:calendar-plus-outline" class="action-icon" />
          <span>Активность</span>
        </button>

        <button class="secondary-action-btn" @click="emit('addNote')">
          <Icon icon="mdi:notebook-edit-outline" class="action-icon" />
          <span>Заметка</span>
        </button>

        <template v-if="isMobile">
          <button
            class="secondary-action-btn"
            :disabled="importOptions.length === 0"
            @click="showImportSheet = true"
          >
            <Icon icon="mdi:file-import-outline" class="action-icon" />
            <span>Из плана</span>
          </button>

          <KitBottomSheet
            v-model="showImportSheet"
            title="Импорт из плана"
          >
            <div class="import-sheet-list">
              <button
                v-for="item in importOptions"
                :key="String(item.value)"
                class="import-sheet-item"
                @click="handleImportSelect(item.value)"
              >
                <span class="import-sheet-item-icon-wrap">
                  <Icon v-if="item.icon" :icon="item.icon" />
                </span>
                <span class="import-sheet-item-label">{{ item.label }}</span>
              </button>
            </div>
          </KitBottomSheet>
        </template>

        <KitDropdown
          v-else
          :items="importOptions"
          align="end"
          @update:model-value="emit('import', $event)"
        >
          <template #trigger>
            <button class="secondary-action-btn" :disabled="importOptions.length === 0">
              <Icon icon="mdi:file-import-outline" class="action-icon" />
              <span>Из плана</span>
            </button>
          </template>
        </KitDropdown>
      </div>
    </div>

    <UploadingIndicator
      v-if="isProcessing"
      :processing-memories="processingMemories"
      @cancel="memoriesStore.cancelMemoryUpload"
      @retry="memoriesStore.retryMemoryUpload"
      @remove="memoriesStore.removeProcessingMemory"
      @retry-all="memoriesStore.retryAllFailedUploads"
    />

    <ProcessingQueue v-if="!isViewMode && memoriesToProcess.length > 0" />

    <div v-if="memories.length" class="day-timeline">
      <MemoriesTimeline
        :is-view-mode="isViewMode"
        :gallery-images="galleryImages"
        :is-full-screen="isFullScreen"
      />

      <section v-if="photos.length" class="day-map">
        <button
          class="map-toggle"
          type="button"
          :aria-expanded="isMapVisible"
          @click="isMapVisible = !isMapVisible"
        >
          <Icon class="map-icon" icon="mdi:map-outline" />
          Карта дня
          <span class="map-count">
            <Icon icon="mdi:image-multiple-outline" />
            <span aria-label="Медиа с геометками">{{ photos.length }}</span>
          </span>
          <span class="map-previews" aria-hidden="true">
            <img
              v-for="photo in mapPreviews"
              :key="String(photo.image.meta?.memoryId)"
              :src="photo.preview"
              alt=""
              loading="lazy"
              @error="($event.target as HTMLImageElement).hidden = true"
            >
          </span>
          <Icon class="map-chevron" :icon="isMapVisible ? 'mdi:chevron-up' : 'mdi:chevron-down'" />
        </button>
        <MemoriesMap v-if="isMapVisible" :photos="photos" />
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.memories-list {
  display: flex;
  flex-direction: column;
  gap: 32px;
  margin-bottom: 16px;

  &.fullscreen-layout {
    gap: 48px;
    max-width: 90%;
    margin: 0 auto;
    width: 100%;
  }
}

.upload-section {
  display: flex;
  flex-direction: column;
  padding: 16px 20px;
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-l);
  border: 1px solid var(--border-secondary-color);
  margin-top: 16px;

  @include media-down(sm) {
    padding: 14px 14px 12px;
  }

  .fullscreen-layout & {
    max-width: 1200px;
    width: 100%;
    margin: 16px auto;
  }
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.panel-title {
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--fg-primary-color);
  letter-spacing: -0.01em;
}

.panel-header-icon {
  font-size: 1.15rem;
  color: var(--fg-secondary-color);
  opacity: 0.6;
}

.upload-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: 100%;
  padding: 13px 18px;
  min-height: 48px;
  border-radius: var(--r-m);
  cursor: pointer;
  background-color: rgba(var(--fg-accent-color-rgb, 255, 136, 86), 0.08);
  border: 1px solid rgba(var(--fg-accent-color-rgb, 255, 136, 86), 0.35);
  color: var(--fg-primary-color);
  font-size: 0.95rem;
  font-weight: 600;
  font-family: inherit;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    transform 0.1s ease;
  white-space: nowrap;

  .upload-icon {
    font-size: 1.35rem;
    color: var(--fg-accent-color);
    flex-shrink: 0;
  }

  &:hover:not(:disabled) {
    background-color: rgba(var(--fg-accent-color-rgb, 255, 136, 86), 0.16);
    border-color: var(--fg-accent-color);
  }

  &:active:not(:disabled) {
    transform: scale(0.99);
  }

  &:disabled {
    cursor: wait;
    opacity: 0.7;
  }
}

.secondary-actions-group {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 10px;
  width: 100%;
}

.secondary-action-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  min-height: 54px;
  padding: 10px 6px;
  border-radius: var(--r-m);
  background-color: transparent;
  border: 1px solid transparent;
  color: var(--fg-primary-color);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    transform 0.1s ease;
  font-size: 0.8rem;
  font-weight: 500;
  font-family: inherit;
  line-height: 1.2;
  white-space: nowrap;

  .action-icon {
    font-size: 1.35rem;
    color: var(--fg-primary-color);
    transition: transform 0.15s ease;
  }

  &:hover:not(:disabled) {
    background-color: var(--bg-hover-color);
    border-color: var(--border-secondary-color);

    .action-icon {
      transform: translateY(-1px);
    }
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
    background-color: var(--bg-tertiary-color);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.import-sheet-list {
  display: flex;
  flex-direction: column;
  padding: 8px 0 16px;
}

.import-sheet-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px;
  background: transparent;
  border: none;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.15s ease;
  width: 100%;

  &:hover,
  &:active {
    background-color: var(--bg-hover-color);
  }

  &-icon-wrap {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: var(--r-s);
    background-color: var(--bg-secondary-color);
    color: var(--fg-secondary-color);
    font-size: 1.2rem;
    flex-shrink: 0;
  }

  &-label {
    flex-grow: 1;
    font-size: 0.95rem;
    color: var(--fg-primary-color);
    line-height: 1.4;
    text-align: left;
  }
}

.memories-list:has(.day-map) {
  margin-bottom: 0;
}

.day-timeline {
  padding-left: 6px;

  .fullscreen-layout & {
    padding-left: 14px;
  }
}

.day-map {
  container-type: inline-size;
  position: relative;
  padding-left: 26px;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    height: 32px;
    border-left: 2px solid var(--border-secondary-color);
  }

  @include media-down(sm) {
    padding-left: 14px;
  }

  .fullscreen-layout & {
    padding-left: 39px;

    &::before {
      border-width: 3px;
    }

    @include media-down(sm) {
      padding-left: 21px;
    }
  }
}

.map-toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 64px;
  padding: 10px 14px;
  background: linear-gradient(105deg, rgba(var(--fg-accent-color-rgb), 0.12), rgba(var(--fg-accent-color-rgb), 0.035));
  border: 1px solid rgba(var(--fg-accent-color-rgb), 0.22);
  border-radius: var(--r-m);
  color: var(--fg-primary-color);
  font: inherit;
  font-weight: 600;
  cursor: pointer;

  &::before {
    content: '';
    position: absolute;
    left: -4px;
    top: 27px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--fg-accent-color);
  }

  @include hover {
    border-color: var(--fg-accent-color);
  }

  &[aria-expanded='true'] {
    margin-bottom: 8px;
  }
}

.map-icon {
  color: var(--fg-accent-color);
  font-size: 21px;
}

.map-count {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: var(--r-full);
  background: var(--bg-primary-color);
  color: var(--fg-secondary-color);
  font-size: 0.82rem;
}

.map-previews {
  display: flex;
  margin-left: auto;

  img {
    width: 40px;
    height: 40px;
    box-sizing: border-box;
    object-fit: cover;
    border-radius: 11px;
    border: 2px solid var(--bg-primary-color);
    box-shadow: var(--s-s);

    & + img {
      margin-left: -10px;
    }
  }
}

.map-chevron {
  flex-shrink: 0;
  font-size: 22px;
  color: var(--fg-accent-color);
}

@container (max-width: 380px) {
  .map-toggle {
    gap: 6px;
    padding-inline: 8px;
  }

  .map-previews img {
    width: 32px;
    height: 32px;
  }
}

@container (max-width: 320px) {
  .map-previews img {
    display: none;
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
</style>

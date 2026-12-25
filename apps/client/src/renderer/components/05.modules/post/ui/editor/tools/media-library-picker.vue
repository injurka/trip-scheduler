<script setup lang="ts">
import type { PostMedia } from '~/shared/types/models/post'
import { Icon } from '@iconify/vue'
import { useFileDialog, useMediaQuery } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import draggable from 'vuedraggable'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitInput } from '~/components/01.kit/kit-input'
import { useToast } from '~/shared/composables/use-toast'
import { resolveApiUrl } from '~/shared/lib/url'
import { readStoredTimelineMedia } from '../../../lib/media-timeline'
import { getPostMediaVariants } from '../../../lib/media-variants'
import { usePostDraftStore } from '../../../store/post-draft.store'

interface Props {
  visible: boolean
  selectedIds?: string[]
  mode?: 'select' | 'manage'
  single?: boolean
  title?: string
  allowTimeline?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  selectedIds: () => [],
  mode: 'select',
  single: false,
})
const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void
  (e: 'confirm', media: PostMedia[]): void
  (e: 'timeline', media: PostMedia[]): void
  (e: 'busy', value: boolean): void
}>()

const store = usePostDraftStore()
const confirm = useConfirm()
const { open, onChange } = useFileDialog({
  accept: 'image/*,video/*',
  multiple: true,
  reset: true,
})
const touchScreen = useMediaQuery('(pointer: coarse)')
const isCompactScreen = useMediaQuery('(max-width: 640px)')

const compactCaptureDateTimeFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})
const { post } = storeToRefs(store)
const localSelectedIds = ref<string[]>([])
const captureDateTimeFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const isFullscreen = ref(false)
const searchQuery = ref('')
const mediaTypeFilter = ref<'all' | PostMedia['type']>('all')
const previewMedia = ref<PostMedia | null>(null)
const isPreviewOpen = ref(false)
const isFileDrag = ref(false)
const isProcessing = ref(false)
const processedCount = ref(0)
const totalToProcess = ref(0)

const filteredMedia = computed(() => {
  const query = searchQuery.value.trim().toLocaleLowerCase()

  return post.value.media.filter((media) => {
    const matchesType = mediaTypeFilter.value === 'all' || media.type === mediaTypeFilter.value
    const matchesName = !query || (media.originalName || '').toLocaleLowerCase().includes(query)

    return matchesType && matchesName
  })
})
const displayedMedia = computed(() => {
  const media = post.value.media

  if (props.mode !== 'select')
    return media

  return media
    .map((item, index) => ({ item, index, capturedAt: readStoredTimelineMedia(item).capturedAt }))
    .sort((a, b) => {
      if (!a.capturedAt || !b.capturedAt)
        return a.capturedAt ? -1 : b.capturedAt ? 1 : a.index - b.index

      return a.capturedAt.localeCompare(b.capturedAt) || a.index - b.index
    })
    .map(({ item }) => item)
})
const visibleMediaIds = computed(() => new Set(filteredMedia.value.map(media => media.id)))
const hasActiveMediaFilters = computed(() => Boolean(searchQuery.value.trim()) || mediaTypeFilter.value !== 'all')
const canReorder = computed(() => props.mode === 'manage' && !hasActiveMediaFilters.value && !isProcessing.value)
const allVisibleMediaSelected = computed(() => filteredMedia.value.length > 0
  && filteredMedia.value.every(media => localSelectedIds.value.includes(media.id)))
const imageCount = computed(() => post.value.media.filter(media => media.type === 'image').length)
const videoCount = computed(() => post.value.media.filter(media => media.type === 'video').length)
const previewUrl = computed(() => {
  const media = previewMedia.value

  if (!media)
    return ''

  const variants = getPostMediaVariants(media)

  return resolveApiUrl((media.type === 'video' ? variants.web : variants.large || variants.medium) || media.url)
})

watch(() => props.visible, (isOpen) => {
  if (isOpen) {
    isFullscreen.value = isCompactScreen.value
    clearMediaFilters()
    localSelectedIds.value = [...props.selectedIds]
    void store.refreshMedia()
  }
  else {
    isFileDrag.value = false
    isPreviewOpen.value = false
  }
}, { immediate: true })

function toggleSelection(id: string) {
  if (props.mode === 'manage' && !props.allowTimeline)
    return

  if (props.single) {
    if (localSelectedIds.value.includes(id)) {
      localSelectedIds.value = []
    }
    else {
      localSelectedIds.value = [id]
    }

    return
  }

  if (localSelectedIds.value.includes(id)) {
    localSelectedIds.value = localSelectedIds.value.filter(sid => sid !== id)
  }
  else {
    localSelectedIds.value.push(id)
  }
}
function toggleVisibleSelection() {
  const visibleIds = visibleMediaIds.value

  if (allVisibleMediaSelected.value) {
    localSelectedIds.value = localSelectedIds.value.filter(id => !visibleIds.has(id))

    return
  }

  const selectedIds = new Set(localSelectedIds.value)
  visibleIds.forEach(id => selectedIds.add(id))
  localSelectedIds.value = post.value.media.filter(media => selectedIds.has(media.id)).map(media => media.id)
}
function clearMediaFilters() {
  searchQuery.value = ''
  mediaTypeFilter.value = 'all'
}
function handleConfirm() {
  const selectedMedia = post.value.media.filter(m => localSelectedIds.value.includes(m.id))
  emit('confirm', selectedMedia)
  emit('update:visible', false)
}
function togglePrivacy(media: PostMedia) {
  store.toggleMediaPrivacy(media.id)
}
function getMediaVariant(media: PostMedia, name: string): string | undefined {
  return media.variants?.[name] || media.metadata?.variants?.[name]
}
function getVideoThumbnail(media: PostMedia): string {
  return getMediaVariant(media, 'poster')
    || getMediaVariant(media, 'small')
    || media.url
}
function getMediaThumbnail(media: PostMedia) {
  if (media.type === 'video')
    return getVideoThumbnail(media)

  return getMediaVariant(media, 'small') || media.url
}
function getMediaCaptureDateTime(media: PostMedia, compact = false) {
  const capturedAt = readStoredTimelineMedia(media).capturedAt

  if (!capturedAt)
    return ''

  const date = new Date(capturedAt)

  if (!Number.isFinite(date.getTime()))
    return ''

  return compact
    ? compactCaptureDateTimeFormatter.format(date)
    : captureDateTimeFormatter.format(date)
}
function openPreview(media: PostMedia) {
  previewMedia.value = media
  isPreviewOpen.value = true
}
async function handleDelete(id: string) {
  const isConfirmed = await confirm({
    title: 'Удалить медиа из поста?',
    description: 'Оно пропадет из всех блоков. Это действие необратимо.',
    type: 'danger',
    confirmText: 'Да, удалить',
  })

  if (isConfirmed) {
    const removed = await store.removeGlobalMedia(id)

    if (!removed)
      return

    localSelectedIds.value = localSelectedIds.value.filter(sid => sid !== id)
  }
}
function handleTimeline() {
  emit('timeline', post.value.media.filter(media => localSelectedIds.value.includes(media.id)))
  emit('update:visible', false)
}

function handleDragOver(event: DragEvent) {
  if (!event.dataTransfer?.types.includes('Files'))
    return

  event.preventDefault()
  event.dataTransfer.dropEffect = isProcessing.value ? 'none' : 'copy'
  isFileDrag.value = !isProcessing.value
}
function handleDragLeave(event: DragEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null))
    isFileDrag.value = false
}
function handleDrop(event: DragEvent) {
  isFileDrag.value = false

  if (!event.dataTransfer?.types.includes('Files'))
    return

  event.preventDefault()
  void uploadFiles(event.dataTransfer.files)
}
function getMediaFiles(files: FileList) {
  const mediaFiles = Array.from(files).filter(file =>
    /^(?:image|video)\//.test(file.type)
    || (!file.type && /\.(?:jpe?g|png|gif|webp|avif|heic|heif|mp4|mov|webm|mkv|avi)$/i.test(file.name)))

  if (mediaFiles.length !== files.length)
    useToast().info('Пропущены файлы, которые не относятся к фото или видео.')

  return mediaFiles
}
async function uploadFiles(files: FileList | null) {
  if (!files?.length || isProcessing.value)
    return

  const mediaFiles = getMediaFiles(files)

  if (!mediaFiles.length)
    return

  isProcessing.value = true
  emit('busy', true)

  try {
    clearMediaFilters()
    totalToProcess.value = mediaFiles.length
    processedCount.value = 0

    for (const file of mediaFiles) {
      const added = await store.uploadSingleMedia(file)

      if (added && (props.mode === 'select' || props.allowTimeline)) {
        if (props.single) {
          localSelectedIds.value = [added.id]
        }
        else {
          localSelectedIds.value.push(added.id)
        }
      }

      processedCount.value++
    }
  }
  finally {
    isProcessing.value = false
    emit('busy', false)
  }
}

onChange(uploadFiles)
</script>

<template>
  <KitDialogWithClose
    v-model:fullscreen="isFullscreen"
    :visible="visible"
    :title="title || (mode === 'select' ? (single ? 'Выбрать обложку' : 'Выбрать медиа') : 'Медиатека поста')"
    icon="mdi:image-multiple-outline"
    :max-width="1100"
    content-class="post-media-library-dialog"
    fullscreenable
    :persistent="true"
    @update:visible="!isProcessing && emit('update:visible', $event)"
  >
    <div
      class="library-container"
      :class="{ 'is-empty': !post.media.length, 'is-fullscreen': isFullscreen }"
      :aria-busy="isProcessing"
      @dragover="handleDragOver"
      @dragleave="handleDragLeave"
      @drop="handleDrop"
    >
      <div v-if="isFileDrag" class="drop-overlay">
        <Icon icon="mdi:image-multiple-outline" />
        Отпустите, чтобы добавить фото и видео
      </div>
      <div v-if="isProcessing" class="processing-overlay" role="status">
        <Icon icon="mdi:loading" class="spin" />
        <p>Загрузка медиафайлов ({{ processedCount }} / {{ totalToProcess }})...</p>
      </div>

      <div v-if="post.media.length" class="media-toolbar">
        <div class="toolbar-actions">
          <KitBtn
            variant="tonal"
            size="sm"
            icon="mdi:plus"
            :disabled="isProcessing"
            @click="open()"
          >
            Добавить
          </KitBtn>

          <KitBtn
            v-if="!single && (mode === 'select' || allowTimeline)"
            variant="text"
            color="secondary"
            size="sm"
            :disabled="isProcessing || !filteredMedia.length"
            @click="toggleVisibleSelection"
          >
            {{ allVisibleMediaSelected ? 'Снять видимые' : 'Выбрать видимые' }}
          </KitBtn>
        </div>

        <div class="media-search-wrap">
          <KitInput
            v-model="searchQuery"
            icon="mdi:magnify"
            size="sm"
            placeholder="Поиск по имени файла"
            aria-label="Поиск по имени файла"
          />
        </div>
        <div class="media-type-filters" role="group" aria-label="Фильтр по типу медиа">
          <button
            type="button"
            class="media-filter"
            :class="{ active: mediaTypeFilter === 'all' }"
            :aria-pressed="mediaTypeFilter === 'all'"
            @click="mediaTypeFilter = 'all'"
          >
            Все <span class="filter-count">{{ post.media.length }}</span>
          </button>
          <button
            type="button"
            class="media-filter"
            :class="{ active: mediaTypeFilter === 'image' }"
            :aria-pressed="mediaTypeFilter === 'image'"
            @click="mediaTypeFilter = 'image'"
          >
            Фото <span class="filter-count">{{ imageCount }}</span>
          </button>
          <button
            type="button"
            class="media-filter"
            :class="{ active: mediaTypeFilter === 'video' }"
            :aria-pressed="mediaTypeFilter === 'video'"
            @click="mediaTypeFilter = 'video'"
          >
            Видео <span class="filter-count">{{ videoCount }}</span>
          </button>
        </div>
      </div>

      <div v-if="post.media.length === 0" class="empty-state">
        <span class="empty-symbol"><Icon icon="mdi:image-multiple-outline" /></span>
        <h3>Добавьте моменты путешествия</h3>
        <p>{{ touchScreen ? 'Выберите фото и видео на устройстве.' : 'Перетащите фото и видео сюда или выберите их на устройстве.' }}</p>
        <KitBtn icon="mdi:plus" :disabled="isProcessing" @click="open()">
          Выбрать фото и видео
        </KitBtn>
      </div>

      <div v-else-if="!filteredMedia.length" class="no-results">
        <Icon icon="mdi:image-search-outline" />
        <div>
          <strong>Ничего не найдено</strong>
          <p>Измените запрос или выберите другой тип медиа.</p>
        </div>
        <KitBtn
          variant="text"
          color="secondary"
          size="sm"
          @click="clearMediaFilters"
        >
          Сбросить фильтры
        </KitBtn>
      </div>

      <draggable
        v-else
        :list="displayedMedia"
        item-key="id"
        class="media-grid"
        :class="{ reorderable: canReorder }"
        :handle="touchScreen ? '.drag-handle' : '.drag-handle, .selection-overlay, .media-img'"
        :disabled="!canReorder"
        :force-fallback="true"
        :fallback-tolerance="5"
        ghost-class="media-ghost"
        @change="store.isDirty = true"
      >
        <template #item="{ element: media }">
          <div
            class="media-card"
            :class="{
              'selected': localSelectedIds.includes(media.id) && (mode === 'select' || allowTimeline),
              'is-private': media.isPrivate,
              'is-filtered-out': !visibleMediaIds.has(media.id),
            }"
            :data-kit-tooltip="[media.originalName, getMediaCaptureDateTime(media)].filter(Boolean).join(' · ')"
            @click="toggleSelection(media.id)"
          >
            <div
              v-if="canReorder"
              class="drag-handle"
              data-kit-tooltip="Перетащите, чтобы изменить порядок"
              @click.stop
            >
              <Icon icon="mdi:drag" />
            </div>

            <KitImage
              :src="getMediaThumbnail(media)"
              :thumbhash="getPostMediaVariants(media).thumbhash"
              object-fit="cover"
              class="media-img"
            />

            <button
              type="button"
              class="media-preview-btn"
              :class="{ 'is-video': media.type === 'video' }"
              :aria-label="`Открыть ${media.originalName || (media.type === 'video' ? 'видео' : 'фото')}`"
              data-kit-tooltip="Просмотреть"
              @click.stop="openPreview(media)"
            >
              <Icon :icon="media.type === 'video' ? 'mdi:play' : 'mdi:fullscreen'" />
            </button>

            <button
              type="button"
              class="privacy-btn"
              :class="{ active: media.isPrivate }"
              :data-kit-tooltip="media.isPrivate ? 'Приватное (только для белого списка)' : 'Публичное медиа'"
              :aria-label="media.isPrivate ? 'Сделать медиа публичным' : 'Сделать медиа приватным'"
              :aria-pressed="media.isPrivate"
              @click.stop="togglePrivacy(media)"
            >
              <Icon :icon="media.isPrivate ? 'mdi:lock' : 'mdi:lock-open-variant-outline'" />
            </button>

            <button
              v-if="mode === 'select' || allowTimeline"
              type="button"
              class="selection-overlay"
              :aria-label="media.originalName || 'Выбрать медиа'"
              :aria-pressed="localSelectedIds.includes(media.id)"
              @click.stop="toggleSelection(media.id)"
            >
              <div class="checkbox">
                <Icon v-if="localSelectedIds.includes(media.id)" icon="mdi:check" />
              </div>
            </button>

            <span v-if="getMediaCaptureDateTime(media)" class="media-caption" :data-kit-tooltip="getMediaCaptureDateTime(media)">
              {{ getMediaCaptureDateTime(media, true) }}
            </span>
            <button
              type="button"
              class="delete-btn"
              :data-kit-tooltip="`Удалить ${media.originalName || 'медиа'}`"
              :aria-label="`Удалить ${media.originalName || 'медиа'}`"
              @click.stop="handleDelete(media.id)"
            >
              <Icon icon="mdi:trash-can-outline" />
            </button>
          </div>
        </template>
      </draggable>

      <div v-if="post.media.length && !touchScreen" class="media-hint">
        Перетащите файлы сюда для загрузки.
        <template v-if="mode === 'manage'">
          {{ hasActiveMediaFilters ? 'Для сортировки сбросьте фильтры.' : 'Чтобы изменить порядок, перетащите миниатюру.' }}
        </template>
      </div>

      <div v-if="post.media.length" class="footer-actions">
        <span class="library-status" role="status">
          {{ hasActiveMediaFilters ? `${filteredMedia.length} из ${post.media.length}` : `${post.media.length} файлов` }}
          <span v-if="localSelectedIds.length"> · выбрано {{ localSelectedIds.length }}</span>
        </span>
        <KitBtn
          size="sm"
          variant="text"
          color="secondary"
          :disabled="isProcessing"
          @click="emit('update:visible', false)"
        >
          {{ mode === 'select' ? 'Отмена' : 'Закрыть' }}
        </KitBtn>
        <KitBtn
          v-if="allowTimeline && post.media.length"
          size="sm"
          :variant="localSelectedIds.length ? 'solid' : 'text'"
          :color="localSelectedIds.length ? 'primary' : 'secondary'"
          :disabled="!localSelectedIds.length || isProcessing"
          icon="mdi:timeline-outline"
          @click="handleTimeline"
        >
          В таймлайн ({{ localSelectedIds.length }})
        </KitBtn>
        <KitBtn
          v-if="mode === 'select' && post.media.length"
          size="sm"
          :disabled="localSelectedIds.length === 0 || isProcessing"
          @click="handleConfirm"
        >
          {{ single ? 'Выбрать' : `Выбрать (${localSelectedIds.length})` }}
        </KitBtn>
      </div>
    </div>

    <KitDialogWithClose
      :visible="isPreviewOpen"
      :title="previewMedia?.originalName || 'Просмотр медиа'"
      :max-width="1100"
      fullscreenable
      @update:visible="isPreviewOpen = $event"
    >
      <div class="video-preview-content">
        <video
          v-if="isPreviewOpen && previewMedia?.type === 'video' && previewUrl"
          :src="previewUrl"
          controls
          autoplay
          playsinline
          class="video-preview-player"
        />
        <img
          v-else-if="isPreviewOpen && previewUrl"
          :src="previewUrl"
          :alt="previewMedia?.originalName || 'Фото'"
          class="photo-preview"
        >
      </div>
    </KitDialogWithClose>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
:global(.post-media-library-dialog.dialog-content-wrapper) {
  gap: 10px;
}
:global(.post-media-library-dialog .dialog-body) {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.library-container {
  display: flex;
  flex-direction: column;
  position: relative;
  width: 100%;
  min-width: 0;
  min-height: 0;
  height: min(72dvh, 680px);
  flex: 1 1 auto;
  &.is-fullscreen {
    height: auto;
  }
  &.is-empty {
    height: auto;
  }
}
.drop-overlay,
.processing-overlay {
  position: absolute;
  inset: 0;
  background: rgba(var(--bg-primary-color-rgb), 0.85);
  backdrop-filter: blur(4px);
  z-index: 100;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--fg-primary-color);
  font-weight: 500;

  .spin {
    font-size: 3rem;
    color: var(--fg-accent-color);
    animation: spin 1s linear infinite;
    margin-bottom: 1rem;
  }
}

.drop-overlay {
  pointer-events: none;
  gap: 12px;
  padding: 16px;
  text-align: center;
  border: 2px dashed var(--fg-accent-color);
  border-radius: var(--r-m);

  svg {
    font-size: 36px;
    color: var(--fg-accent-color);
  }
}

.media-hint {
  padding: 8px 2px 2px;
  font-size: 12px;
  color: var(--fg-secondary-color);
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.media-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  flex-shrink: 0;
  width: 100%;
  margin-bottom: 10px;
}
.toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.media-search-wrap {
  flex: 1 1 160px;
  min-width: 0;
}
.media-type-filters {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  max-width: 100%;
  padding: 4px;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  background: var(--bg-secondary-color);
}
.media-filter {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 5px 10px;
  border: 0;
  border-radius: var(--r-s);
  background: transparent;
  color: var(--fg-secondary-color);
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;

  &:hover:not(.active) {
    color: var(--fg-primary-color);
  }

  &:focus-visible {
    outline: 2px solid var(--border-focus-color);
    outline-offset: 1px;
  }

  &.active {
    background: var(--bg-primary-color);
    color: var(--fg-primary-color);
    box-shadow: var(--s-s);
    font-weight: 600;
  }
}
.filter-count {
  color: var(--fg-tertiary-color);
  font-size: 11px;
}
.media-grid {
  flex: 1 1 auto;
  min-height: 0;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 148px), 1fr));
  grid-auto-rows: max-content;
  align-content: start;
  gap: 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
  width: 100%;
  padding: 2px;
}
.no-results {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 0;
  overflow-y: auto;
  color: var(--fg-secondary-color);
  text-align: center;

  > svg {
    font-size: 28px;
    color: var(--fg-tertiary-color);
  }

  strong {
    color: var(--fg-primary-color);
  }

  p {
    margin: 4px 0 8px;
    font-size: 13px;
  }
}
.media-caption {
  position: absolute;
  bottom: 5px;
  left: 5px;
  max-width: calc(100% - 44px);
  padding: 3px 5px;
  border-radius: 4px;
  background: rgba(15, 15, 15, 0.74);
  color: #fff;
  font-size: 10px;
  line-height: 1.25;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  pointer-events: none;
  z-index: 2;
}
.media-ghost {
  opacity: 0.35;
  outline: 2px dashed var(--fg-accent-color);
}

.reorderable .selection-overlay,
.reorderable .media-img {
  cursor: grab;
}

.media-card {
  isolation: isolate;
  user-select: none;
  position: relative;
  width: 100%;
  box-sizing: border-box;
  aspect-ratio: 1;
  min-width: 0;
  border-radius: var(--r-s);
  overflow: hidden;
  cursor: pointer;
  border: 2px solid transparent;
  background: var(--bg-tertiary-color);

  &.is-filtered-out {
    display: none;
  }
  &.selected {
    border-color: var(--fg-accent-color);
    .selection-overlay {
      background: rgba(var(--fg-accent-color-rgb), 0.12);
      .checkbox {
        background: var(--fg-accent-color);
        border-color: var(--fg-accent-color);
        color: var(--fg-inverted-color, #fff);
      }
    }
  }
  &:hover,
  &:focus-within {
    .delete-btn,
    .privacy-btn,
    .drag-handle,
    .media-preview-btn {
      opacity: 1;
    }
  }
}
.media-preview-btn,
.privacy-btn,
.delete-btn,
.drag-handle {
  position: absolute;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 6px;
  background: rgba(15, 15, 15, 0.76);
  color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.2);
  display: grid;
  place-items: center;
  font-size: 17px;
  z-index: 3;
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.15s ease;
  &:focus-visible {
    opacity: 1;
    outline: 2px solid #fff;
    outline-offset: -2px;
  }
}
.media-preview-btn {
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  &.is-video {
    opacity: 1;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    font-size: 24px;
  }
}
.privacy-btn {
  top: 4px;
  right: 4px;
  &.active {
    opacity: 1;
    color: #111;
    background: var(--fg-warning-color, #f59e0b);
  }
}
.media-card.is-private:not(.selected) {
  border-color: var(--fg-warning-color, #f59e0b);
}
.drag-handle {
  top: 4px;
  left: 50%;
  transform: translateX(-50%);
  cursor: grab;
  touch-action: none;
  &:active {
    cursor: grabbing;
  }
}
.media-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.selection-overlay {
  z-index: 1;
  border: none;
  cursor: pointer;
  position: absolute;
  inset: 0;
  background: transparent;
  display: flex;
  align-items: flex-start;
  justify-content: flex-start;
  padding: 5px;
  &:focus-visible {
    outline: 2px solid #fff;
    outline-offset: -3px;
  }
}
.checkbox {
  width: 25px;
  height: 25px;
  border-radius: 50%;
  border: 2px solid white;
  background: rgba(0, 0, 0, 0.45);
  display: grid;
  place-items: center;
}
.delete-btn {
  bottom: 4px;
  right: 4px;
  &:hover {
    background: var(--fg-error-color);
    color: white;
  }
}
.empty-state {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  text-align: center;
  gap: 12px;
  min-height: 0;
  padding: clamp(20px, 6vh, 60px) 16px;
  overflow-y: auto;
  border: 1px dashed var(--border-secondary-color);
  border-radius: var(--r-m);
  background: var(--bg-secondary-color);
  h3 {
    font-size: 17px;
    margin: 0;
  }
  p {
    max-width: 330px;
    font-size: 13px;
    line-height: 1.6;
    color: var(--fg-secondary-color);
    margin: 0 0 4px;
  }
}

.video-preview-content {
  width: 100%;
  display: grid;
  place-items: center;
  min-height: 0;
}

.video-preview-player {
  display: block;
  width: 100%;
  max-height: min(72dvh, 720px);
  aspect-ratio: 16 / 9;
  background: #000;
  object-fit: contain;
}

.photo-preview {
  display: block;
  max-width: 100%;
  max-height: min(72dvh, 720px);
  object-fit: contain;
}
.empty-symbol {
  width: 52px;
  height: 52px;
  border: 1px solid var(--border-secondary-color);
  background: var(--bg-primary-color);
  border-radius: var(--r-m);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--fg-secondary-color);
  font-size: 26px;
  margin-bottom: 4px;
}
.footer-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  flex-shrink: 0;
  gap: 6px;
  padding-top: 8px;
  margin-top: 6px;
  border-top: 1px solid var(--border-secondary-color);
}
.library-status {
  margin-right: auto;
  font-size: 12px;
  color: var(--fg-secondary-color);
}
@media (max-width: 640px) {
  .library-container {
    height: min(72dvh, 560px);
  }
  .library-container.is-fullscreen {
    height: auto;
  }
  .media-toolbar {
    gap: 6px;
  }
  .toolbar-actions {
    flex: 1 1 100%;
    justify-content: space-between;
  }
  .media-search-wrap {
    flex-basis: 100%;
  }
  .media-type-filters {
    width: 100%;
  }
  .media-filter {
    flex: 1;
    min-height: 35px;
  }
  .media-grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 132px), 1fr));
    gap: 5px;
  }
  .library-status {
    flex-basis: 100%;
    text-align: center;
  }
  .footer-actions > button {
    flex: 1;
    min-height: 44px;
  }
  .empty-state {
    min-height: 0;
    padding: 12px;
  }
}

@media (max-height: 520px) {
  .library-container {
    overflow-y: auto;
  }
  .media-grid,
  .no-results {
    flex-shrink: 0;
    min-height: 150px;
  }
  .media-hint {
    display: none;
  }
}

:global(html.is-keyboard-open) .media-toolbar {
  margin-bottom: 4px;
  .toolbar-actions {
    display: none;
  }
}
@media (hover: none) {
  .media-card .privacy-btn,
  .media-card .delete-btn,
  .media-card .drag-handle,
  .media-card .media-preview-btn {
    opacity: 1;
  }
  .media-card .privacy-btn,
  .media-card .delete-btn,
  .media-card .drag-handle,
  .media-card .media-preview-btn {
    width: 36px;
    height: 36px;
  }
}
</style>

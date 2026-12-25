<script setup lang="ts">
import type { PostMedia } from '~/shared/types/models/post'
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import draggable from 'vuedraggable'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { getPostMediaVariants } from '~/components/05.modules/post/lib/media-variants'
import MediaLibraryPicker from '../tools/media-library-picker.vue'
import SmartMarkEditor from '../tools/smart-mark-editor.vue'

interface IProps {
  images: PostMedia[]
  displayType?: 'grid' | 'panorama' | 'masonry' | 'slider'
}

const props = withDefaults(defineProps<IProps>(), {
  displayType: 'grid',
})
const emit = defineEmits<{
  (e: 'update:images', images: PostMedia[]): void
  (e: 'update:displayType', type: NonNullable<IProps['displayType']>): void
}>()

const isLibraryOpen = ref(false)
const isMarkEditorOpen = ref(false)
const mediaToEdit = ref<PostMedia | null>(null)
const editingIndex = ref(-1)

const currentSelectedIds = computed(() => props.images.map(i => i.id))

function openMarkEditor(media: PostMedia, index: number) {
  mediaToEdit.value = media
  editingIndex.value = index
  isMarkEditorOpen.value = true
}
function handleSaveMarks(updatedMedia: PostMedia) {
  const newImages = [...props.images]

  if (editingIndex.value !== -1) {
    newImages[editingIndex.value] = updatedMedia
    emit('update:images', newImages)
  }
}
function removeImage(index: number) {
  const newImages = [...props.images]
  newImages.splice(index, 1)
  emit('update:images', newImages)
}
function handleLibraryConfirm(selected: PostMedia[]) {
  const currentIds = new Set(props.images.map(img => img.id))
  const newToAdd = selected.filter(img => !currentIds.has(img.id))

  emit('update:images', [...props.images, ...newToAdd])
}
function getEditorThumbUrl(img: PostMedia) {
  const variants = getPostMediaVariants(img)

  if (img.type === 'video') {
    return variants.poster || variants.small || img.url
  }

  return variants.small || variants.medium || img.url
}
</script>

<template>
  <div class="gallery-editor">
    <div v-if="images.length > 0" class="grid-wrapper">
      <draggable
        :list="images"
        item-key="id"
        class="gallery-grid"
        handle=".drag-handle"
        @end="emit('update:images', images)"
      >
        <template #item="{ element, index }">
          <div class="gallery-item" :class="{ 'is-private': element.isPrivate }">
            <div class="drag-handle">
              <Icon icon="mdi:drag" />
            </div>

            <button
              type="button"
              class="image-preview"
              :aria-label="`Открыть отметки: ${element.originalName || 'медиа'}`"
              @click="openMarkEditor(element, index)"
            >
              <KitImage :src="getEditorThumbUrl(element)" :thumbhash="getPostMediaVariants(element).thumbhash" object-fit="cover" />

              <div v-if="element.type === 'video'" class="video-badge">
                <Icon icon="mdi:play-circle" />
              </div>

              <div v-if="element.isPrivate" class="private-badge" data-kit-tooltip="Приватное медиа (только для белого списка)">
                <Icon icon="mdi:lock" />
              </div>

              <div v-if="element.marks?.length" class="marks-badge">
                <Icon icon="mdi:target" /> {{ element.marks.length }}
              </div>

              <div class="hover-overlay">
                <Icon icon="mdi:pencil" />
                <span>Отметки</span>
              </div>
            </button>

            <KitTooltip text="Убрать из блока">
              <button
                type="button"
                class="remove-btn"
                aria-label="Убрать медиа из блока"
                @click.stop="removeImage(index)"
              >
                <Icon icon="mdi:close-circle" />
              </button>
            </KitTooltip>
          </div>
        </template>
      </draggable>
    </div>

    <div v-if="images.length > 0" class="display-type-tabs">
      <KitTooltip text="Сетка">
        <button :class="{ active: displayType === 'grid' }" @click="emit('update:displayType', 'grid')">
          <Icon icon="mdi:grid" />
        </button>
      </KitTooltip>
      <KitTooltip text="Слайдер">
        <button :class="{ active: displayType === 'slider' }" @click="emit('update:displayType', 'slider')">
          <Icon icon="mdi:view-carousel-outline" />
        </button>
      </KitTooltip>
      <KitTooltip text="Коллаж">
        <button :class="{ active: displayType === 'masonry' }" @click="emit('update:displayType', 'masonry')">
          <Icon icon="mdi:view-dashboard-outline" />
        </button>
      </KitTooltip>
      <KitTooltip text="Панорама">
        <button :class="{ active: displayType === 'panorama' }" @click="emit('update:displayType', 'panorama')">
          <Icon icon="mdi:panorama-horizontal-outline" />
        </button>
      </KitTooltip>
    </div>

    <button class="add-image-btn" @click="isLibraryOpen = true">
      <div class="btn-content">
        <Icon icon="mdi:image-plus" width="24" height="24" />
        <span>{{ images.length > 0 ? 'Добавить ещё' : 'Выбрать фото или видео' }}</span>
      </div>
    </button>

    <MediaLibraryPicker
      v-model:visible="isLibraryOpen"
      :selected-ids="currentSelectedIds"
      mode="select"
      @confirm="handleLibraryConfirm"
    />

    <SmartMarkEditor
      v-if="mediaToEdit"
      v-model:visible="isMarkEditorOpen"
      :media="mediaToEdit"
      @save="handleSaveMarks"
    />
  </div>
</template>

<style scoped lang="scss">
.grid-wrapper {
  margin-bottom: 8px;
}

.gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 8px;
}

.gallery-item {
  position: relative;
  aspect-ratio: 1;
  border-radius: var(--r-s);
  overflow: hidden;
  background: var(--bg-tertiary-color);
  border: 1px solid var(--border-secondary-color);

  &:hover,
  &:focus-within {
    .remove-btn,
    .drag-handle {
      opacity: 1;
    }
  }
}

.image-preview {
  width: 100%;
  height: 100%;
  cursor: pointer;
  position: relative;
  padding: 0;
  border: 0;
  display: block;
  background: transparent;

  &:hover .hover-overlay,
  &:focus-visible .hover-overlay {
    opacity: 1;
  }
}

.hover-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 0.8rem;
  opacity: 0;
  transition: opacity 0.2s;
  gap: 4px;
}

.drag-handle {
  position: absolute;
  top: 4px;
  left: 4px;
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.5);
  color: white;
  border-radius: 4px;
  padding: 2px;
  cursor: grab;
  z-index: 2;
  opacity: 0;
  transition: opacity 0.2s;

  &:active {
    cursor: grabbing;
  }
}

.remove-btn {
  position: absolute;
  top: 4px;
  right: 4px;
  background: rgba(15, 15, 15, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 6px;
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: #fff;
  opacity: 0;
  z-index: 2;
  transition: opacity 0.2s;

  @include hover {
    & {
      transform: scale(1.1);
    }
  }
}

.gallery-item.is-private {
  border: 2px solid var(--fg-warning-color, #f59e0b);
}

.video-badge {
  position: absolute;
  top: 4px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(0, 0, 0, 0.65);
  color: white;
  border-radius: 4px;
  padding: 2px;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 2;
}

.private-badge {
  position: absolute;
  bottom: 4px;
  left: 4px;
  background: var(--fg-warning-color, #f59e0b);
  color: #000;
  border-radius: 4px;
  padding: 2px 4px;
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 2;
}

.marks-badge {
  position: absolute;
  bottom: 4px;
  right: 4px;
  background: rgba(0, 0, 0, 0.6);
  color: white;
  font-size: 10px;
  padding: 2px 4px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  gap: 2px;
}

.display-type-tabs {
  display: flex;
  gap: 4px;
  background: var(--bg-tertiary-color);
  padding: 4px;
  border-radius: var(--r-s);
  border: 1px solid var(--border-secondary-color);
  margin-bottom: 8px;

  button {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 6px;
    background: transparent;
    border: none;
    border-radius: var(--r-s);
    color: var(--fg-secondary-color);
    cursor: pointer;
    transition: all 0.2s;
    font-size: 1.2rem;

    &:hover {
      color: var(--fg-primary-color);
      background: var(--bg-hover-color);
    }

    &.active {
      background: var(--bg-secondary-color);
      color: var(--fg-accent-color);
      box-shadow: var(--s-s);
    }
  }
}

.add-image-btn {
  width: 100%;
  padding: 12px;
  border: 2px dashed var(--border-secondary-color);
  border-radius: var(--r-s);
  background: transparent;
  color: var(--fg-secondary-color);
  cursor: pointer;
  transition: all 0.2s;

  &:hover {
    border-color: var(--fg-accent-color);
    color: var(--fg-accent-color);
    background: var(--bg-hover-color);
  }

  .btn-content {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-weight: 500;
    font-size: 0.9rem;
  }
}
@media (hover: none) {
  .gallery-item .remove-btn,
  .gallery-item .drag-handle {
    opacity: 1;
    width: 36px;
    height: 36px;
  }
}
</style>

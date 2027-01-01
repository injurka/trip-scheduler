<script setup lang="ts">
import type { ImageQuality } from '~/components/01.kit/kit-image-viewer'
import type { IMemory } from '~/components/03.domain/trip-info/models/types'
import { Icon } from '@iconify/vue'
import { onClickOutside, useStorage, useWindowSize } from '@vueuse/core'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitInlineMdEditorWrapper } from '~/components/01.kit/kit-inline-md-editor'
import { KitTimeField } from '~/components/01.kit/kit-time-field'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { useModuleStore } from '~/components/04.features/trip-info/composables'
import { useConnectivity } from '~/shared/lib/connectivity'
import { useMemoryItemActions, useMorph } from '../../composables'
import { SHARED_VIEWER_KEY } from '../../lib'
import { resolveMemoryImageSource } from '../../lib/resolve-memory-image'
import { useVaultMemoriesStore } from '../../store'

interface Props {
  memory: IMemory
  isUnsorted?: boolean
  isViewMode?: boolean
  isFullScreen?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  isUnsorted: false,
  isViewMode: false,
  isFullScreen: false,
})

const vaultStore = useVaultMemoriesStore()
const { plan: tripData } = useModuleStore(['plan'])
const { width: windowWidth } = useWindowSize()
const preferredQuality = useStorage<ImageQuality>('viewer-quality-preference', 'large')
const {
  memoryComment,
  saveComment,
  saveRating,
  isTimeEditing,
  editingTime,
  displayTime,
  handleTimeClick,
  saveTime,
  handleDelete,
  handleRemoveTimestamp,
} = useMemoryItemActions({
  memory: props.memory,
  isViewMode: () => props.isViewMode,
})
const { isOnline } = useConnectivity()

const sharedViewer = inject(SHARED_VIEWER_KEY)
const { getSelectedDay } = storeToRefs(tripData)
const photoWrapperRef = ref<HTMLElement | null>(null)
const morphPlaceholderRef = ref<HTMLElement | null>(null)

const {
  isMorphed,
  morphStyle,
  enterMorph,
  leaveMorph,
} = useMorph(photoWrapperRef, morphPlaceholderRef)

const morphTriggerRef = ref<HTMLButtonElement | null>(null)
let restoreMorphFocus = false
const timeEditorRef = ref<HTMLElement | null>(null)
const ratingMenuRef = ref<HTMLElement | null>(null)
const videoRef = ref<HTMLVideoElement | null>(null)
const isVideoPlaying = ref(false)
const isRatingMenuOpen = ref(false)
const hoveredRating = ref(0)

const previewRating = computed(() => hoveredRating.value || props.memory.rating || 0)
const isDesktop = computed(() => windowWidth.value >= 1024)
const isVideo = computed(() =>
  props.memory.image?.mediaType === 'video'
  || /\.(?:mp4|webm|mov|mkv|avi|ogg|quicktime)$/i.test(props.memory.image?.url || ''))
const imageSource = computed(() => {
  const image = props.memory.image

  if (!image)
    return { url: '', variants: { small: '', medium: '', large: '' } }

  return resolveMemoryImageSource(
    image,
    vaultStore,
    tripData.currentTripId,
    getSelectedDay.value?.id,
  )
})
const imagePosterForRender = computed(() => {
  if (!isVideo.value)
    return undefined

  return imageSource.value.variants.poster || imageSource.value.variants.small || undefined
})
const imageSrcForRender = computed(() => {
  if (isVideo.value) {
    return imageSource.value.variants.web || imageSource.value.variants.large || imageSource.value.url
  }

  if (isMorphed.value || props.isFullScreen) {
    switch (preferredQuality.value) {
      case 'medium': return imageSource.value.variants.medium
      case 'large': return imageSource.value.variants.large
      case 'original': return imageSource.value.url
      default: return imageSource.value.variants.large
    }
  }

  return isDesktop.value
    ? imageSource.value.variants.medium
    : imageSource.value.variants.small
})

watch(isRatingMenuOpen, (open) => {
  if (open || document.activeElement === document.body)
    ratingMenuRef.value?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
}, { flush: 'post' })
watch([() => props.isFullScreen, isDesktop], ([isFullScreen, desktop]) => {
  if (isMorphed.value && (isFullScreen || !desktop))
    leaveMorph()
}, { flush: 'post' })
watch(isMorphed, (morphed) => {
  if (!restoreMorphFocus)
    return

  if (morphed) {
    photoWrapperRef.value?.focus({ preventScroll: true })
  }
  else {
    morphTriggerRef.value?.focus({ preventScroll: true })
    restoreMorphFocus = false
  }
}, { flush: 'post' })

function handleVideoMouseEnter() {
  if (videoRef.value && !isMorphed.value && !props.isFullScreen) {
    videoRef.value.play().catch(() => {})
    isVideoPlaying.value = true
  }
}
function handleVideoMouseLeave() {
  if (videoRef.value && !isMorphed.value && !props.isFullScreen) {
    videoRef.value.pause()
    videoRef.value.currentTime = 0
    isVideoPlaying.value = false
  }
}
function setQuality(quality: ImageQuality) {
  preferredQuality.value = quality
}
function handleMorphTrigger() {
  restoreMorphFocus = morphTriggerRef.value?.matches(':focus-visible') ?? false
  enterMorph()
}
function handleWrapperClick() {
  if (isMorphed.value) {
    leaveMorph()
  }
  else if (!isTimeEditing.value) {
    sharedViewer?.openImageViewer(props.memory)
  }
}
function closeRatingMenu() {
  hoveredRating.value = 0
  isRatingMenuOpen.value = false
}
function handleRate(star: number) {
  saveRating(star)
  closeRatingMenu()
}

onClickOutside(timeEditorRef, saveTime)
onClickOutside(ratingMenuRef, closeRatingMenu)
</script>

<template>
  <div
    class="memory-item"
    :class="{
      'is-photo': memory.imageId,
      'is-note': !memory.imageId && !memory.title,
      'is-activity': memory.title,
      'is-unsorted': isUnsorted,
      'is-fullscreen-item': isFullScreen && memory.imageId,
    }"
  >
    <template v-if="memory.imageId && memory?.image?.url">
      <div
        v-if="isMorphed"
        ref="morphPlaceholderRef"
        class="morph-placeholder"
      />

      <div
        ref="photoWrapperRef"
        class="photo-wrapper"
        :class="{ morphed: isMorphed }"
        :style="isMorphed ? morphStyle : undefined"
        :tabindex="isMorphed ? -1 : undefined"
        @click="handleWrapperClick"
      >
        <video
          v-if="isVideo"
          ref="videoRef"
          :src="imageSrcForRender"
          :poster="imagePosterForRender"
          class="timeline-video"
          :controls="isMorphed || isFullScreen"
          playsinline
          muted
          loop
          preload="metadata"
          @mouseenter="handleVideoMouseEnter"
          @mouseleave="handleVideoMouseLeave"
        />
        <KitImage
          v-else
          class="timeline-photo"
          :src="isOnline ? imageSrcForRender : imageSource.url"
          :variants="imageSource.variants"
          :responsive="!isMorphed && !isFullScreen"
          show-loading-indicator
          smooth-loading
          object-fit="cover"
        />

        <div v-if="isVideo && !isMorphed && !isFullScreen && !isVideoPlaying" class="video-play-badge">
          <Icon icon="mdi:play-circle" />
        </div>

        <button
          v-if="isDesktop && !isFullScreen && !isMorphed"
          ref="morphTriggerRef"
          type="button"
          class="morph-trigger-btn"
          @click.stop="handleMorphTrigger"
        >
          <span class="icon-wrapper" aria-hidden="true">
            <Icon :icon="isVideo ? 'mdi:play-circle-outline' : 'mdi:eye-outline'" class="morph-icon" />
          </span>
          <span class="morph-label">{{ isVideo ? 'Развернуть' : 'Приблизить' }}</span>
        </button>

        <div v-if="isMorphed && !isVideo" class="quality-controls" @click.stop>
          <button
            class="quality-btn"
            :class="{ active: preferredQuality === 'medium' }"
            @click="setQuality('medium')"
          >
            <div class="icon-wrapper">
              <Icon icon="mdi:quality-medium" />
            </div>
            <span>Среднее</span>
          </button>

          <button
            class="quality-btn"
            :class="{ active: preferredQuality === 'large' }"
            @click="setQuality('large')"
          >
            <div class="icon-wrapper">
              <Icon icon="mdi:quality-high" />
            </div>
            <span>Высокое</span>
          </button>

          <button
            class="quality-btn"
            :class="{ active: preferredQuality === 'original' }"
            @click="setQuality('original')"
          >
            <div class="icon-wrapper">
              <Icon icon="mdi:raw" />
            </div>
            <span>Оригинал</span>
          </button>
        </div>

        <div class="photo-overlay">
          <div v-if="memoryComment" class="memory-comment-overlay">
            <p>{{ memoryComment }}</p>
          </div>

          <div class="memory-top-bar" :class="{ 'has-content': !isUnsorted && displayTime }">
            <div
              v-if="!isUnsorted && (!isViewMode || memory.rating)"
              ref="ratingMenuRef"
              class="rating-wrapper"
            >
              <button
                v-if="!isRatingMenuOpen"
                class="rating-trigger-btn"
                :class="{ 'has-rating': !!memory.rating }"
                :aria-label="memory.rating ? `Оценка ${memory.rating} из 5` : 'Поставить оценку'"
                :disabled="isViewMode"
                @click.stop="isRatingMenuOpen = true"
              >
                <Icon :icon="memory.rating ? 'mdi:star' : 'mdi:star-outline'" class="star-icon" />
                <span v-if="memory.rating" class="rating-value">{{ memory.rating }}</span>
              </button>
              <div
                v-else
                class="rating-popup"
                role="group"
                aria-label="Оценка"
                @click.stop
                @keydown.esc.stop="closeRatingMenu"
              >
                <button
                  v-for="star in 5"
                  :key="star"
                  class="popup-star-btn"
                  :class="{ 'is-active': star <= previewRating }"
                  :aria-label="memory.rating === star ? 'Снять оценку' : `Оценить на ${star} из 5`"
                  :aria-pressed="memory.rating === star"
                  @click="handleRate(star)"
                  @mouseenter="hoveredRating = star"
                  @mouseleave="hoveredRating = 0"
                >
                  <Icon icon="mdi:star" />
                </button>
              </div>
            </div>

            <div v-if="!isUnsorted && displayTime && !isRatingMenuOpen" class="memory-meta-badge">
              <div v-if="isTimeEditing" ref="timeEditorRef" class="time-editor-inline">
                <KitTimeField v-if="editingTime" v-model="editingTime" />
                <button class="save-time-btn-inline" @click.stop="saveTime">
                  <Icon icon="mdi:check" />
                </button>
              </div>
              <span v-else @click.stop="handleTimeClick">{{ displayTime }}</span>
            </div>
          </div>

          <div class="memory-actions">
            <KitTooltip v-if="!isViewMode && memory.timestamp" text="Убрать временную метку">
              <button @click.stop="handleRemoveTimestamp">
                <Icon icon="mdi:calendar-remove-outline" />
              </button>
            </KitTooltip>
            <KitTooltip v-if="!isViewMode" text="Удалить">
              <button class="delete-btn" @click.stop="handleDelete">
                <Icon icon="mdi:trash-can-outline" />
              </button>
            </KitTooltip>
          </div>
        </div>
      </div>

      <div v-if="isUnsorted" class="unsorted-time-setter">
        <Icon height="18" width="18" icon="mdi:clock-plus-outline" />
        <div v-if="isTimeEditing" ref="timeEditorRef" class="time-editor-container">
          <KitTimeField v-if="editingTime" v-model="editingTime" />
          <button class="save-time-btn" @click="saveTime">
            OK
          </button>
        </div>
        <div v-else class="time-placeholder" @click="handleTimeClick">
          <span>Введите время</span>
        </div>
      </div>
    </template>

    <template v-if="!memory.imageId && !memory.title">
      <div class="memory-content">
        <div class="memory-comment">
          <KitInlineMdEditorWrapper
            v-model="memoryComment"
            :readonly="isViewMode"
            :features="{
              'block-edit': false,
              'image-block': false,
              'list-item': false,
              'link-tooltip': false,
              'toolbar': false,
            }"
            placeholder="Заметка..."
            class="comment-editor"
            @blur="saveComment"
          />
        </div>
      </div>
      <div class="note-footer" :class="{ isEditing: !isViewMode }">
        <div v-if="!isUnsorted && displayTime && !isRatingMenuOpen" class="memory-meta">
          <div v-if="isTimeEditing" ref="timeEditorRef" class="time-editor-inline">
            <KitTimeField v-if="editingTime" v-model="editingTime" />
            <button class="save-time-btn-inline" @click.stop="saveTime">
              <Icon icon="mdi:check" />
            </button>
          </div>
          <span v-else @click.stop="handleTimeClick">{{ displayTime }}</span>
        </div>
        <div v-if="!isViewMode" class="memory-actions is-note-actions">
          <KitTooltip v-if="memory.timestamp" text="Убрать временную метку">
            <button @click="handleRemoveTimestamp">
              <Icon icon="mdi:calendar-remove-outline" />
            </button>
          </KitTooltip>
          <KitTooltip text="Удалить">
            <button class="delete-btn" @click="handleDelete">
              <Icon icon="mdi:trash-can-outline" />
            </button>
          </KitTooltip>
        </div>
      </div>
    </template>

    <template v-if="memory.title && memory.imageId" />
  </div>
</template>

<style scoped lang="scss">
.memory-item {
  position: relative;
  border-radius: var(--r-m);
  background-color: rgba(var(--bg-secondary-color-rgb), 0.5);
  overflow: hidden;

  &.is-activity:not(.is-photo) {
    display: none;
  }

  &.is-note {
    position: relative;
    display: flex;
    padding: 4px;
    gap: 8px;
    min-height: auto;
    grid-column: 1 / -1;
    width: 100%;

    .note-footer {
      position: absolute;
      bottom: 4px;
      right: 16px;
      gap: 12px;
      width: auto;

      &.isEditing {
        position: relative;
        display: flex;
        flex-direction: row;
        flex-wrap: nowrap;
        align-items: center;
        bottom: 0px;
        right: 0px;

        .memory-meta {
          margin-top: auto;
        }
      }

      &:not(.isEditing) {
        right: 4px;
        bottom: 8px;
        background-color: var(--bg-secondary-color);
        border-radius: var(--r-full);
        border: 1px solid var(--border-secondary-color);
        padding: 0 8px;
      }
    }
  }

  &.is-photo {
    display: flex;
    flex-direction: column;
    height: 300px;
    cursor: pointer;

    @include media-down(sm) {
      height: 180px;
    }
  }

  &.is-fullscreen-item {
    height: clamp(380px, 48vh, 560px);

    @include media-down(sm) {
      height: 240px;
    }
  }

  &.is-unsorted {
    height: auto;
    cursor: default;
  }
}

.morph-placeholder,
.photo-wrapper {
  width: 100%;
  height: 100%;

  .is-unsorted & {
    height: 200px;
  }
}

.morph-placeholder {
  flex-shrink: 0;
  background-color: var(--bg-secondary-color);
}

.photo-wrapper {
  position: relative;
  overflow: hidden;
  border-radius: var(--r-m);
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;
  background-color: var(--bg-tertiary-color);

  &.morphed {
    cursor: zoom-out;
    border-radius: var(--r-s);
  }

  .timeline-photo {
    isolation: isolate;
  }

  @media (prefers-reduced-motion: no-preference) {
    .timeline-photo,
    .timeline-video {
      transition: transform 0.3s ease;
    }

    @include hover {
      &:not(.morphed) .timeline-photo,
      &:not(.morphed) .timeline-video {
        transform: scale(1.05);
      }
    }
  }
}

.timeline-video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  border-radius: var(--r-m);

  .photo-wrapper.morphed & {
    object-fit: contain;
    background-color: #000;
  }
}

.video-play-badge {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  font-size: 2.75rem;
  color: rgba(255, 255, 255, 0.9);
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.6));
  pointer-events: none;
  transition: all 0.2s ease;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;

  @media (hover: hover) and (pointer: fine) {
    .photo-wrapper:hover & {
      transform: translate(-50%, -50%) scale(1.15);
      color: var(--fg-accent-color);
    }
  }
}

.memory-top-bar {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 6px;
  pointer-events: auto;

  @include media-down(sm) {
    top: 6px;
    right: 6px;
    gap: 4px;
  }
}

.rating-wrapper {
  position: relative;
  opacity: 0;
  transform: translateY(-5px);
  transition: all 0.2s ease;

  @media (hover: hover) and (pointer: fine) {
    .photo-wrapper:hover:not(.morphed) & {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (hover: none) {
    opacity: 1;
    transform: none;
  }

  &:focus-within,
  &:has(.rating-popup) {
    opacity: 1;
    transform: translateY(0);
  }
}

.rating-trigger-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border-radius: 14px;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
  color: white;
  border: none;
  cursor: pointer;
  transition: background-color 0.2s ease;
  font-size: 0.8rem;
  font-weight: 600;

  &:hover:not(:disabled) {
    background: rgba(0, 0, 0, 0.7);
  }

  &.has-rating {
    .star-icon {
      color: #ffcd70;
    }
  }

  .star-icon {
    font-size: 1rem;
    margin-top: -1px;
  }

  @include media-down(sm) {
    height: 24px;
    padding: 0 6px;
    border-radius: 12px;
    font-size: 0.75rem;

    .star-icon {
      font-size: 0.9rem;
    }
  }
}

.rating-popup {
  display: flex;
  padding: 0 4px;
  border-radius: 18px;
  background: rgba(24, 21, 18, 0.62);
  backdrop-filter: blur(12px);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16);

  .popup-star-btn {
    display: grid;
    place-items: center;
    width: 26px;
    height: 28px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: rgba(255, 255, 255, 0.58);
    cursor: pointer;
    font-size: 18px;
    transition: color 0.15s ease;

    &.is-active {
      color: #ffcd70;
    }

    @media (pointer: coarse) {
      width: 30px;
      height: 36px;
    }
  }
}

.memory-meta-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border-radius: 14px;
  font-size: 0.8rem;
  font-weight: 600;
  color: white;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
  transition: background-color 0.2s ease;
  pointer-events: auto;

  :deep(.kit-time-field) {
    background-color: transparent;
  }

  &:hover {
    background: rgba(0, 0, 0, 0.7);
  }

  @include media-down(sm) {
    height: 24px;
    padding: 0 6px;
    font-size: 0.75rem;
    border-radius: 12px;
  }
}

.morph-trigger-btn {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 4;
  opacity: 0;
  pointer-events: none;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
  border-radius: 32px;
  box-sizing: border-box;
  width: 32px;
  height: 32px;
  padding: 0;
  display: flex;
  align-items: center;
  cursor: zoom-in;
  color: white;
  border: 1px solid rgba(255, 255, 255, 0.2);
  overflow: hidden;
  transition:
    opacity 0.2s ease,
    width 0.3s ease,
    background-color 0.2s ease;

  .icon-wrapper {
    display: grid;
    place-items: center;
    flex: 0 0 30px;
  }

  .morph-label {
    flex: none;
    opacity: 0;
    white-space: nowrap;
    font-size: 0.85rem;
    font-weight: 500;
    transition: opacity 0.2s ease;
  }

  &:hover,
  &:focus-visible {
    background: rgba(0, 0, 0, 0.7);
    width: 130px;

    .morph-label {
      opacity: 1;
    }
  }

  &:focus-visible {
    opacity: 1;
    pointer-events: auto;
    outline: 2px solid white;
    outline-offset: 2px;
  }

  @media (hover: none), (pointer: coarse) {
    opacity: 1;
    pointer-events: auto;
  }

  @media (prefers-reduced-motion: reduce) {
    &,
    .morph-label {
      transition: none;
    }
  }
}

.photo-wrapper:hover .morph-trigger-btn {
  opacity: 1;
  pointer-events: auto;

  @starting-style {
    opacity: 0;
  }
}

.quality-controls {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 8px;
  opacity: 0.6;
  transition: opacity 0.3s ease;

  &:hover {
    opacity: 1;
  }
}

.quality-btn {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: rgba(255, 255, 255, 0.7);
  border-radius: 32px;
  width: 32px;
  height: 32px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  font-size: 1.1rem;
  cursor: pointer;
  overflow: hidden;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    width 0.3s ease;

  .icon-wrapper {
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  span {
    opacity: 0;
    white-space: nowrap;
    max-width: 0;
    overflow: hidden;
    font-size: 0.8rem;
    font-weight: 500;
    transition:
      opacity 0.2s ease 0.1s,
      max-width 0.3s ease;
  }

  &:hover {
    background: rgba(0, 0, 0, 0.7);
    color: white;
    border-color: rgba(255, 255, 255, 0.4);
    width: auto;
    padding-right: 12px;

    span {
      opacity: 1;
      max-width: 80px;
    }
  }

  &.active {
    background: var(--fg-accent-color);
    color: white;
    border-color: transparent;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
    opacity: 1;
  }
}

.photo-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  pointer-events: none;

  &::before {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(to top, rgba(0, 0, 0, 0.6) 0%, transparent 40%),
      linear-gradient(to bottom, rgba(0, 0, 0, 0.5) 0%, transparent 30%);
    opacity: 0;
    transition: opacity 0.3s ease;
  }
}

.photo-wrapper:hover:not(.morphed) .photo-overlay::before,
.photo-wrapper.morphed .photo-overlay::before {
  opacity: 1;
}

.memory-comment-overlay {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 24px 12px 12px;
  color: white;
  font-size: 0.9rem;
  opacity: 0;
  transform: translateY(20px);
  transition:
    opacity 0.3s ease,
    transform 0.3s ease;
  z-index: 2;

  @media (hover: hover) and (pointer: fine) {
    .photo-wrapper:hover:not(.morphed) &,
    .photo-wrapper.morphed & {
      opacity: 1;
      transform: translateY(0);
    }
  }

  p {
    margin: 0;
    white-space: pre-wrap;
    max-height: 100px;
    overflow-y: auto;
  }
}

.memory-content {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-grow: 1;
  width: 100%;
}

.memory-meta {
  color: var(--fg-secondary-color);
  font-size: 0.75rem;

  > span {
    cursor: pointer;
    padding: 2px 4px;
    border-radius: var(--r-2xs);
    transition: background-color 0.2s ease;
  }

  .time-editor-inline {
    :deep(.kit-time-field) {
      background-color: var(--bg-tertiary-color);
    }
  }
}

.memory-comment {
  width: 100%;

  .comment-editor {
    border-radius: 10px;
    overflow: hidden;

    :deep(.milkdown .editor) {
      padding: 4px;
      font-size: 0.9rem;
      color: var(--fg-primary-color);
      white-space: pre-wrap;
      line-height: 1.5;
      min-height: 28px;

      p {
        margin: 0;
      }

      &:hover {
        background-color: var(--bg-hover-color);
      }
    }

    :deep(.prosemirror-editor-wrapper[readonly]) .editor:hover {
      background-color: transparent;
    }
  }
}

.photo-wrapper:has(.image-load-status) .memory-comment-overlay {
  padding-right: 42px;
}

.photo-wrapper:has(.image-load-status) .memory-actions {
  right: 42px;
}

.memory-actions {
  position: absolute;
  bottom: 8px;
  right: 8px;
  z-index: 3;
  opacity: 0;
  transition: opacity 0.2s ease;
  display: flex;
  gap: 4px;
  pointer-events: none;

  .photo-wrapper:hover:not(.morphed) & {
    opacity: 1;
    pointer-events: auto;
  }

  &.is-note-actions {
    position: relative;
    top: auto;
    right: auto;
    left: auto;
    opacity: 0;
    pointer-events: auto;

    @include media-down(sm) {
      opacity: 1;
    }

    .memory-item:hover & {
      opacity: 1;
    }
  }

  button {
    background: rgba(0, 0, 0, 0.5);
    border: 1px solid rgba(255, 255, 255, 0.2);
    border-radius: var(--r-full);
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    color: white;
    transition: all 0.2s;

    &:hover {
      background: rgba(0, 0, 0, 0.7);
      border-color: white;
    }
  }

  button.delete-btn:hover {
    color: var(--fg-error-color);
    border-color: var(--fg-error-color);
  }

  @include media-down(sm) {
    opacity: 1;
    pointer-events: auto;
  }
}

.time-editor-inline {
  display: flex;
  align-items: center;
  gap: 4px;

  :deep(.time-field) {
    background-color: transparent;
  }

  .save-time-btn-inline {
    background: var(--fg-accent-color);
    color: white;
    border-radius: 50%;
    width: 20px;
    height: 20px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
}

.unsorted-time-setter {
  padding: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
  background-color: var(--bg-tertiary-color);

  .time-placeholder {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--fg-accent-color);
    cursor: pointer;
    font-weight: 500;
    font-size: 0.8rem;
  }

  .time-editor-container {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;

    .save-time-btn {
      padding: 4px 10px;
      border-radius: var(--r-s);
      background-color: var(--fg-accent-color);
      color: white;
      margin-left: auto;
    }
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>

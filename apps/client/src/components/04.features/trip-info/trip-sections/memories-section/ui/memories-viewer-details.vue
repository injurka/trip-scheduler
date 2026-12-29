<script setup lang="ts">
import type { GalleryMemory } from '../composables/use-memories-view'
import type { Day } from '~/shared/types/models/activity'
import type { TripMedia } from '~/shared/types/models/trip'
import { Icon } from '@iconify/vue'
import { useResizeObserver } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { isVideoMedia } from '~/components/03.domain/trip-info/lib/helpers'
import { formatDate, getLocalDate } from '~/shared/lib/date-time'
import { mediaLocation, memoryComment } from '../composables/use-memories-view'

interface Props {
  memory: GalleryMemory
  day?: Day
  timeZone?: string | null
  hasThumbnails: boolean
}

const props = defineProps<Props>()
defineEmits<{ plan: [id: string], map: [] }>()

const commentText = useTemplateRef('commentText')

const expanded = ref(false)
const videoDetails = ref(false)
const clipped = ref(false)

const comment = computed(() => memoryComment(props.memory))
const location = computed(() => mediaLocation(props.memory.image))
const video = computed(() => isVideoMedia(props.memory.image))
const capture = computed(() => {
  const { image, timestamp } = props.memory
  const takenAt = validDate(image.takenAt)
  const date = takenAt || validDate(timestamp)

  if (!date)
    return

  // Gallery timestamps already represent the local wall clock. Only EXIF dates are instants.
  const offset = takenAt ? captureOffset(image) : undefined
  const timeZone = takenAt && offset == null ? props.timeZone || 'UTC' : 'UTC'
  const local = getLocalDate(date, offset ?? 0).toISOString()
  const options = {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  } as const

  try {
    return { label: formatDate(local, { ...options, timeZone }), takenAt }
  }
  catch {
    return { label: formatDate(local, { ...options, timeZone: 'UTC' }), takenAt }
  }
})

watch(() => props.memory.id, () => {
  expanded.value = false
  videoDetails.value = false
})
watch(comment, measureComment, { flush: 'post' })

function measureComment() {
  const text = commentText.value

  if (text && !expanded.value && text.clientWidth)
    clipped.value = text.scrollWidth > text.clientWidth
}
function captureOffset(image: TripMedia) {
  const offset = image.metadata?.timezoneOffset

  if (offset != null && Number.isFinite(offset) && Math.abs(offset) <= 1440)
    return offset
}
function validDate(value?: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? value : null
}

useResizeObserver(commentText, measureComment)
</script>

<template>
  <button
    v-if="video"
    type="button"
    class="video-info-toggle"
    :class="{ 'has-strip': hasThumbnails }"
    :aria-expanded="videoDetails"
    @click.stop="videoDetails = !videoDetails"
  >
    {{ videoDetails ? 'Скрыть сведения' : 'О видео' }}
  </button>
  <div
    v-if="!video || videoDetails"
    class="frame-details"
    :class="{ 'has-strip': hasThumbnails, 'is-video': video }"
    @click.stop
    @wheel.stop
    @touchstart.stop
    @touchmove.stop
    @touchend.stop
  >
    <div class="frame-copy">
      <strong v-if="day?.title" class="frame-title" :title="day.title">{{ day.title }}</strong>
      <div class="frame-meta">
        <time
          v-if="capture"
          :datetime="capture.takenAt || undefined"
          :title="capture.takenAt ? 'Дата и время съёмки' : 'Время в ленте дня'"
        >
          {{ capture.label }}
        </time>
        <span v-else>Без даты</span>
        <span class="frame-rating" :aria-label="memory.rating ? `Оценка ${memory.rating} из 5` : 'Без оценки'">
          <Icon :icon="memory.rating ? 'mdi:star' : 'mdi:star-outline'" />
          {{ memory.rating || 'Без оценки' }}
        </span>
      </div>
      <div v-if="comment" class="frame-comment" :class="{ expanded }">
        <Icon icon="mdi:comment-text-outline" />
        <span ref="commentText">{{ comment }}</span>
        <button
          v-if="clipped"
          type="button"
          :aria-label="expanded ? 'Свернуть комментарий' : 'Прочитать комментарий'"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          <Icon :icon="expanded ? 'mdi:chevron-up' : 'mdi:chevron-down'" />
        </button>
      </div>
    </div>
    <div v-if="location || day?.id" class="frame-actions">
      <button
        v-if="location"
        type="button"
        aria-label="Показать место съёмки на карте"
        @click="$emit('map')"
      >
        <Icon icon="mdi:map-marker-outline" />
        <span>На карте</span>
      </button>
      <button
        v-if="day?.id"
        type="button"
        aria-label="Перейти к плану дня"
        @click="$emit('plan', day.id)"
      >
        <Icon icon="mdi:calendar-arrow-right" />
        <span>План дня</span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.video-info-toggle {
  position: fixed;
  top: calc(20px + var(--safe-area-inset-top, 0px));
  padding: 8px 14px;
  min-height: 36px;
  border: 1px solid rgb(255 255 255 / 16%);
  border-radius: var(--r-full);
  background: rgb(17 18 22 / 82%);
  color: #fff;
  font: inherit;
  font-size: 0.8rem;
  cursor: pointer;
}

.frame-details {
  display: flex;
  align-items: center;
  gap: 20px;
  max-width: min(760px, 85vw);
  min-width: 0;
  margin-bottom: calc(12px + var(--safe-area-inset-bottom, 0px));
  padding: 11px 14px;
  background: rgb(17 18 22 / 82%);
  backdrop-filter: blur(16px);
  border: 1px solid rgb(255 255 255 / 16%);
  border-radius: var(--r-l);
  color: #fff;
  text-align: left;
  font-size: 0.8125rem;
  line-height: 1.4;

  &.has-strip {
    margin-bottom: calc(96px + var(--safe-area-inset-bottom, 0px));
  }

  &.is-video {
    position: fixed;
    top: 50%;
    transform: translateY(-50%);
    margin: 0;
  }

  button {
    background: transparent;
    border: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
}

.frame-copy {
  min-width: 0;
  display: grid;
  gap: 3px;
}

.frame-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.frame-comment span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.frame-meta,
.frame-rating,
.frame-actions,
.frame-actions button,
.frame-comment {
  display: flex;
  align-items: center;
  gap: 6px;
}

.frame-meta {
  flex-wrap: wrap;
  color: rgb(255 255 255 / 82%);
  column-gap: 12px;
  font-variant-numeric: tabular-nums;
}

.frame-rating {
  color: #ffce67;
  gap: 3px;
}

.frame-comment {
  padding: 0;
  min-width: 0;
  text-align: left;

  svg {
    flex-shrink: 0;
  }

  button {
    display: grid;
    place-items: center;
    padding: 4px;
    background: rgb(255 255 255 / 12%);
    border-radius: var(--r-full);
  }

  &.expanded span {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    max-height: 22dvh;
    overscroll-behavior: contain;
    overflow-y: auto;
  }
}

.frame-actions {
  flex: none;

  button {
    padding: 8px 10px;
    background: rgb(255 255 255 / 12%);
    border-radius: var(--r-m);

    &:hover {
      background: rgb(255 255 255 / 22%);
    }
  }

  svg {
    font-size: 1.125rem;
  }
}

@media (min-width: 600px) and (max-width: 900px) {
  .video-info-toggle {
    top: calc(68px + var(--safe-area-inset-top, 0px));
  }
}

@media (max-width: 599px) {
  .video-info-toggle {
    top: auto;
    bottom: calc(16px + var(--safe-area-inset-bottom, 0px));

    &.has-strip {
      bottom: calc(80px + var(--safe-area-inset-bottom, 0px));
    }
  }
}

@media (max-width: 640px) {
  .frame-details {
    max-width: calc(100vw - 16px);
    font-size: 0.75rem;
    gap: 8px;
    padding: 9px 10px;

    &.has-strip:not(.is-video) {
      margin-bottom: calc(80px + var(--safe-area-inset-bottom, 0px));
    }
  }

  .frame-actions button {
    padding: 10px;

    span {
      display: none;
    }
  }
}
</style>

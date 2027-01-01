<script setup lang="ts">
import type { RenderSegment, TimezoneMode, TrackPhoto } from '../models/types'
import { computed, ref } from 'vue'
import { ACTIVITY_COLORS, ACTIVITY_LABELS } from '../models/types'

interface Props {
  t: number
  dayStart: number
  dayEnd: number
  renderSegments: RenderSegment[]
  photoMarkers: Array<{ id: string, tsUtc: number, percent: number, photo: TrackPhoto }>
  timezoneMode: TimezoneMode
  trackTimezone?: string
}
interface VisualSegment {
  estimated: boolean
  leftPercent: number
  widthPercent: number
  color: string
  label: string
  timeStr: string
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'update:t': [time: number]
  'seekPhoto': [time: number]
}>()

// ─── 3. Hover Preview на таймлайне (Scrubber tooltip) ───────────────────────────
const timelineBarRef = ref<HTMLElement | null>(null)
const hoverPreview = ref<{
  leftPercent: number
  timeStr: string
  activityLabel?: string
  activityColor?: string
} | null>(null)

const currentT = computed({
  get: () => props.t,
  set: (val: number) => emit('update:t', val),
})
const timeZone = computed(() => props.timezoneMode === 'track' ? props.trackTimezone : undefined)
const shortTime = computed(() => new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: timeZone.value }))
const preciseTime = computed(() => new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: timeZone.value }))
const timelineSegments = computed<VisualSegment[]>(() => {
  if (!props.renderSegments || props.renderSegments.length === 0 || props.dayEnd <= props.dayStart)
    return []

  const total = props.dayEnd - props.dayStart

  if (total <= 0)
    return []

  return props.renderSegments.map((s) => {
    const leftPercent = Math.max(0, Math.min(100, ((s.t0 - props.dayStart) / total) * 100))
    const widthPercent = Math.max(0.4, Math.min(100 - leftPercent, ((s.t1 - s.t0) / total) * 100))
    const label = s.metroRoute ? 'Метро · расчётный путь' : ACTIVITY_LABELS[s.activity] || 'Движение'
    const timeStr = `${formatTimeShort(s.t0)} – ${formatTimeShort(s.t1)}`

    return {
      leftPercent,
      estimated: Boolean(s.metroRoute),
      widthPercent,
      color: ACTIVITY_COLORS[s.activity] || '#2196f3',
      label,
      timeStr,
    }
  })
})
const progressPercent = computed(() => {
  if (props.dayEnd <= props.dayStart)
    return 0

  const p = ((props.t - props.dayStart) / (props.dayEnd - props.dayStart)) * 100

  return Math.max(0, Math.min(100, p))
})

function formatTimeShort(ms: number): string {
  return ms > 0 ? shortTime.value.format(ms) : '--:--'
}
function formatTimelineHoverTime(ms: number): string {
  return ms > 0 ? preciseTime.value.format(ms) : '--:--'
}
function handleTimelineMouseMove(e: MouseEvent) {
  if (!timelineBarRef.value || props.dayEnd <= props.dayStart)
    return

  const rect = timelineBarRef.value.getBoundingClientRect()

  if (rect.width <= 0)
    return

  const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width))
  const fraction = x / rect.width
  const hoverT = props.dayStart + fraction * (props.dayEnd - props.dayStart)

  const timeStr = formatTimelineHoverTime(hoverT)

  let activityLabel: string | undefined
  let activityColor: string | undefined

  if (props.renderSegments && props.renderSegments.length > 0) {
    const seg = props.renderSegments.find(s => hoverT >= s.t0 && hoverT <= s.t1)

    if (seg) {
      activityLabel = seg.metroRoute ? 'Метро · расчётный путь' : ACTIVITY_LABELS[seg.activity]
      activityColor = ACTIVITY_COLORS[seg.activity]
    }
  }

  hoverPreview.value = {
    leftPercent: fraction * 100,
    timeStr,
    activityLabel,
    activityColor,
  }
}
function handleTimelineMouseLeave() {
  hoverPreview.value = null
}
function handlePhotoTickClick(tsUtc: number) {
  emit('update:t', tsUtc)
  emit('seekPhoto', tsUtc)
}
</script>

<template>
  <div class="timeline-container">
    <div
      class="timeline-track-wrap"
      @mousemove="handleTimelineMouseMove"
      @mouseleave="handleTimelineMouseLeave"
    >
      <div ref="timelineBarRef" class="timeline-rail">
        <!-- Дорожка таймлайна с фоном и цветными сегментами активности -->
        <div class="timeline-segments-track">
          <div
            v-for="(seg, idx) in timelineSegments"
            :key="idx"
            class="timeline-segment"
            :class="{ 'is-estimated': seg.estimated }"
            :style="{
              '--seg-left': `${seg.leftPercent}%`,
              '--seg-width': `${seg.widthPercent}%`,
              '--seg-color': seg.color,
            }"
            :data-kit-tooltip="`${seg.label}: ${seg.timeStr}`"
          />
        </div>

        <!-- Заливка пройденной части таймлайна -->
        <div
          class="timeline-progress-fill"
          :style="{ '--progress-width': `${progressPercent}%` }"
        />

        <!-- Засечки фотографий на таймлайне -->
        <div v-if="photoMarkers && photoMarkers.length > 0" class="timeline-photo-markers">
          <button
            v-for="pm in photoMarkers"
            :key="pm.id"
            type="button"
            class="timeline-photo-tick"
            :class="{ 'is-active': Math.abs(currentT - pm.tsUtc) < 45_000 }"
            :style="{ left: `${pm.percent}%` }"
            :data-kit-tooltip="`Фото: ${formatTimeShort(pm.tsUtc)}${pm.photo.title ? ` (${pm.photo.title})` : ''}`"
            :aria-label="`Перейти к фото: ${formatTimeShort(pm.tsUtc)}${pm.photo.title ? ` (${pm.photo.title})` : ''}`"
            @click.stop="handlePhotoTickClick(pm.tsUtc)"
          />
        </div>

        <!-- Всплывающее превью при наведении курсора -->
        <div
          v-if="hoverPreview"
          class="timeline-hover-indicator"
          :style="{
            '--hover-left': `${hoverPreview.leftPercent}%`,
            '--hover-color': hoverPreview.activityColor,
          }"
        >
          <div class="hover-bubble">
            <span class="hover-time">{{ hoverPreview.timeStr }}</span>
            <span
              v-if="hoverPreview.activityLabel"
              class="hover-activity"
            >
              {{ hoverPreview.activityLabel }}
            </span>
          </div>
          <div class="hover-needle" />
        </div>

        <div class="timeline-playhead" :style="{ left: `${progressPercent}%` }" aria-hidden="true" />
      </div>

      <!-- Нативный ползунок range для плавного скраббинга и доступности -->
      <input
        v-model.number="currentT"
        class="memories-slider"
        type="range"
        :min="dayStart"
        :max="dayEnd"
        step="1000"
        :disabled="dayEnd <= dayStart"
        :aria-valuetext="formatTimelineHoverTime(t)"
        aria-label="Временная шкала трека"
      >
    </div>
  </div>
</template>

<style scoped lang="scss">
/* ── 2. Интеллектуальный таймлайн ── */
.timeline-container {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  margin: 2px 0;

  .timeline-track-wrap {
    position: relative;
    flex: 1;
    min-width: 0;
    height: 44px;
    display: flex;
    align-items: center;
    cursor: pointer;

    // Same endpoints as the native 24px thumb's centre.
    .timeline-rail {
      position: absolute;
      inset: 0 12px;
      z-index: 3;
      pointer-events: none;
    }

    .timeline-playhead {
      position: absolute;
      top: 50%;
      width: 3px;
      height: 24px;
      transform: translate(-50%, -50%);
      border-radius: 2px;
      background: var(--fg-accent-color);
      box-shadow: 0 0 0 2px var(--bg-primary-color);
      pointer-events: none;
      z-index: 6;
    }

    &:has(.memories-slider:focus-visible) .timeline-playhead {
      outline: 2px solid var(--fg-accent-color);
      outline-offset: 3px;
    }

    .timeline-segments-track {
      position: absolute;
      left: 0;
      right: 0;
      top: 50%;
      transform: translateY(-50%);
      height: 6px;
      border-radius: 3px;
      background: var(--bg-tertiary-color);
      overflow: hidden;
      pointer-events: none;
      border: 1px solid var(--border-secondary-color);

      .timeline-segment {
        &.is-estimated {
          background: repeating-linear-gradient(90deg, var(--seg-color) 0 5px, transparent 5px 8px);
        }

        position: absolute;
        top: 0;
        bottom: 0;
        left: var(--seg-left);
        width: var(--seg-width);
        background-color: var(--seg-color);
        opacity: 0.85;
        transition: opacity 0.15s;
      }
    }

    .timeline-progress-fill {
      position: absolute;
      left: 0;
      top: 50%;
      transform: translateY(-50%);
      height: 6px;
      border-radius: 3px;
      width: var(--progress-width, 0%);
      background: rgba(var(--fg-accent-color-rgb, 59, 130, 246), 0.35);
      pointer-events: none;
    }

    .timeline-photo-markers {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 5;
    }

    .timeline-photo-tick {
      position: absolute;
      top: 50%;
      width: 12px;
      height: 32px;
      transform: translate(-50%, -50%);
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
      pointer-events: auto;

      &::before {
        content: '';
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -50%);
        width: 2px;
        height: 12px;
        border-radius: 1px;
        background: var(--fg-secondary-color);
      }

      &:hover::before,
      &:focus-visible::before,
      &.is-active::before {
        height: 16px;
        background: var(--fg-accent-color);
      }

      // Let dragging start on the playhead when a photo shares its time.
      &.is-active {
        pointer-events: none;
      }

      &:focus-visible {
        outline: 2px solid var(--fg-accent-color);
        outline-offset: 1px;
        border-radius: 2px;
      }
    }

    .timeline-hover-indicator {
      position: absolute;
      top: -26px;
      left: var(--hover-left, 0%);
      transform: translateX(-50%);
      pointer-events: none;
      display: flex;
      flex-direction: column;
      align-items: center;
      z-index: 10;
      transition: opacity 0.15s;

      .hover-bubble {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        background: var(--bg-primary-color);
        border: 1px solid var(--border-secondary-color);
        border-radius: var(--r-s);
        padding: 2px 6px;
        font-size: 0.72rem;
        font-weight: 600;
        box-shadow: var(--s-m);
        white-space: nowrap;

        .hover-time {
          color: var(--fg-primary-color);
          font-variant-numeric: tabular-nums;
        }

        .hover-activity {
          font-size: 0.68rem;
          font-weight: 600;
          color: var(--hover-color, var(--fg-secondary-color));
        }
      }

      .hover-needle {
        width: 2px;
        height: 10px;
        background: var(--fg-accent-color);
        border-radius: 1px;
        margin-top: 1px;
      }
    }

    .memories-slider {
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      opacity: 1;
      -webkit-appearance: none;
      appearance: none;
      background: transparent;
      cursor: pointer;
      z-index: 2;

      &:focus {
        outline: none;
      }

      &::-webkit-slider-runnable-track {
        background: transparent;
        border: none;
        height: 6px;
      }

      &::-moz-range-track {
        background: transparent;
        border: none;
        height: 6px;
      }

      &::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        box-sizing: border-box;
        width: 24px;
        height: 44px;
        margin-top: -19px;
        border: 0;
        border-radius: 0;
        background: transparent;
        cursor: grab;
      }

      &::-moz-range-thumb {
        box-sizing: border-box;
        width: 24px;
        height: 44px;
        border: 0;
        border-radius: 0;
        background: transparent;
        cursor: grab;
      }

      &:active::-webkit-slider-thumb {
        cursor: grabbing;
      }

      &:active::-moz-range-thumb {
        cursor: grabbing;
      }
    }
  }
}

@media (max-width: 640px) {
  .timeline-container {
    gap: 8px;
    margin: 0;
    .timeline-track-wrap {
      height: 32px;
    }
  }
}
</style>

<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'

interface Point {
  place?: string
  dateTime?: string
  detail?: string
}

interface Props {
  from: Point
  to: Point
  icon: string
  duration?: string
  plannedTiming?: string
  parts?: { durationMs: number, layover: boolean, tooltip: string }[]
}

const props = defineProps<Props>()

const points = computed(() => [props.from, props.to].map((point) => {
  const day = point.dateTime?.slice(0, 10)
  const date = new Date(`${day}T00:00:00Z`)

  return {
    ...point,
    time: point.dateTime?.slice(11, 16),
    date: Number.isNaN(date.getTime())
      ? day
      : date.toLocaleDateString('ru-RU', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        }),
  }
}))
</script>

<template>
  <div class="journey" :class="{ 'same-day': from.dateTime && from.dateTime.slice(0, 10) === to.dateTime?.slice(0, 10) }">
    <div
      v-for="(point, index) in points"
      :key="index"
      class="endpoint"
      :class="{ destination: index }"
    >
      <time v-if="point.time" :datetime="point.dateTime">{{ point.time }}</time>
      <span v-if="point.place" class="place">{{ point.place }}</span>
      <span v-if="point.detail" class="code">{{ point.detail }}</span>
      <span v-if="point.date" class="date">{{ point.date }}</span>
    </div>
    <div class="connection">
      <span v-if="duration && duration !== '---'">{{ duration }}</span>
      <span v-else-if="plannedTiming?.trim()">По плану · {{ plannedTiming }}</span>
      <span v-else-if="!points[0].time">Время отправления не указано</span>
      <div class="route-line">
        <div class="route-track">
          <div
            v-for="(part, index) in parts"
            :key="index"
            class="route-part"
            :class="{ 'is-layover': part.layover }"
            :style="{ flexGrow: part.durationMs }"
          >
            <KitTooltip :text="part.tooltip">
              <span class="track-hit-area" />
            </KitTooltip>
          </div>
        </div>
        <span class="route-icon"><Icon :icon="icon" /></span>
      </div>
      <slot />
    </div>
  </div>
</template>

<style scoped lang="scss">
.journey {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.9fr) minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
  color: var(--fg-primary-color);
  font-variant-numeric: tabular-nums;
}
.endpoint {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.12rem 0.6rem;
  time {
    font-size: var(--journey-time-size, 1.65rem);
    font-weight: 650;
    line-height: 1.2;
    width: var(--journey-time-width, 100%);
  }
}
.destination {
  grid-column: 3;
  justify-content: flex-end;
  text-align: right;
}
.place {
  font-weight: 600;
}
.code,
.date,
.connection {
  color: var(--fg-secondary-color);
  font-size: 0.825rem;
}
.same-day .date {
  display: var(--journey-date-display, block);
}
.date {
  width: 100%;
}
.code {
  font-weight: 600;
}
.connection {
  grid-area: 1 / 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  align-self: center;
  text-align: center;
  gap: 0.15rem;
}
.route-line {
  position: relative;
  display: flex;
  align-items: center;
  height: 1.25rem;
  width: 100%;
  color: var(--fg-accent-color);
  &::before,
  &::after {
    content: '';
    position: absolute;
    z-index: 1;
    width: 0.4rem;
    height: 0.4rem;
    border-radius: 50%;
    border: 1px solid currentColor;
    background: var(--bg-secondary-color);
    pointer-events: none;
  }
  &::before {
    left: 0;
  }
  &::after {
    right: 0;
  }
}
.route-track {
  display: flex;
  width: 100%;
  height: 100%;
  position: relative;
}

// Each leg paints only its own span, with identical pixel rounding at every zoom.
.route-track:empty::before,
.route-part::before {
  content: '';
  position: absolute;
  inset: calc(50% - 1px) 0 auto;
  height: 2px;
  background: var(--fg-accent-color);
  pointer-events: none;
}

.route-part {
  position: relative;
  flex-basis: 0;
  min-width: 0;

  &.is-layover::before {
    background: repeating-linear-gradient(to right, var(--fg-tertiary-color) 0 4px, transparent 4px 7px);
  }

  :deep(.kit-tooltip-wrapper),
  :deep(.kit-tooltip-trigger),
  .track-hit-area {
    display: block;
    width: 100%;
    height: 100%;
  }
}
.route-icon {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  padding-inline: 0.3rem;
  font-size: 1.05rem;
  background: var(--bg-secondary-color);
  color: var(--fg-secondary-color);
  pointer-events: none;
}
@container (max-width: 530px) {
  .journey {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }
  .destination {
    grid-column: 2;
  }
  .endpoint {
    font-size: 0.9rem;
    time {
      font-size: 1.25rem;
      width: 100%;
    }
  }
  .code {
    width: 100%;
  }
  .connection {
    grid-area: 2 / 1 / auto / -1;
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.4rem;
    font-size: 0.78rem;
    > span {
      min-width: 6em;
      text-align: left;
    }
  }
  .route-line {
    flex: 1;
    min-width: 4rem;
  }
}
</style>

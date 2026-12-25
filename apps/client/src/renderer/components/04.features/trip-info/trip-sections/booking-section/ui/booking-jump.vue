<script setup lang="ts">
import type { TimelineEntry } from '../lib/booking-timeline'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'

interface Props {
  entry: TimelineEntry
  active?: boolean
}

const props = defineProps<Props>()
const title = computed(() => props.entry.sublabel || props.entry.booking.title || props.entry.label)
const schedule = computed(() => {
  const { date, time } = props.entry
  const day = date && new Date(`${date}T00:00:00Z`).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

  return [day, time].filter(Boolean).join(' · ')
})
</script>

<template>
  <KitBtn
    variant="outlined"
    class="booking-jump"
    :class="{ active }"
    :data-kit-tooltip="title"
    :aria-label="`Перейти к ${active ? 'текущему' : 'следующему'} бронированию: ${title} ${schedule}`"
  >
    <span class="symbol"><Icon :icon="entry.icon" /></span>
    <span class="details">
      <span class="meta">
        <span class="status">{{ active ? 'Сейчас' : 'Далее' }}</span>
        <span v-if="schedule">{{ schedule }}</span>
      </span>
      <span class="route">{{ title }}</span>
    </span>
    <span class="open"><Icon icon="mdi:arrow-right" /></span>
  </KitBtn>
</template>

<style scoped lang="scss">
.booking-jump.kit-btn {
  --tone: var(--fg-accent-color);
  --wash: color-mix(in srgb, var(--tone) 12%, transparent);
  flex: 1 1 300px;
  min-width: 0;
  max-width: 100%;
  height: auto;
  padding: 0;
  text-align: left;
  border-radius: var(--r-m);
  border-color: color-mix(in srgb, var(--tone) 25%, var(--border-secondary-color));
  background: linear-gradient(105deg, var(--wash), transparent 70%), var(--bg-primary-color);
  color: var(--tone);

  &.active {
    --tone: var(--fg-success-color);
  }

  &:focus-visible {
    outline: 2px solid var(--tone);
    outline-offset: 2px;
  }

  &:hover:not(:disabled) {
    background-color: var(--bg-primary-color);
    border-color: var(--tone);
    box-shadow: 0 4px 14px var(--wash);
  }

  :deep(.kit-btn-content) {
    width: 100%;
    min-width: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    padding: 12px 0 12px 14px;
  }
}

.symbol,
.open {
  display: grid;
  place-items: center;
  font-size: 22px;
}

.symbol {
  width: 42px;
  height: 42px;
  background: var(--wash);
  border-radius: var(--r-s);
}

.details {
  display: grid;
  gap: 4px;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.35;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 10px;
  color: var(--fg-secondary-color);
  font-size: 0.8rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--fg-primary-color);
  font-weight: 600;
  &::before {
    content: '';
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--tone);
  }
}

.route {
  color: var(--fg-primary-color);
  font-size: 0.875rem;
  font-weight: 700;
}

.open {
  width: clamp(40px, 6vw, 64px);
  align-self: stretch;
  border-left: 1px dashed color-mix(in srgb, var(--tone) 36%, transparent);
}

@media (prefers-reduced-motion: no-preference) {
  .open svg {
    transition: transform 0.2s ease;
  }
  .booking-jump:hover .open svg {
    transform: translateX(3px);
  }
}
</style>

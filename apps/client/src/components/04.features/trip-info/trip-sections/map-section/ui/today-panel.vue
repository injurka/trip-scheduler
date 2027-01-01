<script setup lang="ts">
import type { Row } from '../lib/journey'
import type { todayPlan } from '../lib/views'
import { computed } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { openExternalUrl } from '~/shared/lib/opener'
import { minutes, timeZoneLabel } from '../lib/journey'
import { ordered } from '../lib/segments'

interface Props {
  schedule: ReturnType<typeof todayPlan>
  rows: Row[]
  now: Date
}
const props = defineProps<Props>()
const emit = defineEmits<{ focus: [row: Row], plan: [] }>()
const entries = computed(() => [props.schedule.current, props.schedule.next].flatMap((slot) => {
  if (!slot)
    return []

  const current = slot === props.schedule.current
  const row = props.rows.find(r => r.activity.id === slot.activity.id)
  const first = row && ordered(row)[0]
  const target = first && ('coordinates' in first ? first.coordinates : first.points[0]?.coordinates)
  const delta = (current ? slot.end : slot.start) - props.now.getTime()

  return [{
    activity: slot.activity,
    zone: timeZoneLabel(slot, props.schedule.today),
    current,
    row,
    target,
    countdown: (current ? 'Осталось ' : 'Через ') + minutes(Math.ceil(delta / 60000)),
  }]
}))

function directions([lng, lat]: [number, number]) {
  void openExternalUrl(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <section class="today" aria-label="Сегодня по местному времени">
    <article
      v-for="{ activity, current, zone, row, target, countdown } in entries"
      :key="activity.id"
      class="entry"
      :class="{ current }"
    >
      <div class="timing">
        <span class="status">{{ current ? 'Сейчас' : 'Далее' }}</span>
        <span>{{ activity.startTime }}–{{ activity.endTime }}</span>
        <span v-if="zone">{{ zone }}</span>
        <span class="countdown">{{ countdown }}</span>
      </div>
      <strong>{{ activity.title }}</strong>
      <div v-if="row" class="actions">
        <KitBtn
          variant="text"
          color="secondary"
          size="sm"
          icon="mdi:map-search-outline"
          :aria-label="`Показать на карте · ${activity.title}`"
          data-kit-tooltip="Показать на карте"
          @click="emit('focus', row)"
        />
        <KitBtn
          v-if="target"
          variant="text"
          color="secondary"
          size="sm"
          icon="mdi:google-maps"
          :aria-label="`К началу в Google Maps · ${activity.title}`"
          data-kit-tooltip="К началу в Google Maps"
          @click="directions(target)"
        />
      </div>
    </article>
    <div v-if="!entries.length" class="empty">
      {{ schedule.today.length ? 'На сегодня всё' : 'На сегодня нет планов' }}
      <KitBtn
        size="sm"
        variant="tonal"
        color="secondary"
        @click="emit('plan')"
      >
        Открыть план
      </KitBtn>
    </div>
  </section>
</template>

<style scoped lang="scss">
.today {
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;
  line-height: 1.35;
}

.entry {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 6px;
  padding: 8px 4px 8px 10px;

  & + & {
    border-top: 1px solid var(--border-secondary-color);
  }

  strong {
    color: var(--fg-primary-color);
    font-size: 0.9375rem;
    font-weight: 650;
    overflow-wrap: anywhere;
  }

  strong:last-child {
    grid-column: 1 / -1;
  }
}

.timing {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  padding-right: 4px;
}

.countdown {
  margin-left: auto;
}

@media (max-width: 360px) {
  .entry {
    padding: 6px 2px 6px 6px;

    strong {
      font-size: 0.875rem;
    }
  }

  .timing {
    font-size: 0.75rem;
  }
}

.status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;

  &::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 2px solid currentColor;
  }

  .current & {
    color: var(--fg-primary-color);

    &::before {
      background: var(--fg-accent-color);
      border-color: var(--fg-accent-color);
    }
  }
}

.actions {
  display: flex;
  gap: 4px;

  .kit-btn {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    color: var(--fg-primary-color);
    background: var(--bg-primary-color);

    &:focus-visible {
      outline: 2px solid var(--fg-accent-color);
    }
  }

  :deep(.kit-btn-icon) {
    font-size: 20px;
  }
}

.empty {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 12px;
}
</style>

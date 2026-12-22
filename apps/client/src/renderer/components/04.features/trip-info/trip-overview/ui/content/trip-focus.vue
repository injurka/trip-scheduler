<script setup lang="ts">
import type { BookingSectionContent } from '../../../trip-sections/booking-section/models/types'
import type { FinancesSectionContent } from '../../../trip-sections/finances-section/models/types'
import type { TripSectionType } from '~/shared/types/models/trip'
import { Icon } from '@iconify/vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { extractActivityLocation, openActivityMapRoute } from '~/components/03.domain/trip-info/lib/activity-location'
import { daySchedule, localClock } from '~/components/03.domain/trip-info/lib/schedule'
import { minutesToTime } from '~/shared/lib/date-time'
import { useTripClock } from '../../../composables/use-trip-clock'
import { useModuleStore } from '../../../composables/use-trip-info-module'

interface Props { cached: boolean, downloading: boolean }

const props = defineProps<Props>()
const emit = defineEmits<{ download: [] }>()

const { plan, sections } = useModuleStore(['plan', 'sections'])
const { today, tripClock, now, zones } = useTripClock()
const router = useRouter()

const downloadLabel = computed(() => props.downloading ? 'Загрузка…' : props.cached ? 'Сохранено офлайн · Обновить' : 'Скачать для поездки')
const days = computed(() => plan.calendarDays)
const last = computed(() => days.value.at(-1))
const finished = computed(() => plan.trip?.status === 'completed' || (!!last.value?.date && last.value.date.slice(0, 10) < tripClock.value.date && !today.value))
const clock = computed(() => today.value ? localClock(now.value, zones.value.get(today.value.id)) : tripClock.value)
const current = computed(() => {
  for (const day of days.value) {
    if (!day.date || Math.abs(Date.parse(day.date.slice(0, 10)) - Date.parse(clock.value.date)) > 86400000)
      continue

    const active = daySchedule(day.date, day.activities, localClock(now.value, zones.value.get(day.id))).current

    if (active)
      return active
  }

  return undefined
})
const next = computed(() => today.value && daySchedule(today.value.date, today.value.activities, clock.value).next)
const focus = computed(() => current.value ?? next.value)
const booking = computed(() => {
  const block = focus.value?.sections?.find(section => section.type === 'booking')
  const content = section('bookings')?.content as BookingSectionContent | undefined

  return content?.bookings?.find(b => b.id === block?.bookingId)
})
const transactions = computed(() => (section('finances')?.content as FinancesSectionContent | undefined)?.transactions ?? [])
const spent = computed(() => {
  const totals = new Map<string, number>()

  for (const tx of transactions.value) {
    if (tx.date === clock.value.date && tx.status !== 'planned')
      totals.set(tx.currency, (totals.get(tx.currency) ?? 0) + tx.amount)
  }

  return [...totals].map(([currency, value]) => `${value.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ${currency}`).join(' · ')
})

function section(type: TripSectionType) {
  return sections.sections.find(s => s.type === type)
}
function openDay(day: string, view = 'plan') {
  void router.push({ query: { day, view } })
}
</script>

<template>
  <section
    v-if="days.length && (today || current || finished)"
    class="trip-focus"
    :class="{ 'is-finished': finished && !today && !current }"
    aria-label="Сводка путешествия"
  >
    <template v-if="today || current">
      <div class="focus-header">
        <div class="summary-label">
          {{ today ? 'Сегодня' : 'Ночной маршрут' }}
          <small v-if="today" class="day-count">День {{ days.indexOf(today) + 1 }} из {{ days.length }}</small>
          <small :title="clock.zone" :aria-label="`Местное время ${minutesToTime(clock.minutes)}`" class="local-time">
            <Icon icon="mdi:clock-outline" />
            {{ minutesToTime(clock.minutes) }}
          </small>
        </div>
        <KitBtn
          v-if="!finished"
          class="cache"
          :aria-label="downloadLabel"
          :title="downloadLabel"
          variant="text"
          size="sm"
          :icon="downloading ? 'mdi:cloud-sync-outline' : cached ? 'mdi:cloud-check-outline' : 'mdi:cloud-download-outline'"
          :disabled="downloading"
          @click="emit('download')"
        >
          <span class="cache-label">{{ downloadLabel }}</span>
        </KitBtn>
      </div>
      <div class="focus-body">
        <div class="schedule">
          <div v-if="current" class="event is-current">
            <span>Сейчас <b>{{ current.startTime }}–{{ current.endTime }}</b></span>
            <strong>{{ current.title }}</strong>
          </div>
          <div v-if="next" class="event">
            <span>Далее <b>{{ next.startTime }}</b></span>
            <strong>{{ next.title }}</strong>
          </div>
          <strong v-if="!focus">{{ today?.title || 'На сегодня событий больше нет' }}</strong>
        </div>
        <div class="actions">
          <KitBtn size="sm" @click="openDay(focus?.dayId || today!.id)">
            Открыть день
          </KitBtn>
          <KitBtn
            v-if="focus"
            size="sm"
            variant="outlined"
            icon="mdi:directions"
            @click="openActivityMapRoute(focus)"
          >
            {{ extractActivityLocation(focus)?.coordsText ? 'Маршрут' : 'Найти на карте' }}
          </KitBtn>
          <KitBtn
            v-if="booking"
            size="sm"
            variant="outlined"
            icon="mdi:ticket-outline"
            @click="router.push({ query: { section: 'bookings', booking: booking.id } })"
          >
            Открыть бронь
          </KitBtn>
        </div>
      </div>
      <small v-if="spent" class="spent">Сегодня оплачено · {{ spent }}</small>
    </template>
    <template v-else-if="finished">
      <div class="summary-label" :class="{ 'is-on-cover': plan.trip?.status === 'completed' }">
        <Icon icon="mdi:check-circle-outline" /> Поездка завершена
      </div>
      <div class="recap-actions">
        <KitBtn
          size="sm"
          variant="text"
          icon="mdi:image-multiple-outline"
          @click="openDay(days[0].id, 'memories')"
        >
          <span>Воспоминания<span class="detail"> по дням</span></span>
        </KitBtn>
        <KitBtn
          v-if="section('finances')"
          size="sm"
          variant="text"
          icon="mdi:chart-donut"
          @click="router.push({ query: { section: 'finances' } })"
        >
          Итоги расходов
        </KitBtn>
      </div>
    </template>
  </section>
</template>

<style scoped lang="scss">
.trip-focus {
  display: grid;
  container-type: inline-size;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  padding: 10px clamp(12px, 2vw, 22px) 18px;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  box-shadow: var(--s-xs);
  overflow-wrap: anywhere;
}
.trip-focus.is-finished {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 0;
  container-type: normal;
  box-shadow: none;
  background: none;
  border: none;

  .summary-label {
    color: var(--fg-primary-color);
    font-weight: 600;

    .iconify {
      color: var(--fg-accent-color);
      font-size: 1.25rem;
    }
  }

  .recap-actions {
    display: flex;
    gap: 4px;
  }
}
.summary-label,
.focus-header,
.local-time {
  display: flex;
  align-items: center;
  gap: 8px;
}

.summary-label {
  flex-wrap: wrap;
  font-weight: 650;
  gap: 4px 10px;
}

small {
  color: var(--fg-secondary-color);
  font-weight: 500;
  font-size: 0.85rem;
}

.focus-header {
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border-secondary-color);
}

.day-count {
  padding: 3px 9px;
  background: rgba(var(--fg-accent-color-rgb), 0.09);
  color: var(--fg-accent-color);
  border-radius: var(--r-full);
  font-size: 0.8rem;
  font-weight: 600;
}

.local-time {
  gap: 4px;
  font-variant-numeric: tabular-nums;
}

.focus-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 20px;
}

.event {
  position: relative;
  padding-left: 26px;

  &::before {
    content: '';
    position: absolute;
    top: 5px;
    left: 4px;
    width: 10px;
    height: 10px;
    box-sizing: border-box;
    border: 2px solid var(--fg-tertiary-color);
    border-radius: 50%;
  }

  &:not(:last-child) {
    padding-bottom: 16px;

    &::after {
      content: '';
      position: absolute;
      left: 8px;
      top: 19px;
      bottom: -1px;
      border-left: 2px dotted var(--border-primary-color);
    }
  }

  span {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 0.82rem;
    line-height: 20px;
    color: var(--fg-secondary-color);
    font-weight: 600;
  }

  b {
    font-weight: 500;
    color: var(--fg-secondary-color);
    font-variant-numeric: tabular-nums;
  }

  strong {
    display: block;
    margin-top: 3px;
    font-size: 1rem;
    line-height: 1.35;
    font-weight: 550;
  }

  &:first-child strong {
    font-size: 1.12rem;
    font-weight: 650;
  }

  &.is-current {
    span {
      color: var(--fg-accent-color);
    }

    &::before {
      border-color: var(--fg-accent-color);
      background: var(--fg-accent-color);
      box-shadow: 0 0 0 4px rgba(var(--fg-accent-color-rgb), 0.14);
    }
  }
}

.actions {
  display: grid;
  gap: 8px;
  min-width: 164px;
}

.spent {
  padding-top: 12px;
  border-top: 1px solid var(--border-secondary-color);
}

@container (max-width: 600px) {
  .focus-body {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }

  .actions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    min-width: 0;

    :deep(.kit-btn) {
      min-height: 44px;
      height: auto;
      padding: 8px;
      white-space: normal;

      &:last-child:nth-child(odd) {
        grid-column: 1 / -1;
      }
    }
  }

  .focus-header .cache {
    flex: 0 0 44px;
    height: 44px;
    padding: 0;

    .cache-label {
      display: none;
    }
  }
}

@container (max-width: 340px) {
  .local-time {
    flex-basis: 100%;
  }
}

@include media-down(md) {
  .trip-focus.is-finished {
    flex-direction: column;
    align-items: stretch;

    .is-on-cover,
    .detail {
      display: none;
    }
  }

  .recap-actions {
    align-items: center;
    gap: 0;
    padding: 3px;
    background: var(--bg-secondary-color);
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-m);

    :deep(.kit-btn) {
      flex: 1;
      min-width: 0;
      min-height: 44px;
      height: auto;
      padding: 8px 2px;
      color: var(--fg-primary-color);
      border-radius: var(--r-s);
      white-space: normal;
    }

    :deep(.kit-btn-content) {
      gap: 6px;
    }

    :deep(.kit-btn-icon) {
      color: var(--fg-accent-color);
    }

    &:has(> :nth-child(2))::before {
      content: '';
      width: 1px;
      height: 22px;
      background: var(--border-secondary-color);
    }

    > :first-child {
      order: -1;
    }
  }
}
</style>

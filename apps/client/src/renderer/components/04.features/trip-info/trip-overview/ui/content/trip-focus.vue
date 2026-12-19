<script setup lang="ts">
import type { BookingSectionContent } from '../../../trip-sections/booking-section/models/types'
import type { FinancesSectionContent } from '../../../trip-sections/finances-section/models/types'
import type { TripSectionType } from '~/shared/types/models/trip'
import { Icon } from '@iconify/vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { extractActivityLocation, openActivityMapRoute } from '~/components/03.domain/trip-info/lib/activity-location'
import { daySchedule, localClock } from '~/components/03.domain/trip-info/lib/schedule'
import { useTripClock } from '../../../composables/use-trip-clock'
import { useModuleStore } from '../../../composables/use-trip-info-module'

interface Props { cached: boolean, downloading: boolean }
defineProps<Props>()
const emit = defineEmits<{ download: [] }>()
const { plan, sections } = useModuleStore(['plan', 'sections'])
const { today, tripClock, now, zones } = useTripClock()
const router = useRouter()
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
      <div class="summary-label">
        <Icon icon="mdi:compass-outline" />
        {{ today ? `Сегодня · день ${days.indexOf(today) + 1} из ${days.length}` : 'Ночной маршрут' }}
        <small>{{ clock.zone }}</small>
      </div>
      <div v-if="current" class="event">
        <span>Сейчас · {{ current.startTime }}–{{ current.endTime }}</span>
        <strong>{{ current.title }}</strong>
      </div>
      <div v-if="next" class="event">
        <span>Далее · {{ next.startTime }}</span>
        <strong>{{ next.title }}</strong>
      </div>
      <strong v-if="!focus">{{ today?.title || 'На сегодня событий больше нет' }}</strong>
      <div class="actions">
        <KitBtn size="sm" @click="openDay(focus?.dayId || today!.id)">
          Открыть день
        </KitBtn>
        <KitBtn
          v-if="focus"
          size="sm"
          variant="tonal"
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
      <small v-if="spent">Сегодня оплачено · {{ spent }}</small>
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
    <KitBtn
      v-if="!finished"
      class="cache"
      variant="text"
      size="sm"
      :icon="cached ? 'mdi:cloud-check-outline' : 'mdi:cloud-download-outline'"
      :disabled="downloading"
      @click="emit('download')"
    >
      {{ downloading ? 'Загрузка…' : cached ? 'Сохранено офлайн · Обновить' : 'Скачать для поездки' }}
    </KitBtn>
  </section>
</template>

<style scoped lang="scss">
.trip-focus {
  display: grid;
  gap: 12px;
  padding: clamp(14px, 3vw, 22px);
  margin-bottom: 12px;
  background: linear-gradient(120deg, rgba(var(--fg-accent-color-rgb), 0.08), transparent), var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  overflow-wrap: anywhere;
}
.trip-focus.is-finished {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 0;
  margin-bottom: 0;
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
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.summary-label {
  font-weight: 650;
  color: var(--fg-accent-color);
}
small {
  color: var(--fg-secondary-color);
  font-weight: 500;
  font-size: 0.85rem;
}
.summary-label small {
  margin-left: auto;
}
.event {
  display: grid;
  gap: 2px;
  font-variant-numeric: tabular-nums;
  span {
    font-size: 0.85rem;
    color: var(--fg-secondary-color);
  }
  strong {
    font-size: 1.12rem;
  }
}
.cache {
  justify-self: start;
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

@include media-down(sm) {
  .actions :deep(.kit-btn) {
    min-height: 44px;
  }
}
</style>

<script setup lang="ts">
import type { ReviewTrip } from '~/shared/types/models/destination-review'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitCheckbox } from '~/components/01.kit/kit-checkbox'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitInput } from '~/components/01.kit/kit-input'
import { useReviewTrips } from '../../composables/use-review-trips'
import { tripDay, tripPeriod, tripSelectionLabel } from '../../lib/review-trips'

interface Props {
  cityId: string
  cityName: string
}

const props = defineProps<Props>()
const visible = defineModel<boolean>('visible', { required: true })
const trips = defineModel<ReviewTrip[]>({ required: true })
const {
  options,
  filtered,
  loading,
  failed,
  expanded,
  selected,
  days,
  query,
  toggleDays,
  toggleTrip,
  toggleDay,
  loadDays,
  loadTrips,
  selection,
} = useReviewTrips(props.cityId, trips.value)

const summary = computed(() => tripSelectionLabel(selected.value.size, [...selected.value.values()].reduce((sum, dates) => sum + dates.length, 0)))

function apply() {
  trips.value = selection()
  visible.value = false
}
</script>

<template>
  <KitDialogWithClose
    v-model:visible="visible"
    title="Путешествия и дни"
    content-class="review-trips-dialog"
    :max-width="580"
  >
    <div v-if="loading" class="message" role="status">
      Загружаем поездки…
    </div>
    <div v-else-if="failed" class="message" role="alert">
      Не удалось загрузить поездки
      <KitBtn size="sm" variant="tonal" @click="loadTrips">
        Повторить
      </KitBtn>
    </div>
    <div v-else-if="!options.length" class="message">
      Здесь появятся ваши путешествия и поездки, в которых вы участвуете.
    </div>
    <template v-else>
      <div class="picker-header">
        <p>Отметьте поездки или отдельные дни.</p>
        <KitInput
          v-if="options.length > 5"
          v-model="query"
          size="sm"
          icon="mdi:magnify"
          aria-label="Поиск поездки"
          placeholder="Поиск по названию"
        />
      </div>
      <p v-if="!filtered.length" class="message">
        Поездок с таким названием нет
      </p>
      <div
        v-for="trip in filtered"
        :key="trip.tripId"
        class="trip"
        :class="{ chosen: selected.has(trip.tripId) }"
      >
        <div class="trip-row">
          <KitCheckbox
            class="trip-choice"
            :model-value="selected.has(trip.tripId)"
            @update:model-value="toggleTrip(trip.tripId, !!$event)"
          >
            <strong>
              <Icon v-if="trip.visibility === 'private'" icon="mdi:lock-outline" aria-label="Закрытая поездка" />
              {{ trip.title }}
            </strong>
            <span class="period">{{ tripPeriod(trip) }}</span>
            <span v-if="trip.matchesCity" class="match"><Icon icon="mdi:map-marker-outline" />{{ cityName }}</span>
          </KitCheckbox>
          <button
            v-if="trip.hasGallery"
            type="button"
            class="expand"
            :aria-expanded="expanded === trip.tripId"
            :aria-label="`Дни поездки «${trip.title}»`"
            @click="toggleDays(trip.tripId)"
          >
            <Icon icon="mdi:calendar-month-outline" />
            {{ selected.get(trip.tripId)?.length || 'Дни' }}
            <Icon :icon="expanded === trip.tripId ? 'mdi:chevron-up' : 'mdi:chevron-down'" />
          </button>
        </div>
        <div v-if="expanded === trip.tripId" class="days">
          <span v-if="!days.has(trip.tripId)" role="status">Загружаем дни…</span>
          <div v-else-if="!days.get(trip.tripId)" class="retry" role="alert">
            Не удалось загрузить дни
            <KitBtn variant="text" size="sm" @click="loadDays(trip.tripId)">
              Повторить
            </KitBtn>
          </div>
          <span v-else-if="!days.get(trip.tripId)?.length">В плане и галерее пока нет дней с датами.</span>
          <KitCheckbox
            v-for="day in days.get(trip.tripId)"
            :key="day.date"
            class="day"
            :model-value="selected.get(trip.tripId)?.includes(day.date) ?? false"
            @update:model-value="toggleDay(trip.tripId, day.date, !!$event)"
          >
            <time :datetime="day.date">{{ tripDay(day.date, trip) }}</time>
            <span>{{ day.title }}</span>
            <span v-if="day.mediaCount" class="media" :aria-label="`Фото и видео — ${day.mediaCount}`">
              <Icon icon="mdi:image-multiple-outline" /> {{ day.mediaCount }}
            </span>
          </KitCheckbox>
        </div>
      </div>
    </template>
    <template #footer>
      <span v-if="!loading && !failed" class="counter" aria-live="polite">{{ summary }}</span>
      <KitBtn :disabled="loading || failed" @click="apply">
        Готово
      </KitBtn>
    </template>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
:global(.dialog-content-wrapper.review-trips-dialog) {
  height: 720px;
  gap: 12px;
}

:global(.review-trips-dialog .dialog-footer) {
  align-items: center;
  margin-top: 0;
  padding-top: 12px;
}

.message,
.picker-header,
.counter,
.period,
.days {
  color: var(--fg-secondary-color);
  font-size: 0.875rem;
}

.message {
  display: grid;
  justify-items: center;
  text-align: center;
  padding: 32px 12px;
  gap: 10px;
}

.picker-header {
  position: sticky;
  z-index: 1;
  top: 0;
  background: var(--bg-primary-color);
  display: grid;
  gap: 10px;
  padding-bottom: 12px;

  p {
    margin: 0;
  }
}

.counter {
  margin-right: auto;
}

.trip {
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  overflow: hidden;
  margin-bottom: 8px;
  overflow-wrap: anywhere;

  &.chosen {
    border-color: var(--fg-accent-color);
  }
}

.trip-row,
.expand,
.media,
.match,
.retry {
  display: flex;
  align-items: center;
  gap: 4px;
}

.trip-choice {
  padding: 12px;
  flex: 1;
  min-width: 0;
  gap: 10px;
  font-size: 0.9375rem;
  color: var(--fg-primary-color);

  :deep(.kit-checkbox-label) {
    display: grid;
    gap: 3px;
  }

  .period,
  .match {
    font-size: 0.8125rem;
  }
}

.match {
  color: var(--fg-secondary-color);
  .iconify {
    color: var(--fg-accent-color);
  }
}

.expand {
  cursor: pointer;
  justify-content: center;
  flex-shrink: 0;
  padding: 0 8px;
  margin-right: 8px;
  min-height: 44px;
  border-radius: var(--r-s);
  background: var(--bg-secondary-color);
  color: var(--fg-primary-color);
  font-size: 0.875rem;
  font-weight: 600;

  .iconify {
    font-size: 1.1rem;
  }
  &[aria-expanded='true'] {
    color: var(--fg-accent-color);
  }
}

.days {
  display: grid;
  border-top: 1px solid var(--border-secondary-color);
  background: var(--bg-secondary-color);
  padding: 4px 12px;

  > span {
    padding: 12px 0;
  }
}

.day {
  min-height: 46px;
  padding-block: 6px;

  & + & {
    border-top: 1px solid var(--border-secondary-color);
  }

  :deep(.kit-checkbox-label) {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 8px;
    align-items: center;
    flex: 1;
  }

  time {
    color: var(--fg-primary-color);
    font-weight: 600;
    min-width: 54px;
  }
}

.media {
  white-space: nowrap;
  font-size: 0.8125rem;
}
@media (max-height: 500px) {
  .picker-header p {
    display: none;
  }
}

@include media-down(sm) {
  .picker-header :deep(input) {
    font-size: 1rem;
  }
}
</style>

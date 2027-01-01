<script setup lang="ts">
import type { ReviewTrip } from '~/shared/types/models/destination-review'
import { Icon } from '@iconify/vue'
import { reactive } from 'vue'
import { RouterLink } from 'vue-router'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { AppRouteNames } from '~/shared/constants/routes'
import { tripDay, tripPeriod } from '../../lib/review-trips'

interface Props {
  trips: ReviewTrip[]
}

defineProps<Props>()
const emit = defineEmits<{ navigate: [open: () => void] }>()

// Two short rows on a phone, reserving the last place for "Ещё" on longer visits.
const previewDays = 5
const expanded = reactive(new Set<string>())

function visibleDates({ dates, tripId }: ReviewTrip) {
  return dates.length > previewDays + 1 && !expanded.has(tripId) ? dates.slice(0, previewDays) : dates
}

function toggleDates(tripId: string) {
  if (!expanded.delete(tripId))
    expanded.add(tripId)
}

function destination(trip: ReviewTrip, date?: string) {
  return {
    name: AppRouteNames.TripInfo,
    params: { id: trip.tripId },
    query: trip.hasGallery ? { section: 'gallery', galleryDay: date } : {},
  }
}

// Let modified clicks open a new tab. Ordinary navigation waits for dialog history cleanup.
function open(event: MouseEvent, navigate: () => void) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button !== 0)
    return

  event.preventDefault()
  emit('navigate', navigate)
}
</script>

<template>
  <section class="review-trips">
    <h3><Icon icon="mdi:bag-suitcase-outline" /> Путешествия</h3>
    <div v-for="trip in trips" :key="trip.tripId" class="linked-trip">
      <RouterLink v-slot="{ href, navigate }" custom :to="destination(trip)">
        <a class="trip-link" :href="href" @click="open($event, navigate)">
          <span>
            <strong>
              <Icon v-if="trip.visibility === 'private'" icon="mdi:lock-outline" aria-label="Закрытая поездка" />
              {{ trip.title }}
            </strong>
            <span class="period">{{ tripPeriod(trip) }}</span>
          </span>
          <Icon icon="mdi:chevron-right" />
        </a>
      </RouterLink>
      <div v-if="trip.hasGallery && trip.dates.length" class="linked-days">
        <RouterLink
          v-for="date in visibleDates(trip)"
          :key="date"
          v-slot="{ href, navigate }"
          custom
          :to="destination(trip, date)"
        >
          <a
            class="day-link"
            :href="href"
            :aria-label="`Галерея за ${tripDay(date, trip)} · ${trip.title}`"
            @click="open($event, navigate)"
          >
            <Icon icon="mdi:image-multiple-outline" />
            <time :datetime="date">{{ tripDay(date, trip) }}</time>
          </a>
        </RouterLink>
        <KitBtn
          v-if="trip.dates.length > previewDays + 1"
          variant="text"
          size="sm"
          class="more-days"
          :aria-expanded="expanded.has(trip.tripId)"
          @click="toggleDates(trip.tripId)"
        >
          {{ expanded.has(trip.tripId) ? 'Свернуть' : `Ещё ${trip.dates.length - previewDays}` }}
        </KitBtn>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.review-trips {
  display: grid;
  gap: 10px;
  color: var(--fg-primary-color);

  h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 1.25rem;
    margin: 0;

    .iconify {
      color: var(--fg-accent-color);
    }
  }
}

.linked-trip {
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
}

.trip-link,
.day-link {
  display: flex;
  gap: 8px;
  align-items: center;
  color: inherit;
  text-decoration: none;

  &:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: 1px;
  }

  @include hover {
    color: var(--fg-accent-color);
  }
}

.trip-link {
  justify-content: space-between;
  padding: 12px;
  overflow-wrap: anywhere;
  border-radius: inherit;
  font-size: 0.9375rem;

  > .iconify {
    font-size: 1.25rem;
    flex: none;
  }
}

.period {
  display: block;
  margin-top: 3px;
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;
}

.linked-days {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 12px 12px;
}

.day-link,
.more-days {
  min-height: 44px;
}

.day-link {
  padding: 0 10px;
  font-size: 0.875rem;
  font-weight: 600;
  border-radius: var(--r-s);
  background: var(--bg-secondary-color);

  .iconify {
    color: var(--fg-accent-color);
  }

  @media (max-width: 359px) {
    gap: 6px;
    padding: 0 6px;
  }
}
</style>

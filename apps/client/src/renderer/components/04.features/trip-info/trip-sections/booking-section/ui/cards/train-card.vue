<script setup lang="ts">
import type { HighlightStatus } from '../../composables/use-booking-section'
import type { Booking, TrainData } from '../../models/types'
import { Icon } from '@iconify/vue'
import { useRoute } from 'vue-router'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { useTripPlanStore } from '~/components/04.features/trip-info/trip-plan/store'
import BookingCardWrapper from '../shared/booking-card-wrapper.vue'
import BookingDateTimeField from '../shared/booking-date-time-field.vue'
import BookingField from '../shared/booking-field.vue'
import BookingLocationField from '../shared/booking-location-field.vue'
import BookingLocationViewer from '../shared/booking-location-viewer.vue'
import BookingRoute from '../shared/booking-route.vue'
import BookingSourceLink from '../shared/booking-source-link.vue'
import BookingTextareaField from '../shared/booking-textarea-field.vue'
import BookingPhotos from './components/booking-photos.vue'

interface Props {
  booking: Booking & { type: 'train' }
  readonly: boolean
  highlightStatus?: HighlightStatus
  showDragHandle?: boolean
  startEditing?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  highlightStatus: null,
  showDragHandle: true,
})
const emit = defineEmits<{
  (e: 'delete'): void
  (e: 'update:booking', value: Booking & { type: 'train' }): void
}>()

const route = useRoute()
const tripPlanStore = useTripPlanStore()

const isDepartureLocationPickerOpen = ref(false)
const isArrivalLocationPickerOpen = ref(false)
const isDepartureLocationViewerOpen = ref(false)
const isArrivalLocationViewerOpen = ref(false)

const tripId = computed(() => (route?.params?.id as string) || tripPlanStore?.currentTripId || '')
const photosList = computed<string[]>(() => props.booking.data.photos || props.booking.data.imageUrls || [])
const trainNumber = computed(() => props.booking.data.trainNumber?.trim())
const totalDurationMs = computed(() => {
  const startDate = createDateWithTimezone(props.booking.data.departureDateTime, props.booking.data.departureTimeZone)
  const endDate = createDateWithTimezone(props.booking.data.arrivalDateTime, props.booking.data.arrivalTimeZone)

  if (!startDate || !endDate)
    return null

  return endDate.getTime() - startDate.getTime()
})
const totalDurationFormatted = computed(() => {
  return totalDurationMs.value === null ? '' : formatDuration(totalDurationMs.value)
})

function updateDataField<K extends keyof TrainData>(key: K, value: TrainData[K]) {
  emit('update:booking', {
    ...props.booking,
    data: { ...props.booking.data, [key]: value },
  })
}
function updateTitle(newTitle: string) {
  emit('update:booking', { ...props.booking, title: newTitle })
}
function updatePhotos(newPhotos: string[]) {
  emit('update:booking', {
    ...props.booking,
    data: {
      ...props.booking.data,
      photos: newPhotos,
      imageUrls: newPhotos,
    },
  })
}
function createDateWithTimezone(dateTime?: string, timeZone?: string): Date | null {
  if (!dateTime || !dateTime.includes('T'))
    return null

  const hasOffset = /Z|[+-]\d{2}(?::\d{2})?$/.test(dateTime)

  if (hasOffset) {
    const date = new Date(dateTime)

    return Number.isNaN(date.getTime()) ? null : date
  }

  if (timeZone) {
    const fullIso = `${dateTime}${timeZone}`
    const date = new Date(fullIso)

    return Number.isNaN(date.getTime()) ? null : date
  }

  return null
}
function formatDuration(ms: number) {
  if (ms < 0)
    return '---'

  const hours = Math.floor(ms / (1000 * 60 * 60))
  const minutes = Math.round((ms % (1000 * 60 * 60)) / (1000 * 60))

  return [hours && `${hours} ч`, minutes && `${minutes} мин`].filter(Boolean).join(' ') || '0 мин'
}
</script>

<template>
  <BookingCardWrapper
    :route-places="[booking.data.departureStation, booking.data.arrivalStation]"
    :service="trainNumber ? `№${trainNumber}` : ''"
    :status="booking.reservationStatus"
    :title="booking.title"
    :icon="booking.icon"
    icon-tone="train"
    :readonly="readonly"
    :highlight-status="highlightStatus"
    :start-editing="startEditing"
    :show-drag-handle="showDragHandle"
    @update:status="emit('update:booking', { ...booking, reservationStatus: $event })"
    @delete="$emit('delete')"
    @update:title="updateTitle"
  >
    <template #badge>
      <div v-if="photosList.length > 0" class="booking-photos-badge" :data-kit-tooltip="`Билетов/фото: ${photosList.length}`">
        <Icon icon="mdi:ticket-outline" />
        <span>{{ photosList.length }}</span>
      </div>
    </template>
    <BookingRoute
      icon="mdi:train"
      :from="{ place: booking.data.departureStation, dateTime: booking.data.departureDateTime }"
      :to="{ place: booking.data.arrivalStation, dateTime: booking.data.arrivalDateTime }"
      :duration="totalDurationFormatted"
    />
    <template #details="{ viewing }">
      <div class="details-grid">
        <div v-if="!viewing || booking.data.departureStationLocation" class="address-field-wrapper span-2">
          <BookingField
            :model-value="booking.data.departureStation"
            label="Станция отправления"
            icon="mdi:map-marker-radius-outline"
            :readonly="viewing"
            @update:model-value="updateDataField('departureStation', $event)"
          />
          <KitBtn
            v-if="!viewing"
            icon="mdi:map-marker-outline"
            aria-label="Указать на карте"
            data-kit-tooltip
            @click="isDepartureLocationPickerOpen = true"
          />
          <KitBtn
            v-if="viewing && booking.data.departureStationLocation"
            icon="mdi:map-search-outline"
            aria-label="Посмотреть на карте"
            data-kit-tooltip
            variant="text"
            @click="isDepartureLocationViewerOpen = true"
          />
        </div>
        <div v-if="!viewing || booking.data.arrivalStationLocation" class="address-field-wrapper span-2">
          <BookingField
            :model-value="booking.data.arrivalStation"
            label="Станция прибытия"
            icon="mdi:map-marker-radius-outline"
            :readonly="viewing"
            @update:model-value="updateDataField('arrivalStation', $event)"
          />
          <KitBtn
            v-if="!viewing"
            icon="mdi:map-marker-outline"
            aria-label="Указать на карте"
            data-kit-tooltip
            @click="isArrivalLocationPickerOpen = true"
          />
          <KitBtn
            v-if="viewing && booking.data.arrivalStationLocation"
            icon="mdi:map-search-outline"
            aria-label="Посмотреть на карте"
            data-kit-tooltip
            variant="text"
            @click="isArrivalLocationViewerOpen = true"
          />
        </div>

        <BookingDateTimeField
          v-if="!viewing"
          :model-value="booking.data.departureDateTime"
          label="Время отправления"
          icon="mdi:clock-start"
          :readonly="viewing"
          type="datetime"
          @update:model-value="updateDataField('departureDateTime', $event)"
        />
        <BookingField
          v-if="!viewing || booking.data.departureDateTime?.includes('T')"
          :model-value="booking.data.departureTimeZone"
          label="Часовой пояс отправления"
          icon="mdi:clock-time-four-outline"
          :readonly="viewing"
          placeholder="+03:00"
          @update:model-value="updateDataField('departureTimeZone', $event)"
        />

        <BookingDateTimeField
          v-if="!viewing"
          :model-value="booking.data.arrivalDateTime"
          label="Время прибытия"
          icon="mdi:clock-end"
          :readonly="viewing"
          type="datetime"
          @update:model-value="updateDataField('arrivalDateTime', $event)"
        />
        <BookingField
          v-if="!viewing || booking.data.arrivalDateTime?.includes('T')"
          :model-value="booking.data.arrivalTimeZone"
          label="Часовой пояс прибытия"
          icon="mdi:clock-time-four-outline"
          :readonly="viewing"
          placeholder="+08:00"
          @update:model-value="updateDataField('arrivalTimeZone', $event)"
        />

        <BookingField
          :model-value="booking.data.departurePlatform"
          label="Платформа (отпр.)"
          icon="mdi:sign-direction"
          :readonly="viewing"
          @update:model-value="updateDataField('departurePlatform', $event)"
        />
        <BookingField
          :model-value="booking.data.arrivalPlatform"
          label="Платформа (приб.)"
          icon="mdi:sign-direction"
          :readonly="viewing"
          @update:model-value="updateDataField('arrivalPlatform', $event)"
        />

        <BookingField
          v-if="!viewing"
          :model-value="booking.data.trainNumber"
          label="Номер поезда"
          icon="mdi:pound"
          :readonly="viewing"
          @update:model-value="updateDataField('trainNumber', $event)"
        />
        <BookingField
          v-if="!viewing"
          :model-value="totalDurationFormatted"
          label="В пути"
          icon="mdi:timer-sand"
          :readonly="viewing"
          disabled
        />

        <BookingField
          :model-value="booking.data.carriage"
          label="Вагон"
          icon="mdi:train-car"
          :readonly="viewing"
          @update:model-value="updateDataField('carriage', $event)"
        />
        <BookingField
          :model-value="booking.data.seat"
          label="Место"
          icon="mdi:seat-passenger"
          :readonly="viewing"
          @update:model-value="updateDataField('seat', $event)"
        />

        <BookingField
          :model-value="booking.data.bookingReference"
          label="Номер бронирования"
          icon="mdi:barcode-scan"
          :readonly="viewing"
          class="span-2"
          @update:model-value="updateDataField('bookingReference', $event)"
        />

        <BookingField
          v-if="!viewing"
          :model-value="booking.data.sourceUrl"
          label="Ссылка на бронирование"
          icon="mdi:link-variant"
          :readonly="viewing"
          class="span-2"
          placeholder="https://..."
          @update:model-value="updateDataField('sourceUrl', $event)"
        />
        <BookingSourceLink
          v-else
          :url="booking.data.sourceUrl"
          label="Ссылка на бронирование"
        />
        <BookingTextareaField
          v-if="!viewing || booking.data.notes"
          :model-value="booking.data.notes"
          label="Заметки"
          icon="mdi:note-text-outline"
          :readonly="viewing"
          class="span-2"
          @update:model-value="updateDataField('notes', $event)"
        />

        <KitDivider v-if="!viewing || photosList.length > 0" class="span-2" />

        <BookingPhotos
          v-if="!viewing || photosList.length > 0"
          :photos="photosList"
          :readonly="viewing"
          :trip-id="tripId"
          title="Билеты и фотографии"
          icon="mdi:ticket-outline"
          class="span-2"
          @update:photos="updatePhotos"
        />
      </div>
    </template>
  </BookingCardWrapper>

  <BookingLocationField
    v-if="!readonly"
    v-model:visible="isDepartureLocationPickerOpen"
    :model-value="booking.data.departureStationLocation"
    label="Локация станции отправления"
    :readonly="readonly"
    @update:model-value="updateDataField('departureStationLocation', $event)"
  />
  <BookingLocationField
    v-if="!readonly"
    v-model:visible="isArrivalLocationPickerOpen"
    :model-value="booking.data.arrivalStationLocation"
    label="Локация станции прибытия"
    :readonly="readonly"
    @update:model-value="updateDataField('arrivalStationLocation', $event)"
  />

  <BookingLocationViewer
    v-model:visible="isDepartureLocationViewerOpen"
    :location="booking.data.departureStationLocation"
    :title="booking.data.departureStation || 'Станция отправления'"
  />
  <BookingLocationViewer
    v-model:visible="isArrivalLocationViewerOpen"
    :location="booking.data.arrivalStationLocation"
    :title="booking.data.arrivalStation || 'Станция прибытия'"
  />
</template>

<style scoped lang="scss">
.details-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.7rem 1rem;
}

.span-2 {
  grid-column: span 2 / span 2;
}

.address-field-wrapper {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: flex-end;
  gap: 8px;

  :deep(.booking-field) {
    min-width: 0;
  }
  .kit-btn {
    flex-shrink: 0;
    height: 36px;
  }
}

.booking-photos-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  background-color: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-full);
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--fg-secondary-color);
  margin-right: 4px;

  svg {
    font-size: 0.85rem;
    color: var(--fg-accent-color);
  }
}
</style>

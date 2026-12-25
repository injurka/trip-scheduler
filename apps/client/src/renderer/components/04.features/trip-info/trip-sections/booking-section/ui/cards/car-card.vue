<script setup lang="ts">
import type { HighlightStatus } from '../../composables/use-booking-section'
import type { Booking, CarData, CarKind } from '../../models/types'
import { Icon } from '@iconify/vue'
import { useRoute } from 'vue-router'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { useTripPlanStore } from '~/components/04.features/trip-info/trip-plan/store'
import { getBookingKindOptions, resolveBookingKind } from '../../models/booking-kinds'
import BookingCardWrapper from '../shared/booking-card-wrapper.vue'
import BookingDateTimeField from '../shared/booking-date-time-field.vue'
import BookingField from '../shared/booking-field.vue'
import BookingKindBadge from '../shared/booking-kind-badge.vue'
import BookingKindField from '../shared/booking-kind-field.vue'
import BookingLocationField from '../shared/booking-location-field.vue'
import BookingLocationViewer from '../shared/booking-location-viewer.vue'
import BookingRoute from '../shared/booking-route.vue'
import BookingSourceLink from '../shared/booking-source-link.vue'
import BookingTextareaField from '../shared/booking-textarea-field.vue'
import BookingPhotos from './components/booking-photos.vue'

interface Props {
  booking: Booking & { type: 'car' }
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
  (e: 'update:booking', value: Booking & { type: 'car' }): void
}>()

const route = useRoute()
const tripPlanStore = useTripPlanStore()

const isPickupLocationPickerOpen = ref(false)
const isDropoffLocationPickerOpen = ref(false)
const isPickupLocationViewerOpen = ref(false)
const isDropoffLocationViewerOpen = ref(false)
const kindOptions = getBookingKindOptions('car')

const tripId = computed(() => (route?.params?.id as string) || tripPlanStore?.currentTripId || '')
const photosList = computed<string[]>(() => props.booking.data.photos || props.booking.data.imageUrls || [])
const totalDurationMs = computed(() => {
  const startDate = createDateWithTimezone(props.booking.data.pickupDateTime, props.booking.data.pickupTimeZone)
  const endDate = createDateWithTimezone(props.booking.data.dropoffDateTime, props.booking.data.dropoffTimeZone)

  if (!startDate || !endDate)
    return null

  return endDate.getTime() - startDate.getTime()
})
const totalDurationFormatted = computed(() => {
  return totalDurationMs.value === null ? '' : formatDuration(totalDurationMs.value)
})
const kindMeta = computed(() => resolveBookingKind('car', props.booking.data.kind, props.booking.icon))
const transportSummary = computed(() => {
  const details = [props.booking.data.company, props.booking.data.carModel]
    .map(value => value?.trim())
    .filter((value): value is string => Boolean(value))

  return [...new Set(details)].join(' · ')
})
const isRental = computed(() => kindMeta.value?.value === 'rental')

function updateDataField<K extends keyof CarData>(key: K, value: CarData[K]) {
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

  if (hours >= 24) {
    const days = Math.floor(hours / 24)
    const remHours = hours % 24

    return `${days}д ${remHours}ч`
  }

  return [hours && `${hours} ч`, minutes && `${minutes} мин`].filter(Boolean).join(' ') || '0 мин'
}
function updateKind(value?: string) {
  updateDataField('kind', value as CarKind)
}
</script>

<template>
  <BookingCardWrapper
    :route-places="[booking.data.pickupLocation, booking.data.dropoffLocation]"
    :service="transportSummary"
    :status="booking.reservationStatus"
    :title="booking.title"
    :icon="booking.icon || 'mdi:car'"
    icon-tone="car"
    :readonly="readonly"
    :highlight-status="highlightStatus"
    :start-editing="startEditing"
    :show-drag-handle="showDragHandle"
    @update:status="emit('update:booking', { ...booking, reservationStatus: $event })"
    @delete="$emit('delete')"
    @update:title="updateTitle"
  >
    <template #badge>
      <div v-if="photosList.length > 0" class="booking-photos-badge" :data-kit-tooltip="`Фото/документов: ${photosList.length}`">
        <Icon icon="mdi:camera-outline" />
        <span>{{ photosList.length }}</span>
      </div>
      <BookingKindBadge v-if="kindMeta" :meta="kindMeta" />
    </template>
    <BookingRoute
      :icon="kindMeta?.icon || 'mdi:car'"
      :from="{ place: booking.data.pickupLocation, dateTime: booking.data.pickupDateTime }"
      :to="{ place: booking.data.dropoffLocation, dateTime: booking.data.dropoffDateTime }"
      :duration="totalDurationFormatted"
      :planned-timing="booking.data.plannedTiming"
    />
    <template #details="{ viewing }">
      <div class="details-grid">
        <BookingKindField
          v-if="!viewing"
          :model-value="booking.data.kind"
          :options="kindOptions"
          label="Вид транспорта"
          :readonly="viewing"
          class="span-2"
          @update:model-value="updateKind"
        />
        <BookingField
          v-if="!viewing"
          :model-value="booking.data.company"
          label="Компания / Перевозчик"
          icon="mdi:domain"
          :readonly="viewing"
          placeholder="например, Hertz, Sixt, Трансфер"
          @update:model-value="updateDataField('company', $event)"
        />
        <BookingField
          v-if="!viewing"
          :model-value="booking.data.carModel"
          label="Модель / Марка авто"
          icon="mdi:car-info"
          :readonly="viewing"
          placeholder="например, Toyota RAV4 4WD"
          @update:model-value="updateDataField('carModel', $event)"
        />

        <div v-if="!viewing || booking.data.pickupCoords" class="address-field-wrapper span-2">
          <BookingField
            :model-value="booking.data.pickupLocation"
            :label="isRental ? 'Место получения' : 'Посадка'"
            icon="mdi:map-marker-radius-outline"
            :readonly="viewing"
            placeholder="Адрес или пункт подачи"
            @update:model-value="updateDataField('pickupLocation', $event)"
          />
          <KitBtn
            v-if="!viewing"
            icon="mdi:map-marker-outline"
            aria-label="Указать на карте"
            data-kit-tooltip
            @click="isPickupLocationPickerOpen = true"
          />
          <KitBtn
            v-if="viewing && booking.data.pickupCoords"
            icon="mdi:map-search-outline"
            aria-label="Посмотреть на карте"
            data-kit-tooltip
            variant="text"
            @click="isPickupLocationViewerOpen = true"
          />
        </div>

        <div v-if="!viewing || booking.data.dropoffCoords" class="address-field-wrapper span-2">
          <BookingField
            :model-value="booking.data.dropoffLocation"
            :label="isRental ? 'Место возврата' : 'Высадка'"
            icon="mdi:map-marker-check-outline"
            :readonly="viewing"
            placeholder="Адрес или пункт возврата"
            @update:model-value="updateDataField('dropoffLocation', $event)"
          />
          <KitBtn
            v-if="!viewing"
            icon="mdi:map-marker-outline"
            aria-label="Указать на карте"
            data-kit-tooltip
            @click="isDropoffLocationPickerOpen = true"
          />
          <KitBtn
            v-if="viewing && booking.data.dropoffCoords"
            icon="mdi:map-search-outline"
            aria-label="Посмотреть на карте"
            data-kit-tooltip
            variant="text"
            @click="isDropoffLocationViewerOpen = true"
          />
        </div>

        <BookingDateTimeField
          v-if="!viewing"
          :model-value="booking.data.pickupDateTime"
          :label="isRental ? 'Дата и время получения' : 'Дата и время отправления'"
          icon="mdi:clock-start"
          :readonly="viewing"
          type="datetime"
          @update:model-value="updateDataField('pickupDateTime', $event)"
        />
        <BookingField
          v-if="!viewing || booking.data.pickupDateTime?.includes('T')"
          :model-value="booking.data.pickupTimeZone"
          :label="isRental ? 'Часовой пояс получения' : 'Часовой пояс отправления'"
          icon="mdi:clock-time-four-outline"
          :readonly="viewing"
          placeholder="+03:00"
          @update:model-value="updateDataField('pickupTimeZone', $event)"
        />

        <BookingDateTimeField
          v-if="!viewing"
          :model-value="booking.data.dropoffDateTime"
          :label="isRental ? 'Дата и время возврата' : 'Дата и время прибытия'"
          icon="mdi:clock-end"
          :readonly="viewing"
          type="datetime"
          @update:model-value="updateDataField('dropoffDateTime', $event)"
        />
        <BookingField
          v-if="!viewing || booking.data.dropoffDateTime?.includes('T')"
          :model-value="booking.data.dropoffTimeZone"
          :label="isRental ? 'Часовой пояс возврата' : 'Часовой пояс прибытия'"
          icon="mdi:clock-time-four-outline"
          :readonly="viewing"
          placeholder="+03:00"
          @update:model-value="updateDataField('dropoffTimeZone', $event)"
        />
        <BookingField
          v-if="!viewing"
          :model-value="booking.data.plannedTiming"
          label="Время по плану"
          icon="mdi:clock-outline"
          :readonly="viewing"
          placeholder="13:30–13:45 на выезд"
          class="span-2"
          @update:model-value="updateDataField('plannedTiming', $event)"
        />

        <BookingField
          :model-value="booking.data.carType"
          label="Класс авто"
          icon="mdi:car-side"
          :readonly="viewing"
          placeholder="Внедорожник, Седан, Минивэн"
          @update:model-value="updateDataField('carType', $event)"
        />
        <BookingField
          :model-value="booking.data.confirmationNumber"
          label="Номер бронирования"
          icon="mdi:barcode-scan"
          :readonly="viewing"
          @update:model-value="updateDataField('confirmationNumber', $event)"
        />

        <BookingField
          link-type="tel"
          :model-value="booking.data.phone"
          label="Телефон"
          icon="mdi:phone"
          :readonly="viewing"
          placeholder="+7 (999) 000-00-00"
          @update:model-value="updateDataField('phone', $event)"
        />
        <BookingField
          link-type="email"
          :model-value="booking.data.email"
          label="Email"
          icon="mdi:email"
          :readonly="viewing"
          placeholder="support@rental.com"
          @update:model-value="updateDataField('email', $event)"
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
          title="Фото авто и документы"
          icon="mdi:camera-outline"
          class="span-2"
          @update:photos="updatePhotos"
        />
      </div>
    </template>
  </BookingCardWrapper>

  <BookingLocationField
    v-if="!readonly"
    v-model:visible="isPickupLocationPickerOpen"
    :model-value="booking.data.pickupCoords"
    label="Локация получения автомобиля"
    :readonly="readonly"
    @update:model-value="updateDataField('pickupCoords', $event)"
  />
  <BookingLocationField
    v-if="!readonly"
    v-model:visible="isDropoffLocationPickerOpen"
    :model-value="booking.data.dropoffCoords"
    label="Локация возврата автомобиля"
    :readonly="readonly"
    @update:model-value="updateDataField('dropoffCoords', $event)"
  />

  <BookingLocationViewer
    v-model:visible="isPickupLocationViewerOpen"
    :location="booking.data.pickupCoords"
    :title="booking.data.pickupLocation || 'Место получения'"
  />
  <BookingLocationViewer
    v-model:visible="isDropoffLocationViewerOpen"
    :location="booking.data.dropoffCoords"
    :title="booking.data.dropoffLocation || 'Место возврата'"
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

<script setup lang="ts">
import type { HighlightStatus } from '../../composables/use-booking-section'
import type { Booking, HotelData } from '../../models/types'
import { Icon } from '@iconify/vue'
import { useRoute } from 'vue-router'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { useTripPlanStore } from '~/components/04.features/trip-info/trip-plan/store'
import BookingCardWrapper from '../shared/booking-card-wrapper.vue'
import BookingDateTimeField from '../shared/booking-date-time-field.vue'
import BookingField from '../shared/booking-field.vue'
import BookingLocationField from '../shared/booking-location-field.vue'
import BookingLocationViewer from '../shared/booking-location-viewer.vue'
import BookingSourceLink from '../shared/booking-source-link.vue'
import BookingTextareaField from '../shared/booking-textarea-field.vue'
import BookingPhotos from './components/booking-photos.vue'

interface Props {
  booking: Booking & { type: 'hotel' }
  readonly: boolean
  highlightStatus?: HighlightStatus
  showDragHandle?: boolean
  startEditing?: boolean
  timelineCheckIn?: { date?: string, time?: string }
}

const props = withDefaults(defineProps<Props>(), {
  highlightStatus: null,
  showDragHandle: true,
})
const emit = defineEmits<{
  (e: 'delete'): void
  (e: 'update:booking', value: Booking & { type: 'hotel' }): void
}>()

const route = useRoute()
const tripPlanStore = useTripPlanStore()

const isLocationPickerOpen = ref(false)
const isLocationViewerOpen = ref(false)

const tripId = computed(() => (route?.params?.id as string) || tripPlanStore?.currentTripId || '')
// Imported addresses sometimes include the same stay range as the date fields.
const displayAddress = computed(() => {
  const { address, checkInDate, checkOutDate } = props.booking.data

  if (!address || !checkInDate || !checkOutDate)
    return address

  const suffix = ` · ${checkInDate} – ${checkOutDate}`

  return address.endsWith(suffix) ? address.slice(0, -suffix.length) : address
})
const plannedCheckInTime = computed(() => props.booking.data.checkInTime || props.timelineCheckIn?.time)
const plannedCheckInDate = computed(() => {
  const { plannedCheckInDate, checkInDate } = props.booking.data
  const timelineDate = props.timelineCheckIn?.date

  if (timelineDate && (plannedCheckInTime.value || timelineDate !== checkInDate?.split('T')[0]))
    return timelineDate

  return plannedCheckInDate || (plannedCheckInTime.value ? checkInDate : undefined)
})
const photosList = computed<string[]>(() => props.booking.data.photos || props.booking.data.imageUrls || [])
const hotelWebsiteUrl = computed(() => {
  const web = props.booking.data.website

  if (!web)
    return null

  if (web.startsWith('http'))
    return web

  return `https://${web}`
})
const nightsCount = computed(() => {
  if (!props.booking.data.checkInDate || !props.booking.data.checkOutDate)
    return null

  const inDate = new Date(props.booking.data.checkInDate.split('T')[0])
  const outDate = new Date(props.booking.data.checkOutDate.split('T')[0])
  const diffTime = outDate.getTime() - inDate.getTime()

  if (Number.isNaN(diffTime) || diffTime <= 0)
    return null

  return Math.round(diffTime / (1000 * 60 * 60 * 24))
})

function updateDataField<K extends keyof HotelData>(key: K, value: HotelData[K]) {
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
function formatNights(n: number): string {
  const mod10 = n % 10
  const mod100 = n % 100

  if (mod10 === 1 && mod100 !== 11)
    return `${n} ночь`

  if ([2, 3, 4].includes(mod10) && ![12, 13, 14].includes(mod100))
    return `${n} ночи`

  return `${n} ночей`
}
function formatStayDate(iso?: string): string {
  if (!iso)
    return '—'

  const d = new Date(iso.split('T')[0])

  if (Number.isNaN(d.getTime()))
    return iso

  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d)
}
</script>

<template>
  <BookingCardWrapper
    :status="booking.reservationStatus"
    :title="booking.title"
    :icon="booking.icon && booking.icon !== 'mdi:hotel' ? booking.icon : 'mdi:bed'"
    icon-tone="hotel"
    :readonly="readonly"
    :highlight-status="highlightStatus"
    :start-editing="startEditing"
    :show-drag-handle="showDragHandle"
    @update:status="emit('update:booking', { ...booking, reservationStatus: $event })"
    @delete="$emit('delete')"
    @update:title="updateTitle"
  >
    <template #default="{ viewing }">
      <!-- READONLY MODE -->
      <div v-if="viewing" class="hotel-view">
        <BookingPhotos
          v-if="photosList.length"
          :photos="photosList"
          readonly
          cover-only
          title="Фотографии отеля"
          class="hotel-cover"
        />
        <div v-if="booking.data.hotelName && booking.data.hotelName !== booking.title" class="hotel-name">
          {{ booking.data.hotelName }}
        </div>
        <div v-if="booking.data.address || hotelWebsiteUrl || booking.data.location" class="hotel-hero-row">
          <div class="hotel-main-info">
            <div v-if="booking.data.address" class="hotel-address-line">
              <Icon icon="mdi:map-marker-outline" class="address-icon" />
              <span class="address-text">{{ displayAddress }}</span>
            </div>
          </div>

          <div class="hotel-actions-group">
            <KitTooltip
              v-if="hotelWebsiteUrl"
              :text="`Открыть сайт отеля: ${booking.data.website}`"
            >
              <a
                :href="hotelWebsiteUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="hotel-action-chip"
                @click.stop
              >
                <Icon icon="mdi:web" />
                <span>Сайт</span>
                <Icon icon="mdi:open-in-new" class="ext-icon" />
              </a>
            </KitTooltip>

            <KitBtn
              v-if="booking.data.location"
              variant="subtle"
              size="xs"
              icon="mdi:map-search-outline"
              class="hotel-map-btn"
              aria-label="Посмотреть на карте"
              data-kit-tooltip
              @click.stop="isLocationViewerOpen = true"
            >
              <span class="hotel-map-btn-text">На карте</span>
            </KitBtn>
          </div>
        </div>

        <div v-if="booking.data.checkInDate || booking.data.checkOutDate" class="stay-banner">
          <span v-if="booking.data.checkInDate">Бронь с <strong>{{ formatStayDate(booking.data.checkInDate) }}</strong></span>
          <Icon v-if="booking.data.checkInDate && booking.data.checkOutDate" icon="mdi:arrow-right" />
          <span v-if="booking.data.checkOutDate">Выезд <strong>{{ formatStayDate(booking.data.checkOutDate) }}</strong></span>
          <span v-if="nightsCount" class="nights">{{ formatNights(nightsCount) }}</span>
        </div>
        <p v-if="plannedCheckInDate" class="planned-check-in">
          Планируемое заселение <strong>{{ formatStayDate(plannedCheckInDate) }} {{ plannedCheckInTime }}</strong>
        </p>
      </div>

      <!-- EDIT MODE -->
      <div v-else class="card-content">
        <BookingField
          :model-value="booking.data.hotelName"
          label="Название отеля"
          icon="mdi:office-building-outline"
          :readonly="viewing"
          class="span-2"
          @update:model-value="updateDataField('hotelName', $event)"
        />

        <div class="address-field-wrapper span-2">
          <BookingField
            :model-value="booking.data.address"
            label="Адрес (текстом)"
            icon="mdi:map-marker-radius-outline"
            :readonly="viewing"
            @update:model-value="updateDataField('address', $event)"
          />
          <KitBtn
            icon="mdi:map-marker-outline"
            aria-label="Указать на карте"
            data-kit-tooltip
            @click="isLocationPickerOpen = true"
          />
        </div>

        <BookingDateTimeField
          :model-value="booking.data.checkInDate"
          label="Начало брони"
          icon="mdi:calendar-arrow-right"
          :readonly="viewing"
          type="date"
          @update:model-value="updateDataField('checkInDate', $event)"
        />
        <BookingDateTimeField
          :model-value="booking.data.checkOutDate"
          label="Дата выезда"
          icon="mdi:calendar-arrow-left"
          :readonly="viewing"
          type="date"
          @update:model-value="updateDataField('checkOutDate', $event)"
        />
      </div>
    </template>
    <template #details="{ viewing }">
      <div class="details-grid">
        <BookingField
          v-if="!viewing || booking.data.roomType"
          :model-value="booking.data.roomType"
          label="Тип номера"
          icon="mdi:bed-outline"
          :readonly="viewing"
          @update:model-value="updateDataField('roomType', $event)"
        />
        <BookingField
          v-if="!viewing || booking.data.guests"
          :model-value="booking.data.guests"
          label="Количество гостей"
          icon="mdi:account-group-outline"
          :readonly="viewing"
          @update:model-value="updateDataField('guests', $event)"
        />
        <BookingDateTimeField
          v-if="!viewing"
          :model-value="booking.data.plannedCheckInDate"
          label="Дата планируемого заселения"
          icon="mdi:calendar-clock-outline"
          placeholder="По маршруту или дате брони"
          :readonly="viewing"
          type="date"
          @update:model-value="updateDataField('plannedCheckInDate', $event)"
        />
        <BookingDateTimeField
          v-if="!viewing || (!plannedCheckInDate && booking.data.checkInTime)"
          :model-value="booking.data.checkInTime"
          label="Время планируемого заселения"
          icon="mdi:timeline-clock-outline"
          placeholder="Местное время"
          :readonly="viewing"
          type="time"
          @update:model-value="updateDataField('checkInTime', $event)"
        />

        <KitDivider v-if="!viewing" class="span-2" />

        <BookingField
          v-if="!viewing || booking.data.confirmationNumber"
          :model-value="booking.data.confirmationNumber"
          label="Номер подтверждения"
          icon="mdi:barcode-scan"
          :readonly="viewing"
          class="span-2"
          @update:model-value="updateDataField('confirmationNumber', $event)"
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
        <BookingSourceLink v-else-if="booking.data.sourceUrl" :url="booking.data.sourceUrl" label="Ссылка на бронирование" />

        <KitDivider v-if="!viewing" class="span-2" />

        <BookingField
          v-if="!viewing || booking.data.phone"
          :model-value="booking.data.phone"
          label="Телефон"
          icon="mdi:phone-outline"
          :readonly="viewing"
          link-type="tel"
          @update:model-value="updateDataField('phone', $event)"
        />
        <BookingField
          v-if="!viewing || booking.data.email"
          :model-value="booking.data.email"
          label="Email"
          icon="mdi:email-outline"
          :readonly="viewing"
          link-type="email"
          @update:model-value="updateDataField('email', $event)"
        />
        <BookingField
          v-if="!viewing || booking.data.website"
          :model-value="booking.data.website"
          label="Веб-сайт отеля"
          icon="mdi:web"
          :readonly="viewing"
          class="span-2"
          link-type="web"
          @update:model-value="updateDataField('website', $event)"
        />

        <KitDivider v-if="!viewing" class="span-2" />

        <BookingTextareaField
          v-if="!viewing || booking.data.notes"
          :model-value="booking.data.notes"
          label="Заметки"
          icon="mdi:note-text-outline"
          :readonly="viewing"
          class="span-2"
          @update:model-value="updateDataField('notes', $event)"
        />

        <KitDivider v-if="!viewing" class="span-2" />

        <BookingPhotos
          v-if="!viewing"
          :photos="photosList"
          :readonly="viewing"
          :trip-id="tripId"
          title="Фотографии отеля"
          class="span-2"
          @update:photos="updatePhotos"
        />
      </div>
    </template>
  </BookingCardWrapper>

  <BookingLocationField
    v-if="!readonly"
    v-model:visible="isLocationPickerOpen"
    :model-value="booking.data.location"
    label="Локация отеля"
    :readonly="readonly"
    @update:model-value="updateDataField('location', $event)"
  />

  <BookingLocationViewer
    v-model:visible="isLocationViewerOpen"
    :location="booking.data.location"
    :title="booking.data.hotelName || 'Просмотр локации'"
  />
</template>

<style scoped lang="scss">
.hotel-view {
  display: grid;
  align-items: center;
  gap: 0.4rem 0.85rem;
  grid-template-columns: minmax(0, 1fr);
  &:has(.hotel-cover) {
    grid-template-columns: 5.5rem minmax(0, 1fr);
  }
}
.hotel-cover {
  grid-row: 1 / span 3;
  width: 100%;
  height: 4.5rem;
  border-radius: var(--r-s);
  overflow: hidden;
}
.hotel-name {
  font-weight: 600;
}
@container (max-width: 460px) {
  .hotel-view:has(.hotel-cover) {
    grid-template-columns: 3.75rem minmax(0, 1fr);
  }
  .hotel-cover {
    grid-row: 1 / span 2;
    height: 3.75rem;
  }
  .stay-banner {
    grid-column: 1 / -1;
  }
}
.hotel-hero-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.hotel-main-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
  flex-basis: 9rem;
}

.hotel-address-line {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.825rem;
  color: var(--fg-secondary-color);

  .address-icon {
    font-size: 0.95rem;
    color: var(--fg-tertiary-color);
    flex-shrink: 0;
  }

  .address-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: normal;
  }
}

.hotel-actions-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.hotel-action-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: var(--r-s);
  background-color: var(--bg-tertiary-color);
  border: 1px solid var(--border-secondary-color);
  color: var(--fg-accent-color);
  font-size: 0.775rem;
  font-weight: 500;
  text-decoration: none;
  transition: all 0.2s ease;

  &:hover {
    background-color: rgba(var(--bg-accent-overlay-color-rgb), 0.2);
    border-color: var(--fg-accent-color);
  }

  .ext-icon {
    font-size: 0.75rem;
    opacity: 0.8;
  }
}

.hotel-map-btn {
  border-radius: var(--r-full);
  min-height: 2.5rem;
  border: none;
}
.planned-check-in {
  grid-column: 1 / -1;
  margin: 0.1rem 0 0;
  color: var(--fg-secondary-color);
  font-size: 0.875rem;
}

.stay-banner {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem 0.6rem;
  font-size: 0.825rem;
  color: var(--fg-secondary-color);
  strong {
    color: var(--fg-primary-color);
    font-weight: 600;
  }
  .nights {
    background: color-mix(in srgb, var(--booking-icon-color) 14%, transparent);
    color: var(--fg-primary-color);
    border-radius: var(--r-full);
    padding: 0.15rem 0.55rem;
  }
}

.card-content,
.details-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.7rem 1rem;
}

.span-2 {
  grid-column: span 2 / span 2;
  min-width: 0;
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

@media (max-width: 600px) {
  .card-content,
  .details-grid {
    grid-template-columns: 1fr;
  }
  .span-2 {
    grid-column: span 1 / span 1;
  }
}
</style>

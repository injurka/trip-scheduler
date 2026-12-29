<script setup lang="ts">
import type { HighlightStatus } from '../../composables/use-booking-section'
import type { Booking, OtherData, OtherKind } from '../../models/types'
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
  booking: Booking & { type: 'other' }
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
  (e: 'update:booking', value: Booking & { type: 'other' }): void
}>()

const route = useRoute()
const tripPlanStore = useTripPlanStore()

const isStartPickerOpen = ref(false)
const isEndPickerOpen = ref(false)
const isStartViewerOpen = ref(false)
const isEndViewerOpen = ref(false)
const kindOptions = getBookingKindOptions('other')

const kindMeta = computed(() => resolveBookingKind('other', props.booking.data.kind, props.booking.icon))
const kindIcon = computed(() => kindMeta.value?.icon || props.booking.icon || 'mdi:dots-horizontal-circle-outline')
const tripId = computed(() => (route?.params?.id as string) || tripPlanStore?.currentTripId || '')
const photosList = computed<string[]>(() => props.booking.data.photos || props.booking.data.imageUrls || [])
const hasCoords = computed(() => Boolean(props.booking.data.startCoords || props.booking.data.endCoords))

function updateDataField<K extends keyof OtherData>(key: K, value: OtherData[K]) {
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
function updateKind(value?: string) {
  updateDataField('kind', value as OtherKind)
}
function showLocation() {
  if (props.booking.data.startCoords)
    isStartViewerOpen.value = true
  else
    isEndViewerOpen.value = true
}
</script>

<template>
  <BookingCardWrapper
    :status="booking.reservationStatus"
    :title="booking.title"
    :route-places="[booking.data.startLocation, booking.data.endLocation]"
    :icon="kindIcon"
    icon-tone="other"
    :readonly="readonly"
    :highlight-status="highlightStatus"
    :start-editing="startEditing"
    :show-drag-handle="showDragHandle"
    @update:status="emit('update:booking', { ...booking, reservationStatus: $event })"
    @delete="emit('delete')"
    @update:title="updateTitle"
  >
    <template #badge>
      <div v-if="photosList.length > 0" class="booking-photos-badge" :data-kit-tooltip="`Билетов/фото: ${photosList.length}`">
        <Icon icon="mdi:camera-outline" />
        <span>{{ photosList.length }}</span>
      </div>
      <BookingKindBadge v-if="kindMeta && kindMeta.label !== booking.title" :meta="kindMeta" />
    </template>
    <BookingRoute
      v-if="booking.data.startLocation || booking.data.startDateTime || booking.data.endLocation || booking.data.endDateTime"
      :icon="kindIcon"
      :from="{ place: booking.data.startLocation, dateTime: booking.data.startDateTime }"
      :to="{ place: booking.data.endLocation, dateTime: booking.data.endDateTime }"
      :planned-timing="booking.data.plannedTiming"
    />
    <KitBtn
      v-if="hasCoords"
      variant="text"
      size="sm"
      icon="mdi:map-search-outline"
      @click.stop="showLocation"
    >
      На карте
    </KitBtn>
    <template #details="{ viewing }">
      <div class="details-grid">
        <BookingKindField
          v-if="!viewing"
          :model-value="booking.data.kind"
          :options="kindOptions"
          label="Тип перемещения"
          :readonly="viewing"
          class="span-2"
          @update:model-value="updateKind"
        />

        <BookingField
          v-if="!viewing || booking.data.name"
          :model-value="booking.data.name"
          label="Что это"
          icon="mdi:text-box-outline"
          :readonly="viewing"
          class="span-2"
          placeholder="например, Паром через Кольский залив"
          @update:model-value="updateDataField('name', $event)"
        />

        <div v-if="!viewing || booking.data.startCoords" class="address-field-wrapper span-2">
          <BookingField
            :model-value="booking.data.startLocation"
            label="Место отправления"
            icon="mdi:map-marker-radius-outline"
            :readonly="viewing"
            placeholder="Адрес, причал, станция"
            @update:model-value="updateDataField('startLocation', $event)"
          />
          <KitBtn
            v-if="!viewing"
            icon="mdi:map-marker-outline"
            aria-label="Указать на карте"
            data-kit-tooltip
            @click="isStartPickerOpen = true"
          />
          <KitBtn
            v-if="viewing && booking.data.startCoords"
            icon="mdi:map-search-outline"
            aria-label="Посмотреть на карте"
            data-kit-tooltip
            variant="text"
            @click="isStartViewerOpen = true"
          />
        </div>

        <div v-if="!viewing || booking.data.endCoords" class="address-field-wrapper span-2">
          <BookingField
            :model-value="booking.data.endLocation"
            label="Место прибытия"
            icon="mdi:map-marker-check-outline"
            :readonly="viewing"
            placeholder="Адрес, причал, станция"
            @update:model-value="updateDataField('endLocation', $event)"
          />
          <KitBtn
            v-if="!viewing"
            icon="mdi:map-marker-outline"
            aria-label="Указать на карте"
            data-kit-tooltip
            @click="isEndPickerOpen = true"
          />
          <KitBtn
            v-if="viewing && booking.data.endCoords"
            icon="mdi:map-search-outline"
            aria-label="Посмотреть на карте"
            data-kit-tooltip
            variant="text"
            @click="isEndViewerOpen = true"
          />
        </div>

        <BookingDateTimeField
          v-if="!viewing"
          :model-value="booking.data.startDateTime"
          label="Начало"
          icon="mdi:clock-start"
          :readonly="viewing"
          type="datetime"
          @update:model-value="updateDataField('startDateTime', $event)"
        />
        <BookingField
          v-if="!viewing || booking.data.startDateTime?.includes('T')"
          :model-value="booking.data.startTimeZone"
          label="Часовой пояс начала"
          icon="mdi:clock-time-four-outline"
          :readonly="viewing"
          placeholder="+03:00"
          @update:model-value="updateDataField('startTimeZone', $event)"
        />

        <BookingDateTimeField
          v-if="!viewing"
          :model-value="booking.data.endDateTime"
          label="Окончание"
          icon="mdi:clock-end"
          :readonly="viewing"
          type="datetime"
          @update:model-value="updateDataField('endDateTime', $event)"
        />
        <BookingField
          v-if="!viewing || booking.data.endDateTime?.includes('T')"
          :model-value="booking.data.endTimeZone"
          label="Часовой пояс окончания"
          icon="mdi:clock-time-four-outline"
          :readonly="viewing"
          placeholder="+03:00"
          @update:model-value="updateDataField('endTimeZone', $event)"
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

        <KitDivider v-if="!viewing" class="span-2" />

        <BookingField
          v-if="!viewing || booking.data.bookingReference"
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
          label="Ссылка на источник"
          icon="mdi:link-variant"
          :readonly="viewing"
          class="span-2"
          placeholder="https://..."
          @update:model-value="updateDataField('sourceUrl', $event)"
        />
        <BookingSourceLink
          v-else-if="booking.data.sourceUrl"
          :url="booking.data.sourceUrl"
          label="Ссылка на источник"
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

        <KitDivider v-if="!viewing || photosList.length > 0" class="span-2" />

        <BookingPhotos
          v-if="!viewing || photosList.length > 0"
          :photos="photosList"
          :readonly="viewing"
          :trip-id="tripId"
          title="Билеты и фотографии"
          icon="mdi:camera-outline"
          class="span-2"
          @update:photos="updatePhotos"
        />
      </div>
    </template>
  </BookingCardWrapper>

  <BookingLocationField
    v-if="!readonly"
    v-model:visible="isStartPickerOpen"
    :model-value="booking.data.startCoords"
    label="Точка отправления"
    :readonly="readonly"
    @update:model-value="updateDataField('startCoords', $event)"
  />

  <BookingLocationField
    v-if="!readonly"
    v-model:visible="isEndPickerOpen"
    :model-value="booking.data.endCoords"
    label="Точка прибытия"
    :readonly="readonly"
    @update:model-value="updateDataField('endCoords', $event)"
  />

  <BookingLocationViewer
    v-model:visible="isStartViewerOpen"
    :location="booking.data.startCoords"
    :title="booking.data.name || 'Точка отправления'"
  />

  <BookingLocationViewer
    v-model:visible="isEndViewerOpen"
    :location="booking.data.endCoords"
    :title="booking.data.name || 'Точка прибытия'"
  />
</template>

<style scoped lang="scss">
.details-grid {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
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

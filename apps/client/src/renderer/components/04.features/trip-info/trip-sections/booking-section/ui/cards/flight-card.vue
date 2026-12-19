<script setup lang="ts">
import type { HighlightStatus } from '../../composables/use-booking-section'
import type { BookingKindMeta } from '../../models/booking-kinds'
import type { Booking, FlightData, FlightSegment, FlightSegmentRange } from '../../models/types'
import type { GeoPlaceRef } from '~/shared/types/models/geo-place'
import { Icon } from '@iconify/vue'
import { useRoute } from 'vue-router'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { GeoPlacePicker } from '~/components/03.domain/geo-place-picker'
import { useTripPlanStore } from '~/components/04.features/trip-info/trip-plan/store'
import { useRequest } from '~/plugins/request'
import BookingCardWrapper from '../shared/booking-card-wrapper.vue'
import BookingDateTimeField from '../shared/booking-date-time-field.vue'
import BookingField from '../shared/booking-field.vue'
import BookingKindBadge from '../shared/booking-kind-badge.vue'
import BookingSourceLink from '../shared/booking-source-link.vue'
import BookingTextareaField from '../shared/booking-textarea-field.vue'
import BookingPhotos from './components/booking-photos.vue'

interface Props {
  booking: Booking & { type: 'flight' }
  readonly: boolean
  highlightStatus?: HighlightStatus
  segmentRange?: FlightSegmentRange
  showDragHandle?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  highlightStatus: null,
  segmentRange: undefined,
  showDragHandle: true,
})
const emit = defineEmits<{
  (e: 'delete'): void
  (e: 'update:booking', value: Booking & { type: 'flight' }): void
}>()

const route = useRoute()
const tripPlanStore = useTripPlanStore()

const selectedCityRefs = ref<Record<string, GeoPlaceRef>>({})
let cityHydrationSequence = 0

const tripId = computed(() => (route?.params?.id as string) || tripPlanStore?.currentTripId || '')
const photosList = computed<string[]>(() => props.booking.data.photos || props.booking.data.imageUrls || [])
const segments = computed(() => props.booking.data.segments || [])
const effectiveSegmentRange = computed<FlightSegmentRange>(() => {
  const maxIndex = Math.max(0, segments.value.length - 1)

  if (!props.segmentRange || segments.value.length === 0)
    return { start: 0, end: maxIndex }

  const start = Math.min(Math.max(0, props.segmentRange.start), maxIndex)
  const end = Math.min(Math.max(start, props.segmentRange.end), maxIndex)

  return { start, end }
})
const visibleSegments = computed(() => {
  if (segments.value.length === 0)
    return []

  return segments.value.slice(effectiveSegmentRange.value.start, effectiveSegmentRange.value.end + 1)
})
const isPartialSegmentView = computed(() =>
  segments.value.length > 1
  && visibleSegments.value.length > 0
  && visibleSegments.value.length < segments.value.length)
const firstSegment = computed(() => visibleSegments.value[0])
const lastSegment = computed(() => visibleSegments.value[visibleSegments.value.length - 1])
const cardDisplayTitle = computed(() => {
  if (!isPartialSegmentView.value)
    return props.booking.title

  return formatPartialRouteTitle(firstSegment.value, lastSegment.value) || props.booking.title
})
const segmentBadgeMeta = computed<BookingKindMeta | null>(() => {
  if (!isPartialSegmentView.value)
    return null

  const { start, end } = effectiveSegmentRange.value
  const total = segments.value.length
  const stepText = start === end ? `${start + 1}/${total}` : `${start + 1}–${end + 1}/${total}`
  const flightNo = start === end ? firstSegment.value?.flightNumber?.trim() : ''
  const label = flightNo ? `${flightNo} · ${stepText}` : `Рейс ${stepText}`

  return {
    value: 'segment',
    label,
    icon: 'mdi:airplane-takeoff',
    token: 'info',
  }
})
const uniqueAirlines = computed(() => {
  if (!visibleSegments.value || visibleSegments.value.length === 0)
    return []

  const seen = new Set()

  return visibleSegments.value
    .map(segment => ({
      iataCode: segment.airlineIataCode,
      name: segment.airline,
    }))
    .filter((airline) => {
      if (!airline.iataCode || seen.has(airline.iataCode))
        return false

      seen.add(airline.iataCode)

      return true
    })
})
const totalDurationMs = computed(() => {
  const startDate = createDateWithTimezone(firstSegment.value?.departureDateTime, firstSegment.value?.departureTimeZone)
  const endDate = createDateWithTimezone(lastSegment.value?.arrivalDateTime, lastSegment.value?.arrivalTimeZone)

  if (!startDate || !endDate)
    return 0

  return endDate.getTime() - startDate.getTime()
})
const totalDurationFormatted = computed(() => {
  return formatDuration(totalDurationMs.value)
})
const journeySegments = computed(() => {
  if (totalDurationMs.value <= 0 || visibleSegments.value.length === 0)
    return []

  const journeyParts = []
  const totalMs = totalDurationMs.value

  for (let i = 0; i < visibleSegments.value.length; i++) {
    const segment = visibleSegments.value[i]
    const departureDate = createDateWithTimezone(segment.departureDateTime, segment.departureTimeZone)
    const arrivalDate = createDateWithTimezone(segment.arrivalDateTime, segment.arrivalTimeZone)

    if (!departureDate || !arrivalDate)
      continue

    const flightDurationMs = arrivalDate.getTime() - departureDate.getTime()

    if (flightDurationMs > 0) {
      journeyParts.push({
        type: 'flight',
        widthPercent: (flightDurationMs / totalMs) * 100,
        tooltip: `В полете: ${formatDuration(flightDurationMs)}`,
      })
    }

    if (i < visibleSegments.value.length - 1) {
      const nextSegment = visibleSegments.value[i + 1]
      const nextDepartureDate = createDateWithTimezone(nextSegment.departureDateTime, nextSegment.departureTimeZone)

      if (!nextDepartureDate)
        continue

      const layoverDurationMs = nextDepartureDate.getTime() - arrivalDate.getTime()

      if (layoverDurationMs > 0) {
        journeyParts.push({
          type: 'layover',
          widthPercent: (layoverDurationMs / totalMs) * 100,
          tooltip: `Пересадка: ${formatDuration(layoverDurationMs)}`,
        })
      }
    }
  }

  return journeyParts
})

watch(segments, async (currentSegments) => {
  const sequence = ++cityHydrationSequence
  const currentIds = new Set(currentSegments.flatMap(segment => [segment.departureCityId, segment.arrivalCityId].filter((id): id is string => !!id)))
  const cached = Object.fromEntries(Object.entries(selectedCityRefs.value).filter(([key]) => {
    const [index, field] = key.split(':')
    const segment = currentSegments[Number(index)]

    return !!segment && currentIds.has(segmentCityId(segment, field as 'departure' | 'arrival') ?? '')
  }))
  selectedCityRefs.value = cached

  const missingIds = [...new Set(currentSegments.flatMap((segment) => {
    const departureMissing = segment.departureCityId && !Object.values(cached).some(place => place.id === segment.departureCityId)
    const arrivalMissing = segment.arrivalCityId && !Object.values(cached).some(place => place.id === segment.arrivalCityId)

    return [departureMissing ? segment.departureCityId : undefined, arrivalMissing ? segment.arrivalCityId : undefined].filter((id): id is string => !!id)
  }))]

  if (missingIds.length === 0)
    return

  const places = await useRequest({
    key: `flight-card:cities:${props.booking.id}:${missingIds.join(',')}`,
    fn: db => db.geo.getPlacesByIds(missingIds),
  })

  if (sequence !== cityHydrationSequence)
    return

  const nextSelected = { ...selectedCityRefs.value }

  for (const place of places ?? []) {
    currentSegments.forEach((segment, index) => {
      if (segment.departureCityId === place.id)
        nextSelected[cityRefKey(index, 'departure')] = place

      if (segment.arrivalCityId === place.id)
        nextSelected[cityRefKey(index, 'arrival')] = place
    })
  }

  selectedCityRefs.value = nextSelected
}, { immediate: true, deep: true })

function formatPartialRouteTitle(first?: FlightSegment, last?: FlightSegment): string | null {
  const from = first?.departureCity || first?.departureAirport
  const to = last?.arrivalCity || last?.arrivalAirport

  return (from && to) ? `${from} → ${to}` : null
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
function cityRefKey(segmentIndex: number, field: 'departure' | 'arrival') {
  return `${segmentIndex}:${field}`
}
function segmentCityId(segment: FlightSegment, field: 'departure' | 'arrival') {
  return field === 'departure' ? segment.departureCityId : segment.arrivalCityId
}
function updateSegmentCity(segmentIndex: number, field: 'departure' | 'arrival', value: GeoPlaceRef | GeoPlaceRef[] | null) {
  const place = Array.isArray(value) ? value[0] ?? null : value

  if (!segments.value[segmentIndex])
    return

  const newSegments = JSON.parse(JSON.stringify(props.booking.data.segments || [])) as FlightSegment[]
  const nextSegment = newSegments[segmentIndex]

  if (!nextSegment)
    return

  assignSegmentCity(nextSegment, field, place)
  updateSelectedCityRef(segmentIndex, field, place)

  emit('update:booking', {
    ...props.booking,
    data: { ...props.booking.data, segments: newSegments },
  })
}
function assignSegmentCity(segment: FlightSegment, field: 'departure' | 'arrival', place: GeoPlaceRef | null) {
  if (field === 'departure') {
    segment.departureCityId = place?.id
    segment.departureCity = place?.name

    return
  }

  segment.arrivalCityId = place?.id
  segment.arrivalCity = place?.name
}
function updateSelectedCityRef(segmentIndex: number, field: 'departure' | 'arrival', place: GeoPlaceRef | null) {
  const key = cityRefKey(segmentIndex, field)
  const nextSelected = { ...selectedCityRefs.value }

  if (place)
    nextSelected[key] = place
  else
    delete nextSelected[key]

  selectedCityRefs.value = nextSelected
}
function getAirlineLogoUrl(iataCode?: string): string | null {
  if (!iataCode || iataCode.length < 2)
    return null

  return `https://www.skyscanner.net/images/airlines/favicon/${iataCode.toUpperCase()}.png`
}
function createDateWithTimezone(dateTime?: string, timeZone?: string): Date | null {
  if (!dateTime)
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
function formatDisplayDateTime(localDateTime?: string) {
  if (!localDateTime)
    return { time: '', date: '' }

  try {
    const time = localDateTime.substring(11, 16)
    const dateOnly = localDateTime.substring(0, 10)
    const dateObj = new Date(`${dateOnly}T12:00:00Z`)
    const dateStr = dateObj.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', weekday: 'short' })

    return { time, date: dateStr }
  }
  catch {
    return { time: '??:??', date: 'Неверная дата' }
  }
}
function formatDuration(ms: number) {
  if (ms < 0)
    return '---'

  const hours = Math.floor(ms / (1000 * 60 * 60))
  const minutes = Math.round((ms % (1000 * 60 * 60)) / (1000 * 60))

  return `${hours}ч ${minutes}м`
}
function segmentDuration(segment: FlightSegment) {
  const departureDate = createDateWithTimezone(segment.departureDateTime, segment.departureTimeZone)
  const arrivalDate = createDateWithTimezone(segment.arrivalDateTime, segment.arrivalTimeZone)

  if (!departureDate || !arrivalDate)
    return ''

  return formatDuration(arrivalDate.getTime() - departureDate.getTime())
}
function getLayoverDuration(prevSegment: FlightSegment, currentSegment: FlightSegment): string {
  const prevArrivalDate = createDateWithTimezone(prevSegment.arrivalDateTime, prevSegment.arrivalTimeZone)
  const currentDepartureDate = createDateWithTimezone(currentSegment.departureDateTime, currentSegment.departureTimeZone)

  if (!prevArrivalDate || !currentDepartureDate)
    return ''

  const durationMs = currentDepartureDate.getTime() - prevArrivalDate.getTime()

  return formatDuration(durationMs)
}
function updateTitle(newTitle?: string) {
  emit('update:booking', { ...props.booking, title: newTitle ?? '' })
}
function updateDataField<K extends keyof FlightData>(key: K, value: FlightData[K]) {
  emit('update:booking', {
    ...props.booking,
    data: { ...props.booking.data, [key]: value },
  })
}
function updateSegmentField<K extends keyof FlightSegment>(segmentIndex: number, key: K, value: FlightSegment[K]) {
  const newSegments = JSON.parse(JSON.stringify(props.booking.data.segments || []))

  if (newSegments[segmentIndex]) {
    newSegments[segmentIndex][key] = value
    emit('update:booking', {
      ...props.booking,
      data: {
        ...props.booking.data,
        segments: newSegments,
      },
    })
  }
}
</script>

<template>
  <BookingCardWrapper
    :title="cardDisplayTitle"
    :icon="booking.icon"
    icon-tone="flight"
    :readonly="readonly"
    :title-readonly="isPartialSegmentView"
    :highlight-status="highlightStatus"
    :show-drag-handle="showDragHandle"
    @delete="$emit('delete')"
    @update:title="updateTitle"
  >
    <template #badge>
      <div v-if="photosList.length > 0" class="booking-photos-badge" :title="`Билетов/фото: ${photosList.length}`">
        <Icon icon="mdi:ticket-outline" />
        <span>{{ photosList.length }}</span>
      </div>
      <BookingKindBadge v-if="segmentBadgeMeta" :meta="segmentBadgeMeta" />
    </template>
    <div v-if="firstSegment" class="card-content">
      <div class="time-info">
        <div class="time">
          {{ formatDisplayDateTime(firstSegment.departureDateTime).time }}
        </div>
        <div class="city">
          {{ firstSegment.departureCity }}
        </div>
        <div class="date">
          {{ formatDisplayDateTime(firstSegment.departureDateTime).date }}
        </div>
      </div>

      <div class="route-visualizer">
        <div class="total-duration">
          {{ totalDurationFormatted }}
        </div>
        <div class="route-line">
          <template v-for="(part, index) in journeySegments" :key="`${part.type}-${index}`">
            <KitTooltip
              class="journey-part-tooltip"
              :text="part.tooltip"
              :style="{ width: `${part.widthPercent}%` }"
            >
              <div
                class="journey-part"
                :class="{
                  'part-flight': part.type === 'flight',
                  'part-layover': part.type === 'layover',
                }"
              />
            </KitTooltip>
          </template>
          <div class="route-icon">
            <Icon icon="mdi:airplane" />
          </div>
        </div>
        <div class="airports">
          <span>{{ firstSegment.departureAirport }}</span>
          <div class="airline-logos-center">
            <KitTooltip
              v-for="airline in uniqueAirlines"
              :key="airline.iataCode"
              :text="`${airline.name || airline.iataCode}`"
            >
              <div class="center-logo-wrapper">
                <img
                  v-if="getAirlineLogoUrl(airline.iataCode)"
                  :src="getAirlineLogoUrl(airline.iataCode)!"
                  class="center-logo-img"
                  alt=""
                  @error="($event.target as HTMLImageElement).style.display = 'none'"
                >
                <div class="center-logo-fallback">
                  <Icon icon="mdi:airplane" />
                </div>
              </div>
            </KitTooltip>
          </div>
          <span>{{ lastSegment.arrivalAirport }}</span>
        </div>
      </div>

      <div class="time-info arrival">
        <div class="time">
          {{ formatDisplayDateTime(lastSegment.arrivalDateTime).time }}
        </div>
        <div class="city">
          {{ lastSegment.arrivalCity }}
        </div>
        <div class="date">
          {{ formatDisplayDateTime(lastSegment.arrivalDateTime).date }}
        </div>
      </div>
    </div>

    <template #details>
      <div class="details-grid">
        <BookingField
          v-if="isPartialSegmentView && !readonly"
          :model-value="booking.title"
          label="Название перелёта"
          icon="mdi:format-title"
          :readonly="readonly"
          class="span-2"
          @update:model-value="updateTitle"
        />

        <template v-for="(segment, index) in segments" :key="segment.flightNumber || index">
          <div v-if="index > 0" class="layover-details span-2">
            <Icon icon="mdi:clock-outline" />
            Пересадка в г. {{ segments[index - 1].arrivalCity }} ({{ segments[index - 1].arrivalAirport }})
            <span>{{ getLayoverDuration(segments[index - 1], segment) }}</span>
          </div>

          <div
            class="segment-header span-2"
            :class="{ 'is-active-segment': isPartialSegmentView && index >= effectiveSegmentRange.start && index <= effectiveSegmentRange.end }"
          >
            <div class="segment-header-content">
              <div class="airline-logo-container-small">
                <img
                  v-if="getAirlineLogoUrl(segment.airlineIataCode)"
                  :src="getAirlineLogoUrl(segment.airlineIataCode)!"
                  class="airline-logo-small"
                  alt=""
                  @error="($event.target as HTMLImageElement).style.display = 'none'"
                >
                <div class="airline-logo-fallback-small">
                  <Icon icon="mdi:airplane" />
                </div>
              </div>
              <span>Рейс {{ index + 1 }}</span>
              <span
                v-if="isPartialSegmentView && index >= effectiveSegmentRange.start && index <= effectiveSegmentRange.end"
                class="active-segment-pill"
              >
                Текущий сегмент
              </span>
            </div>

            <div class="flight-number-container">
              <span v-if="readonly" class="flight-number-text">
                {{ segment.flightNumber }}
              </span>
              <div v-else class="flight-number-input">
                <input
                  :value="segment.flightNumber"
                  placeholder="№"
                  @input="updateSegmentField(index, 'flightNumber', ($event.target as HTMLInputElement).value)"
                >
              </div>
            </div>
          </div>

          <BookingField
            :model-value="segment.airline"
            label="Авиакомпания"
            icon="mdi:compass-rose"
            :readonly="readonly"
            @update:model-value="updateSegmentField(index, 'airline', $event)"
          />
          <BookingField
            :model-value="segment.airlineIataCode"
            label="Код авиакомпании"
            icon="mdi:barcode"
            :readonly="readonly"
            placeholder="SU"
            @update:model-value="updateSegmentField(index, 'airlineIataCode', $event)"
          />
          <div v-if="readonly" class="flight-city-field">
            <span class="field-label">Город вылета</span>
            <span>{{ segment.departureCity || '—' }}</span>
          </div>
          <div v-else class="flight-city-field">
            <GeoPlacePicker
              :model-value="selectedCityRefs[cityRefKey(index, 'departure')] ?? null"
              :fallback-label="segment.departureCityId ? segment.departureCity : ''"
              label="Город вылета"
              placeholder="Выберите город из справочника"
              @update:model-value="updateSegmentCity(index, 'departure', $event)"
            />
          </div>
          <div v-if="readonly" class="flight-city-field">
            <span class="field-label">Город прилета</span>
            <span>{{ segment.arrivalCity || '—' }}</span>
          </div>
          <div v-else class="flight-city-field">
            <GeoPlacePicker
              :model-value="selectedCityRefs[cityRefKey(index, 'arrival')] ?? null"
              :fallback-label="segment.arrivalCityId ? segment.arrivalCity : ''"
              label="Город прилета"
              placeholder="Выберите город из справочника"
              @update:model-value="updateSegmentCity(index, 'arrival', $event)"
            />
          </div>
          <BookingField
            :model-value="segment.departureAirport"
            label="Аэропорт вылета"
            icon="mdi:airplane-takeoff"
            :readonly="readonly"
            @update:model-value="updateSegmentField(index, 'departureAirport', $event)"
          />
          <BookingField
            :model-value="segment.arrivalAirport"
            label="Аэропорт прилета"
            icon="mdi:airplane-landing"
            :readonly="readonly"
            @update:model-value="updateSegmentField(index, 'arrivalAirport', $event)"
          />
          <BookingDateTimeField
            :model-value="segment.departureDateTime"
            label="Время вылета"
            icon="mdi:clock-start"
            :readonly="readonly"
            type="datetime"
            @update:model-value="updateSegmentField(index, 'departureDateTime', $event)"
          />
          <BookingField
            :model-value="segment.departureTimeZone"
            label="Часовой пояс вылета"
            icon="mdi:clock-time-four-outline"
            :readonly="readonly"
            placeholder="+03:00"
            @update:model-value="updateSegmentField(index, 'departureTimeZone', $event)"
          />
          <BookingDateTimeField
            :model-value="segment.arrivalDateTime"
            label="Время прилета"
            icon="mdi:clock-end"
            :readonly="readonly"
            type="datetime"
            @update:model-value="updateSegmentField(index, 'arrivalDateTime', $event)"
          />
          <BookingField
            :model-value="segment.arrivalTimeZone"
            label="Часовой пояс прилета"
            icon="mdi:clock-time-four-outline"
            :readonly="readonly"
            placeholder="+08:00"
            @update:model-value="updateSegmentField(index, 'arrivalTimeZone', $event)"
          />
          <BookingField
            :model-value="segment.terminalDeparture"
            label="Терминал вылета"
            icon="mdi:gate"
            :readonly="readonly"
            @update:model-value="updateSegmentField(index, 'terminalDeparture', $event)"
          />
          <BookingField
            :model-value="segment.terminalArrival"
            label="Терминал прилета"
            icon="mdi:gate"
            :readonly="readonly"
            @update:model-value="updateSegmentField(index, 'terminalArrival', $event)"
          />
          <BookingField
            :model-value="segment.aircraft"
            label="Самолет"
            icon="mdi:airplane"
            :readonly="readonly"
            class="span-2"
            @update:model-value="updateSegmentField(index, 'aircraft', $event)"
          />
          <BookingField
            :model-value="segment.seat"
            label="Место"
            icon="mdi:seat-passenger"
            :readonly="readonly"
            placeholder="12A"
            @update:model-value="updateSegmentField(index, 'seat', $event)"
          />
          <BookingField
            :model-value="segmentDuration(segment)"
            label="В пути"
            icon="mdi:timer-sand"
            :readonly="readonly"
            disabled
          />
        </template>

        <KitDivider class="span-2" />

        <BookingField
          :model-value="booking.data.bookingReference"
          label="Номер бронирования"
          icon="mdi:barcode-scan"
          :readonly="readonly"
          class="span-2"
          @update:model-value="updateDataField('bookingReference', $event)"
        />
        <BookingField
          v-if="!readonly"
          :model-value="booking.data.sourceUrl"
          label="Ссылка на бронирование"
          icon="mdi:link-variant"
          :readonly="readonly"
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
          v-if="!readonly || booking.data.notes"
          :model-value="booking.data.notes"
          label="Заметки"
          icon="mdi:note-text-outline"
          :readonly="readonly"
          class="span-2"
          @update:model-value="updateDataField('notes', $event)"
        />

        <KitDivider v-if="!readonly || photosList.length > 0" class="span-2" />

        <BookingPhotos
          v-if="!readonly || photosList.length > 0"
          :photos="photosList"
          :readonly="readonly"
          :trip-id="tripId"
          title="Билеты и документы"
          icon="mdi:ticket-outline"
          class="span-2"
          @update:photos="updatePhotos"
        />
      </div>
    </template>
  </BookingCardWrapper>
</template>

<style scoped lang="scss">
.flight-city-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.field-label {
  color: var(--fg-tertiary-color);
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
}

.card-content {
  display: grid;
  grid-template-columns: 1fr 1.5fr 1fr;
  align-items: center;
  gap: 1rem;
  padding: 0.5rem 0;
}

.time-info {
  text-align: left;
  .time {
    font-size: 1.75rem;
    font-weight: 600;
    line-height: 1.1;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .city {
    font-size: 1rem;
    font-weight: 500;
  }
  .date {
    font-size: 0.8rem;
    color: var(--fg-secondary-color);
  }
  &.arrival {
    text-align: right;
  }
}

.route-visualizer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 150px;
}

.total-duration {
  font-size: 0.8rem;
  color: var(--fg-tertiary-color);
  background-color: var(--bg-tertiary-color);
  padding: 2px 8px;
  margin-bottom: 4px;
  border-radius: var(--r-full);
}

.route-line {
  width: 100%;
  height: 2px;
  background-color: var(--fg-tertiary-color);
  display: flex;
  align-items: center;
  position: relative;
  margin: 8px 0;

  > :first-child :deep(.journey-part) {
    border-top-left-radius: var(--r-full);
    border-bottom-left-radius: var(--r-full);
  }
  > :nth-last-child(2) :deep(.journey-part) {
    border-top-right-radius: var(--r-full);
    border-bottom-right-radius: var(--r-full);
  }

  &::before {
    content: '';
    position: absolute;
    left: -1px;
    top: 50%;
    transform: translateY(-50%);
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background-color: var(--bg-secondary-color);
    border: 1px solid var(--fg-tertiary-color);
    z-index: 2;
  }
  &::after {
    content: '';
    position: absolute;
    right: -1px;
    top: 50%;
    transform: translateY(-50%);
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background-color: var(--bg-secondary-color);
    border: 1px solid var(--fg-tertiary-color);
    z-index: 2;
  }

  :deep(.tooltip-name) {
    font-size: 0.875rem;
    font-weight: 600;
  }
}

.journey-part {
  width: 100%;
  height: 100%;
  transition: filter 0.2s ease;
  cursor: pointer;

  &.part-flight {
    background-color: var(--fg-accent-color);
  }

  &.part-layover {
    background-image: linear-gradient(
      45deg,
      var(--bg-tertiary-color) 25%,
      transparent 25%,
      transparent 50%,
      var(--bg-tertiary-color) 50%,
      var(--bg-tertiary-color) 75%,
      transparent 75%,
      transparent 100%
    );
    background-size: 8px 8px;
  }
}

.journey-part-tooltip {
  display: block;
  height: 20px;
  flex-shrink: 0;

  :deep(.kit-tooltip-trigger) {
    display: block;
    height: 100%;
  }

  :deep(.journey-part) {
    height: 2px;
    margin-block: 9px;
  }
}

.route-icon {
  position: absolute;
  left: 50%;
  z-index: 3;
  padding: 0 4px;
  color: var(--fg-tertiary-color);
  background-color: var(--bg-secondary-color);
  font-size: 1.2rem;
  line-height: 1;
  transform: translateX(-50%);
  pointer-events: none;
}

.airports {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--fg-accent-color);

  > span:first-child {
    text-align: left;
  }
  > span:last-child {
    text-align: right;
  }
}

.airline-logos-center {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 0 4px;
}

.center-logo-wrapper {
  position: relative;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 2px solid var(--bg-secondary-color);
  background-color: var(--bg-tertiary-color);

  &:not(:first-child) {
    margin-left: -10px;
  }
}

.center-logo-img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background-color: white;
  border-radius: 50%;
  z-index: 1;
}

.center-logo-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: var(--fg-tertiary-color);
  font-size: 0.8rem;
}

.details-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.7rem 1rem;
}

.span-2 {
  grid-column: span 2 / span 2;
}

.segment-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 1rem;
  margin-bottom: 0.5rem;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border-secondary-color);

  &.is-active-segment {
    border-bottom-color: var(--fg-info-color);

    .segment-header-content {
      color: var(--fg-primary-color);
    }
  }
}

.active-segment-pill {
  font-size: 0.7rem;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: var(--r-full);
  color: var(--fg-info-color);
  border: 1px solid var(--fg-info-color);
  background-color: var(--bg-primary-color);
}

.segment-header-content {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 600;
  font-size: 0.95rem;
  color: var(--fg-secondary-color);
}

.flight-number-container {
  display: flex;
  align-items: center;
}

.flight-number-text {
  font-family: var(--font-mono);
  font-size: 0.85rem;
  background-color: var(--bg-secondary-color);
  padding: 2px 8px;
  border-radius: var(--r-s);
  border: 1px solid var(--border-secondary-color);
  color: var(--fg-secondary-color);
  white-space: nowrap;
}

.flight-number-input {
  display: flex;
  align-items: center;
  gap: 4px;
  background-color: var(--bg-tertiary-color);
  padding: 2px 8px;
  border-radius: var(--r-s);
  border: 1px solid var(--border-secondary-color);

  input {
    background: transparent;
    border: none;
    width: 60px;
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--fg-primary-color);
    outline: none;
    &::placeholder {
      color: var(--fg-tertiary-color);
      font-weight: normal;
    }
  }
}

.airline-logo-container-small {
  position: relative;
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 100%;
  overflow: hidden;
}

.airline-logo-small {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background-color: white;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  z-index: 1;
}

.airline-logo-fallback-small {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  border-radius: var(--r-s);
  background-color: var(--bg-tertiary-color);
  color: var(--fg-tertiary-color);
  font-size: 1rem;
}

.layover-details {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background-color: var(--bg-tertiary-color);
  padding: 0.5rem 0.75rem;
  border-radius: var(--r-s);
  font-size: 0.9rem;
  margin-top: 1rem;
  span {
    margin-left: auto;
    font-weight: 600;
  }
}

@include media-down(sm) {
  .card-content {
    grid-template-columns: 1fr;
    gap: 0.75rem;
    text-align: center;
  }
  .time-info {
    text-align: center;
    order: 1;

    &.arrival {
      text-align: center;
      order: 3;
    }
  }
  .route-visualizer {
    order: 2;
    background-color: var(--bg-primary-color);
    border: 1px solid var(--border-secondary-color);
    box-shadow: var(--s-l);
    margin: 8px 0;
    padding: 16px 16px 8px 8px;
    border-radius: var(--r-l);

    .route-icon {
      background-color: var(--bg-primary-color);
    }
  }

  .span-2 {
    grid-column: span 1 / span 1;
  }

  .layover-details,
  .segment-header {
    grid-column: 1 / -1;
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

<script setup lang="ts">
import type { MetroSystemDetails } from '../../lib/metro-route'
import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import type { ActivitySectionMetro, MetroRide } from '~/shared/types/models/activity'
import { Icon } from '@iconify/vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDisclosure } from '~/components/01.kit/kit-disclosure'
import { KitSelectWithSearch } from '~/components/01.kit/kit-select-with-search'
import { KitSwitch } from '~/components/01.kit/kit-switch'
import { KitViewSwitcher } from '~/components/01.kit/kit-view-switcher'
import { MetroMap, MetroMapDialog } from '~/components/03.domain/metro'
import { metroService } from '~/shared/services/database/metro.service'
import { createMetroRide, getMetroDurationMinutes, getMetroGeometry, getMetroRidePath } from '../../lib/metro-route'
import MetroRideEditor from './metro-ride-editor.vue'

interface Props {
  section: ActivitySectionMetro
  readonly: boolean
  hideMap?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'updateSection', value: ActivitySectionMetro): void
}>()

const metroSystems = ref<{ id: string, city: string }[]>([])
const activeSystemDetails = ref<MetroSystemDetails | null>(null)
const loadError = ref('')
const showMap = ref(false)
const isLoadingSystems = ref(false)
const isLoadingDetails = ref(false)
let detailsRequest = 0
let alternateMode: ActivitySectionMetro | undefined

const sectionData = computed(() => {
  const rides = (props.section.rides || []).map(ride => ({
    ...ride,
    startStationId: ride.startStationId !== undefined ? ride.startStationId : null,
    endStationId: ride.endStationId !== undefined ? ride.endStationId : null,
    lineId: ride.lineId !== undefined ? ride.lineId : null,
  }))

  return {
    ...props.section,
    mode: props.section.mode || 'free',
    systemId: props.section.systemId !== undefined ? props.section.systemId : null,
    rides,
  }
})
const hasMapData = computed(() => activeSystemDetails.value?.lines.some(line => getMetroGeometry(line.stations)))
const showMapButton = computed(() => !props.hideMap && props.readonly && sectionData.value.mode === 'city' && !sectionData.value.showMap)
const systemOptions = computed((): KitDropdownItem<string>[] =>
  metroSystems.value.map(s => ({ value: s.id, label: s.city })))

watch([() => sectionData.value.systemId, () => sectionData.value.mode], ([id]) => {
  fetchSystemDetails(id)
}, { immediate: true })
watch(() => props.readonly, (readonly) => {
  if (!readonly && !metroSystems.value.length)
    fetchMetroSystems()
}, { immediate: true })

function ridePath(ride: MetroRide) {
  return getMetroRidePath(activeSystemDetails.value?.lines.find(line => line.id === ride.lineId), ride.startStationId, ride.endStationId)
}
function intermediateStations(ride: MetroRide) {
  return ridePath(ride)?.stations.slice(1, -1) || []
}
function getStops(ride: MetroRide) {
  return sectionData.value.mode === 'city' ? (ridePath(ride)?.stops ?? ride.stops) : ride.stops
}
function formatStationsCount(count: number): string {
  const abs = Math.abs(count)
  const mod10 = abs % 10
  const mod100 = abs % 100

  if (mod100 >= 11 && mod100 <= 19)
    return `${count} станций`

  if (mod10 === 1)
    return `${count} станция`

  if (mod10 >= 2 && mod10 <= 4)
    return `${count} станции`

  return `${count} станций`
}
function formatStationsSummary(ride: MetroRide): string {
  const stops = getStops(ride)

  if (!stops || stops <= 0)
    return ''

  const stationsText = formatStationsCount(stops)
  const duration = getMetroDurationMinutes(ridePath(ride), stops)

  return duration ? `${stationsText} · ~${duration} мин` : stationsText
}
function getTransferText(currentRide: MetroRide, nextRide?: MetroRide): string {
  if (!nextRide)
    return 'Пересадка'

  const station = currentRide.endStation || nextRide.startStation

  if (station)
    return `Пересадка на ст. «${station}»`

  return 'Пересадка'
}
function getDirectionText(ride: MetroRide): string {
  if (sectionData.value.mode !== 'city')
    return ride.direction || '...'

  return getCityDirectionText(ride)
}
function getCityDirectionText(ride: MetroRide): string {
  const path = ridePath(ride)

  if (path)
    return path.direction

  if (!activeSystemDetails.value)
    return ride.direction || (isLoadingDetails.value ? 'Загрузка маршрута…' : 'Направление не указано')

  return getUnavailableDirectionText(ride)
}
function getUnavailableDirectionText(ride: MetroRide): string {
  if (props.readonly)
    return ride.direction || 'Маршрут недоступен'

  if (!ride.lineId || !ride.startStationId || !ride.endStationId)
    return 'Выберите линию и станции'

  return ride.startStationId === ride.endStationId
    ? 'Выберите разные станции'
    : 'Станции не найдены на выбранной линии'
}
async function fetchMetroSystems() {
  isLoadingSystems.value = true

  try {
    metroSystems.value = await metroService.listSystems()
  }
  catch (e) {
    console.error('Failed to fetch metro systems:', e)
    loadError.value = 'Не удалось загрузить список городов'
  }
  finally {
    isLoadingSystems.value = false
  }
}
async function fetchSystemDetails(systemId: string | null) {
  const request = ++detailsRequest
  activeSystemDetails.value = null
  isLoadingDetails.value = false
  loadError.value = ''

  if (!systemId || sectionData.value.mode !== 'city')
    return

  isLoadingDetails.value = true

  try {
    const details = await metroService.getDetails(systemId)

    if (request === detailsRequest)
      activeSystemDetails.value = details
  }
  catch (e) {
    if (request === detailsRequest)
      loadError.value = 'Не удалось загрузить метро. Попробуйте ещё раз.'

    console.error('Failed to fetch metro details:', e)
  }
  finally {
    if (request === detailsRequest)
      isLoadingDetails.value = false
  }
}
function handleSystemChange(systemId: string | null) {
  if (!systemId || systemId === sectionData.value.systemId)
    return

  showMap.value = false
  updateSection({ systemId, rides: [createMetroRide()] })
}
function updateSection(newSectionData: Partial<ActivitySectionMetro>) {
  emit('updateSection', { ...sectionData.value, ...newSectionData })
}
function handleModeChange(mode: ActivitySectionMetro['mode']) {
  const current = sectionData.value

  if (mode === current.mode)
    return

  // Keep the other mode's edits while this section is open.
  const draft = alternateMode?.id === current.id && alternateMode.mode === mode ? alternateMode : undefined
  alternateMode = current
  showMap.value = false
  updateSection({
    mode,
    systemId: draft?.systemId ?? null,
    rides: draft?.rides ?? current.rides,
  })
}
function updateRide(rideId: string, updatedRide: Partial<MetroRide>) {
  const updatedRides = sectionData.value.rides.map((ride) => {
    if (ride.id !== rideId)
      return ride

    const next = { ...ride, ...updatedRide }

    if (sectionData.value.mode === 'city') {
      const path = ridePath(next)
      next.stops = path?.stops ?? 0
      next.direction = path?.direction ?? ''
    }

    return next
  })
  updateSection({ rides: updatedRides })
}
function addRide() {
  const ride = createMetroRide()

  if (sectionData.value.mode === 'free')
    ride.startStation = sectionData.value.rides.at(-1)?.endStation ?? ''

  updateSection({ rides: [...sectionData.value.rides, ride] })
}
function removeRide(rideId: string) {
  const updatedRides = sectionData.value.rides.filter(ride => ride.id !== rideId)
  updateSection({ rides: updatedRides })
}
</script>

<template>
  <div class="metro-section" :class="{ 'editing': !readonly, 'with-map-button': showMapButton }">
    <div v-if="!readonly" class="controls-header">
      <KitViewSwitcher
        :model-value="sectionData.mode"
        :items="[{ id: 'city', label: 'По городу' }, { id: 'free', label: 'Вручную' }]"
        @update:model-value="handleModeChange($event as 'free' | 'city')"
      />
      <KitSelectWithSearch
        v-if="sectionData.mode === 'city'"
        :model-value="sectionData.systemId"
        :items="systemOptions"
        :loading="isLoadingSystems"
        :clearable="false"
        icon="mdi:city-variant-outline"
        placeholder="Выберите город"
        @update:model-value="handleSystemChange($event as string | null)"
      />
      <KitBtn
        v-if="sectionData.mode === 'city'"
        color="secondary"
        variant="text"
        icon="mdi:map-outline"
        :disabled="!hasMapData"
        @click="showMap = true"
      >
        Карта
      </KitBtn>
    </div>
    <p v-if="loadError" role="alert">
      {{ loadError }} <KitBtn size="sm" variant="text" @click="fetchMetroSystems(); fetchSystemDetails(sectionData.systemId)">
        Повторить
      </KitBtn>
    </p>
    <p v-if="sectionData.mode === 'city' && activeSystemDetails && !activeSystemDetails.lines.length">
      В этом городе пока нет линий метро.
    </p>
    <KitBtn
      v-if="showMapButton"
      class="map-button"
      color="secondary"
      :disabled="!hasMapData"
      variant="text"
      icon="mdi:map-search-outline"
      size="sm"
      aria-label="На карте"
      @click="showMap = true"
    />
    <MetroMapDialog
      v-if="!hideMap"
      v-model:visible="showMap"
      :system="activeSystemDetails"
      :rides="sectionData.rides"
    />

    <div v-if="sectionData.rides.length && (readonly || sectionData.mode === 'free' || sectionData.systemId)" class="rides-container">
      <div v-for="(ride, index) in sectionData.rides" :key="ride.id" class="ride-wrapper">
        <div v-if="!readonly" class="ride-form">
          <MetroRideEditor
            :ride="ride"
            :previous-ride="sectionData.rides[index - 1]"
            :city-mode="sectionData.mode === 'city'"
            :system="activeSystemDetails"
            :loading="isLoadingDetails"
            @update="updateRide(ride.id, $event)"
            @remove="removeRide(ride.id)"
          />
          <div v-if="sectionData.mode === 'city' && ride.startStationId && ride.endStationId && activeSystemDetails" class="ride-summary" aria-live="polite">
            <template v-if="ridePath(ride)">
              <span><Icon icon="mdi:subway-variant" :color="ride.lineColor" />{{ getDirectionText(ride) }}</span>
              <span><Icon icon="mdi:clock-outline" />{{ formatStationsSummary(ride) }}</span>
            </template>
            <span v-else class="route-error">{{ getDirectionText(ride) }}</span>
          </div>
        </div>
        <div v-else class="ride-segment">
          <div class="ride-content readonly">
            <div class="line-indicator" :style="{ backgroundColor: ride.lineColor }">
              <span v-if="ride.lineNumber" class="line-number">{{ ride.lineNumber }}</span>
            </div>
            <div class="ride-info">
              <div class="station start">
                <span class="station-name">{{ ride.startStation || '...' }}</span>
              </div>
              <div class="ride-path">
                <div class="path-line" />
                <div class="path-details">
                  <span>{{ getDirectionText(ride) }}</span>
                  <div class="stops-row">
                    <KitDisclosure
                      v-if="sectionData.mode === 'city' && intermediateStations(ride).length"
                      class="station-list"
                      :label="formatStationsSummary(ride)"
                      compact
                    >
                      <ol aria-label="Промежуточные станции">
                        <li v-for="station in intermediateStations(ride)" :key="station.id">
                          {{ station.name }}
                        </li>
                      </ol>
                    </KitDisclosure>
                    <span
                      v-else-if="getStops(ride) > 0"
                      class="stops-count"
                    >
                      {{ formatStationsSummary(ride) }}
                    </span>
                  </div>
                </div>
              </div>
              <div class="station end">
                <span class="station-name">{{ ride.endStation || '...' }}</span>
              </div>
            </div>
          </div>
        </div>
        <div v-if="index < sectionData.rides.length - 1" class="transfer-info">
          <Icon icon="mdi:transit-transfer" class="transfer-icon" />
          <span>{{ getTransferText(ride, sectionData.rides[index + 1]) }}</span>
        </div>
      </div>
    </div>

    <div v-if="!readonly && (sectionData.mode === 'free' || sectionData.systemId)" class="editor-footer">
      <KitBtn
        variant="text"
        size="sm"
        icon="mdi:plus"
        :disabled="sectionData.mode === 'city' && !activeSystemDetails?.lines.length"
        @click="addRide"
      >
        {{ sectionData.rides.length ? 'Добавить пересадку' : 'Добавить отрезок' }}
      </KitBtn>
      <label v-if="sectionData.mode === 'city'" class="map-switch">
        <KitSwitch
          :model-value="sectionData.showMap ?? false"
          aria-label="Карта под маршрутом"
          size="sm"
          @update:model-value="updateSection({ showMap: $event })"
        />
        Карта под маршрутом
      </label>
    </div>
  </div>
  <MetroMap
    v-if="!hideMap && sectionData.mode === 'city' && sectionData.showMap && activeSystemDetails"
    class="inline-map"
    inline
    :route-only="!readonly"
    :system="activeSystemDetails"
    :rides="sectionData.rides"
  />
</template>

<style scoped lang="scss">
.inline-map {
  margin-top: 12px;
}
.map-switch {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--fg-secondary-color);
  font-size: 0.875rem;
  cursor: pointer;
}
.map-button {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--fg-tertiary-color);
}
.stops-row {
  min-height: 1.5em;
  line-height: 1.5;
}
.station-list {
  margin: 0;

  ol {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 12px 0;
    padding: 0 0 0 18px;
    list-style: circle;
    line-height: 1.5;
  }
}
.metro-section {
  position: relative;
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  padding: 8px 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.metro-section.with-map-button {
  padding-right: 60px;
}
.metro-section.editing {
  container: metro / inline-size;
  padding: 14px;
  gap: 12px;

  :deep(input:not(:focus)) {
    text-overflow: ellipsis;
  }

  :deep(.kit-select-with-search:has(.clear-btn) input) {
    padding-right: 36px;
  }

  :deep(.kit-view-switcher-label) {
    display: inline;
  }

  :deep(.kit-btn:focus-visible) {
    outline: 2px solid var(--border-focus-color);
  }
}

.controls-header {
  display: grid;
  align-items: center;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 10px;
}

.ride-form {
  display: grid;
  gap: 12px;
  padding: 14px;
  border-radius: var(--r-s);
  border: 1px solid var(--border-secondary-color);
  background-color: var(--bg-primary-color);
}

.ride-summary,
.editor-footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 16px;
}

.ride-summary {
  font-size: 0.85rem;
  color: var(--fg-secondary-color);

  span {
    display: flex;
    align-items: center;
    gap: 6px;
    overflow-wrap: anywhere;
  }

  .iconify {
    font-size: 1rem;
    flex-shrink: 0;
  }
}

.route-error {
  color: var(--fg-error-color);
}

@container metro (max-width: 550px) {
  .controls-header {
    grid-template-columns: minmax(0, 1fr) auto;

    :deep(.kit-view-switcher) {
      grid-column: 1 / -1;
      width: 100%;
    }

    :deep(.kit-view-switcher-button) {
      flex: 1;
      justify-content: center;
      padding-inline: 6px;
    }
  }

  .ride-form {
    padding: 10px;
  }

  .editor-footer {
    justify-content: center;
  }
}

.rides-container {
  display: flex;
  flex-direction: column;
}
.ride-wrapper {
  display: flex;
  flex-direction: column;
}
.ride-segment {
  display: flex;
  align-items: center;
  gap: 16px;
  position: relative;
  padding: 8px 0;
  min-height: 54px;
}
.line-indicator {
  width: 24px;
  opacity: 0.5;
  height: 100%;
  position: absolute;
  left: -8px;
  top: 0;
  bottom: 0;
  border-radius: var(--r-s) 0 0 var(--r-s);
  display: flex;
  align-items: center;
  justify-content: center;

  .line-number {
    color: white;
    border-radius: 100%;
    background-color: #20202050;
    width: 20px;
    height: 20px;
    text-align: center;
    font-size: 0.8rem;
    font-weight: 700;
    font-family: var(--font-accent);
    display: flex;
    justify-content: center;
    align-items: center;
  }
}
.ride-content {
  flex-grow: 1;
  display: flex;
  align-items: center;
  gap: 12px;
}
.ride-content.readonly {
  padding-left: 32px;
}
.ride-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
}
.station {
  display: flex;
  align-items: center;
  gap: 8px;
  &::before {
    content: '';
    display: block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 2px solid var(--border-primary-color);
    background-color: var(--bg-secondary-color);
  }
  &.end::before {
    background-color: var(--border-primary-color);
  }
}
.station-name {
  font-weight: 500;
}
.line-info {
  font-size: 0.8rem;
  color: var(--fg-secondary-color);
}
.ride-path {
  display: flex;
  align-items: center;
  padding-left: 3px;
  gap: 8px;
}
.path-line {
  width: 2px;
  height: 100%;
  background-color: var(--border-secondary-color);
}
.path-details {
  font-size: 0.8rem;
  color: var(--fg-secondary-color);
  display: flex;
  flex-direction: column;

  .stops-count {
    font-style: italic;
  }
}
.transfer-info {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 0 8px 16px;
  font-size: 0.9rem;
  color: var(--fg-secondary-color);
  .transfer-icon {
    font-size: 1.2rem;
  }
}
</style>

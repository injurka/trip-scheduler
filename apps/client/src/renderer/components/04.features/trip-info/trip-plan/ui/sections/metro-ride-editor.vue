<script setup lang="ts">
import type { MetroSystemDetails } from '../../lib/metro-route'
import type { MetroRide } from '~/shared/types/models/activity'
import { Icon } from '@iconify/vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitInput } from '~/components/01.kit/kit-input'
import { KitSelectWithSearch } from '~/components/01.kit/kit-select-with-search'

interface Props {
  ride: MetroRide
  previousRide?: MetroRide
  cityMode: boolean
  system: MetroSystemDetails | null
  loading: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  update: [changes: Partial<MetroRide>]
  remove: []
}>()

const lineOptions = computed(() => props.system?.lines.map(line => ({
  value: line.id,
  label: [line.lineNumber, line.name].filter(Boolean).join(' '),
  color: line.color,
})) ?? [])
const stations = computed(() => props.system?.lines.find(line => line.id === props.ride.lineId)?.stations ?? [])
const stationOptions = computed(() => stations.value.map(station => ({ value: station.id, label: station.name })))

function selectLine(id: string | null) {
  const line = props.system?.lines.find(line => line.id === id)
  const previousStationId = props.previousRide?.endStationId
  const transfer = line?.stations.find(station => station.id === previousStationId)

  emit('update', {
    lineId: id,
    lineNumber: line ? line.lineNumber : null,
    lineName: line ? line.name : '',
    lineColor: line ? line.color : '#808080',
    startStationId: transfer ? transfer.id : null,
    startStation: transfer ? transfer.name : '',
    endStationId: null,
    endStation: '',
  })
}

function selectStation(field: 'startStation' | 'endStation', id: string | null) {
  emit('update', {
    [`${field}Id`]: id,
    [field]: stations.value.find(station => station.id === id)?.name ?? '',
  })
}

function swapStations() {
  const { startStation, startStationId, endStation, endStationId } = props.ride

  emit('update', {
    startStation: endStation,
    startStationId: endStationId,
    endStation: startStation,
    endStationId: startStationId,
  })
}
</script>

<template>
  <div class="ride-editor" :class="{ manual: !cityMode }">
    <KitSelectWithSearch
      v-if="cityMode"
      class="line-select"
      label="Линия"
      :model-value="ride.lineId"
      :items="lineOptions"
      :loading="loading"
      :disabled="!lineOptions.length"
      :icon="ride.lineId ? 'mdi:circle' : undefined"
      :placeholder="loading ? 'Загрузка…' : 'Выберите линию'"
      size="sm"
      @update:model-value="selectLine($event as string | null)"
    >
      <template #item="{ item }">
        <Icon icon="mdi:circle" :color="item.color" class="line-dot" />
        {{ item.label }}
      </template>
    </KitSelectWithSearch>
    <div v-else class="line-fields">
      <KitInput
        label="Линия"
        placeholder="Название"
        :model-value="ride.lineName"
        size="sm"
        @update:model-value="emit('update', { lineName: String($event) })"
      />
      <KitInput
        label="Код"
        placeholder="№"
        :model-value="ride.lineNumber"
        size="sm"
        @update:model-value="emit('update', { lineNumber: String($event) })"
      />
      <label class="color-field">
        Цвет
        <input
          type="color"
          :value="ride.lineColor"
          @input="emit('update', { lineColor: ($event.target as HTMLInputElement).value })"
        >
      </label>
    </div>

    <div class="stations">
      <KitSelectWithSearch
        v-if="cityMode"
        label="Откуда"
        :model-value="ride.startStationId"
        :items="stationOptions"
        :disabled="!stations.length"
        placeholder="Станция отправления"
        size="sm"
        @update:model-value="selectStation('startStation', $event as string | null)"
      />
      <KitInput
        v-else
        label="Откуда"
        :model-value="ride.startStation"
        placeholder="Станция отправления"
        size="sm"
        @update:model-value="emit('update', { startStation: String($event) })"
      />
      <KitBtn
        class="swap"
        icon="mdi:swap-horizontal"
        variant="text"
        size="sm"
        color="secondary"
        aria-label="Поменять станции местами"
        data-kit-tooltip="Поменять станции местами"
        :disabled="!ride.startStation && !ride.endStation"
        @click="swapStations"
      />
      <KitSelectWithSearch
        v-if="cityMode"
        label="Куда"
        :model-value="ride.endStationId"
        :items="stationOptions"
        :disabled="!stations.length"
        placeholder="Станция прибытия"
        size="sm"
        @update:model-value="selectStation('endStation', $event as string | null)"
      />
      <KitInput
        v-else
        label="Куда"
        :model-value="ride.endStation"
        placeholder="Станция прибытия"
        size="sm"
        @update:model-value="emit('update', { endStation: String($event) })"
      />
    </div>
    <div v-if="!cityMode" class="details">
      <KitInput
        label="Направление"
        :model-value="ride.direction"
        placeholder="Необязательно"
        size="sm"
        @update:model-value="emit('update', { direction: String($event) })"
      />
      <KitInput
        label="Станций"
        :model-value="ride.stops"
        type="number"
        min="0"
        size="sm"
        @update:model-value="emit('update', { stops: Math.max(0, Number($event) || 0) })"
      />
    </div>
    <KitBtn
      class="remove"
      icon="mdi:delete-outline"
      variant="text"
      color="secondary"
      size="sm"
      aria-label="Удалить отрезок"
      data-kit-tooltip="Удалить отрезок"
      @click="emit('remove')"
    />
  </div>
</template>

<style scoped lang="scss">
.ride-editor,
.line-fields,
.stations,
.details {
  display: grid;
  align-items: end;
  gap: 10px;
  min-width: 0;
}

.ride-editor {
  grid-template-columns: minmax(0, 1fr) minmax(0, 2.2fr) auto;

  &.manual {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) auto;
  }
}

.line-fields {
  grid-template-columns: minmax(0, 1fr) 4rem 40px;
}

.color-field {
  display: grid;
  gap: 6px;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--fg-secondary-color);

  input {
    width: 100%;
    height: 39px;
    border-radius: var(--r-s);
    border: 1px solid var(--border-secondary-color);
    background-color: var(--bg-secondary-color);
    padding: 4px;
    cursor: pointer;

    &::-webkit-color-swatch {
      border: none;
      border-radius: var(--r-xs);
    }
  }
}

.line-select :deep(.input-icon-prefix) {
  color: v-bind('ride.lineColor');
  font-size: 0.85rem;
}

.line-dot {
  flex-shrink: 0;
}

.stations {
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 4px;
}

.details {
  grid-column: 1 / -2;
  grid-template-columns: minmax(0, 1fr) 6rem;
}

.remove {
  grid-row: 1;
  grid-column: -2;

  &:hover {
    color: var(--fg-error-color);
  }
}

@container metro (max-width: 740px) {
  .ride-editor,
  .ride-editor.manual {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .stations,
  .details {
    grid-column: 1 / -1;
  }
}

@container metro (max-width: 490px) {
  .stations {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 10px;

    .swap {
      grid-column: 2;
      grid-row: 1 / 3;
      align-self: center;
      transform: rotate(90deg);
    }
  }

  .line-fields {
    grid-template-columns: minmax(0, 1fr) 40px;

    > :first-child {
      grid-column: 1 / -1;
    }
  }

  .manual .remove {
    align-self: start;
    margin-top: 24px;
  }

  .details {
    grid-template-columns: minmax(0, 1fr) 5rem;
  }
}
</style>

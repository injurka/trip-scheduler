<script setup lang="ts">
import type { MapMarker } from '~/components/01.kit/kit-map'
import type { TripCityRef } from '~/shared/types/models/geo-place'
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitMap } from '~/components/01.kit/kit-map'

interface Props {
  visible: boolean
  cityRefs?: TripCityRef[]
}
const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'update:visible', value: boolean): void }>()

const selectedCity = ref<string | null>(null)
const selectedCityCoords = ref<{ lat: number, lon: number } | null>(null)
const isMapViewerVisible = ref(false)

const cityEntries = computed(() => [...(props.cityRefs ?? [])]
  .sort((a, b) => a.position - b.position)
  .map((place) => {
    const country = place.countryName === place.name ? '' : place.countryName

    return {
      id: place.id,
      name: place.name,
      country,
      label: country ? `${place.name} · ${country}` : place.name,
      coordinates: { lat: place.latitude, lon: place.longitude },
    }
  }))

const center = computed((): [number, number] => {
  const lon = selectedCityCoords.value?.lon ?? 37.61
  const lat = selectedCityCoords.value?.lat ?? 55.75

  return [lon, lat]
})

const markers = computed<MapMarker[]>(() => {
  if (!selectedCityCoords.value)
    return []

  return [
    {
      id: 'selected-city',
      coords: selectedCityCoords.value,
    },
  ]
})

function showMapForCity(city: (typeof cityEntries.value)[number]) {
  if (!city.name)
    return

  selectedCity.value = city.label
  selectedCityCoords.value = {
    lat: city.coordinates.lat,
    lon: city.coordinates.lon,
  }
  isMapViewerVisible.value = true
}
</script>

<template>
  <div>
    <KitDialogWithClose
      :visible="visible"
      title="Города путешествия"
      icon="mdi:city-variant-outline"
      :max-width="400"
      @update:visible="emit('update:visible', $event)"
    >
      <ol v-if="cityEntries.length" class="city-route">
        <li v-for="(city, index) in cityEntries" :key="city.id">
          <button
            type="button"
            class="city-item-btn"
            :aria-label="`${city.label} — показать на карте`"
            @click="showMapForCity(city)"
          >
            <span class="city-number" aria-hidden="true">{{ index + 1 }}</span>
            <span class="city-info">
              <span class="city-name">{{ city.name }}</span>
              <span v-if="city.country" class="city-country">{{ city.country }}</span>
            </span>
            <Icon icon="mdi:map-outline" class="city-map-icon" aria-hidden="true" />
          </button>
        </li>
      </ol>
      <p v-else class="empty-state">
        Города пока не добавлены.
      </p>
    </KitDialogWithClose>

    <KitDialogWithClose
      v-model:visible="isMapViewerVisible"
      :title="selectedCity || 'Карта'"
      icon="mdi:map-marker"
      :max-width="800"
    >
      <div class="location-viewer-content">
        <KitMap
          :center="center"
          :zoom="11"
          :markers="markers"
          height="60vh"
        />
      </div>
    </KitDialogWithClose>
  </div>
</template>

<style scoped lang="scss">
.city-route {
  list-style: none;
  padding: 0;
  margin: 0;

  li:not(:only-child) .city-item-btn::before {
    content: '';
    position: absolute;
    grid-column: 1 / 2;
    inset-block: 0;
    left: 50%;
    border-left: 1px solid color-mix(in srgb, var(--fg-accent-color) 38%, transparent);
  }

  li:first-child .city-item-btn::before {
    top: 50%;
  }

  li:last-child .city-item-btn::before {
    bottom: 50%;
  }

  li:not(:last-child) .city-item-btn::after {
    content: '';
    position: absolute;
    grid-column: 2 / -1;
    inset-inline: 0;
    bottom: 0;
    border-bottom: 1px solid color-mix(in srgb, var(--border-primary-color) 45%, transparent);
  }
}

.city-item-btn {
  position: relative;
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.875rem;
  width: 100%;
  min-height: 4rem;
  padding: 0.625rem 0.5rem;
  border-radius: var(--r-m);
  font-size: 1rem;
  color: var(--fg-primary-color);
  text-align: left;
  transition: background-color 0.2s ease;

  &:focus-visible {
    outline: 2px solid var(--border-focus-color);
    outline-offset: -2px;
  }

  &:hover,
  &:focus-visible,
  &:active {
    background-color: var(--bg-hover-color);

    .city-map-icon {
      color: var(--fg-accent-color);
    }
  }
}

.city-number {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border: 1px solid color-mix(in srgb, var(--fg-accent-color) 25%, transparent);
  border-radius: 50%;
  box-shadow: 0 0 0 4px var(--bg-primary-color);
  background: color-mix(in srgb, var(--fg-accent-color) 9%, var(--bg-primary-color));
  color: color-mix(in srgb, var(--fg-accent-color) 70%, var(--fg-primary-color));
  font-size: 0.875rem;
  font-weight: 600;
}

.city-info {
  display: grid;
  gap: 0.125rem;
  overflow-wrap: anywhere;
}

.city-name {
  font-weight: 600;
}

.city-country {
  font-size: 0.85rem;
  color: var(--fg-secondary-color);
}

.city-map-icon {
  font-size: 1.25rem;
  color: color-mix(in srgb, var(--fg-secondary-color) 60%, var(--fg-tertiary-color));
}

.empty-state {
  margin: 0;
  padding: 1rem;
  text-align: center;
  color: var(--fg-secondary-color);
}

.location-viewer-content {
  height: 100%;
  display: flex;
  flex-direction: column;
  border-radius: var(--r-m);
  overflow: hidden;
}
</style>

<script setup lang="ts">
import type { DestinationMetricKey } from '../composables/use-destination-reviews'
import type { Country, DestinationReview } from '~/shared/types/models/destination-review'
import type { GeoPlaceRef } from '~/shared/types/models/geo-place'
import { Icon } from '@iconify/vue'
import { computed, onBeforeMount, ref, shallowRef, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogMount } from '~/components/01.kit/kit-dialog-with-close'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitPagination } from '~/components/01.kit/kit-pagination'
import { KitSelectWithSearch } from '~/components/01.kit/kit-select-with-search'
import { AsyncStateWrapper } from '~/components/02.shared/async-state-wrapper'
import { GeoPlacePicker } from '~/components/03.domain/geo-place-picker'
import { useRequest } from '~/plugins/request'
import { METRIC_LABELS, useDestinationReviews } from '../composables/use-destination-reviews'
import DestinationReviewCardSkeleton from './components/destination-review-card-skeleton.vue'
import DestinationReviewCard from './components/destination-review-card.vue'
import DestinationReviewDialog from './dialogs/destination-review-dialog.vue'

interface Props {
  userId: string
  isOwnProfile: boolean
}

const props = defineProps<Props>()

const {
  reviews,
  reviewsError,
  totalItems,
  page,
  limit,
  countries,
  selectedCountry,
  selectedCityId,
  sortBy,
  sortOrder,
  activePreset,
  selectedMetrics,
  METRIC_PRESETS,
  METRIC_KEYS,
  areReviewsLoading,
  areCountriesLoading,
  applyPreset,
  toggleMetric,
  fetchReviews,
  fetchCountries,
  onReviewSaved,
  deleteReview,
} = useDestinationReviews(props.userId)

const isEditorOpen = ref(false)
const editingReview = shallowRef<DestinationReview | null>(null)
const editorSession = ref(0)
const selectedCityRef = ref<GeoPlaceRef | null>(null)
let cityHydrationSequence = 0
const showMetricsSetup = ref(false)

const countryOptions = computed(() => countries.value.map((c: Country) => ({
  value: c.id,
  label: c.name,
})))
// Опции сортировки динамически адаптируются под выбранные метрики
const sortOptions = computed(() => {
  const options = [
    { value: 'createdAt-desc', label: 'Сначала новые', icon: 'mdi:clock-outline' },
    { value: 'createdAt-asc', label: 'Сначала старые', icon: 'mdi:clock-time-four-outline' },
    { value: 'rating-desc', label: 'Сначала лучшие (по выбранным)', icon: 'mdi:star' },
    { value: 'rating-asc', label: 'Сначала худшие (по выбранным)', icon: 'mdi:star-outline' },
  ]

  // Добавляем в сортировку только ТЕ метрики, которые сейчас выбраны в настройках
  for (const [key, label] of Object.entries(METRIC_LABELS)) {
    if (selectedMetrics.value.includes(key as DestinationMetricKey)) {
      options.push({ value: `${key}-desc`, label: `Высшая оценка: ${label}`, icon: 'mdi:trending-up' })
    }
  }

  return options
})
const activeSortOption = computed({
  get: () => `${sortBy.value}-${sortOrder.value}`,
  set: (val: string) => {
    const [newSortBy, newSortOrder] = val.split('-')
    sortBy.value = newSortBy
    sortOrder.value = newSortOrder as 'asc' | 'desc'
  },
})

watch(selectedCityId, async (cityId) => {
  const sequence = ++cityHydrationSequence

  if (!cityId) {
    selectedCityRef.value = null

    return
  }

  if (selectedCityRef.value?.id === cityId)
    return

  await useRequest({
    key: `destination-reviews:hydrate-filter-city:${cityId}`,
    fn: db => db.geo.getPlacesByIds([cityId]),
    onSuccess: (places) => {
      if (sequence !== cityHydrationSequence)
        return

      const place = places[0] ?? null

      if (place && selectedCountry.value && place.countryId !== selectedCountry.value) {
        selectedCityId.value = null
        selectedCityRef.value = null

        return
      }

      selectedCityRef.value = place
    },
  })
}, { immediate: true })
watch(selectedCountry, (countryId) => {
  if (selectedCityRef.value && selectedCityRef.value.countryId !== countryId) {
    selectedCityRef.value = null
    selectedCityId.value = null
  }
})

function openEditor(review: DestinationReview | null = null) {
  editingReview.value = review
  editorSession.value++
  isEditorOpen.value = true
  void fetchCountries()
}
function onFilterCitySelected(value: GeoPlaceRef | GeoPlaceRef[] | null) {
  const place = Array.isArray(value) ? value[0] ?? null : value
  selectedCityRef.value = place
  selectedCityId.value = place?.id ?? null

  if (place?.countryId) {
    selectedCountry.value = place.countryId
  }
}
function clearFilters() {
  selectedCountry.value = null
  selectedCityId.value = null
  selectedCityRef.value = null
  sortBy.value = 'createdAt'
  sortOrder.value = 'desc'
  applyPreset('all') // Сбрасываем выбранные атрибуты до стандартных
}

onBeforeMount(() => {
  fetchCountries()
  fetchReviews()
})
</script>

<template>
  <div class="reviews-view">
    <div class="toolbar">
      <h2 class="title">
        {{ isOwnProfile ? 'Мои впечатления' : 'Впечатления' }}
      </h2>
      <KitBtn
        v-if="isOwnProfile"
        size="sm"
        icon="mdi:plus"
        class="add-review"
        aria-label="Добавить впечатление"
        @click="openEditor()"
      >
        <span class="desktop-only">Добавить</span>
      </KitBtn>
    </div>

    <!-- Основные Фильтры -->
    <div class="filters-bar">
      <div class="filters-selects">
        <KitSelectWithSearch
          v-model="selectedCountry"
          :items="countryOptions"
          placeholder="Все страны"
          :loading="areCountriesLoading"
          clearable
          size="sm"
          class="filter-select"
          icon="mdi:earth"
        />
        <GeoPlacePicker
          :model-value="selectedCityRef"
          :country-id="selectedCountry || undefined"
          placeholder="Все города"
          size="sm"
          class="filter-select"
          icon="mdi:city-variant-outline"
          @update:model-value="onFilterCitySelected"
        />
      </div>

      <div class="filters-spacer" />

      <div class="filters-actions">
        <!-- Кнопка раскрытия настроек метрик -->
        <KitBtn
          :variant="showMetricsSetup || activePreset !== 'all' ? 'solid' : 'outlined'"
          :color="showMetricsSetup || activePreset !== 'all' ? 'primary' : 'secondary'"
          size="sm"
          icon="mdi:tune-variant"
          class="filter-action-btn"
          :aria-expanded="showMetricsSetup"
          @click="showMetricsSetup = !showMetricsSetup"
        >
          <span>Критерии</span>
          <span v-if="activePreset !== 'all'" class="metrics-badge">{{ selectedMetrics.length }}</span>
        </KitBtn>

        <KitDropdown
          v-model="activeSortOption"
          :items="sortOptions"
          align="end"
          class="filter-dropdown"
        >
          <template #trigger>
            <KitBtn
              variant="outlined"
              color="secondary"
              size="sm"
              icon="mdi:sort-variant"
              class="filter-action-btn"
            >
              <span>Сортировка</span>
            </KitBtn>
          </template>
        </KitDropdown>
      </div>
    </div>

    <!-- Настройка оценки (кастомизация атрибутов) -->
    <Transition name="fade-slide">
      <div v-show="showMetricsSetup" class="metrics-customization">
        <div class="customization-header">
          <span class="customization-label">Режим оценки:</span>
          <div class="presets-group">
            <KitBtn
              v-for="preset in METRIC_PRESETS"
              :key="preset.id"
              size="xs"
              :variant="activePreset === preset.id ? 'solid' : 'outlined'"
              :color="activePreset === preset.id ? 'primary' : 'secondary'"
              :icon="preset.icon"
              @click="applyPreset(preset.id)"
            >
              {{ preset.label }}
            </KitBtn>
          </div>
        </div>
        <div class="metrics-chips">
          <button
            v-for="key in METRIC_KEYS"
            :key="key"
            class="metric-chip"
            :class="{ active: selectedMetrics.includes(key) }"
            :aria-pressed="selectedMetrics.includes(key)"
            @click="toggleMetric(key)"
          >
            {{ METRIC_LABELS[key] }}
          </button>
        </div>
      </div>
    </Transition>

    <AsyncStateWrapper
      :loading="areReviewsLoading && !reviews.length"
      :data="reviews.length ? reviews : null"
      :error="reviews.length ? null : reviewsError"
      :retry-handler="fetchReviews"
    >
      <template #loading>
        <div class="reviews-grid">
          <DestinationReviewCardSkeleton v-for="n in 7" :key="n" />
        </div>
      </template>

      <template #success="{ data }">
        <div class="reviews-grid">
          <DestinationReviewCard
            v-for="review in data"
            :key="review.id"
            :review="review"
            :is-owner="isOwnProfile"
            :selected-metrics="selectedMetrics"
            @edit="openEditor"
            @delete="deleteReview"
          />
        </div>

        <div v-if="totalItems > limit" class="pagination-wrapper">
          <KitPagination
            v-model:current-page="page"
            :total-items="totalItems"
            :items-per-page="limit"
          />
        </div>
      </template>

      <template #empty>
        <div v-if="!selectedCountry && !selectedCityId && activePreset === 'all'" class="empty-state">
          <Icon icon="mdi:map-search-outline" />
          <p>Пока нет добавленных впечатлений.</p>
        </div>
        <div v-else class="empty-filters-state">
          <Icon icon="mdi:filter-variant-remove" class="empty-icon" />
          <p>Ничего не найдено по выбранным фильтрам.</p>
          <KitBtn variant="subtle" size="sm" @click="clearFilters">
            Сбросить фильтры
          </KitBtn>
        </div>
      </template>
    </AsyncStateWrapper>

    <KitDialogMount v-if="isOwnProfile" :open="isEditorOpen">
      <DestinationReviewDialog
        :key="editorSession"
        v-model:visible="isEditorOpen"
        :countries="countries"
        :loading-countries="areCountriesLoading"
        :review="editingReview"
        @saved="onReviewSaved"
        @retry-countries="fetchCountries"
      />
    </KitDialogMount>
  </div>
</template>

<style scoped lang="scss">
.reviews-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  .add-review {
    flex-shrink: 0;
    min-width: 44px;
    min-height: 44px;
  }

  .title {
    margin: 0;
    font-size: clamp(1.18rem, 6vw, 1.5rem);
    font-weight: 700;
  }
}

.filters-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}

.filters-selects {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}

.filter-select {
  width: 220px;
  max-width: 100%;
}

.filters-spacer {
  flex-grow: 1;
}

.filters-actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.filter-dropdown {
  display: inline-flex;
}

/* Бейдж для кнопки фильтра метрик */
.metrics-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-tertiary-color);
  color: var(--fg-primary-color);
  border-radius: var(--r-full);
  min-width: 20px;
  height: 20px;
  font-size: 0.75rem;
  font-weight: 700;
  margin-left: 6px;
  padding: 0 6px;
}

/* Анимация раскрытия панели */
.fade-slide-enter-active,
.fade-slide-leave-active {
  transition:
    opacity 0.25s ease,
    transform 0.25s ease;
}
.fade-slide-enter-from,
.fade-slide-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

.metrics-customization {
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;

  .customization-header {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }

  .customization-label {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--fg-secondary-color);
  }

  .presets-group {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .metrics-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px dashed var(--border-secondary-color);
  }

  .metric-chip {
    padding: 6px 12px;
    font-size: 0.8rem;
    border-radius: var(--r-full);
    border: 1px solid var(--border-secondary-color);
    background: var(--bg-tertiary-color);
    color: var(--fg-secondary-color);
    cursor: pointer;
    transition: all 0.2s;

    &:hover {
      background: var(--bg-primary-color);
      border-color: var(--fg-accent-color);
    }

    &.active {
      background: var(--fg-accent-color);
      color: var(--bg-primary-color);
      border-color: var(--fg-accent-color);
      font-weight: 500;
    }
  }
}

.reviews-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
  gap: 16px;
  align-items: start;
}

.pagination-wrapper {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 24px 0;
}

.empty-state,
.empty-filters-state {
  text-align: center;
  padding: 40px;
  color: var(--fg-tertiary-color);
  background: var(--bg-secondary-color);
  border-radius: var(--r-l);
  border: 1px dashed var(--border-secondary-color);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;

  .iconify {
    font-size: 3rem;
  }

  p {
    margin: 0;
    color: var(--fg-secondary-color);
  }
}

.desktop-only {
  @include media-down(sm) {
    display: none;
  }
}

@include media-down(sm) {
  .filters-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }

  .filters-selects {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    width: 100%;
  }

  .filter-select {
    width: 100%;
  }

  .filters-spacer {
    display: none;
  }

  .filters-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    width: 100%;
  }

  .filter-dropdown {
    display: flex;
    width: 100%;

    :deep(.kit-btn),
    .filter-action-btn {
      width: 100%;
      justify-content: center;
    }
  }

  .filter-action-btn {
    min-height: 44px;
    padding-inline: 6px;
    width: 100%;
    justify-content: center;
  }
}
</style>

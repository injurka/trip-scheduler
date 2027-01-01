<script setup lang="ts">
import type { TDisplayMode, TripsHubTab } from '../composables/use-trips-hub'
import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import type { ViewSwitcherItem } from '~/components/01.kit/kit-view-switcher'
import type { GeoPlaceRef } from '~/shared/types/models/geo-place'
import type { TripStatus } from '~/shared/types/models/trip'
import { useStorage } from '@vueuse/core'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogMount } from '~/components/01.kit/kit-dialog-with-close'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitSelectWithSearch } from '~/components/01.kit/kit-select-with-search'
import { KitViewSwitcher } from '~/components/01.kit/kit-view-switcher'
import { OfflineManagerDialog } from '~/components/02.shared/offline-manager'
import { GeoPlacePicker } from '~/components/03.domain/geo-place-picker'
import { AppRoutePaths } from '~/shared/constants/routes'
import { isMobileApp } from '~/shared/lib/env'
import { useAuthStore } from '~/shared/store/auth.store'
import { useOfflineStore } from '~/shared/store/offline.store'
import { TripsHubKey, useTripsHub } from '../composables/use-trips-hub'
import TripsFilters from './controls/trips-filters.vue'
import TripList from './list-trip/list.vue'
import UnauthorizedPlaceholder from './list-trip/states/unauthorized-placeholder.vue'
import TripCard from './list-trip/trip-card/card-item.vue'
import CreateAiTripFlow from './new-trip/create-ai-trip-flow.vue'
import CreateTripFlow from './new-trip/create-trip-flow.vue'
import ObsidianTripFlow from './new-trip/obsidian-trip-flow.vue'

type CreateOption = 'manual' | 'ai' | 'import'

const emit = defineEmits<{
  (e: 'update:hasError', value: boolean): void
}>()

const router = useRouter()
const tripsHub = useTripsHub()
const authStore = useAuthStore()
const offline = useOfflineStore()
const { mdAndUp, smAndDown } = useDisplay()
const incomplete = useStorage<string[]>(computed(() => `obsidian-incomplete:${authStore.user?.id}`), [])

const isOfflineManagerOpen = ref(false)
const isAiModalOpen = ref(false)
const isImportOpen = ref(false)
const createOptions: Array<{ value: CreateOption, label: string, icon: string }> = [
  { value: 'manual', label: 'Вручную', icon: 'mdi:pencil-outline' },
  { value: 'ai', label: 'Сгенерировать', icon: 'mdi:auto-fix' },
  { value: 'import', label: 'Импортировать из папки', icon: 'mdi:folder-multiple-outline' },
]
const { isAuthenticated } = storeToRefs(authStore)
const tabItems: ViewSwitcherItem<TripsHubTab>[] = [
  { id: 'public', label: 'Общие путешествия', icon: 'mdi:earth' },
  { id: 'my', label: 'Мои путешествия', icon: 'mdi:account-heart-outline' },
]
const displayModeItems: ViewSwitcherItem<TDisplayMode>[] = [
  { id: 'column', icon: 'mdi:view-grid-outline', label: '' },
  { id: 'row', icon: 'mdi:view-list-outline', label: '' },
]
const statusOptions: KitDropdownItem<TripStatus>[] = [
  { value: 'planned', label: 'Запланировано' },
  { value: 'completed', label: 'Завершено' },
  { value: 'draft', label: 'Черновик' },
]
const selectedCity = tripsHub.selectedCity

const currentTab = computed({
  get: () => tripsHub.activeTab.value,
  set: (tab: TripsHubTab) => {
    if (tab === 'my' && !isAuthenticated.value)
      tripsHub.activeTab.value = tab
    else
      tripsHub.setActiveTab(tab)
  },
})
const tabLabel = computed(() => tabItems.find(f => f.id === currentTab.value))
const currentDisplayMode = computed({
  get: () => tripsHub.displayMode.value,
  set: (mode: TDisplayMode) => tripsHub.setDisplayMode(mode),
})
const selectedTag = computed({
  get: () => tripsHub.filters.value.tags[0] || null,
  set: val => tripsHub.filters.value.tags = val ? [val] : [],

})

watch(() => tripsHub.isFiltersOpen.value, (isOpen) => {
  if (isOpen) {
    tripsHub.searchTags()
  }
})
watch(() => tripsHub.fetchError.value, (newError) => {
  emit('update:hasError', !!newError)
})

function onCitySelected(value: GeoPlaceRef | GeoPlaceRef[] | null) {
  selectedCity.value = Array.isArray(value) ? value[0] ?? null : value
  tripsHub.filters.value.cityIds = selectedCity.value ? [selectedCity.value.id] : []
}
function onAiTripCreated(tripId: string) {
  // Трип создаётся приватным — открываем вкладку «Мои путешествия», чтобы он был виден,
  // и сразу открываем его страницу. Явный форс-fetch покрывает случай, когда вкладка уже «my».
  if (tripsHub.activeTab.value !== 'my')
    tripsHub.setActiveTab('my')

  tripsHub.fetchTrips(true)
  router.push(AppRoutePaths.Trip.Info(tripId))
}
function onCreateOptionSelected(option: CreateOption) {
  if (option === 'import')
    isImportOpen.value = true
  else if (option === 'ai')
    isAiModalOpen.value = true
  else
    tripsHub.openCreateModal()
}

provide(TripsHubKey, tripsHub)

onMounted(() => {
  tripsHub.fetchTrips()
})
</script>

<template>
  <div
    class="trips-hub-container"
    :class="{ 'has-error': !!tripsHub.fetchError.value }"
  >
    <div class="hub-header">
      <div class="header-info spacer">
        <h1>Путешествия</h1>
      </div>
      <KitBtn
        v-if="isAuthenticated && offline.sortedSavedTrips.length"
        variant="tonal"
        size="sm"
        icon="mdi:cloud-check-outline"
        aria-label="Путешествия на устройстве"
        @click="isOfflineManagerOpen = true"
      >
        <template v-if="mdAndUp">
          На устройстве · {{ offline.sortedSavedTrips.length }}
        </template>
      </KitBtn>
      <KitDropdown
        :items="createOptions"
        align="end"
        @update:model-value="onCreateOptionSelected"
      >
        <template #trigger>
          <KitBtn
            icon="mdi:plus"
            aria-label="Создать путешествие"
            size="sm"
          >
            <template v-if="mdAndUp">
              Создать
            </template>
          </KitBtn>
        </template>
      </KitDropdown>
    </div>

    <KitDialogMount :open="isOfflineManagerOpen">
      <OfflineManagerDialog v-model:visible="isOfflineManagerOpen" />
    </KitDialogMount>

    <KitBtn
      v-if="isAuthenticated && incomplete.length && !isImportOpen"
      variant="tonal"
      icon="mdi:folder-open-outline"
      @click="isImportOpen = true"
    >
      Незавершённый импорт путешествия · Продолжить или удалить
    </KitBtn>
    <Transition name="slide-fade">
      <TripCard
        v-if="tripsHub.currentActiveTrip.value && currentTab === 'my'"
        :="tripsHub.currentActiveTrip.value"
        is-highlight
      />
    </Transition>

    <div class="hub-controls-wrapper">
      <div class="hub-controls">
        <KitViewSwitcher
          v-model="currentTab"
          :items="tabItems"
        />
        <div class="spacer" />
        <TripsFilters
          v-model:filters="tripsHub.filters.value"
          v-model:is-open="tripsHub.isFiltersOpen.value"
        />
        <KitViewSwitcher
          v-if="mdAndUp"
          v-model="currentDisplayMode"
          :items="displayModeItems"
        />
      </div>

      <Transition name="slide-fade">
        <div v-if="tripsHub.isFiltersOpen.value">
          <KitDivider class="advanced-filters-divider">
            Фильтры
          </KitDivider>

          <div class="advanced-filters">
            <div class="filter-group">
              <label>Статус</label>
              <KitSelectWithSearch
                v-model="tripsHub.filters.value.status"
                :items="statusOptions"
                placeholder="Выберите статусы..."
                icon="mdi:list-status"
                multiple
              />
            </div>

            <div class="filter-group">
              <label>Город или место</label>
              <GeoPlacePicker
                :model-value="selectedCity"
                icon="mdi:city-variant-outline"
                placeholder="Город, посёлок или остров"
                @update:model-value="onCitySelected"
              />
            </div>

            <div class="filter-group">
              <label>Тег</label>
              <KitSelectWithSearch
                v-model="selectedTag"
                v-model:search-query="tripsHub.tagSearchQuery.value"
                :items="tripsHub.availableTags.value"
                placeholder="Начните вводить тег..."
                icon="mdi:tag-outline"
              />
            </div>
          </div>
        </div>
      </Transition>

      <div v-if="smAndDown && currentTab" class="mobile-tab-info">
        <KitDivider>
          <span class="mobile-tab-label">{{ tabLabel?.label }}</span>
        </KitDivider>
      </div>
    </div>

    <div class="hub-content" :class="`display-mode--${tripsHub.displayMode.value}`">
      <UnauthorizedPlaceholder v-if="currentTab === 'my' && !isAuthenticated" />
      <section
        v-else-if="isMobileApp && isAuthenticated && !tripsHub.hasLoadedOnce.value && offline.sortedSavedTrips.length"
        class="hub-controls-wrapper saved-shortcuts"
        aria-label="Сохранённые поездки"
      >
        <strong>На устройстве</strong>
        <KitBtn
          v-for="entry in offline.sortedSavedTrips"
          :key="entry.id"
          variant="tonal"
          icon="mdi:cloud-check-outline"
          @click="router.push(AppRoutePaths.Trip.Info(entry.id))"
        >
          {{ entry.title }}
        </KitBtn>
        <small>Обновляем список поездок…</small>
      </section>
      <TripList
        v-else
        :is-loading="tripsHub.isLoading.value"
        :error="tripsHub.fetchError.value"
        :trips="tripsHub.currentTrips.value"
        :has-loaded-once="tripsHub.hasLoadedOnce.value"
        @retry="tripsHub.fetchTrips"
      />
    </div>

    <CreateTripFlow />
    <KitDialogMount :open="isImportOpen">
      <ObsidianTripFlow
        v-model:visible="isImportOpen"
        @created="onAiTripCreated"
        @deleted="tripsHub.fetchTrips(true)"
      />
    </KitDialogMount>
    <CreateAiTripFlow
      v-model:visible="isAiModalOpen"
      @created="onAiTripCreated"
    />
  </div>
</template>

<style lang="scss" scoped>
@keyframes hub-enter {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .hub-header,
  .hub-controls-wrapper {
    animation: hub-enter 360ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  .hub-controls-wrapper {
    animation-delay: 50ms;
  }
}

.trips-hub-container {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  gap: 16px;

  &.has-error {
    justify-content: center;

    .hub-header,
    .hub-controls-wrapper {
      display: none;
    }
  }
}

.hub-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding: 0 8px;

  h1 {
    font-size: 2rem;
    font-weight: 700;
    margin: 0;
    color: var(--fg-primary-color);
  }

  @include media-down(sm) {
    h1 {
      font-size: 1.8rem;
    }
  }
}

.hub-controls-wrapper {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hub-controls {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 8px;
  padding: 0 8px;
}

.mobile-tab-info {
  text-align: center;
  animation: fade-in 0.3s ease;

  .mobile-tab-label {
    display: inline-block;
    padding: 4px 12px;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--fg-accent-color);
    border-radius: var(--r-full);
    text-transform: none;
    letter-spacing: 1px;
  }
}

.spacer {
  flex-grow: 1;
}

.advanced-filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 24px;
  padding: 16px;
  margin: 0 8px;
  background-color: var(--bg-tertiary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);

  @include media-down(sm) {
    padding: 8px;
    gap: 8px;
  }

  &-divider {
    margin-top: 8px;
    margin-bottom: 16px;
  }
}

.filter-group {
  display: flex;
  flex-direction: column;
  gap: 8px;

  @include media-down(sm) {
    gap: 4px;
  }

  label {
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--fg-secondary-color);
    padding-left: 4px;
  }
}

.checkbox-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 4px;
}

.slide-fade-enter-active {
  transition: all 0.3s ease-out;
}

.slide-fade-leave-active {
  transition: all 0.2s cubic-bezier(1, 0.5, 0.8, 1);
}

.slide-fade-enter-from,
.slide-fade-leave-to {
  transform: translateY(-10px);
  opacity: 0;
}

.hub-content {
  container-type: inline-size;

  &.display-mode--column :deep(.async-state-wrapper-content) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 410px), 1fr));

    > :not(.travel-card-wrapper) {
      grid-column: 1 / -1;
    }
    .travel-card-wrapper {
      min-width: 0;
    }
    .travel-card {
      height: 100%;
    }
  }

  &.display-mode--row :deep(.async-state-wrapper-content) {
    display: flex;
    flex-direction: column;
    gap: 0;

    @container (min-width: 680px) {
      .travel-card {
        flex-direction: row;
      }
      .card-image-container {
        width: 40%;
        min-height: 170px;
        border-radius: var(--r-l) 0 0 var(--r-l);
      }
    }
  }
}
</style>

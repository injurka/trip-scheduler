<script setup lang="ts">
import type { GalleryDayOption, MemoriesGridSize } from '../composables/use-memories-view'
import { Icon } from '@iconify/vue'
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from 'reka-ui'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'

interface Props {
  availableDays: GalleryDayOption[]
  sortOptions: { value: string, label: string, icon: string }[]
}

const props = defineProps<Props>()
const filterDay = defineModel<string>('filterDay', { required: true })
const filterRating = defineModel<number>('filterRating', { required: true })
const sortOrder = defineModel<string>('sortOrder', { required: true })
const isFullscreen = defineModel<boolean>('isFullscreen', { default: false })
const gridSize = defineModel<MemoriesGridSize>('gridSize', { default: 'md' })

const dayList = useTemplateRef('dayList')

const isRatingFilterOpen = ref(false)
const dayMenuOpen = ref(false)
const sortMenuOpen = ref(false)

defineExpose({ hasOpenMenu: computed(() => dayMenuOpen.value || sortMenuOpen.value), closeMenus })

const maxRating = 5

const selectedDay = computed(() => props.availableDays.find(day => day.value === filterDay.value))
const ratingLabel = computed(() => {
  if (filterRating.value === maxRating)
    return 'Только 5'

  return filterRating.value > 0 ? `От ${filterRating.value} из ${maxRating}` : 'Любой рейтинг'
})
const ratingToggleLabel = computed(() => `Фильтр по рейтингу: ${ratingLabel.value.toLowerCase()}`)
const ratingProgress = computed(() => `${filterRating.value / maxRating * 100}%`)

watch(dayList, (list, _, onCleanup) => {
  if (!list)
    return

  const frame = requestAnimationFrame(() => {
    const menu = list.closest<HTMLElement>('[role="menu"]')
    const selected = list.querySelector('[aria-checked="true"]')?.getBoundingClientRect()

    if (menu && selected) {
      const bounds = menu.getBoundingClientRect()

      if (selected.top < bounds.top || selected.bottom > bounds.bottom)
        menu.scrollTop += selected.top - bounds.top - (bounds.height - selected.height) / 2
    }
  })
  onCleanup(() => cancelAnimationFrame(frame))
}, { flush: 'post' })

function closeMenus() {
  dayMenuOpen.value = false
  sortMenuOpen.value = false
}
</script>

<template>
  <div class="filters-header" :class="{ 'rating-filter-open': isRatingFilterOpen }">
    <!-- Левая часть: Фильтр по дате -->
    <div class="left-controls">
      <div class="filter-group day-group">
        <span class="filter-label">День:</span>
        <KitDropdown v-model:open="dayMenuOpen" content-class="gallery-day-menu" restore-focus>
          <template #trigger>
            <button type="button" class="filter-trigger">
              <Icon icon="mdi:calendar-filter-outline" class="trigger-icon" />
              <span v-if="selectedDay?.dateLabel" class="trigger-date">{{ selectedDay.dateLabel }}</span>
              <span v-if="selectedDay?.label || !selectedDay" class="trigger-text">{{ selectedDay?.label || 'Все дни' }}</span>
              <Icon icon="mdi:chevron-down" class="chevron" />
            </button>
          </template>
          <DropdownMenuRadioGroup v-model="filterDay" as-child aria-label="День поездки">
            <div ref="dayList">
              <DropdownMenuRadioItem
                v-for="day in availableDays"
                :key="day.value"
                :value="day.value"
                :text-value="day.label || day.dateLabel"
                class="kit-dropdown-item day-option"
              >
                <time v-if="day.dateLabel" :datetime="day.value" class="option-date">
                  <span class="option-weekday">{{ day.weekday }}</span>
                  {{ day.dateLabel }}
                </time>
                <span v-if="day.label" class="option-title">
                  <Icon v-if="day.value === 'all'" icon="mdi:calendar-month-outline" />
                  {{ day.label }}
                </span>
                <span class="option-count">{{ day.countLabel }}</span>
                <Icon v-if="filterDay === day.value" class="option-check" icon="mdi:check" />
              </DropdownMenuRadioItem>
            </div>
          </DropdownMenuRadioGroup>
        </KitDropdown>
      </div>

      <!-- Разделитель -->
      <div class="divider" />

      <div id="memories-rating-filter" class="filter-group rating-group">
        <span class="filter-label">Рейтинг:</span>
        <div class="rating-slider-container">
          <input
            v-model.number="filterRating"
            class="rating-range"
            type="range"
            min="0"
            :max="maxRating"
            step="1"
            aria-label="Рейтинг"
            :aria-valuetext="ratingLabel"
          >
          <span class="rating-value">{{ filterRating > 0 ? ratingLabel : 'Любой' }}</span>
        </div>
      </div>
    </div>

    <!-- Правая часть: Действия и сортировка -->
    <div class="right-controls">
      <slot name="layout" />
      <!-- Переключатель масштаба сетки: S / M / L -->
      <div class="filter-group grid-size-group">
        <div class="grid-size-toggle" role="group" aria-label="Масштаб сетки">
          <KitTooltip text="Мелкая сетка (S)">
            <button
              type="button"
              class="size-toggle-btn"
              :class="{ 'is-active': gridSize === 'sm' }"
              aria-label="Мелкая сетка"
              @click="gridSize = 'sm'"
            >
              <Icon icon="mdi:grid" />
            </button>
          </KitTooltip>
          <KitTooltip text="Обычная сетка (M)">
            <button
              type="button"
              class="size-toggle-btn"
              :class="{ 'is-active': gridSize === 'md' }"
              aria-label="Обычная сетка"
              @click="gridSize = 'md'"
            >
              <Icon icon="mdi:view-grid-outline" />
            </button>
          </KitTooltip>
          <KitTooltip text="Крупная сетка (L)">
            <button
              type="button"
              class="size-toggle-btn"
              :class="{ 'is-active': gridSize === 'lg' }"
              aria-label="Крупная сетка"
              @click="gridSize = 'lg'"
            >
              <Icon icon="mdi:square-outline" />
            </button>
          </KitTooltip>
        </div>
      </div>

      <div class="filter-group rating-toggle-group">
        <KitTooltip :text="ratingToggleLabel">
          <button
            type="button"
            class="icon-trigger"
            :class="{ 'is-active': isRatingFilterOpen || filterRating > 0 }"
            :aria-label="ratingToggleLabel"
            aria-controls="memories-rating-filter"
            :aria-expanded="isRatingFilterOpen"
            @click="isRatingFilterOpen = !isRatingFilterOpen"
          >
            <Icon icon="mdi:star" aria-hidden="true" />
            <span v-if="filterRating > 0" class="rating-toggle-value" aria-hidden="true">{{ filterRating }}{{ filterRating < maxRating ? '+' : '' }}</span>
          </button>
        </KitTooltip>
      </div>

      <div class="filter-group sort-group">
        <KitDropdown
          v-model="sortOrder"
          v-model:open="sortMenuOpen"
          :items="sortOptions"
          align="end"
          restore-focus
        >
          <template #trigger>
            <KitTooltip text="Сортировка">
              <button class="icon-trigger" aria-label="Сортировка">
                <Icon icon="mdi:sort" />
              </button>
            </KitTooltip>
          </template>
        </KitDropdown>
      </div>

      <div class="filter-group fullscreen-group">
        <KitTooltip :text="isFullscreen ? 'Свернуть' : 'На весь экран'">
          <button
            class="icon-trigger"
            :aria-label="isFullscreen ? 'Свернуть' : 'На весь экран'"
            @click="isFullscreen = !isFullscreen"
          >
            <Icon :icon="isFullscreen ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'" />
          </button>
        </KitTooltip>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
:global(.kit-dropdown-content.gallery-day-menu) {
  width: min(46rem, 100vw - 24px);
  max-height: min(72dvh, var(--reka-dropdown-menu-content-available-height));
  overscroll-behavior: contain;
}

.filters-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-m);
  border: 1px solid var(--border-secondary-color);
  flex-wrap: wrap;
  gap: 12px;
}

.left-controls {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
}

.right-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.divider {
  width: 1px;
  height: 24px;
  background-color: var(--border-secondary-color);
  display: block;
}

.filter-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filter-label {
  font-size: 0.85rem;
  color: var(--fg-secondary-color);
  font-weight: 500;
  white-space: nowrap;
}

.day-group {
  min-width: 0;
  max-width: 100%;
}

.filter-trigger {
  display: flex;
  min-width: 0;
  max-width: 29rem;
  white-space: nowrap;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: var(--r-s);
  border: 1px solid var(--border-secondary-color);
  background-color: var(--bg-primary-color);
  color: var(--fg-primary-color);
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s;

  &:focus-visible {
    outline: 2px solid var(--border-focus-color);
    outline-offset: 2px;
  }

  .trigger-date {
    font-weight: 600;
  }

  .trigger-text {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .trigger-date + .trigger-text {
    padding-left: 8px;
    border-left: 1px solid var(--border-primary-color);
  }

  &:hover {
    border-color: var(--border-primary-color);
    background-color: var(--bg-hover-color);
  }

  .chevron {
    opacity: 0.5;
    font-size: 1rem;
    flex-shrink: 0;
  }

  .trigger-icon {
    flex-shrink: 0;
  }
}

.day-option {
  display: grid;
  grid-template-columns: 8.5rem minmax(0, 1fr) auto 1rem;
  gap: 0 12px;
  padding: 10px 12px;
  font-size: 0.9rem;
  line-height: 1.4;

  &[data-state='checked'] {
    background: var(--bg-accent-color);
    font-weight: 600;
  }

  &:focus-visible {
    outline: 2px solid var(--border-focus-color);
    outline-offset: -2px;
  }

  &:first-child {
    margin-bottom: 6px;
    font-weight: 600;
  }
}

.option-date {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-weight: 600;
  white-space: nowrap;
  font-size: 0.85rem;
}

.option-weekday {
  width: 1.4rem;
  font-size: 0.75rem;
  text-transform: uppercase;
  color: var(--fg-secondary-color);
}

.option-title {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-wrap: anywhere;

  &:first-child {
    grid-column: 1 / 3;
  }

  svg {
    color: var(--fg-accent-color);
    font-size: 1.15rem;
  }
}

.option-count {
  grid-column: 3;
  color: var(--fg-secondary-color);
  font-size: 0.8rem;
  white-space: nowrap;
}

.option-check {
  color: var(--fg-accent-color);
  font-size: 1.1rem;
}

.rating-group {
  flex-shrink: 0;
}

.rating-slider-container {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  background-color: var(--bg-primary-color);
  padding: 4px 10px;
  border-radius: var(--r-s);
  border: 1px solid var(--border-secondary-color);
}

.rating-range {
  --rating-thumb-size: 16px;
  --rating-track: linear-gradient(var(--fg-accent-color), var(--fg-accent-color)) left center / v-bind(ratingProgress)
    100% no-repeat var(--bg-tertiary-color);

  appearance: none;
  width: 5rem;
  height: 24px;
  margin: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;

  &:focus-visible {
    border-radius: var(--r-s);
    outline: 2px solid var(--fg-accent-color);
    outline-offset: 2px;
  }

  &::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: var(--r-full);
    background: var(--rating-track);
  }

  &::-moz-range-track {
    height: 4px;
    border-radius: var(--r-full);
    background: var(--rating-track);
  }

  &::-webkit-slider-thumb {
    appearance: none;
    box-sizing: border-box;
    width: var(--rating-thumb-size);
    height: var(--rating-thumb-size);
    margin-top: -6px;
    border: 2px solid var(--fg-accent-color);
    border-radius: 50%;
    background-color: var(--bg-primary-color);
  }

  &::-moz-range-thumb {
    box-sizing: border-box;
    width: var(--rating-thumb-size);
    height: var(--rating-thumb-size);
    border: 2px solid var(--fg-accent-color);
    border-radius: 50%;
    background-color: var(--bg-primary-color);
  }
}

.rating-value {
  min-width: 5rem;
  color: var(--fg-primary-color);
  font-size: 0.85rem;
  font-weight: 600;
  text-align: right;
  white-space: nowrap;
}

.icon-trigger {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-s);
  border: 1px solid var(--border-secondary-color);
  background-color: var(--bg-primary-color);
  color: var(--fg-secondary-color);
  cursor: pointer;
  font-size: 1.2rem;
  transition: all 0.2s;

  &:hover {
    color: var(--fg-primary-color);
    background-color: var(--bg-hover-color);
  }

  &.is-active {
    color: var(--fg-accent-color);
  }
}

.grid-size-toggle {
  display: inline-flex;
  align-items: center;
  background-color: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
  padding: 3px;
  gap: 2px;

  :deep(.kit-tooltip-wrapper) {
    flex: none;
  }

  .size-toggle-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border-radius: calc(var(--r-s) - 4px);
    border: none;
    background: transparent;
    color: var(--fg-tertiary-color);
    cursor: pointer;
    padding: 0;
    font-size: 1.15rem;
    transition: all 0.2s;

    &:hover {
      color: var(--fg-primary-color);
      background-color: var(--bg-hover-color);
    }

    &.is-active {
      background-color: var(--bg-secondary-color);
      color: var(--fg-accent-color);
    }
  }
}

.rating-toggle-group {
  display: none;
}

@media (min-width: 761px) {
  .filters-header {
    container: gallery-filters / inline-size;
  }

  @container gallery-filters (max-width: 780px) {
    .filter-trigger .trigger-date + .trigger-text {
      display: none;
    }
  }
}

@media (max-width: 760px) {
  .day-option {
    grid-template-columns: minmax(0, 1fr) auto 1rem;
    gap: 2px 8px;
    padding: 9px 10px;

    .option-title {
      grid-column: 1;
    }

    .option-count {
      grid-column: 2;
      grid-row: 1;
    }

    .option-check {
      grid-column: 3;
      grid-row: 1;
    }

    .option-date + .option-title {
      grid-column: 1 / -1;
      font-size: 0.85rem;
    }
  }

  .divider {
    display: none;
  }

  .filters-header {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px;
    padding: 8px 10px;
  }

  .left-controls {
    display: contents;
  }

  .day-group {
    grid-column: 1;
    grid-row: 1;
    min-width: 0;

    .filter-label {
      display: none;
    }

    .filter-trigger {
      width: 100%;
      max-width: none;
      height: 36px;
      padding: 6px 10px;
      justify-content: space-between;

      .trigger-text {
        flex: 1;
        text-align: left;
      }
    }
  }

  .right-controls {
    grid-column: 2;
    grid-row: 1;
    display: flex;
    align-items: center;
    gap: 6px;
    justify-content: flex-end;

    .icon-trigger {
      width: 36px;
      height: 36px;
    }
  }

  .grid-size-toggle {
    padding: 4px;

    .size-toggle-btn {
      border-radius: calc(var(--r-s) - 5px);
      font-size: 1.05rem;
    }
  }

  .rating-toggle-group {
    display: flex;

    .icon-trigger {
      gap: 2px;
      padding: 0 2px;
      font-size: 1rem;
    }
  }

  .rating-toggle-value {
    font-size: 0.75rem;
    font-weight: 600;
  }

  .rating-group {
    display: none;
    grid-column: 1 / -1;
    grid-row: 2;
  }

  .rating-slider-container {
    flex: 1;
    min-width: 0;
    min-height: 36px;
  }

  .rating-range {
    flex: 1;
    min-width: 0;
  }

  .filters-header.rating-filter-open .rating-group {
    display: flex;
  }
}

@media (min-width: 448px) and (max-width: 610px) {
  .filter-trigger .trigger-date + .trigger-text {
    display: none;
  }
}

@media (min-width: 448px) and (max-width: 504px) {
  .day-group .filter-trigger {
    padding: 6px;
    font-size: 0.8rem;
    gap: 2px;

    .trigger-icon {
      display: none;
    }
  }
}

@media (max-width: 447px) {
  .filters-header {
    grid-template-columns: minmax(0, 1fr);

    .right-controls {
      grid-column: 1;
      grid-row: 2;
      justify-content: space-between;
    }

    .rating-group {
      grid-row: 3;
    }
  }
}
</style>

<script setup lang="ts">
import type { FinancesSectionContent } from '../models/types'
import { Icon } from '@iconify/vue'
import { parseDate } from '@internationalized/date'
import { useResizeObserver, useScroll } from '@vueuse/core'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { vRipple } from '~/shared/directives/ripple'
import { useFinancesSection } from '../composables'
import AiFinancesCreator from './components/ai-finances-creator.vue'
import BudgetSettingsDialog from './components/budget-settings-dialog.vue'
import CategoryManagerDialog from './components/category-manager-dialog.vue'
import FinancesDashboard from './components/finances-dashboard.vue'
import FinancesDateFilter from './components/finances-date-filter.vue'
import TransactionFormDialog from './components/transaction-form-dialog.vue'
import TransactionsList from './components/transactions-list.vue'

interface Props {
  section: {
    id: string
    tripId?: string
    type: 'finances'
    content: FinancesSectionContent
  }
  readonly: boolean
  quickExpense?: { title: string, date?: string, sourceActivityId?: string } | null
}

const props = defineProps<Props>()
const emit = defineEmits(['updateSection', 'expenseOpened'])

const {
  categories,
  settings,
  isTransactionFormOpen,
  isCategoryManagerOpen,
  isSettingsOpen,
  isAiCreatorOpen,
  transactionToEdit,
  spendingByCategory,
  spendingByDay,
  filteredTransactions,
  filteredTotal,
  missingCurrencyCodes,
  overallBudget,
  paidTotal,
  plannedTotal,
  foodPlan,
  visibleFoodPlan,
  spontaneousTotal,
  selectedCategoryFilters,
  excludedCategoryFilters,
  dateFilter,
  typeFilter,
  statusFilter,
  toggleCategoryFilter,
  openTransactionForm,
  saveTransaction,
  toggleTransactionStatus,
  addMultipleTransactions,
  deleteTransaction,
  saveCategory,
  deleteCategory,
  saveSettings,
} = useFinancesSection(props, emit)

const initialExpense = ref<NonNullable<Props['quickExpense']>>()
const selectedDashboardCategory = ref<string | null>(null)
const transactionFormVisibleBeforeCategoryManager = ref(false)
const categoryPills = ref<HTMLElement | null>(null)

const { arrivedState: categoryEdges, measure: measureCategories } = useScroll(categoryPills, {
  observe: { mutation: true },
})

const dashboardCategory = computed(() => spendingByCategory.value.find(category => category.id === selectedDashboardCategory.value))
const dashboardCategoryTransactions = computed(() => filteredTransactions.value.filter(tx => (tx.categoryId || 'cat-other') === dashboardCategory.value?.id))
const hasActiveFilters = computed(() => {
  return statusFilter.value !== 'all'
    || typeFilter.value !== 'all'
    || selectedCategoryFilters.value.length > 0
    || excludedCategoryFilters.value.length > 0
    || !!dateFilter.value.start
    || !!dateFilter.value.end
})
const activeFiltersCount = computed(() => {
  let count = 0

  if (statusFilter.value !== 'all')
    count++

  if (typeFilter.value !== 'all')
    count++

  count += selectedCategoryFilters.value.length + excludedCategoryFilters.value.length

  if (dateFilter.value.start || dateFilter.value.end)
    count++

  return count
})
const categoryFilterList = computed(() => {
  const items = categories.value.map((c) => {
    return { value: c.id, label: c.name || (c.id === 'cat-other' ? 'Прочее' : 'Без названия'), icon: c.icon }
  })

  if (!items.some(i => i.value === 'cat-other')) {
    items.push({ value: 'cat-other', label: 'Прочее', icon: 'mdi:dots-horizontal-circle-outline' })
  }

  return items
})
const availableDateRange = computed(() => {
  const transactions = props.section.content.transactions

  if (!transactions || transactions.length === 0) {
    return { minValue: undefined, maxValue: undefined }
  }

  const timestamps = transactions
    .filter(t => !!t.date)
    .map(t => new Date(t.date!).getTime())

  if (timestamps.length === 0) {
    return { minValue: undefined, maxValue: undefined }
  }

  const minTimestamp = Math.min(...timestamps)
  const maxTimestamp = Math.max(...timestamps)

  const minDateStr = new Date(minTimestamp).toISOString().split('T')[0]
  const maxDateStr = new Date(maxTimestamp).toISOString().split('T')[0]

  return {
    minValue: parseDate(minDateStr),
    maxValue: parseDate(maxDateStr),
  }
})

watch(() => props.quickExpense, async (expense) => {
  if (!expense || props.readonly)
    return

  await nextTick()
  initialExpense.value = expense
  openTransactionForm()
  emit('expenseOpened')
}, { immediate: true })
watch(isTransactionFormOpen, (open) => {
  if (!open)
    initialExpense.value = undefined
})
watch(isCategoryManagerOpen, (isOpen) => {
  if (!isOpen && transactionFormVisibleBeforeCategoryManager.value) {
    isTransactionFormOpen.value = true
    transactionFormVisibleBeforeCategoryManager.value = false
  }
})

function handleOpenCategoryManager() {
  if (isTransactionFormOpen.value) {
    isTransactionFormOpen.value = false
    transactionFormVisibleBeforeCategoryManager.value = true
  }

  isCategoryManagerOpen.value = true
}
function resetAllFilters() {
  statusFilter.value = 'all'
  typeFilter.value = 'all'
  toggleCategoryFilter(null)
  dateFilter.value = { start: null, end: null }
}

useResizeObserver(categoryPills, measureCategories)
</script>

<template>
  <div class="finances-section async-content-reveal">
    <div v-if="!readonly" class="finance-actions">
      <KitBtn
        icon="mdi:plus"
        variant="solid"
        size="md"
        class="action-primary"
        aria-label="Добавить трату вручную"
        data-kit-tooltip
        @click="openTransactionForm()"
      >
        <span>Добавить трату</span>
      </KitBtn>

      <KitBtn
        icon="mdi:line-scan"
        variant="tonal"
        size="md"
        class="action-secondary"
        :class="{ 'is-active': isAiCreatorOpen }"
        aria-label="Быстрый ввод списка трат через AI или распознавание чека"
        data-kit-tooltip
        @click="isAiCreatorOpen = !isAiCreatorOpen"
      >
        <span>По чеку</span>
      </KitBtn>
      <KitBtn
        v-if="!readonly"
        icon="mdi:tune-variant"
        variant="text"
        size="md"
        class="settings-btn"
        data-kit-tooltip="Настройки бюджета и валют"
        aria-label="Настройки бюджета и валют"
        @click="isSettingsOpen = true"
      >
        <span class="settings-label">Настройки</span>
      </KitBtn>
    </div>

    <!-- Быстрый AI-ввод по чеку -->
    <div v-if="!readonly" v-show="isAiCreatorOpen" class="ai-creator-wrapper">
      <AiFinancesCreator
        :categories="categories"
        :settings="settings"
        :trip-id="section.tripId"
        @close="isAiCreatorOpen = false"
        @save="addMultipleTransactions"
      />
    </div>

    <div v-if="missingCurrencyCodes.length" class="currency-warning">
      <Icon icon="mdi:currency-usd-off" />
      Курс для {{ missingCurrencyCodes.join(', ') }} не задан: такие траты исключены из итогов и диаграмм.
    </div>

    <div class="finances-filters-bar">
      <!-- Строка 1: Статус + Период + Быстрый сброс -->
      <div class="filters-meta-row">
        <!-- Статусный сегментированный переключатель: Все / Оплачено / В планах -->
        <div class="status-segmented-control">
          <button
            v-ripple
            type="button"
            class="status-segment-btn"
            :class="{ 'is-active': statusFilter === 'all' }"
            @click="statusFilter = 'all'"
          >
            <Icon icon="mdi:format-list-bulleted" class="segment-icon" />
            <span>Все</span>
          </button>
          <button
            v-ripple
            type="button"
            class="status-segment-btn is-paid"
            :class="{ 'is-active': statusFilter === 'paid' }"
            @click="statusFilter = statusFilter === 'paid' ? 'all' : 'paid'"
          >
            <Icon icon="mdi:check-circle-outline" class="segment-icon" />
            <span>Оплачено</span>
          </button>
          <button
            v-ripple
            type="button"
            class="status-segment-btn is-planned"
            :class="{ 'is-active': statusFilter === 'planned' }"
            @click="statusFilter = statusFilter === 'planned' ? 'all' : 'planned'"
          >
            <Icon icon="mdi:clock-outline" class="segment-icon" />
            <span>В планах</span>
          </button>
        </div>

        <div class="meta-controls-group">
          <!-- Кнопка сброса всех фильтров при активной фильтрации -->
          <button
            v-if="hasActiveFilters"
            v-ripple
            type="button"
            class="reset-filters-btn"
            aria-label="Сбросить все активные фильтры"
            data-kit-tooltip
            @click="resetAllFilters"
          >
            <Icon icon="mdi:filter-off-outline" class="reset-icon" />
            <span>Сбросить</span>
            <span v-if="activeFiltersCount > 0" class="reset-badge">{{ activeFiltersCount }}</span>
          </button>

          <!-- Выбор периода по дате -->
          <FinancesDateFilter
            v-model="dateFilter"
            :min-value="availableDateRange.minValue"
            :max-value="availableDateRange.maxValue"
          />
        </div>
      </div>

      <!-- Строка 2: Категории расходов и быстрые фильтры -->
      <div class="category-filters-row">
        <div
          ref="categoryPills"
          class="category-filter-pills"
          :class="{ 'fade-left': !categoryEdges.left, 'fade-right': !categoryEdges.right }"
        >
          <!-- Все категории -->
          <button
            v-ripple
            type="button"
            class="filter-pill category-pill is-all"
            :class="{ active: selectedCategoryFilters.length === 0 && excludedCategoryFilters.length === 0 }"
            @click="toggleCategoryFilter(null)"
          >
            <Icon icon="mdi:format-list-bulleted" class="pill-icon" />
            <span>Все категории</span>
          </button>

          <!-- Управление категориями рядом с фильтрами -->
          <button
            v-if="!readonly"
            v-ripple
            type="button"
            class="filter-pill manage-categories-filter-pill"
            aria-label="Управление категориями"
            data-kit-tooltip
            @click="handleOpenCategoryManager"
          >
            <Icon icon="mdi:tag-outline" class="pill-icon" />
            <span>Категории</span>
            <Icon icon="mdi:chevron-right" class="pill-chevron" />
          </button>

          <!-- Спонтанные расходы -->
          <button
            v-ripple
            type="button"
            class="filter-pill category-pill is-spontaneous"
            :class="{ active: typeFilter === 'spontaneous' }"
            @click="typeFilter = typeFilter === 'spontaneous' ? 'all' : 'spontaneous'"
          >
            <Icon icon="mdi:sparkles" class="pill-icon" />
            <span>Спонтанно</span>
          </button>

          <!-- Категории трат -->
          <button
            v-for="item in categoryFilterList"
            :key="String(item.value)"
            v-ripple
            type="button"
            class="filter-pill category-pill"
            :class="{
              active: selectedCategoryFilters.includes(item.value),
              excluded: excludedCategoryFilters.includes(item.value),
            }"
            :aria-label="`${item.label}: ${selectedCategoryFilters.includes(item.value) ? 'только эта категория; нажмите, чтобы исключить' : excludedCategoryFilters.includes(item.value) ? 'исключена; нажмите, чтобы сбросить' : 'без фильтра; нажмите, чтобы выбрать только эту категорию'}`"
            :aria-pressed="selectedCategoryFilters.includes(item.value) || excludedCategoryFilters.includes(item.value)"
            @click="toggleCategoryFilter(item.value)"
          >
            <Icon :icon="item.icon" class="pill-icon" />
            <span class="pill-text">
              <span class="pill-label">{{ item.label }}</span>
              <span v-if="selectedCategoryFilters.includes(item.value)" class="pill-state">Только</span>
              <span v-else-if="excludedCategoryFilters.includes(item.value)" class="pill-state">Исключено</span>
            </span>
          </button>
        </div>
      </div>
    </div>

    <FinancesDashboard
      v-model:selected-category="selectedDashboardCategory"
      :main-currency="settings.mainCurrency"
      :spending-by-category="spendingByCategory"
      :spending-by-day="spendingByDay"
      :overall-budget="overallBudget"
      :paid-total="paidTotal"
      :planned-total="plannedTotal"
      :planned-food-total="foodPlan?.total"
      :spontaneous-total="spontaneousTotal"
      :filtered-total="filteredTotal"
      :status-filter="statusFilter"
    />

    <TransactionsList
      v-if="dashboardCategory"
      :key="dashboardCategory.id"
      :title="dashboardCategory.name"
      :transactions="dashboardCategoryTransactions"
      :categories="categories"
      :settings="settings"
      :readonly="readonly"
      :filtered-total="dashboardCategory.amount"
      :food-plan="dashboardCategory.id === visibleFoodPlan?.id ? visibleFoodPlan : undefined"
      :status-filter="statusFilter"
      @edit-transaction="openTransactionForm"
      @delete-transaction="deleteTransaction"
      @toggle-status="toggleTransactionStatus"
    />

    <TransactionsList
      :transactions="filteredTransactions"
      :food-plan="visibleFoodPlan"
      :categories="categories"
      :settings="settings"
      :readonly="readonly"
      :filtered-total="filteredTotal"
      :status-filter="statusFilter"
      @edit-transaction="openTransactionForm"
      @delete-transaction="deleteTransaction"
      @toggle-status="toggleTransactionStatus"
    />

    <TransactionFormDialog
      v-model:visible="isTransactionFormOpen"
      :transaction="transactionToEdit"
      :initial-expense="initialExpense"
      :categories="categories"
      :main-currency="settings.mainCurrency"
      :exchange-rates="settings.exchangeRates"
      :trip-id="section.tripId"
      @save="saveTransaction"
      @open-category-manager="handleOpenCategoryManager"
    />

    <CategoryManagerDialog
      v-model:visible="isCategoryManagerOpen"
      :categories="categories"
      :main-currency="settings.mainCurrency"
      :total-budget="settings.totalBudget"
      @save="saveCategory"
      @delete="deleteCategory"
    />

    <BudgetSettingsDialog
      v-model:visible="isSettingsOpen"
      :settings="settings"
      @save="saveSettings"
    />
  </div>
</template>

<style scoped lang="scss">
.finances-section {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  z-index: 6;
}

.currency-warning {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid color-mix(in srgb, #f59e0b 45%, var(--border-secondary-color));
  border-radius: var(--r-s);
  color: #b45309;
  background: color-mix(in srgb, #f59e0b 10%, transparent);
  font-size: 0.82rem;
}

.finances-filters-bar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
}

.filters-meta-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.status-segmented-control {
  display: inline-flex;
  align-items: center;
  background-color: var(--bg-tertiary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-full);
  padding: 3px;
  gap: 2px;
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.08);
}

.status-segment-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 14px;
  border-radius: var(--r-full);
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--fg-secondary-color);
  background: transparent;
  border: none;
  cursor: pointer;
  transition: all 0.18s ease;
  user-select: none;
  white-space: nowrap;
  height: 30px;

  .segment-icon {
    font-size: 0.95rem;
    flex-shrink: 0;
  }

  &:hover:not(.is-active) {
    color: var(--fg-primary-color);
  }

  &.is-active {
    background-color: var(--bg-primary-color);
    color: var(--fg-primary-color);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.16);

    &.is-paid {
      background-color: rgba(16, 185, 129, 0.16);
      color: #10b981;
      .segment-icon {
        color: #10b981;
      }
    }

    &.is-planned {
      background-color: rgba(59, 130, 246, 0.16);
      color: #3b82f6;
      .segment-icon {
        color: #3b82f6;
      }
    }
  }
}

.meta-controls-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.reset-filters-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  height: 32px;
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--fg-muted-color);
  background: var(--bg-tertiary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-full);
  cursor: pointer;
  transition: all 0.18s ease;
  white-space: nowrap;
  user-select: none;

  .reset-icon {
    font-size: 0.95rem;
  }

  .reset-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    border-radius: var(--r-full);
    font-size: 0.7rem;
    font-weight: 700;
    line-height: 1;
    background-color: var(--fg-accent-color);
    color: var(--fg-inverted-color);
  }

  &:hover {
    color: var(--fg-accent-color);
    border-color: color-mix(in srgb, var(--fg-accent-color) 40%, transparent);
    background-color: color-mix(in srgb, var(--fg-accent-color) 10%, var(--bg-secondary-color));
  }
}

.date-filter-wrapper {
  position: relative;
}

.date-filter-btn {
  height: 32px;
  border-radius: var(--r-full);
  transition: all 0.18s ease;

  &.has-active-filter {
    background-color: color-mix(in srgb, var(--fg-accent-color) 12%, var(--bg-secondary-color));
    border-color: color-mix(in srgb, var(--fg-accent-color) 40%, transparent);
    color: var(--fg-accent-color);
    font-weight: 600;
  }
}

.category-filters-row {
  width: 100%;
}

.category-filter-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
}

.filter-pill,
.category-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  height: 32px;
  border-radius: var(--r-full);
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;
  font-weight: 500;
  transition: all 0.18s ease;
  cursor: pointer;
  user-select: none;
  white-space: nowrap;

  .pill-icon,
  svg {
    font-size: 0.95rem;
    flex-shrink: 0;
    opacity: 0.8;
    transition: opacity 0.18s ease;
  }

  &:hover {
    border-color: var(--border-primary-color);
    color: var(--fg-primary-color);
    background-color: var(--bg-tertiary-color);

    .pill-icon,
    svg {
      opacity: 1;
    }
  }

  &.active {
    background-color: color-mix(in srgb, var(--fg-accent-color) 14%, var(--bg-secondary-color));
    border-color: color-mix(in srgb, var(--fg-accent-color) 60%, transparent);
    color: var(--fg-accent-color);

    .pill-icon,
    svg {
      opacity: 1;
      color: var(--fg-accent-color);
    }

    &.is-all {
      background-color: var(--bg-primary-color);
      border-color: var(--border-primary-color);
      color: var(--fg-primary-color);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);

      .pill-icon,
      svg {
        color: var(--fg-primary-color);
      }
    }

    &.is-spontaneous {
      background-color: rgba(189, 16, 224, 0.14);
      border-color: #bd10e0;
      color: #bd10e0;

      .pill-icon,
      svg {
        color: #bd10e0;
      }
    }
  }

  &.excluded {
    border-style: dashed;
    border-color: var(--fg-secondary-color);
    background-color: var(--bg-tertiary-color);

    .pill-label {
      text-decoration: line-through;
    }
  }

  .pill-text {
    display: inline-flex;
    align-items: baseline;
    gap: inherit;
  }

  .pill-state {
    font-size: 0.7rem;
    font-weight: 700;
  }

  &.is-spontaneous:not(.active) {
    border-style: dashed;
    border-color: color-mix(in srgb, #bd10e0 40%, var(--border-secondary-color));

    .pill-icon,
    svg {
      color: #bd10e0;
      opacity: 0.7;
    }
  }

  &.manage-categories-filter-pill {
    border-style: dashed;
    color: var(--fg-muted-color);
    padding: 4px 10px;

    .pill-chevron {
      font-size: 0.95rem;
      flex-shrink: 0;
      opacity: 0.7;
      margin-left: -2px;
    }

    &:hover {
      color: var(--fg-accent-color);
      border-color: var(--fg-accent-color);
      background-color: color-mix(in srgb, var(--fg-accent-color) 8%, var(--bg-secondary-color));

      .pill-icon,
      .pill-chevron {
        color: var(--fg-accent-color);
        opacity: 1;
      }
    }
  }
}

.finance-actions {
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;

  :deep(.kit-btn) {
    min-height: 44px;
    flex: 0 0 auto;
    white-space: nowrap;
  }

  .settings-btn {
    margin-left: auto;
  }
}

.ai-creator-wrapper {
  padding: 1rem;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  background-color: var(--bg-secondary-color);
}

@include media-down(sm) {
  .finance-actions {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) 44px;
    gap: 6px;

    :deep(.kit-btn) {
      min-width: 0;
      width: 100%;
      height: auto;
      padding: 8px 6px;
      font-size: 0.8125rem;
      white-space: normal;
    }

    :deep(.kit-btn-content) {
      min-width: 0;
      gap: 4px;
    }

    :deep(.kit-btn-icon) {
      flex-shrink: 0;
    }

    .settings-btn {
      width: 44px;
      height: 44px;
      padding: 0;
      margin-left: 0;
    }

    .settings-label {
      display: none;
    }
  }

  .finances-filters-bar {
    gap: 0.65rem;

    .filters-meta-row {
      flex-direction: column;
      align-items: stretch;
      gap: 0.65rem;
    }

    .status-segmented-control {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      padding: 3px;
      gap: 3px;

      .status-segment-btn {
        width: 100%;
        height: 36px;
        padding: 0 4px;
        font-size: 0.8125rem;
        justify-content: center;
      }
    }

    .meta-controls-group {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      justify-content: space-between;

      .date-filter-wrapper,
      :deep(.finances-date-filter) {
        flex: 1;
        min-width: 0;

        .date-filter-btn {
          width: 100%;
          height: 36px;
          justify-content: center;

          .date-filter-label {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
        }
      }

      .reset-filters-btn {
        height: 36px;
        padding: 0 12px;
        flex-shrink: 0;
      }
    }

    .category-filters-row {
      width: 100%;
      overflow: hidden;

      .category-filter-pills {
        display: flex;
        flex-wrap: nowrap;
        overflow-x: auto;
        gap: 6px;
        padding: 2px 4px 6px 4px;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        scroll-behavior: smooth;
        overscroll-behavior-x: contain;
        mask-image: linear-gradient(
          to right,
          transparent,
          black var(--fade-left, 0px),
          black calc(100% - var(--fade-right, 0px)),
          transparent
        );

        &.fade-left {
          --fade-left: 24px;
        }

        &.fade-right {
          --fade-right: 24px;
        }

        &::-webkit-scrollbar {
          display: none;
        }

        .filter-pill {
          flex-shrink: 0;
          height: 32px;
          padding: 0 12px;
          white-space: nowrap;
        }
      }
    }
  }
}
</style>

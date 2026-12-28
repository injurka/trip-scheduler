<script setup lang="ts">
import type { Category, FinancesSettings, Transaction } from '../../models/types'
import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import type { ImageViewerImage } from '~/components/01.kit/kit-image-viewer'
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitImageViewer, useImageViewer } from '~/components/01.kit/kit-image-viewer'
import { KitInput } from '~/components/01.kit/kit-input'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { deriveImageVariants } from '~/shared/lib/url'
import { useCurrencyFormatter } from '../../composables/use-currency-formatter'

interface Props {
  title?: string
  transactions: Transaction[]
  categories: Category[]
  settings: FinancesSettings
  readonly: boolean
  filteredTotal: number
  foodPlan?: { name: string, unassigned: number }
  statusFilter: 'all' | 'paid' | 'planned'
}
interface DayGroup {
  dateKey: string
  dateFormatted: string
  dayOfWeek: string
  totalInMainCurrency: number
  transactions: Transaction[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'editTransaction', transaction: Transaction): void
  (e: 'deleteTransaction', id: string): void
  (e: 'toggleStatus', id: string): void
}>()

const { format: formatCurrency } = useCurrencyFormatter()
const imageViewer = useImageViewer({ enableKeyboard: true })

const MAX_INLINE_PHOTOS = 2
const searchQuery = ref('')
const viewerImages = ref<ImageViewerImage[]>([])

const searchedTransactions = computed(() => {
  if (!searchQuery.value.trim())
    return props.transactions

  const query = searchQuery.value.trim().toLowerCase()

  return props.transactions.filter((tx) => {
    const titleMatch = tx.title.toLowerCase().includes(query)
    const notesMatch = tx.notes ? tx.notes.toLowerCase().includes(query) : false
    const catName = getCategory(tx.categoryId, props.categories)?.name.toLowerCase() || ''
    const catMatch = catName.includes(query)

    return titleMatch || notesMatch || catMatch
  })
})
const groupedTransactions = computed<DayGroup[]>(() => {
  const groupsMap = new Map<string, {
    dateKey: string
    dateFormatted: string
    dayOfWeek: string
    total: number
    items: Transaction[]
  }>()

  for (const tx of searchedTransactions.value) {
    const key = tx.date ? tx.date.split('T')[0] : 'no-date'

    if (!groupsMap.has(key)) {
      let dateFormatted = 'Без даты'
      let dayOfWeek = ''

      if (tx.date) {
        const d = new Date(`${tx.date.slice(0, 10)}T00:00:00Z`)
        dateFormatted = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })
        const rawWd = d.toLocaleDateString('ru-RU', { weekday: 'short', timeZone: 'UTC' })
        dayOfWeek = rawWd.charAt(0).toUpperCase() + rawWd.slice(1)
      }

      groupsMap.set(key, {
        dateKey: key,
        dateFormatted,
        dayOfWeek,
        total: 0,
        items: [],
      })
    }

    const group = groupsMap.get(key)!
    group.items.push(tx)
    group.total += getAmountInMainCurrency(tx)
  }

  return Array.from(groupsMap.values()).map(g => ({
    dateKey: g.dateKey,
    dateFormatted: g.dateFormatted,
    dayOfWeek: g.dayOfWeek,
    totalInMainCurrency: g.total,
    transactions: g.items,
  }))
})
const searchedFoodPlan = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()

  const plan = props.foodPlan

  if (plan && [plan.name, 'питание в планах по лимиту'].some(label => label.toLowerCase().includes(query)))
    return plan

  return undefined
})
const totalSearchedAmount = computed(() => {
  const amount = searchedTransactions.value.reduce((sum, tx) => sum + getAmountInMainCurrency(tx), 0)

  return amount + (searchedFoodPlan.value?.unassigned ?? 0)
})

function getCategory(id: string | null, categories: Category[]) {
  return categories.find(c => c.id === (id || 'cat-other'))
}
function convertTransactionToMainCurrency(transaction: Transaction): number | null {
  if (transaction.currency === props.settings.mainCurrency)
    return transaction.amount

  const rate = props.settings.exchangeRates[transaction.currency]

  return rate && rate > 0 ? transaction.amount * rate : null
}
function getConvertedAmountInMainCurrency(transaction: Transaction): string | null {
  if (transaction.currency === props.settings.mainCurrency)
    return null

  const convertedAmount = convertTransactionToMainCurrency(transaction)

  if (convertedAmount === null)
    return null

  return formatCurrency(convertedAmount, props.settings.mainCurrency)
}
function getAmountInMainCurrency(transaction: Transaction): number {
  return convertTransactionToMainCurrency(transaction) ?? 0
}
function getTxWord(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100

  if (mod100 >= 11 && mod100 <= 19)
    return 'трат'

  if (mod10 === 1)
    return 'трата'

  if (mod10 >= 2 && mod10 <= 4)
    return 'траты'

  return 'трат'
}
function getTxStatusTooltip(tx: Transaction): string {
  if (props.readonly) {
    return tx.status === 'planned' ? 'В планах (к оплате)' : 'Оплачено'
  }

  return tx.status === 'planned'
    ? 'В планах (к оплате). Нажмите, чтобы отметить оплаченным.'
    : 'Оплачено. Нажмите, чтобы вернуть в статус «В планах».'
}
function getTransactionActions(tx: Transaction): KitDropdownItem[] {
  const items: KitDropdownItem[] = []

  if (tx.status === 'planned') {
    items.push({
      value: 'toggle-status',
      label: 'Отметить как оплаченное',
      icon: 'mdi:check-circle-outline',
    })
  }
  else {
    items.push({
      value: 'toggle-status',
      label: 'Перенести в планы',
      icon: 'mdi:clock-outline',
    })
  }

  items.push({
    value: 'edit',
    label: 'Редактировать',
    icon: 'mdi:pencil-outline',
  }, {
    value: 'delete',
    label: 'Удалить',
    icon: 'mdi:trash-can-outline',
    isDestructive: true,
  })

  return items
}
function getVisibleTransactionPhotos(tx: Transaction): string[] {
  return (tx.photos || []).slice(0, MAX_INLINE_PHOTOS)
}
function getRemainingTransactionPhotosCount(tx: Transaction): number {
  return Math.max(0, (tx.photos?.length || 0) - MAX_INLINE_PHOTOS)
}
function openTransactionPhotos(tx: Transaction, startIndex = 0) {
  const photos = tx.photos || []

  if (photos.length === 0)
    return

  const formattedAmt = formatCurrency(tx.amount, tx.currency)
  viewerImages.value = photos.map((url, idx) => ({
    url,
    alt: `${tx.title} — фото ${idx + 1}`,
    caption: `${tx.title} (-${formattedAmt})${tx.notes ? ` • ${tx.notes}` : ''}`,
    variants: deriveImageVariants(url),
  }))

  imageViewer.open(viewerImages.value, startIndex)
}
function handleTransactionAction(action: string, tx: Transaction) {
  if (action === 'toggle-status') {
    emit('toggleStatus', tx.id)
  }
  else if (action === 'edit') {
    emit('editTransaction', tx)
  }
  else if (action === 'delete') {
    emit('deleteTransaction', tx.id)
  }
}
</script>

<template>
  <div class="transactions-wrapper">
    <header class="list-header">
      <div class="header-left">
        <h3>{{ title ?? 'Все траты' }}</h3>
        <span class="count-badge">{{ searchedTransactions.length }}</span>
      </div>

      <div class="header-actions">
        <div class="search-wrap">
          <KitInput
            v-model="searchQuery"
            placeholder="Поиск по названию или категории..."
            icon="mdi:magnify"
            size="sm"
          >
            <template v-if="searchQuery" #append>
              <button
                class="clear-search-btn"
                aria-label="Очистить"
                data-kit-tooltip
                @click="searchQuery = ''"
              >
                <Icon icon="mdi:close-circle" />
              </button>
            </template>
          </KitInput>
        </div>

        <div v-if="filteredTotal > 0" class="total-amount">
          <span>Сумма:</span>
          <strong>{{ formatCurrency(searchQuery ? totalSearchedAmount : filteredTotal, settings.mainCurrency) }}</strong>
        </div>
      </div>
    </header>

    <div v-if="searchedFoodPlan" class="food-plan">
      <span>{{ searchedFoodPlan.name }} · в планах по лимиту</span>
      <strong>{{ formatCurrency(searchedFoodPlan.unassigned, settings.mainCurrency) }}</strong>
    </div>

    <div v-if="groupedTransactions.length > 0" class="groups-container">
      <div
        v-for="group in groupedTransactions"
        :key="group.dateKey"
        class="day-group"
      >
        <div class="day-group-header">
          <div class="day-group-info">
            <span class="day-date">{{ group.dateFormatted }}</span>
            <span v-if="group.dayOfWeek" class="day-weekday">{{ group.dayOfWeek }}</span>
            <span class="day-count">{{ group.transactions.length }} {{ getTxWord(group.transactions.length) }}</span>
          </div>
          <div class="day-group-total">
            <span class="day-total-label">За день:</span>
            <span class="day-total-val">{{ formatCurrency(group.totalInMainCurrency, settings.mainCurrency) }}</span>
          </div>
        </div>

        <div class="day-items-list">
          <div
            v-for="tx in group.transactions"
            :key="tx.id"
            class="transaction-item"
          >
            <div class="item-main">
              <KitTooltip
                class="item-icon-tooltip"
                :text="getTxStatusTooltip(tx)"
              >
                <button
                  type="button"
                  class="item-icon"
                  :class="[
                    tx.status === 'planned' ? 'planned' : 'paid',
                    { 'is-spontaneous': tx.isSpontaneous, 'is-clickable': !props.readonly },
                  ]"
                  :disabled="props.readonly"
                  :aria-label="tx.status === 'planned' ? 'В планах' : 'Оплачено'"
                  @click.stop="!props.readonly && emit('toggleStatus', tx.id)"
                >
                  <Icon :icon="getCategory(tx.categoryId, categories)?.icon || 'mdi:help-rhombus-outline'" />
                </button>
              </KitTooltip>
              <div class="item-details">
                <div class="item-title-row">
                  <span class="item-title">{{ tx.title }}</span>

                  <KitTooltip v-if="tx.isSpontaneous" text="Спонтанная/дополнительная трата">
                    <span class="spontaneous-badge">
                      <Icon icon="mdi:sparkles" />
                      <span>Спонтанно</span>
                    </span>
                  </KitTooltip>
                </div>
                <div class="item-meta-row">
                  <span class="item-category">
                    {{ getCategory(tx.categoryId, categories)?.name || 'Прочее' }}
                  </span>
                  <span v-if="tx.notes" class="item-notes" :data-kit-tooltip="tx.notes">
                    • {{ tx.notes }}
                  </span>
                </div>
              </div>
            </div>

            <div class="item-amount">
              <div class="amount-group">
                <span class="original-amount" :class="{ 'is-planned': tx.status === 'planned' }">
                  -{{ formatCurrency(tx.amount, tx.currency) }}
                </span>
                <span v-if="getConvertedAmountInMainCurrency(tx)" class="converted-amount">
                  ~{{ getConvertedAmountInMainCurrency(tx) }}
                </span>
              </div>
              <div v-if="tx.photos?.length" class="item-photos" @click.stop>
                <button
                  v-for="(photoUrl, photoIdx) in getVisibleTransactionPhotos(tx)"
                  :key="`${tx.id}-photo-${photoIdx}`"
                  type="button"
                  class="tx-photo-thumb"
                  :data-kit-tooltip="`Открыть фото (${photoIdx + 1} из ${tx.photos.length})`"
                  :aria-label="`Открыть фото ${photoIdx + 1} к трате ${tx.title}`"
                  @click.stop="openTransactionPhotos(tx, photoIdx)"
                >
                  <KitImage
                    :src="photoUrl"
                    :variants="deriveImageVariants(photoUrl)"
                    :alt="`${tx.title} — фото ${photoIdx + 1}`"
                    object-fit="cover"
                    class="tx-photo-img"
                  />
                  <span
                    v-if="photoIdx === MAX_INLINE_PHOTOS - 1 && getRemainingTransactionPhotosCount(tx) > 0"
                    class="tx-photo-more-badge"
                  >
                    +{{ getRemainingTransactionPhotosCount(tx) }}
                  </span>
                </button>
              </div>
              <div v-if="!props.readonly" class="item-actions" @click.stop>
                <KitDropdown
                  :items="getTransactionActions(tx)"
                  align="end"
                  size="sm"
                  @update:model-value="(val) => handleTransactionAction(val as string, tx)"
                >
                  <template #trigger>
                    <KitBtn
                      icon="mdi:dots-vertical"
                      variant="text"
                      color="secondary"
                      size="sm"
                      aria-label="Действия"
                      data-kit-tooltip
                    />
                  </template>
                </KitDropdown>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="searchQuery && !searchedFoodPlan" class="empty-search-state">
      <Icon icon="mdi:database-search-outline" />
      <p>Ничего не найдено по запросу «{{ searchQuery }}»</p>
      <KitBtn size="sm" variant="tonal" @click="searchQuery = ''">
        Сбросить поиск
      </KitBtn>
    </div>

    <div v-else-if="!searchedFoodPlan" class="empty-state">
      <Icon icon="mdi:receipt-text-outline" />
      <p>Трат пока нет. Начните учет, добавив первую запись.</p>
    </div>

    <KitImageViewer
      v-if="imageViewer.isOpen.value"
      v-model:visible="imageViewer.isOpen.value"
      v-model:current-index="imageViewer.currentIndex.value"
      :images="viewerImages"
      :show-counter="true"
      :enable-thumbnails="viewerImages.length > 1"
      :close-on-overlay-click="true"
      :show-quality-selector="false"
      :show-info-button="false"
    />
  </div>
</template>

<style scoped lang="scss">
.transactions-wrapper {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.food-plan {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border-radius: var(--r-s);
  background: var(--bg-secondary-color);
  color: var(--fg-secondary-color);
  font-size: 0.875rem;

  strong {
    color: var(--fg-primary-color);
    font-family: var(--font-mono);
  }
}

.list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;

  .header-left {
    display: flex;
    align-items: center;
    gap: 0.5rem;

    h3 {
      margin: 0;
      font-size: 1.15rem;
      font-weight: 600;
      color: var(--fg-primary-color);
    }

    .count-badge {
      background-color: var(--bg-tertiary-color);
      color: var(--fg-secondary-color);
      font-size: 0.75rem;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 9999px;
      font-family: var(--font-mono);
    }
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .search-wrap {
    min-width: 300px;
    display: flex;
    align-items: center;

    :deep(.kit-input-group) {
      margin: 0;
      gap: 0;
    }

    :deep(.kit-input-wrapper) {
      height: 38px;
    }

    :deep(input) {
      height: 38px;
      min-height: 38px;
      box-sizing: border-box;
    }
  }

  .clear-search-btn {
    border: none;
    background: transparent;
    color: var(--fg-tertiary-color);
    cursor: pointer;
    padding: 0;
    display: flex;
    align-items: center;
    transition: color 0.15s ease;

    &:hover {
      color: var(--fg-primary-color);
    }
  }

  .total-amount {
    display: inline-flex;
    align-items: center;
    height: 38px;
    box-sizing: border-box;
    gap: 0.5rem;
    font-size: 0.85rem;
    color: var(--fg-secondary-color);
    background-color: var(--bg-secondary-color);
    border: 1px solid var(--border-secondary-color);
    padding: 0 12px;
    border-radius: var(--r-s);
    white-space: nowrap;

    strong {
      color: var(--fg-error-color);
      font-weight: 700;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }
  }
}

.groups-container {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.day-group {
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-primary-color);
  border-radius: var(--r-m);
  overflow: hidden;
}

.day-group-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.65rem 1rem;
  background-color: var(--bg-tertiary-color);
  border-bottom: 1px solid var(--border-secondary-color);

  .day-group-info {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .day-date {
    font-size: 0.88rem;
    font-weight: 600;
    color: var(--fg-primary-color);
  }

  .day-weekday {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--fg-accent-color, #e16032);
    background-color: color-mix(in srgb, var(--fg-accent-color, #e16032) 12%, transparent);
    padding: 1px 6px;
    border-radius: 4px;
  }

  .day-count {
    font-size: 0.75rem;
    color: var(--fg-tertiary-color);
  }

  .day-group-total {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.82rem;

    .day-total-label {
      color: var(--fg-secondary-color);
    }

    .day-total-val {
      font-weight: 700;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      color: var(--fg-primary-color);
    }
  }
}

.day-items-list {
  display: flex;
  flex-direction: column;
}

.transaction-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.7rem 1rem;
  border-top: 1px solid var(--border-secondary-color);
  transition: background-color 0.15s ease;

  &:first-child {
    border-top: none;
  }

  &:hover {
    background-color: color-mix(in srgb, var(--bg-primary-color) 60%, transparent);

    .item-actions {
      opacity: 1;
    }
  }
}

.item-main {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 0;
}

.item-icon-tooltip {
  flex-shrink: 0;
}

.item-icon {
  width: 36px;
  height: 36px;
  border-radius: var(--r-s);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.15rem;
  background-color: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  color: var(--fg-secondary-color);
  flex-shrink: 0;
  padding: 0;
  margin: 0;
  outline: none;
  font-family: inherit;
  line-height: 1;
  transition: all 0.15s ease;

  &.is-clickable {
    cursor: pointer;

    &:hover {
      transform: scale(1.05);
    }

    &:active {
      transform: scale(0.95);
    }
  }

  &:disabled {
    cursor: default;
  }

  &.planned {
    color: #3b82f6;
    background-color: color-mix(in srgb, #3b82f6 12%, transparent);
    border-color: color-mix(in srgb, #3b82f6 30%, transparent);

    &.is-clickable:hover {
      background-color: color-mix(in srgb, #3b82f6 20%, transparent);
      border-color: color-mix(in srgb, #3b82f6 45%, transparent);
    }
  }

  &.paid {
    color: #10b981;
    background-color: color-mix(in srgb, #10b981 12%, transparent);
    border-color: color-mix(in srgb, #10b981 25%, transparent);

    &.is-clickable:hover {
      background-color: color-mix(in srgb, #10b981 20%, transparent);
      border-color: color-mix(in srgb, #10b981 40%, transparent);
    }
  }

  &.is-spontaneous {
    border-style: dashed;
    border-width: 1.5px;
  }
}

.item-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.item-title-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.item-title {
  font-size: 0.9rem;
  font-weight: 500;
  color: var(--fg-primary-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.spontaneous-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 0.68rem;
  font-weight: 600;
  color: #9333ea;
  background-color: color-mix(in srgb, #bd10e0 12%, transparent);
  padding: 1px 6px;
  border-radius: 9999px;
  flex-shrink: 0;
}

.item-meta-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.78rem;
  color: var(--fg-secondary-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-category {
  color: var(--fg-secondary-color);
}

.item-notes {
  color: var(--fg-tertiary-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-style: italic;
}

.item-amount {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-shrink: 0;
}

.item-photos {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
}

.tx-photo-thumb {
  position: relative;
  width: 34px;
  height: 34px;
  padding: 0;
  margin: 0;
  border-radius: var(--r-xs);
  border: 1px solid var(--border-secondary-color);
  background-color: var(--bg-tertiary-color);
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
  outline: none;
  transition:
    transform 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease;

  &:hover,
  &:focus-visible {
    transform: scale(1.07);
    border-color: var(--fg-accent-color);
    box-shadow: var(--s-xs);
    z-index: 1;
  }

  &:active {
    transform: scale(0.96);
  }

  .tx-photo-img {
    width: 100%;
    height: 100%;
    display: block;
  }
}

.tx-photo-more-badge {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.64);
  backdrop-filter: blur(1.5px);
  color: #fff;
  font-size: 0.7rem;
  font-weight: 700;
  font-family: var(--font-mono);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.amount-group {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  text-align: right;
}

.original-amount {
  font-weight: 600;
  font-size: 0.95rem;
  color: var(--fg-error-color);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;

  &.is-planned {
    color: #2563eb;
  }
}

.converted-amount {
  font-size: 0.75rem;
  color: var(--fg-tertiary-color);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.item-actions {
  display: flex;
  align-items: center;
  opacity: 0.6;
  transition: opacity 0.2s;
}

.empty-state,
.empty-search-state {
  text-align: center;
  padding: 2.5rem 1rem;
  color: var(--fg-tertiary-color);
  font-size: 2.5rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;

  p {
    font-size: 0.9rem;
    margin: 0;
  }
}

@include media-down(sm) {
  .list-header {
    flex-direction: column;
    align-items: stretch;

    .header-actions {
      flex-direction: column;
      align-items: stretch;

      .search-wrap {
        width: 100%;
      }
    }
  }

  .transaction-item {
    flex-direction: column;
    align-items: stretch;
    gap: 0.6rem;
  }

  .item-amount {
    gap: 0.75rem;
    padding-left: calc(36px + 0.85rem);

    .amount-group {
      margin-inline-end: auto;
    }
  }

  .item-actions {
    opacity: 1;
  }
}
</style>

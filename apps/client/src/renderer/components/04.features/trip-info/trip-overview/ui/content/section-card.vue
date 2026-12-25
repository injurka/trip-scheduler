<script setup lang="ts">
import type { BookingSectionContent } from '../../../trip-sections/booking-section/models/types'
import type { ChecklistSectionContent } from '../../../trip-sections/checklist-section/models/types'
import type { FinancesSectionContent } from '../../../trip-sections/finances-section/models/types'
import type { TripSection } from '~/shared/types/models/trip'
import { Icon } from '@iconify/vue'
import { KitImage } from '~/components/01.kit/kit-image'

interface Summary {
  value: string | number
  detail?: string
  progress?: number
  photos?: string[]
}

interface Props {
  section: TripSection
  remote?: Summary
  loading: boolean
}
const props = defineProps<Props>()

const labels = {
  flight: 'Перелёты',
  hotel: 'Жильё',
  train: 'Поезда',
  car: 'Авто',
  attraction: 'Билеты',
  other: 'Прочее',
}

const summary = computed<Summary>(() => {
  const { type, content } = props.section

  if (type === 'bookings')
    return bookingsSummary(content)

  if (type === 'checklist')
    return checklistSummary(content)

  if (type === 'finances')
    return financeSummary(content as FinancesSectionContent)

  return props.remote ?? { value: props.loading ? '' : '—' }
})

function financeSummary(content?: FinancesSectionContent): Summary {
  const { transactions = [], settings } = content ?? {}
  const currency = settings?.mainCurrency || 'RUB'
  const paid = paidTotal(transactions, settings, currency)

  if (paid == null)
    return { value: transactions.length, detail: 'Операции · нужен курс валюты' }

  const budget = getBudget(content)
  const progress = budget > 0 ? paid / budget : undefined
  const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency, maximumFractionDigits: 2 })

  return {
    value: money.format(paid),
    detail: budget > 0 ? `Из ${money.format(budget)} · ${Math.round(paid / budget * 100)}%` : 'Потрачено',
    progress,
  }
}
function bookingsSummary(content: unknown): Summary {
  const bookings = (content as BookingSectionContent)?.bookings ?? []
  const counts = new Map<string, number>()

  for (const booking of bookings) {
    const label = labels[booking.type] || labels.other
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }

  return { value: bookings.length, detail: Array.from(counts, ([name, n]) => `${name} ${n}`).join(' · ') || 'Пока нет броней' }
}
function checklistSummary(content: unknown): Summary {
  const items = (content as ChecklistSectionContent)?.items ?? []
  const done = items.filter(item => item.completed).length
  const progress = items.length ? done / items.length : 0

  return { value: `${done} / ${items.length}`, detail: items.length ? `Выполнено ${Math.round(progress * 100)}%` : 'Пока нет задач', progress }
}
function paidTotal(transactions: FinancesSectionContent['transactions'], settings: FinancesSectionContent['settings'] | undefined, currency: string) {
  let paid = 0

  for (const tx of transactions) {
    if (tx.status === 'planned')
      continue

    const rate = tx.currency === currency ? 1 : settings?.exchangeRates?.[tx.currency]

    if (!rate || rate <= 0)
      return null

    paid += tx.amount * rate
  }

  return paid
}
function getBudget(content?: FinancesSectionContent) {
  return content?.settings?.totalBudget || (content?.categories ?? []).reduce((sum, item) => sum + (item.budgetLimit || 0), 0)
}
</script>

<template>
  <button
    type="button"
    class="card"
    :class="section.type"
  >
    <span class="symbol"><Icon :icon="section.icon || 'mdi:file-outline'" /></span>
    <span class="title">{{ section.title }}</span>
    <Icon class="arrow" icon="mdi:chevron-right" />
    <strong :class="{ placeholder: loading }">{{ summary.value }}</strong>
    <span v-if="summary.photos?.length" class="photos">
      <KitImage
        v-for="(src, i) in summary.photos"
        :key="i"
        :src="src"
        object-fit="cover"
        class="photo"
      />
    </span>
    <span
      v-else
      class="detail"
      :class="{ placeholder: loading }"
      :data-kit-tooltip="summary.detail"
    >{{ summary.detail }}</span>
    <progress v-if="summary.progress != null" :value="summary.progress" max="1" />
  </button>
</template>

<style scoped lang="scss">
.card {
  --accent: var(--fg-accent-color);
  &.bookings {
    --accent: #579cf2;
  }
  &.checklist {
    --accent: #28ba99;
  }
  &.finances {
    --accent: #d99a32;
  }
  &.memories {
    --accent: #bb78ec;
  }
  &.notes {
    --accent: #eb798e;
  }
  &.documents {
    --accent: #42adce;
  }

  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-rows: auto minmax(calc(1.9375rem + 6px), auto) 30px auto;
  align-items: center;
  gap: 8px 10px;
  padding: 18px;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  background: color-mix(in srgb, var(--accent) 4%, transparent);
  color: var(--fg-primary-color);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background 160ms,
    border-color 160ms;

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border-color: color-mix(in srgb, var(--accent) 45%, transparent);
  }
}

.symbol {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  font-size: 1.3rem;
}

.title {
  font-weight: 600;
}
.arrow,
.detail {
  color: var(--fg-secondary-color);
}
.detail {
  font-size: 0.875rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

strong,
.detail,
.photos,
progress {
  grid-column: 1 / -1;
}
.placeholder {
  display: block;
  width: 65%;
  height: 0.8em;
  border-radius: 6px;
  background: var(--border-secondary-color);
}
strong.placeholder {
  width: 3ch;
}
strong {
  line-height: 1.25;
  margin-top: 6px;
  font-size: 1.55rem;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.photos {
  display: flex;
  gap: 6px;
}
.photo {
  width: 40px;
  height: 30px;
  border-radius: 6px;
  overflow: hidden;
}

progress {
  width: 100%;
  height: 5px;
  border: none;
  border-radius: 5px;
  overflow: hidden;
  appearance: none;
  background: var(--border-secondary-color);
  &::-webkit-progress-bar {
    background: transparent;
  }
  &::-webkit-progress-value {
    background: var(--accent);
  }
  &::-moz-progress-bar {
    background: var(--accent);
  }
}

@container (width < 520px) {
  .card {
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    grid-template-rows: auto;
    padding: 10px 0;
    background: transparent;
    border-color: transparent;
    gap: 6px;
  }
  .title {
    overflow-wrap: anywhere;
  }
  .arrow {
    grid-column: 4;
    grid-row: 1;
  }
  strong {
    grid-column: 3;
    grid-row: 1;
    margin: 0;
    font-size: 0.875rem;
    max-width: 24cqi;
  }
  .finances strong {
    max-width: 48cqi;
    text-align: right;
  }
  progress,
  .detail,
  .photos {
    display: none;
  }
}

@container (width < 270px) {
  .finances {
    grid-template-columns: auto minmax(0, 1fr) auto;
    row-gap: 2px;

    .symbol,
    .arrow {
      grid-row: 1 / 3;
    }
    .arrow {
      grid-column: 3;
    }
    strong {
      grid-column: 2;
      grid-row: 2;
      max-width: none;
      text-align: left;
    }
  }
}
</style>

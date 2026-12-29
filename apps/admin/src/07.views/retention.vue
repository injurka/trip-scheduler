<script setup lang="ts">
import type { RetentionReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import { num, pct } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState, KitSegments } from '~/02.kit'
import { useViewOption } from '~/03.domain/preferences/view-options'
import ReturnMethods from '~/05.modules/adoption/return-methods.vue'
import ScrollTable from '~/05.modules/adoption/scroll-table.vue'

const props = defineProps<{ report: RetentionReport }>()
defineEmits<{ journal: [EventFilter] }>()
const options = [
  { value: 'all', label: 'Все' },
  { value: 'users', label: 'Аккаунты' },
  { value: 'guests', label: 'Гости' },
] as const
const audience = useViewOption<typeof options[number]['value']>('audience', 'all', options.map(item => item.value))
function count(values: { users: number, guests: number }) {
  return audience.value === 'all'
    ? values.users + values.guests
    : values[audience.value]
}

const rows = computed(() => props.report.cohorts.map(row => ({
  date: row.date,
  size: count(row),
  returns: row.returns.map(cell => cell === null ? null : count(cell)),
})).filter(row => row.size > 0).reverse())
const totals = computed(() => props.report.horizons.map((day, i) => {
  let total = 0
  let returned = 0
  for (const row of rows.value) {
    const value = row.returns[i]
    if (value !== null) {
      total += row.size
      returned += value
    }
  }
  return { day, returned, total }
}))
</script>

<template>
  <ReturnMethods current="retention" />
  <section class="card sheet">
    <div class="heading">
      <h2>Возвраты по дате первого просмотра</h2>
      <KitSegments v-model="audience" label="Аудитория когорт" :options="options" />
    </div>
    <ScrollTable v-if="rows.length" tall label="Удержание посетителей">
      <table data-table-id="cohorts">
        <thead>
          <tr>
            <th>Когорта, UTC</th><th>Размер</th>
            <th v-for="day in report.horizons" :key="day">
              День {{ day }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr class="summary">
            <th scope="row">
              Все когорты
            </th>
            <td>{{ num(rows.reduce((sum, row) => sum + row.size, 0)) }}</td>
            <td v-for="cell in totals" :key="cell.day">
              {{ pct(cell.returned, cell.total) }}
              <small v-if="cell.total">{{ num(cell.returned) }} из {{ num(cell.total) }}</small>
            </td>
          </tr>
          <tr v-for="row in rows" :key="row.date">
            <th scope="row">
              {{ row.date.split('-').reverse().join('.') }}
            </th>
            <td>{{ num(row.size) }}</td>
            <td
              v-for="(value, index) in row.returns" :key="index"
              :style="value === null ? undefined : { '--share': `${value / row.size * 42}%` }"
            >
              <template v-if="value !== null">
                {{ pct(value, row.size) }}<small>{{ num(value) }} из {{ num(row.size) }}</small>
              </template>
              <span v-else aria-label="День ещё не завершён">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </ScrollTable>
    <KitEmptyState v-else>
      За выбранный период новых когорт этой группы нет
    </KitEmptyState>
  </section>
  <p class="note">
    Когорта объединяет посетителей с первым сохранённым просмотром в один день UTC. История событий ограничена 90 днями.
    Считаем повторный просмотр ровно на указанный день, в том числе после выбранного периода.
    Прочерк означает, что день ещё не закончился. В долю возвратов входят только когорты с завершённым днём наблюдения.
  </p>
  <div>
    <KitButton @click="$emit('journal', { operation: 'page.view' })">
      Просмотры за выбранный период
    </KitButton>
  </div>
</template>

<style scoped>
th { position: sticky; background: var(--surface-soft); }
thead th { top: 0; z-index: 1; }
th:first-child { left: 0; }
thead th:first-child { z-index: 2; }
td { background: color-mix(in srgb, var(--accent) var(--share, 0%), transparent); }
td small { color: inherit; }
.summary { font-weight: 650; color: var(--link); }
</style>

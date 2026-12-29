<script setup lang="ts">
import type { OverviewInsights } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import { num } from '~/01.shared/lib/format'
import { KitEmptyState, vTooltip } from '~/02.kit'

const props = defineProps<{ rows: OverviewInsights['heatmap'] }>()
const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const hours = Array.from({ length: 24 }, (_, i) => i)
const max = computed(() => Math.max(0, ...props.rows.map(row => row.views)))
const grid = computed(() => {
  const values = new Map(props.rows.map(row => [row.weekday * 24 + row.hour, row.views]))
  return days.map((name, i) => ({
    name,
    cells: hours.map((hour) => {
      const value = values.get((i + 1) * 24 + hour) ?? 0
      return {
        label: `${name}, ${hour}:00 UTC · ${num(value)}`,
        value,
        intensity: value ? `${Math.round(15 + 85 * Math.sqrt(value / max.value))}%` : '0%',
      }
    }),
  }))
})
</script>

<template>
  <section class="card">
    <div class="heading">
      <h2>Когда открывают страницы</h2>
      <small>Просмотры по дням недели и часам · UTC</small>
    </div>
    <KitEmptyState v-if="!max">
      Просмотров за период нет
    </KitEmptyState>
    <template v-else>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Тепловая карта просмотров">
        <table>
          <thead>
            <tr>
              <th scope="col">
                День
              </th>
              <th v-for="hour in hours" :key="hour" scope="col">
                {{ hour }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="day in grid" :key="day.name">
              <th scope="row">
                {{ day.name }}
              </th>
              <td v-for="cell in day.cells" :key="cell.label" v-tooltip="cell.label" :style="{ '--intensity': cell.intensity }">
                <span class="sr-only">{{ cell.value }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <small>0 <i /> {{ num(max) }}</small>
    </template>
  </section>
</template>

<style scoped>
.table-wrap { position: relative; }
table { table-layout: fixed; border-collapse: separate; border-spacing: 3px; min-width: 530px; }
thead th:first-child { width: 35px; }
table th, table td { padding: 0; border: 0; text-align: center; }
th:first-child { position: sticky; left: 0; background: var(--surface); }
th { background: transparent; color: var(--muted); font-size: 11px; }
td { background: color-mix(in srgb, var(--accent) var(--intensity), var(--surface-soft)); height: 23px; border-radius: 4px; }
td:hover { outline: 1px solid var(--ink); }
section > small { display: flex; justify-content: flex-end; align-items: center; gap: 7px; margin-top: 6px; }
i { width: 92px; height: 7px; border-radius: 4px; background: linear-gradient(90deg, var(--surface-soft), var(--accent)); }
</style>

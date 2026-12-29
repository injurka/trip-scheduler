<script setup lang="ts">
import type { OverviewInsights } from '@injurka/trip-contract/admin'
import { computed, ref, useId, useTemplateRef, watch } from 'vue'
import { num } from '~/01.shared/lib/format'
import { KitEmptyState, vTooltip } from '~/02.kit'

const props = defineProps<{ rows: OverviewInsights['heatmap'] }>()
const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const hours = Array.from({ length: 24 }, (_, i) => i)
const id = useId()
const table = useTemplateRef('table')
const visible = ref(hours)
const row = ref(0)
const hour = ref(0)
const selected = ref(false)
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

// Column preferences are applied to all tables by the report tools.
watch(table, (element, _, cleanup) => {
  if (!element)
    return
  const head = element.tHead!
  function readColumns() {
    visible.value = hours.filter(i => !head.rows[0].cells[i + 1].classList.contains('hidden-column'))
    if (!visible.value.includes(hour.value)) {
      hour.value = visible.value[0] ?? 0
      selected.value = false
    }
  }
  readColumns()
  const observer = new MutationObserver(readColumns)
  observer.observe(head, { subtree: true, attributeFilter: ['class'] })
  cleanup(() => observer.disconnect())
})

function choose(day: number, time: number) {
  row.value = day
  hour.value = time
  selected.value = true
  table.value?.focus({ preventScroll: true })
  table.value?.tBodies[0].rows[day].cells[time + 1].scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function move(event: KeyboardEvent) {
  const times = visible.value
  if (!times.length || event.altKey || event.metaKey)
    return
  const i = times.indexOf(hour.value)
  const day = row.value
  const targets: Record<string, [number, number]> = {
    ArrowLeft: [day, times[i - 1] ?? hour.value],
    ArrowRight: [day, times[i + 1] ?? hour.value],
    ArrowUp: [Math.max(0, day - 1), hour.value],
    ArrowDown: [Math.min(days.length - 1, day + 1), hour.value],
    Home: [event.ctrlKey ? 0 : day, times[0]],
    End: [event.ctrlKey ? days.length - 1 : day, times.at(-1)!],
  }
  if (!Object.hasOwn(targets, event.key))
    return
  event.preventDefault()
  choose(...targets[event.key])
}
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
      <div class="table-wrap" role="region" aria-label="Тепловая карта просмотров">
        <table
          ref="table" data-table-id="heatmap" role="grid" aria-label="Просмотры по часам"
          :tabindex="visible.length ? 0 : -1" :aria-activedescendant="selected ? `${id}-${row}-${hour}` : undefined"
          @keydown="move" @focus="visible.length && table?.matches(':focus-visible') && choose(row, hour)"
        >
          <thead>
            <tr>
              <th scope="col">
                День
              </th>
              <th v-for="h in hours" :key="h" scope="col">
                {{ h }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(day, d) in grid" :key="day.name">
              <th scope="row">
                {{ day.name }}
              </th>
              <td
                v-for="(cell, h) in day.cells" :id="`${id}-${d}-${h}`" :key="h" v-tooltip
                role="gridcell" :aria-selected="selected && d === row && h === hour"
                :aria-label="cell.label" :style="{ '--intensity': cell.intensity }" @click="choose(d, h)"
              >
                <span class="sr-only">{{ cell.value }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="legend">
        <output aria-label="Выбранный час">
          <template v-if="selected">{{ grid[row].cells[hour].label }}</template>
          <template v-else-if="visible.length">Нажмите на ячейку или используйте стрелки</template>
          <template v-else>Все часы скрыты</template>
        </output>
        <small>0 <i /> {{ num(max) }}</small>
      </div>
      <small v-if="visible.length" class="hint">Прокрутите по горизонтали ↔</small>
    </template>
  </section>
</template>

<style scoped>
section { container-type: inline-size; }
.table-wrap { position: relative; scroll-padding-inline: 40px 4px; }
table { table-layout: fixed; border-collapse: separate; border-spacing: 3px; min-width: 690px; }
table:focus-visible { outline-offset: -2px; }
thead th:first-child { width: 35px; }
table th, table td { padding: 0; border: 0; text-align: center; }
th:first-child { position: sticky; left: 0; background: var(--surface); }
th { background: transparent; color: var(--muted); font-size: 11px; }
td { background: color-mix(in srgb, var(--accent) var(--intensity), var(--surface-soft)); height: 25px; border-radius: 4px; cursor: pointer; }
td:hover { outline: 1px solid var(--ink); }
td[aria-selected=true] { outline: 2px solid var(--ink); outline-offset: -1px; }
.legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 8px; }
.legend small { display: flex; align-items: center; margin-left: auto; gap: 7px; }
output { font-size: 13px; font-variant-numeric: tabular-nums; }
.hint { display: none; }
@container (width < 690px) {
  .hint { display: block; margin-top: 4px; }
}
i { width: 92px; height: 7px; border-radius: 4px; background: linear-gradient(90deg, var(--surface-soft), var(--accent)); }
</style>

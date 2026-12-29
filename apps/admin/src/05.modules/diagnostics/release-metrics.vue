<script setup lang="ts">
import type { ReleaseMetric } from '~/04.features/diagnostics/use-release-comparison'
import down from '@iconify-icons/mdi/trending-down'
import up from '@iconify-icons/mdi/trending-up'
import { Icon } from '@iconify/vue'
import { KitMeter } from '~/02.kit'

defineProps<{ release: string, base?: string, metrics: ReleaseMetric[] }>()
</script>

<template>
  <div class="table-wrap">
    <table data-table-id="comparison" :class="{ single: !base }" aria-labelledby="comparison-title">
      <thead>
        <tr>
          <th scope="col">
            Показатель
          </th>
          <th scope="col" class="selected">
            {{ release }}
          </th>
          <template v-if="base">
            <th scope="col" class="baseline">
              {{ base }}
            </th>
            <th scope="col">
              Разница
            </th>
            <th scope="col">
              Изменение, %
            </th>
          </template>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in metrics" :key="row.title" :data-tone="row.tone">
          <th scope="row">
            <div class="metric">
              <span>{{ row.title }} <small v-if="row.smallSample">· Мало данных </small><small v-if="row.percentile">{{ row.percentile }}</small></span>
              <span v-if="base && row.pair" class="bars" aria-hidden="true">
                <KitMeter :label="release" :value="row.pair.current" :max="row.pair.max" />
                <KitMeter :label="base" :value="row.pair.previous" :max="row.pair.max" violet />
              </span>
            </div>
          </th>
          <td class="selected" :data-label="release">
            <b :class="{ blank: row.current === '—' }">{{ row.current }}</b>
            <small v-if="row.currentDetail">{{ ` ${row.currentDetail}` }}</small>
          </td>
          <template v-if="base">
            <td class="baseline" :data-label="base">
              <span :class="{ blank: row.previous === '—' }">{{ row.previous }}</span>
              <small v-if="row.previousDetail">{{ ` ${row.previousDetail}` }}</small>
            </td>
            <td class="difference" data-label="Разница">
              {{ row.change }}
              <small v-if="row.withinTolerance">В допуске · {{ row.tolerance }}%</small>
            </td>
            <td class="relative">
              <span v-if="row.relative !== '—' && row.tone !== 'equal'" class="trend">
                <Icon :icon="row.tone === 'danger' ? up : down" aria-hidden="true" />
                {{ row.relative }}
              </span>
              <span v-else class="blank">{{ row.relative }}</span>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
table { table-layout: fixed; white-space: normal; overflow-wrap: anywhere; }
thead th:first-child { width: 43%; }
thead th:last-child { width: 15%; }
.single thead th { width: 50%; }
thead .selected::before, thead .baseline::before {
  content: '';
  display: inline-block;
  vertical-align: 1px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 7px;
  background: var(--accent);
}
thead .baseline::before { background: var(--blue); }
tbody th { color: var(--ink); background: transparent; border-top: 1px solid var(--line); font-size: 13px; font-weight: 540; }
tbody :is(td, th) { padding-block: 13px; }
.metric { display: grid; align-items: center; grid-template-columns: minmax(210px, 1fr) minmax(0, 1fr); gap: 18px; }
.metric small { display: inline-block; font-size: 11px; background: var(--surface-soft); padding: 1px 5px; border-radius: 5px; margin-left: 4px; }
.bars { display: grid; gap: 5px; }
.bars .meter { height: 6px; background: color-mix(in srgb, var(--line) 54%, transparent); }
td.selected { font-size: 14px; }
td small { font-size: 12px; }
td.selected, .difference, .relative { font-weight: 570; }
td.selected small { font-weight: 430; }
.blank, [data-tone=equal] .difference, [data-tone=missing] .difference { font-weight: 430; color: var(--muted); }
[data-tone=danger] { --change: var(--danger-text); }
[data-tone=improved] { --change: var(--positive); }
.difference, .relative { color: var(--change, var(--muted)); }
.trend {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 4px 8px;
  border-radius: 7px;
  line-height: 1.3;
  background: color-mix(in srgb, var(--change) 11%, transparent);
}
.trend svg { font-size: 17px; }
@container (max-width: 930px) {
  thead th:first-child { width: 40%; }
  thead th:last-child { width: 17%; }
  .metric { grid-template-columns: minmax(166px, 1fr) minmax(0, .6fr); gap: 8px; }
  .metric small { margin-left: 1px; }
  .trend { padding: 4px 6px; gap: 4px; }
}
@container (max-width: 700px) {
  table, tbody { display: block; }
  thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  tbody tr {
    display: grid;
    grid-template-columns: 1fr 1fr 1.1fr;
    grid-template-areas: 'name name name' 'current base diff' 'current base relative';
    padding: 13px 15px;
    gap: 3px 8px;
    border-top: 1px solid var(--line);
  }
  .single tbody tr { grid-template-columns: 1.6fr 1fr; grid-template-areas: 'name current'; align-items: center; }
  tbody tr :is(td, th) { padding: 0; min-width: 0; border: 0; }
  tbody th { grid-area: name; }
  .metric { grid-template-columns: minmax(0, 1.8fr) minmax(54px, 1fr); font-size: 13px; margin-bottom: 6px; }
  .single .metric { display: block; margin: 0; }
  tbody td.selected { grid-area: current; text-align: left; }
  tbody td.baseline { grid-area: base; text-align: left; font-size: 14px; }
  tbody .difference { grid-area: diff; font-size: 13px; }
  tbody .relative { grid-area: relative; }
  td[data-label]::before { content: attr(data-label); display: block; font-size: 11px; color: var(--muted); font-weight: 460; margin-bottom: 2px; }
  .selected::before { border-left: 3px solid var(--accent); padding-left: 5px; }
  .baseline::before { border-left: 3px solid var(--blue); padding-left: 5px; }
  .single td.selected { text-align: right; }
  .single .selected::before { border: 0; }
  .relative .blank { display: none; }
  .trend { font-size: 11px; padding: 1px 5px; }
  .trend svg { font-size: 14px; }
  td small, [data-tone=equal] .difference { font-size: 11px; }
}
</style>

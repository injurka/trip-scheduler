<script setup lang="ts">
import type { ReportQuery } from '@injurka/trip-contract/admin'
import { computed } from 'vue'

const props = defineProps<{ kind: ReportQuery['kind'] }>()
const multipleTables = computed(() => ['adoption', 'system', 'ai', 'releases', 'funnels'].includes(props.kind))
const metrics = computed(() => ['overview', 'system', 'infrastructure', 'incidents', 'performance', 'ai', 'retention', 'trips', 'sync'].includes(props.kind))
const cards = computed(() => ['issues', 'alerts', 'settings'].includes(props.kind))
</script>

<template>
  <div class="placeholder" aria-hidden="true">
    <div v-if="metrics" class="metrics">
      <div v-for="i in (kind === 'overview' ? 8 : 4)" :key="i" class="card metric">
        <div><i class="skeleton" /><i class="skeleton" /></div>
        <i class="skeleton" />
        <i class="skeleton" />
      </div>
    </div>
    <template v-if="kind === 'overview'">
      <div class="quick">
        <i v-for="i in 3" :key="i" class="skeleton" />
      </div>
      <div class="split wide">
        <div class="card">
          <div class="heading">
            <i class="skeleton" /><i class="skeleton" />
          </div>
          <div class="skeleton chart" />
        </div>
        <div class="card">
          <div class="heading">
            <i class="skeleton" />
          </div>
          <div v-for="i in 4" :key="i" class="platform">
            <i class="skeleton" /><i class="skeleton" />
          </div>
        </div>
      </div>
    </template>
    <div v-else-if="cards" :class="kind === 'issues' ? 'stack' : 'split'">
      <div v-for="i in (kind === 'issues' ? 3 : 4)" :key="i" class="card">
        <div class="heading">
          <i class="skeleton" /><i class="skeleton" />
        </div>
        <div class="platform">
          <i class="skeleton" /><i class="skeleton" />
        </div>
        <div class="tools">
          <i class="skeleton" /><i class="skeleton" />
        </div>
      </div>
    </div>
    <template v-else>
      <div v-if="kind === 'infrastructure'" class="card">
        <div class="skeleton chart" />
      </div>
      <div v-if="kind === 'performance'" class="tools">
        <i class="skeleton" /><i class="skeleton" />
      </div>
      <div v-for="i in (multipleTables ? 2 : 1)" :key="i" class="card sheet">
        <div v-if="multipleTables" class="title">
          <i class="skeleton" />
        </div>
        <div class="row head">
          <i v-for="column in 6" :key="column" class="skeleton" />
        </div>
        <div v-for="row in (multipleTables ? 3 : 7)" :key="row" class="row">
          <i v-for="column in 6" :key="column" class="skeleton" />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.placeholder { display: grid; gap: var(--gap); animation: appear .18s .12s both; }
@keyframes appear { from { opacity: 0; } }
i { display: block; height: 12px; }
.stack { display: grid; gap: var(--gap); }
.metrics { display: grid; gap: var(--gap); grid-template-columns: repeat(4, minmax(0, 1fr)); }
.metric div { display: flex; align-items: center; gap: 10px; }
.metric div i:first-child { width: 32px; height: 32px; border-radius: 9px; }
.metric div i + i { width: 50%; }
.metric > i { width: 47%; height: 30px; margin: 16px 0 10px; }
.metric > i:last-child { width: 72%; height: 12px; margin: 0; }
.quick, .tools { display: flex; gap: 4%; align-items: center; min-height: 32px; }
.quick i { width: min(28%, 180px); }
.tools i { width: 33%; height: var(--control-height); }
.heading i, .title i { width: min(46%, 190px); height: 17px; }
.chart { height: 280px; border-radius: 10px; }
.platform { margin-block: 24px; }
.platform i:first-child { width: 38%; margin-bottom: 12px; }
.platform i + i { height: 6px; }
.title { padding: 22px; }
.row { display: grid; grid-template-columns: 2fr 1.4fr repeat(4, 1fr); gap: 6%; padding: 22px; border-top: 1px solid var(--line); }
.head { background: var(--surface-soft); padding-block: 14px; }
.row:nth-child(even) i:nth-child(odd), .row:nth-child(odd) i:nth-child(even) { width: 76%; }
@media (max-width: 770px) {
  .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .row { grid-template-columns: 2fr 1.4fr 1fr; }
  .row i:nth-child(n+4) { display: none; }
}
@media (max-width: 520px) {
  .metric > i { margin-block: 10px; height: 24px; }
  .metric div i:first-child { width: 26px; height: 26px; }
  .quick { align-items: start; flex-direction: column; padding: 12px 6px; gap: 20px; }
  .quick i { width: 52%; }
  .quick i:nth-child(2) { width: 60%; }
  .chart { height: 236px; }
  .tools { display: grid; gap: 10px; }
  .tools i { width: 100%; }
}
</style>

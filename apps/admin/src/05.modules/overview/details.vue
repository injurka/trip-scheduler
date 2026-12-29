<script setup lang="ts">
import type { overviewMetrics } from './metrics'
import { num } from '~/01.shared/lib/format'
import { KitSparkline } from '~/02.kit'
import MetricChange from './metric-change.vue'

defineProps<{ metrics: ReturnType<typeof overviewMetrics> }>()
</script>

<template>
  <section v-if="metrics.audience.length" class="card rolling">
    <div>
      <h2>Активная аудитория</h2>
      <small>Уникальные посетители с просмотром за указанный срок до конца периода</small>
    </div>
    <div v-for="item in metrics.audience" :key="item.key" class="window">
      <small>{{ item.title }}</small>
      <strong>{{ item.current === null ? '—' : num(item.current) }}</strong>
      <MetricChange v-if="item.delta" :delta="item.delta" />
      <small v-else-if="item.current === null">Неполная история</small>
      <small v-else>Нет сравнения</small>
    </div>
  </section>
  <section v-if="metrics.details.length" class="card details">
    <h2>За период</h2>
    <dl>
      <div v-for="item in metrics.details" :key="item.key">
        <dt>{{ item.title }}</dt>
        <dd>
          <strong>{{ item.value }}</strong>
          <KitSparkline
            v-if="item.sparkline && item.sparkline.length > 1"
            :label="`Динамика показателя «${item.title}»`" :values="item.sparkline"
          />
        </dd>
        <dd v-if="item.delta">
          <MetricChange :delta="item.delta" />
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.rolling { display: flex; align-items: center; gap: var(--gap); }
.rolling > div:first-child { flex: 2; }
.window { flex: 1; min-width: 0; border-left: 1px solid var(--line); padding-left: var(--gap); }
strong { display: block; font-size: 21px; line-height: 1.25; letter-spacing: -.025em; overflow-wrap: anywhere; }
.window strong { margin: 4px 0; }
.details { container-type: inline-size; }
dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(22%, 1fr)); gap: 14px var(--gap); margin-top: 12px; }
dl > div { min-width: 0; border-top: 1px solid var(--line); padding-top: 10px; }
dt { color: var(--muted); font-size: 13px; }
dd { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 4px; font-weight: 400; }
.spark { flex: 1 1 42px; max-width: 68px; height: 20px; }
@media (max-width: 770px) {
  .rolling { flex-wrap: wrap; align-items: flex-start; }
  .rolling > div:first-child { flex: 0 0 100%; }
  .window { border: 0; padding: 0; }
}
@container (max-width: 700px) {
  dl { grid-template-columns: repeat(auto-fit, minmax(42%, 1fr)); }
}
@media (max-width: 520px) {
  strong { font-size: 18px; }
  .window { overflow-wrap: anywhere; }
}
</style>

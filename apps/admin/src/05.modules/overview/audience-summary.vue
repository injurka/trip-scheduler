<script setup lang="ts">
import type { Highlight, Primary } from './metrics'
import people from '@iconify-icons/mdi/account-group-outline'
import alert from '@iconify-icons/mdi/alert-circle-outline'
import right from '@iconify-icons/mdi/chevron-right'
import speed from '@iconify-icons/mdi/lightning-bolt-outline'
import pulse from '@iconify-icons/mdi/pulse'
import { Icon } from '@iconify/vue'
import { KitButton, KitSparkline, vTooltip } from '~/02.kit'
import MetricChange from './metric-change.vue'
import { primary } from './metrics'

defineProps<{ items: Highlight[] }>()
const emit = defineEmits<{ directory: [], visitors: [], errors: [], performance: [] }>()
const links = {
  visitors: { icon: people, hint: 'Открыть список всех посетителей', open: () => emit('directory') },
  active: { icon: pulse, hint: 'Показать активных посетителей', open: () => emit('visitors') },
  errors: { icon: alert, hint: 'Показать ошибки клиента и API в журнале', open: () => emit('errors') },
  readyP95: { icon: speed, hint: 'Открыть отчёт о производительности', open: () => emit('performance') },
} satisfies Record<Primary, unknown>
</script>

<template>
  <div class="highlights" role="group" aria-label="Главные показатели">
    <KitButton
      v-for="item in items" :key="item.key" v-tooltip="links[item.key].hint" class="card highlight"
      :class="item.key" @click="links[item.key].open"
    >
      <span class="caption">
        <span class="symbol"><Icon :icon="links[item.key].icon" /></span>
        {{ primary[item.key] }}
        <Icon class="arrow" :icon="right" />
      </span>
      <span class="value">
        <strong>{{ item.value }}</strong>
        <KitSparkline
          v-if="item.sparkline && item.sparkline.length > 1"
          :label="`Динамика показателя «${primary[item.key]}»`" :values="item.sparkline"
        />
      </span>
      <small>{{ item.detail }}</small>
      <MetricChange v-if="item.delta" :delta="item.delta" />
    </KitButton>
  </div>
</template>

<style scoped>
.highlights { display: flex; flex-wrap: wrap; gap: var(--gap); container-type: inline-size; }
.highlight.card {
  --tone: var(--accent);
  --wash: color-mix(in srgb, var(--tone) 12%, var(--surface));
  display: flex;
  flex: 1 1 21%;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  min-width: 0;
  gap: 6px;
  padding: 16px 18px;
  font-size: 14px;
  font-weight: 400;
  text-align: left;
  overflow-wrap: anywhere;
  color: var(--ink);
  background-image: radial-gradient(ellipse 85% 130% at 112% -28%, var(--wash), transparent);
  border-radius: 16px;
  border-color: var(--line);
  box-shadow: var(--shadow);
}
.highlight.active { --tone: var(--success); }
.highlight.errors { --tone: var(--danger); }
.highlight.readyP95 { --tone: var(--blue); }
.caption, .value { display: flex; align-items: center; gap: 9px; }
.caption { font-weight: 550; }
.highlight > small { text-wrap: pretty; }
.symbol { display: grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: 10px; background: var(--wash); color: var(--tone); }
.arrow { margin-left: auto; font-size: 17px; color: var(--muted); transition: transform .18s var(--ease); }
.value { justify-content: space-between; flex-wrap: wrap; margin-top: 5px; }
.value strong { font-size: clamp(24px, 2.3vw, 36px); line-height: 1.18; letter-spacing: -.045em; font-weight: 650; }
.value .spark { flex: 1 1 40px; max-width: 40%; color: var(--tone); }
.delta { margin-top: auto; padding-top: 3px; }
@media (hover: hover) {
  .highlight:hover .arrow { color: var(--link); transform: translateX(2px); }
}
@container (max-width: 780px) {
  .highlight.card { flex-basis: 42%; }
}
@media (max-width: 520px) {
  .highlight.card { padding: 13px; font-size: 13px; }
  .caption { gap: 5px; }
  .symbol { width: 23px; height: 23px; border-radius: 7px; }
  .symbol svg { font-size: 16px; }
  .value { gap: 4px; }
  .value strong { font-size: clamp(20px, 6vw, 24px); }
}
@media (max-width: 380px) {
  .highlight.card { padding: 11px; }
  .caption .symbol { display: none; }
}
</style>

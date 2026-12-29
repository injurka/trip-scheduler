<script setup lang="ts">
import type { Period, ReportFreshness } from '@injurka/trip-contract/admin'
import reload from '@iconify-icons/mdi/refresh'
import { Icon } from '@iconify/vue'
import { KitButton, KitSegments, KitSwitch, vTooltip } from '~/02.kit'
import ReportStatus from './report-status.vue'

defineProps<{ title: string, updated: string, loading: boolean, seconds: number, custom: boolean, settings: boolean, failed: boolean, freshness?: ReportFreshness }>()
const emit = defineEmits<{ refresh: [], period: [value: number] }>()
const days = defineModel<Period>('days', { required: true })
const live = defineModel<boolean>('live', { required: true })
const periods = [
  { value: 1, label: 'Сегодня' },
  { value: 7, label: '7 дней' },
  { value: 30, label: '30 дней' },
  { value: 90, label: '90 дней' },
] as const
</script>

<template>
  <header class="toolbar">
    <div class="tools" :class="{ settings }">
      <h1 :key="title" class="report-enter">
        {{ title }}
      </h1>
      <ReportStatus class="report-status" :updated="updated" :loading="loading" :failed="failed" :freshness="freshness" />
      <KitSwitch v-if="!settings" v-model="live" class="live" :label="seconds === 60 ? 'Каждую минуту' : seconds < 60 ? 'Каждые 30 с' : `Каждые ${seconds / 60} мин`" />
      <div class="period">
        <KitSegments v-if="!settings" :model-value="custom ? 0 : days" label="Период" :options="periods" @update:model-value="emit('period', $event)" />
        <KitButton v-tooltip icon-only :busy="loading" aria-label="Обновить" @click="emit('refresh')">
          <Icon :class="{ spin: loading }" :icon="reload" />
        </KitButton>
      </div>
    </div>
  </header>
</template>

<style scoped>
.toolbar { container-type: inline-size; padding-bottom: 4px; }
.tools {
  display: grid;
  align-items: center;
  grid-template-columns: 1fr auto auto;
  grid-template-areas: 'title live period' 'status live period';
  gap: 1px 18px;
}
h1 { grid-area: title; min-width: 0; overflow-wrap: anywhere; }
.report-status { grid-area: status; }
.live { grid-area: live; justify-self: end; }
.period { grid-area: period; display: flex; gap: 10px; align-items: center; }
.period .segments { flex: 1; }
.spin { animation: spin 1s linear infinite; color: var(--accent); }
@keyframes spin { to { transform: rotate(360deg); } }
@container (min-width: 720px) and (max-width: 860px) {
  h1 { font-size: 24px; }
  .tools { column-gap: 12px; }
  .period { --segment-padding: clamp(6px, 6cqi - 37px, 10px); }
}
@container (width < 720px) {
  .tools {
    grid-template-columns: 1fr auto;
    grid-template-areas: 'title live' 'status live' 'period period';
  }
  .period { margin-top: 8px; justify-self: start; }
}
@container (max-width: 560px) {
  .tools { grid-template-areas: 'title title' 'status live' 'period period'; gap: 2px 6px; }
  .period { margin-top: 1px; justify-self: stretch; gap: 8px; }
  .live { min-height: 36px; }
}
@container (max-width: 340px) {
  .live { font-size: 12px; gap: 6px; }
  .period { --segment-padding: 3px; --segment-size: 11px; }
}
.settings { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'title period' 'status period'; }
@media (min-width: 601px) and (max-width: 1120px) {
  h1 { display: none; }
  .toolbar { padding: 0; }
  .tools { grid-template-areas: 'status live period'; }
  .settings { grid-template-areas: 'status period'; }
  @container (width < 720px) {
    .tools:not(.settings) { grid-template-areas: 'status live' 'period period'; }
    .period { margin-top: 0; }
  }
}
@media (max-width: 600px) {
  h1 { display: none; }
  .tools { grid-template-areas: 'status live' 'period period'; gap: 2px 6px; }
  .settings { grid-template-areas: 'status period'; }
  .period { margin-top: 0; justify-self: stretch; }
  .live { min-height: 36px; }
  .toolbar { padding: 0; }
}
</style>

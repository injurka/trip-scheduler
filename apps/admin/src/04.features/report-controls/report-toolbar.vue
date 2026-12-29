<script setup lang="ts">
import type { Period } from '@injurka/trip-contract/admin'
import reload from '@iconify-icons/mdi/refresh'
import { Icon } from '@iconify/vue'
import { KitButton, KitSegments, KitSwitch, vTooltip } from '~/02.kit'

defineProps<{ title: string, updated: string, loading: boolean, seconds: number, custom: boolean }>()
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
    <div class="tools">
      <h1 :key="title" class="report-enter">
        {{ title }}
      </h1>
      <p role="status" :class="{ syncing: loading, current: updated }">
        {{ loading ? 'Обновление…' : updated ? `Обновлено в ${updated} UTC` : 'Время в UTC' }}
      </p>
      <KitSwitch v-model="live" class="live" :label="seconds === 60 ? 'Каждую минуту' : seconds < 60 ? 'Каждые 30 с' : `Каждые ${seconds / 60} мин`" />
      <div class="period">
        <KitSegments :model-value="custom ? 0 : days" label="Период" :options="periods" @update:model-value="emit('period', $event)" />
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
  gap: 5px 20px;
}
h1 { grid-area: title; }
p { grid-area: status; font-size: 12px; display: flex; align-items: center; gap: 7px; }
p::before { content: ''; width: 7px; height: 7px; background: var(--fg-tertiary-color); border-radius: 50%; }
.current::before { background: var(--success); }
.syncing::before { background: var(--blue); animation: pulse 1.2s ease-in-out infinite; }
.live { grid-area: live; justify-self: end; }
.period { grid-area: period; display: flex; gap: 10px; align-items: center; }
.period .segments { flex: 1; }
.spin { animation: spin 1s linear infinite; color: var(--accent); }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes pulse { 50% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--blue) 16%, transparent); } }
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
  p { font-size: 11px; }
  p::before { display: none; }
  .live { font-size: 12px; gap: 6px; }
  .period { --segment-padding: 3px; --segment-size: 11px; }
}
</style>

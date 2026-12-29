<script setup lang="ts">
import type { PerformanceReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import { num, size } from '~/01.shared/lib/format'
import { KitButton, Tiles } from '~/02.kit'

const props = defineProps<{ report: PerformanceReport }>()
const emit = defineEmits<{ journal: [EventFilter], api: [files: boolean] }>()
const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 })
const tiles = computed(() => {
  const { network, layoutShift } = props.report
  const cls = layoutShift?.p75
  const rps = network?.rps
  const rate = rps !== undefined && rps > 0 && rps < 0.0001 ? '< 0,0001' : decimal.format(rps ?? 0)
  return [
    { title: 'Операции API', action: () => emit('api', false), value: network ? num(network.requests) : '—', detail: network ? `${rate} в секунду за период` : 'Нет данных' },
    { title: 'Сбои сети', action: () => emit('journal', { source: 'client', operation: 'network.error' }), value: network ? num(network.failures) : '—', detail: network ? `Тайм-ауты клиента и API · ${num(network.timeouts)}` : 'Нет данных', color: 'sand' },
    { title: 'Загрузки файлов', action: () => emit('api', true), value: size(network?.bytes ?? null), detail: 'Включая отдельные части', color: 'blue' },
    { title: 'Смещение · CLS p75', action: () => emit('journal', { source: 'client', operation: 'page.cls' }), value: cls == null ? '—' : decimal.format(cls), detail: `Замеры · ${num(layoutShift?.hits ?? 0)}`, color: 'plum' },
  ]
})
</script>

<template>
  <Tiles :items="tiles" />
  <div v-if="report.network?.failures || report.layoutShift?.hits" class="journal-links">
    <KitButton v-if="report.network?.failures" variant="ghost" @click="$emit('journal', { source: 'client', operation: 'network.error' })">
      Ошибки сети в журнале
    </KitButton>
    <KitButton v-if="report.layoutShift?.hits" variant="ghost" @click="$emit('journal', { source: 'client', operation: 'page.cls' })">
      Замеры CLS в журнале
    </KitButton>
  </div>
</template>

<style scoped>
.journal-links { display: flex; flex-wrap: wrap; gap: 4px; margin-block: -6px; }
.journal-links button { color: var(--link); padding-inline: 8px; }
</style>

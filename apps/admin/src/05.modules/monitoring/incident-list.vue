<script setup lang="ts">
import type { IncidentsReport, MonitoringCommand } from '@injurka/trip-contract/admin'
import { computed, ref, watch } from 'vue'
import { date } from '~/01.shared/lib/format'
import { KitEmptyState, KitSegments, Pagination } from '~/02.kit'
import { alertInfo, alertValue, deliveries } from '~/03.domain/monitoring'
import { useViewOption } from '~/03.domain/preferences/view-options'
import CloseIncident from '~/04.features/monitoring/close-incident.vue'

const props = defineProps<{ report: IncidentsReport, pending: boolean }>()
defineEmits<{ command: [MonitoringCommand] }>()
const closeReason = { admin: 'Закрыт вручную', recovery: 'Восстановление', disabled: 'Правило отключено' }
const options = [
  { value: 'all', label: 'Все' },
  { value: 'open', label: 'Открытые' },
  { value: 'closed', label: 'Закрытые' },
] as const
const filter = useViewOption<typeof options[number]['value']>('filter', 'all', options.map(item => item.value))
const page = ref(1)
const pageSize = 20
const rows = computed(() => props.report.items.filter(item => filter.value === 'all' || (filter.value === 'closed') === Boolean(item.closedAt)))
const items = computed(() => rows.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch(filter, () => {
  page.value = 1
})
watch(rows, () => {
  page.value = Math.min(page.value, Math.ceil(rows.value.length / pageSize) || 1)
})
</script>

<template>
  <section class="card sheet">
    <div class="heading">
      <h2>История инцидентов</h2>
      <KitSegments v-model="filter" :options="options" label="Состояние инцидента" />
    </div>
    <div v-if="items.length" class="table-wrap">
      <table class="records stats">
        <thead>
          <tr><th>Правило</th><th>Порог</th><th>Последнее / пик</th><th>Время, UTC</th><th>Telegram</th><th>Состояние</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in items" :key="row.id">
            <td>
              <b>{{ alertInfo[row.metric].title }}</b>
              <small>№{{ row.id }}{{ row.detail ? ` · ${row.detail}` : '' }}</small>
            </td>
            <td data-label="Порог">
              {{ alertValue(row.metric, row.threshold) }}
            </td>
            <td data-label="Последнее / пик">
              {{ alertValue(row.metric, row.value) }}
              <small>{{ alertValue(row.metric, row.peak) }}</small>
            </td>
            <td data-label="Время, UTC">
              {{ date(row.openedAt) }}
              <small>Последнее {{ date(row.lastSeen) }}</small>
            </td>
            <td data-label="Telegram" :class="{ danger: row.delivery === 'failed' }">
              {{ deliveries[row.delivery] }}
            </td>
            <td data-label="Состояние">
              <template v-if="row.closedAt && row.closedBy">
                {{ closeReason[row.closedBy] }}
                <small>{{ date(row.closedAt) }}</small>
              </template>
              <div v-else class="open">
                <b class="danger">Открыт</b>
                <CloseIncident :incident="row" :pending="pending" @command="$emit('command', $event)" />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      {{ filter === 'all' ? 'За период инцидентов нет' : 'Инцидентов с таким состоянием нет' }}
    </KitEmptyState>
    <Pagination :page="page" :more="rows.length > page * pageSize" @previous="page--" @next="page++" />
  </section>
</template>

<style scoped>
td:first-child { white-space: normal; overflow-wrap: anywhere; min-width: 130px; max-width: 270px; }
.open { display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
@media (max-width: 700px) {
  td:first-child { max-width: none; }
  .open { justify-content: flex-start; }
}
</style>

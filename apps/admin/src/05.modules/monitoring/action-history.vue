<script setup lang="ts">
import type { AdminAction, AdminChange } from '@injurka/trip-contract/admin'
import { computed, ref, watch } from 'vue'
import { date } from '~/01.shared/lib/format'
import { KitEmptyState, Pagination } from '~/02.kit'
import { alertInfo, alertValue } from '~/03.domain/monitoring'

const props = defineProps<{ items: AdminAction[], more?: boolean }>()
const page = ref(1)
const size = 10
const rows = computed(() => props.items.slice((page.value - 1) * size, page.value * size))
watch(() => props.items, () => {
  page.value = Math.min(page.value, Math.ceil(props.items.length / size) || 1)
})
const states = { new: 'Новая', investigating: 'В работе', resolved: 'Исправлена', ignored: 'Игнорируется' }
const incidentActions = { takeIncident: 'Взято в работу', closeIncident: 'Закрыто вручную', commentIncident: 'Комментарий' }

function describe(change: AdminChange) {
  if (change.kind === 'issue')
    return `${change.operation} · событие №${change.eventId} · ${states[change.before]} → ${states[change.after]}`
  const title = alertInfo[change.metric].title
  if (change.kind !== 'rule')
    return `${title} · №${change.id} · ${incidentActions[change.kind]}`
  const { before, after, metric } = change
  const changes = []
  if (before.threshold !== after.threshold)
    changes.push(`${alertValue(metric, before.threshold)} → ${alertValue(metric, after.threshold)}`)
  if (before.enabled !== after.enabled)
    changes.push(after.enabled ? 'Включено' : 'Отключено')
  if (before.telegram !== after.telegram)
    changes.push(after.telegram ? 'Telegram включён' : 'Telegram отключён')
  return [title, ...changes].join(' · ')
}
</script>

<template>
  <section class="card sheet">
    <h2>История действий администраторов</h2>
    <div v-if="rows.length" class="table-wrap">
      <table data-table-id="admin-actions" class="records">
        <thead>
          <tr><th>Время, UTC</th><th>Администратор</th><th>Изменение</th><th>Комментарий</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id">
            <td>{{ date(row.time) }}</td>
            <td data-label="Администратор">
              {{ row.admin }}
            </td>
            <td data-label="Изменение">
              {{ describe(row.change) }}
            </td>
            <td data-label="Комментарий">
              {{ row.reason || '—' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      За период нет записей об изменении правил, статусов ошибок и инцидентов
    </KitEmptyState>
    <Pagination :page="page" :more="items.length > page * size" @previous="page--" @next="page++" />
    <p v-if="more" class="note">
      Показаны последние 200 действий. Сократите период для поиска более ранних записей.
    </p>
  </section>
</template>

<style scoped>
td, th { text-align: left; }
td:not(:first-child) { white-space: normal; overflow-wrap: anywhere; }
@media (min-width: 701px) {
  td:nth-child(2) { width: 20%; }
  td:nth-child(3) { width: 38%; }
}
.note { padding: 14px; }
</style>

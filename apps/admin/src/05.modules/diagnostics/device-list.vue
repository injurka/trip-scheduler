<script setup lang="ts">
import type { SyncReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState } from '~/02.kit'
import { actor, label } from '~/03.domain/telemetry'

const props = defineProps<{ report: SyncReport }>()
defineEmits<{ journal: [EventFilter] }>()
function minutes(at: string) {
  return Math.max(0, Math.floor((Date.parse(props.report.asOf!) - Date.parse(at)) / 60000))
}
function age(at: string) {
  const value = minutes(at)
  return value >= 1440 ? `${Math.floor(value / 1440)} дн.` : value >= 60 ? `${Math.floor(value / 60)} ч` : `${value} мин`
}
const reasons: Record<string, string> = {
  auth: 'Авторизация',
  conflict: 'Конфликт данных',
  download: 'Загрузка',
  gps: 'GPS',
  manual: 'Вручную',
  native: 'Фоновая служба',
  network: 'Сеть',
  partial: 'Часть точек не подтверждена',
  quota: 'Недостаточно места',
  read: 'Чтение',
  storage: 'Хранилище',
  write: 'Запись',
}
</script>

<template>
  <section class="card sheet">
    <div class="heading">
      <h2>Устройства</h2>
      <small>Показано {{ num(report.devices.length) }} из {{ num(report.totals.devices) }}</small>
    </div>
    <div v-if="report.devices.length" class="table-wrap">
      <table data-table-id="devices" class="records stats">
        <thead>
          <tr><th>Устройство</th><th>Очередь GPS</th><th>Сбои</th><th>Повторы</th><th>Успех, UTC</th><th>Последнее событие, UTC</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in report.devices" :key="[row.userId, row.guestId, row.deviceId].join(':')">
            <td>
              <KitButton variant="ghost" :aria-label="`Журнал посетителя · ${row.deviceId.slice(0, 8)}`" @click="$emit('journal', { actor: actor(row) })">
                {{ label(row.platform) }} · {{ row.deviceId.slice(0, 8) }}
              </KitButton>
              <small>{{ row.release ?? 'Версия неизвестна' }} · БД {{ row.dbVersion ?? '—' }}</small>
            </td>
            <td data-label="Очередь GPS">
              {{ row.queueSize === null ? '—' : num(row.queueSize) }}
              <small v-if="row.previousQueue != null && row.queueSize != null && row.queueSize > row.previousQueue" class="danger">Рост на {{ num(row.queueSize - row.previousQueue) }}</small>
              <small v-if="row.queueAt && report.asOf" :class="{ danger: minutes(row.queueAt) >= 60 }">
                {{ minutes(row.queueAt) >= 60 ? 'Старый снимок' : 'Снимок' }} · {{ age(row.queueAt) }}
              </small>
            </td>
            <td data-label="Сбои" :class="{ danger: row.failures }">
              {{ num(row.failures) }}
            </td>
            <td data-label="Повторы">
              {{ num(row.retries) }}
              <small>Восстановления · {{ num(row.recovered) }}</small>
            </td>
            <td data-label="Успех, UTC">
              {{ row.lastSyncAt ? date(row.lastSyncAt) : '—' }}
              <small v-if="row.lastSyncAt && report.asOf">Прошло {{ age(row.lastSyncAt) }}</small>
            </td>
            <td data-label="Последнее событие, UTC">
              {{ label(row.operation) }}
              <small>{{ date(row.lastSeen) }} · {{ row.code ? reasons[row.code] ?? row.code : '—' }}</small>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      Устройства ещё не передали сведения об очереди или работе офлайн
    </KitEmptyState>
  </section>
</template>

<style scoped>
td button { color: var(--link); padding-inline: 0; }
</style>

<script setup lang="ts">
import type { EventRow, Events } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { date, ms, size } from '~/01.shared/lib/format'
import { KitEmptyState, Pagination, vTooltip } from '~/02.kit'
import { actor, label, sources } from '~/03.domain/telemetry'

defineProps<{ report: Events, page: number }>()
const emit = defineEmits<{ focus: [EventFilter], change: [EventFilter], previous: [], next: [number] }>()

function onlySession(row: EventRow) {
  if (row.sessionId && actor(row))
    emit('focus', { actor: actor(row), sessionId: row.sessionId })
}
</script>

<template>
  <section class="card sheet">
    <div class="table-wrap">
      <table class="records">
        <thead><tr><th>Время, UTC</th><th>Событие</th><th>Источник</th><th>Посетитель</th><th>Сессия</th><th>Результат</th><th>Длительность</th><th>Объём</th></tr></thead>
        <tbody>
          <tr v-for="row in report.items" :key="row.id">
            <td>{{ date(row.occurredAt ?? row.createdAt) }}<small>№ {{ row.id }}</small></td>
            <td>
              <button v-tooltip="row.operation" class="link" @click="emit('change', { operation: row.operation, screen: row.screen ?? undefined })">
                {{ label(row.operation) }}
              </button>
              <small v-if="row.screen">{{ label(row.screen) }}</small>
            </td>
            <td><span class="badge" :class="row.source">{{ sources[row.source] }}</span><small v-if="row.platform">{{ label(row.platform) }} {{ row.release }}</small></td>
            <td data-label="Посетитель">
              <button v-if="row.userId || row.guestId" v-tooltip="row.userId || row.guestId || ''" class="link" @click="emit('focus', { actor: actor(row) })">
                {{ row.userId ? 'Аккаунт' : 'Гость' }} · {{ (row.userId || row.guestId)?.slice(0, 8) }}
              </button>
              <span v-else>Без ID</span>
            </td>
            <td data-label="Сессия">
              <button v-if="row.sessionId && actor(row)" v-tooltip="row.sessionId" class="link" @click="onlySession(row)">
                {{ row.sessionId.slice(0, 8) }}
              </button>
              <span v-else>—</span>
            </td>
            <td :class="{ danger: row.failed }">
              <span class="result">{{ row.status ?? (row.failed ? 'Ошибка' : 'OK') }}</span><small v-if="row.code">{{ row.code }}</small>
            </td>
            <td data-label="Длительность">
              {{ ms(row.durationMs) }}
            </td>
            <td data-label="Объём">
              {{ size(row.bytes) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-if="!report.items.length">
      Событий с такими параметрами нет
    </KitEmptyState>
    <Pagination :page="page" :more="report.more" @next="emit('next', report.items[report.items.length - 1].id)" @previous="emit('previous')" />
  </section>
</template>

<style scoped>
.badge { display: inline-block; background: var(--accent-soft); color: var(--link); border-radius: 6px; padding: 2px 7px; font-size: 12px; }
.badge.trpc { background: var(--bg-info-color); color: color-mix(in srgb, var(--blue) 55%, var(--ink)); }
.badge.http { background: var(--bg-warning-color); color: color-mix(in srgb, var(--sand) 42%, var(--ink)); }
th:nth-child(2), td:nth-child(2) { text-align: left; }
.result {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--link);
  font-weight: 580;
}
.result::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.danger .result { color: var(--danger-text); }
@media (max-width: 700px) {
  tr { grid-template-columns: 1.15fr 1fr; }
  td:first-child { grid-column: span 2; display: flex; gap: 8px; align-items: center; color: var(--muted); font-size: 12px; }
  td:first-child small { margin: 0; }
  td:nth-child(2) { grid-column: span 2; font-size: 15px; }
  td:nth-child(3), td:nth-child(6) { display: flex; align-items: center; gap: 6px; overflow-wrap: anywhere; }
  td:nth-child(6) { grid-area: 3 / 2; }
  td:nth-child(7), td:last-child { font-weight: 520; }
  td small { overflow-wrap: anywhere; }
}
</style>

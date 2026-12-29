<script setup lang="ts">
import type { EventRow, Events } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import { date, ms, size } from '~/01.shared/lib/format'
import { KitEmptyState, Pagination, vTooltip } from '~/02.kit'
import { actor, label, sources } from '~/03.domain/telemetry'

const props = defineProps<{ report: Events, page: number, fromLink: boolean }>()
const emit = defineEmits<{ focus: [EventFilter], change: [EventFilter], previous: [], next: [number], first: [] }>()
const hasBytes = computed(() => props.report.items.some(row => row.bytes != null))

function onlySession(row: EventRow) {
  if (row.sessionId && actor(row))
    emit('focus', { actor: actor(row), sessionId: row.sessionId })
}
function visitorName(row: EventRow) {
  if (!row.userId)
    return 'Гость'
  const visitor = props.report.visitor
  return visitor?.userId === row.userId && visitor.name ? visitor.name : 'Аккаунт'
}
</script>

<template>
  <section class="card sheet">
    <div class="table-wrap">
      <table class="records">
        <thead>
          <tr>
            <th>Время, UTC</th><th>Событие</th><th>Источник</th><th>Посетитель</th><th>Сессия</th><th>Результат</th><th>Длительность</th>
            <th v-tooltip="'Размер результата tRPC в JSON или HTML-страницы до сжатия. Для загрузок — размер файла или его части. Прочерк означает, что замера нет.'" :hidden="!hasBytes">
              Объём
            </th>
          </tr>
        </thead>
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
                <span class="visitor-name">{{ visitorName(row) }}</span> · {{ (row.userId || row.guestId)?.slice(0, 8) }}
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
            <td v-if="hasBytes" data-label="Объём">
              {{ size(row.bytes) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-if="!report.items.length">
      Событий с такими параметрами нет
    </KitEmptyState>
    <Pagination
      :page="page" :from-link="fromLink" :more="report.more"
      @first="emit('first')" @next="emit('next', report.items[report.items.length - 1].id)" @previous="emit('previous')"
    />
  </section>
</template>

<style scoped>
.visitor-name { min-width: 0; max-width: 140px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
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

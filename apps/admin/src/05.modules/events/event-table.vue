<script setup lang="ts">
import type { EventRow, Events } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import minus from '@iconify-icons/mdi/minus'
import plus from '@iconify-icons/mdi/plus'
import { Icon } from '@iconify/vue'
import { computed, ref, watch } from 'vue'
import { date, ms, size } from '~/01.shared/lib/format'
import { KitEmptyState, Pagination, vTooltip } from '~/02.kit'
import { actor, label, sources } from '~/03.domain/telemetry'

const props = defineProps<{ report: Events, page: number, fromLink: boolean }>()
const emit = defineEmits<{ change: [EventFilter], previous: [], next: [number], first: [] }>()
const hasBytes = computed(() => props.report.items.some(row => row.bytes != null))

const expanded = ref(new Set<number>())
function toggle(id: number) {
  if (expanded.value.has(id))
    expanded.value.delete(id)
  else
    expanded.value.add(id)
}
watch(() => props.report.items, (items) => {
  const visible = new Set(items.map(item => item.id))
  for (const id of expanded.value) {
    if (!visible.has(id))
      expanded.value.delete(id)
  }
})

function onlySession(row: EventRow) {
  if (row.sessionId && actor(row))
    emit('change', { actor: actor(row), sessionId: row.sessionId })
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
      <table data-table-id="journal" aria-label="Журнал событий" data-table-primary class="records">
        <thead>
          <tr>
            <th>Время, UTC</th><th>Событие</th><th>Источник</th><th>Посетитель</th><th>Сессия</th><th>Результат</th><th>Длительность</th>
            <th v-tooltip="'Размер результата tRPC в JSON или HTML-страницы до сжатия. Для загрузок — размер файла или его части. Прочерк означает, что замера нет.'" :hidden="!hasBytes">
              Объём
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in report.items" :key="row.id" :class="{ expanded: expanded.has(row.id) }">
            <td class="stamp">
              <button
                type="button" class="details" data-csv-ignore :aria-label="`Подробности события №${row.id}`"
                :aria-expanded="expanded.has(row.id)" @click="toggle(row.id)"
              >
                <Icon :icon="expanded.has(row.id) ? minus : plus" />
              </button>
              <time :datetime="row.occurredAt ?? row.createdAt">{{ date(row.occurredAt ?? row.createdAt) }}</time>
              <small>№ {{ row.id }}</small>
            </td>
            <td class="event">
              <button v-tooltip="row.operation" class="link" @click="emit('change', { operation: row.operation, screen: row.screen ?? undefined })">
                {{ label(row.operation) }}
              </button>
              <small v-if="row.screen">{{ label(row.screen) }}</small>
            </td>
            <td class="source extra">
              <span class="badge" :class="row.source">{{ sources[row.source] }}</span>
              <small v-if="row.platform || row.release">{{ [row.platform && label(row.platform), row.release].filter(Boolean).join(' · ') }}</small>
            </td>
            <td class="extra visitor" data-label="Посетитель">
              <button v-if="row.userId || row.guestId" v-tooltip="row.userId || row.guestId || ''" class="link" @click="emit('change', { actor: actor(row) })">
                <span class="visitor-name">{{ visitorName(row) }}</span> · {{ (row.userId || row.guestId)?.slice(0, 8) }}
              </button>
              <span v-else>Без ID</span>
            </td>
            <td class="extra session" data-label="Сессия">
              <button v-if="row.sessionId && actor(row)" v-tooltip="row.sessionId" class="link" @click="onlySession(row)">
                {{ row.sessionId.slice(0, 8) }}
              </button>
              <span v-else>—</span>
            </td>
            <td class="outcome" :class="{ danger: row.failed }">
              <span class="result">{{ row.status ?? (row.failed ? 'Ошибка' : 'OK') }}</span><small v-if="row.code">{{ row.code }}</small>
            </td>
            <td class="duration" data-label="Длительность">
              {{ ms(row.durationMs) }}
            </td>
            <td v-if="hasBytes" class="extra bytes" data-label="Объём">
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
.details { display: none; }
.event, .source, .outcome { white-space: normal; overflow-wrap: anywhere; }
.event .link { max-width: 100%; overflow-wrap: anywhere; }
@container (width <= 1050px) {
  .records td, .records th { padding-inline: 8px; }
  .stamp, .records th { white-space: normal; }
  .visitor-name { max-width: 82px; }
}
@container (width <= 780px) {
  .records, .records tbody { display: block; white-space: normal; }
  thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .records tr {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(78px, .75fr);
    grid-template-areas: 'event outcome' 'stamp duration' 'source bytes' 'visitor session';
    align-items: center;
    gap: 5px 10px;
    padding: 14px;
  }
  tr + tr { border-top: 1px solid var(--line); }
  .records tr td { padding: 0; border: 0; min-width: 0; text-align: left; }
  .records tr .outcome, .records tr .duration, .records tr .bytes, .records tr .session { text-align: right; }
  .records tr [data-label]::before { display: none; }
  .stamp { grid-area: stamp; color: var(--muted); font-size: 12px; }
  .stamp small { display: inline-block; margin: 0 0 0 6px; }
  .event { grid-area: event; font-size: 14px; }
  .event .link { font-weight: 640; }
  .outcome { grid-area: outcome; }
  .outcome small, .event small { display: inline; margin-left: 5px; }
  .duration { grid-area: duration; font-size: 12px; color: var(--muted); }
  .source { grid-area: source; }
  .source small { display: inline; margin-left: 5px; }
  .bytes { grid-area: bytes; }
  .visitor { grid-area: visitor; }
  .session { grid-area: session; }
  .visitor .link { flex-wrap: wrap; gap: 2px 6px; }
  .visitor-name { max-width: 100%; }
  .records tr .session::before { content: attr(data-label); display: inline-block; color: var(--muted); font-size: 11px; margin-right: 5px; }
  .shell:not([data-density="comfortable"]) .records tr { padding: 10px 12px 10px 34px; row-gap: 3px; }
  .shell:not([data-density="comfortable"]) tr:not(.expanded) .extra,
  .shell:not([data-density="comfortable"]) tr:not(.expanded) .stamp small { display: none; }
  .shell:not([data-density="comfortable"]) tr:not(.expanded) { grid-template-areas: 'event outcome' 'stamp duration'; }
  .shell:not([data-density="comfortable"]) tr.expanded { background: var(--surface-soft); }
  .shell:not([data-density="comfortable"]) .details {
    display: flex;
    position: absolute;
    inset: 0;
    width: 100%;
    justify-content: flex-start;
    align-items: flex-start;
    padding: 15px 7px;
    color: var(--ink);
    outline-offset: -3px;
  }
  .shell:not([data-density="comfortable"]) .link { position: relative; }
}
</style>

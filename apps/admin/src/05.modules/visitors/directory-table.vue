<script setup lang="ts">
import type { Visitors } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import right from '@iconify-icons/mdi/timeline-clock-outline'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitEmptyState, Pagination, vTooltip } from '~/02.kit'
import { actor, label } from '~/03.domain/telemetry'
import VisitorAvatar from '~/04.features/visitors/avatar.vue'
import VisitorDevice from '~/04.features/visitors/device.vue'
import { languageName } from '~/04.features/visitors/environment'
import VisitorLocation from '~/04.features/visitors/location.vue'

const props = defineProps<{ report: Visitors, page: number }>()
const emit = defineEmits<{ sessions: [SessionFilter], page: [number], journal: [EventFilter] }>()
const hasGeo = computed(() => props.report.items.some(row => row.environment?.geo))
</script>

<template>
  <section class="card sheet">
    <div class="table-wrap">
      <table data-table-id="directory" class="records" :class="{ located: hasGeo }">
        <thead>
          <tr>
            <th>Посетитель</th><th>Устройство</th>
            <th :hidden="!hasGeo">
              Место по IP
            </th>
            <th>Часовой пояс и язык</th><th>Был в сети, UTC</th><th>Дни</th><th>Сессии</th><th>Просмотры</th><th>API</th><th>Ошибки</th><th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in report.items" :key="row.userId ? `u${row.userId}` : `g${row.guestId}`">
            <td>
              <button v-tooltip="row.userId || row.guestId || ''" class="link identity" @click="emit('sessions', { actor: actor(row) })">
                <VisitorAvatar class="picture" :visitor="row" />
                <strong>{{ row.userId ? row.name || 'Аккаунт' : 'Гость' }}</strong>
                <code>{{ row.userId || row.guestId }}</code>
              </button>
            </td>
            <td data-label="Устройство">
              <VisitorDevice v-if="row.environment" :environment="row.environment" />
              <template v-else>
                —
              </template>
            </td>
            <td :hidden="!hasGeo" data-label="Место по IP">
              <VisitorLocation v-if="row.environment?.geo" :geo="row.environment.geo" />
              <template v-else>
                —
              </template>
            </td>
            <td data-label="Часовой пояс и язык">
              {{ row.environment?.timeZone || '—' }}
              <small v-if="row.environment?.language">{{ languageName(row.environment.language) }}</small>
            </td>
            <td data-label="Был в сети, UTC">
              {{ date(row.lastSeen) }}
              <small v-if="row.environment?.screen" v-tooltip="`Экран · ${date(row.environment.observedAt)} UTC`">{{ label(row.environment.screen) }}</small>
            </td>
            <td data-label="Дни">
              {{ num(row.activeDays) }}
            </td>
            <td data-label="Сессии">
              {{ num(row.sessions) }}
            </td>
            <td data-label="Просмотры">
              {{ num(row.views) }}
            </td>
            <td data-label="API">
              {{ num(row.requests) }}
            </td>
            <td data-label="Ошибки" :class="{ danger: row.errors }">
              {{ num(row.errors) }}
            </td>
            <td>
              <button class="open" aria-label="Открыть журнал" @click="emit('journal', { actor: actor(row) })">
                <Icon :icon="right" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-if="!report.items.length">
      Посетителей с такими параметрами нет
    </KitEmptyState>
    <Pagination :more="report.more" :page="page" @next="emit('page', page + 1)" @previous="emit('page', page - 1)" />
  </section>
</template>

<style scoped>
.identity { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 11px; justify-content: start; width: clamp(155px, 100cqw - 870px, 300px); }
.located .identity { width: clamp(155px, 100cqw - 990px, 300px); }
.identity strong, .identity code { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.identity code { font-size: 11px; font-weight: 450; }
.picture { grid-row: span 2; }
th:nth-child(-n+4), td:nth-child(-n+4) { text-align: left; }
td:nth-child(4), td:nth-child(5) small { white-space: normal; overflow-wrap: anywhere; }
.open { height: 34px; width: 34px; color: var(--muted); background: var(--surface-soft); border-radius: 10px; }
.open:hover, .open:focus-visible { color: var(--link); background: var(--accent-soft); }
.open svg { transition: transform .18s; }
.open:hover svg { transform: translateX(2px); }
td:nth-child(2) { white-space: normal; min-width: 130px; }
@container (max-width: 1320px) {
  td, th { padding-inline: 10px; }
  th:nth-child(4) { white-space: normal; min-width: 124px; }
}
@container (max-width: 1040px) {
  .records, tbody { display: block; white-space: normal; }
  thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .records tr { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)) 40px; align-items: center; padding: 14px; gap: 12px 6px; }
  tr + tr { border-top: 1px solid var(--line); }
  .records tr td { padding: 0; border: 0; min-width: 0; text-align: left; }
  .records tr td[data-label] { align-self: start; }
  .records td[data-label]::before { content: attr(data-label); display: block; margin-bottom: 3px; font-size: clamp(10px, 2.8vw, 11px); font-weight: 430; color: var(--muted); }
  .records .identity { width: 100%; }
  .identity code { font-size: 10px; }
  td:first-child, td:nth-child(5) { grid-column: span 3; }
  td:nth-child(2), td:nth-child(3), td:nth-child(4), .located td:first-child, .located td:nth-child(5) { grid-column: span 2; }
  td:last-child { grid-area: 1 / -2; justify-self: end; }
  .records tr td:nth-child(n+6):not(:last-child) { grid-column: span 2; text-align: center; font-weight: 580; }
  .open { width: 40px; height: 40px; }
}
@container (max-width: 740px) {
  .records tr { grid-template-columns: repeat(10, minmax(0, 1fr)); }
  .records td:first-child { grid-column: 1 / -3; }
  .records td:last-child { grid-area: 1 / -3 / auto / -1; }
  .records td:nth-child(n+2):nth-child(-n+5) { grid-column: span 5; }
  .records:not(.located) td:nth-child(5) { grid-column: 1 / -1; }
}
@container (max-width: 350px) {
  .records tr { padding: 10px; gap: 9px 3px; grid-template-columns: repeat(4, minmax(0, 1fr)) repeat(2, minmax(0, 1.33fr)) repeat(4, minmax(0, 1fr)); }
  .records td[data-label]::before { font-size: 10px; }
}
</style>

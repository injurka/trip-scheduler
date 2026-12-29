<script setup lang="ts">
import type { Visitors } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import user from '@iconify-icons/mdi/account-outline'
import right from '@iconify-icons/mdi/chevron-right'
import guest from '@iconify-icons/mdi/incognito'
import { Icon } from '@iconify/vue'
import { date, num } from '~/01.shared/lib/format'
import { KitEmptyState, Pagination } from '~/02.kit'
import { actor } from '~/03.domain/telemetry'

defineProps<{ report: Visitors, page: number }>()
const emit = defineEmits<{ sessions: [SessionFilter], page: [number], journal: [EventFilter] }>()
</script>

<template>
  <section class="card sheet">
    <div class="table-wrap">
      <table class="records">
        <thead>
          <tr><th>Посетитель</th><th>Был в сети, UTC</th><th>Дни</th><th>Сессии</th><th>Просмотры</th><th>API</th><th>Ошибки</th><th /></tr>
        </thead>
        <tbody>
          <tr v-for="row in report.items" :key="row.userId ? `u${row.userId}` : `g${row.guestId}`">
            <td>
              <button class="link identity" @click="emit('sessions', { actor: actor(row) })">
                <span class="avatar" :class="{ guest: !row.userId }"><Icon :icon="row.userId ? user : guest" /></span>
                <strong>{{ row.userId ? row.name || 'Аккаунт' : 'Гость' }}</strong>
                <code>{{ row.userId || row.guestId }}</code>
              </button>
            </td>
            <td data-label="Был в сети, UTC">
              {{ date(row.lastSeen) }}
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
.identity { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 11px; justify-content: start; }
.identity strong { max-width: 240px; overflow: hidden; text-overflow: ellipsis; }
.identity code { white-space: normal; font-size: 11px; }
.avatar {
  grid-row: span 2;
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: var(--link);
  background: var(--accent-soft);
}
.guest { color: color-mix(in srgb, var(--blue) 57%, var(--ink)); background: var(--bg-info-color); }
.open { height: 34px; width: 34px; color: var(--muted); background: var(--surface-soft); border-radius: 10px; }
.open:hover, .open:focus-visible { color: var(--link); background: var(--accent-soft); }
.open svg { transition: transform .18s; }
.open:hover svg { transform: translateX(2px); }
@media (min-width: 701px) {
  td:first-child { min-width: 230px; }
}
@media (max-width: 700px) {
  tr { grid-template-columns: .7fr 1fr 1.4fr 1fr 1fr; }
  td:first-child { grid-column: 1 / -2; }
  td:last-child { grid-area: 1 / -2; justify-self: end; }
  td:nth-child(2) { grid-column: 1 / -1; color: var(--muted); font-size: 12px; }
  .records td:nth-child(2)::before { display: inline; margin-right: 6px; }
  .records td:nth-child(n+3):not(:last-child) { text-align: center; font-weight: 580; }
  .records td:nth-child(n+3)::before { font-weight: 430; font-size: clamp(10px, 2.8vw, 12px); margin-bottom: 3px; }
  .identity strong { max-width: none; }
  .identity code { font-size: 10px; }
  .open { width: 40px; height: 40px; }
}
</style>

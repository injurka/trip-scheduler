<script setup lang="ts">
import type { EventRow, Events, Source } from '@injurka/trip-contract/admin'
import type { EventFilter, EventQuery } from '../queries'
import close from '@iconify-icons/mdi/close'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import Pagination from '../components/pagination.vue'
import { actor, date, label, ms, num, size, sources } from '../format'

const props = defineProps<{ report?: Events, query: EventQuery, page: number }>()
const emit = defineEmits<{ filter: [EventFilter], previous: [], next: [number] }>()
const visitor = computed(() => props.report?.visitor)
function filter(changes: EventFilter) {
  const { actor, sessionId, source, errors, operation, screen } = props.query
  emit('filter', { actor, sessionId, source, errors, operation, screen, ...changes })
}
function onlySession(row: EventRow) {
  if (row.sessionId && actor(row))
    emit('filter', { actor: actor(row), sessionId: row.sessionId })
}
function selectSource(event: Event) {
  const value = (event.target as HTMLSelectElement).value as Source | ''
  filter({ source: value || undefined, operation: undefined, screen: undefined })
}
</script>

<template>
  <section v-if="query.actor" class="card visitor-summary">
    <div class="heading">
      <div>
        <h2>{{ query.actor.kind === 'guest' ? 'Гость' : visitor?.name || 'Аккаунт' }}</h2>
        <code>{{ query.actor.kind === 'guest' ? 'Guest ID' : 'User ID' }} · {{ query.actor.id }}</code>
      </div>
      <button @click="filter({ actor: undefined, sessionId: undefined })">
        Все посетители<Icon :icon="close" />
      </button>
    </div>
    <div v-if="visitor" class="summary">
      <span>Первое событие <b>{{ date(visitor.firstSeen) }}</b></span>
      <span>Последнее <b>{{ date(visitor.lastSeen) }}</b></span>
      <span>Активных дней <b>{{ num(visitor.activeDays) }}</b></span>
      <span>Сессии <b>{{ num(visitor.sessions) }}</b></span>
      <span>Просмотры <b>{{ num(visitor.views) }}</b></span>
      <span>API <b>{{ num(visitor.requests) }}</b></span>
      <span>Ошибки <b>{{ num(visitor.errors) }}</b></span>
    </div>
    <small>Показатели за весь выбранный период, время в UTC</small>
    <details v-if="report?.sessions.length" class="sessions">
      <summary>Последние сессии · {{ report.sessions.length }}</summary>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Сессия</th><th>Платформа</th><th>Начало</th><th>Последнее событие</th><th>Просмотры</th><th>API</th><th>Ошибки</th></tr></thead>
          <tbody>
            <tr v-for="row in report.sessions" :key="row.id">
              <td>
                <button class="link" :title="row.id" @click="emit('filter', { actor: query.actor, sessionId: row.id })">
                  {{ row.id.slice(0, 8) }}
                </button>
              </td>
              <td>{{ label(row.platform) }}</td><td>{{ date(row.firstSeen) }}</td><td>{{ date(row.lastSeen) }}</td>
              <td>{{ num(row.views) }}</td><td>{{ num(row.requests) }}</td><td :class="{ danger: row.errors }">
                {{ num(row.errors) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </section>
  <div class="filters">
    <select :value="query.source || ''" aria-label="Источник" @change="selectSource">
      <option value="">
        Все источники
      </option>
      <option v-for="(name, key) in sources" :key="key" :value="key">
        {{ name }}
      </option>
    </select>
    <label class="auto"><input type="checkbox" :checked="query.errors" @change="filter({ errors: !query.errors })">Только ошибки</label>
    <button v-if="query.operation" class="chip" @click="filter({ operation: undefined, screen: undefined })">
      {{ label(query.operation) }} {{ query.screen ? `· ${label(query.screen)}` : '' }}<Icon :icon="close" />
    </button>
    <button v-if="query.sessionId" class="chip" @click="filter({ sessionId: undefined })">
      Сессия {{ query.sessionId }}<Icon :icon="close" />
    </button>
    <button v-if="query.actor || query.source || query.operation || query.errors" class="link" @click="emit('filter', {})">
      Сбросить всё
    </button>
  </div>
  <section v-if="report" class="card sheet">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Время, UTC</th><th>Событие</th><th>Источник</th><th>Посетитель</th><th>Сессия</th><th>Результат</th><th>Длительность</th><th>Объём</th></tr></thead>
        <tbody>
          <tr v-for="row in report.items" :key="row.id">
            <td>{{ date(row.createdAt) }}<small>№ {{ row.id }}</small></td>
            <td>
              <button class="link" :title="row.operation" @click="filter({ operation: row.operation, screen: row.screen ?? undefined })">
                {{ label(row.operation) }}
              </button>
              <small v-if="row.screen">{{ label(row.screen) }}</small>
            </td>
            <td><span class="badge" :class="row.source">{{ sources[row.source] }}</span><small v-if="row.platform">{{ label(row.platform) }}</small></td>
            <td>
              <button v-if="row.userId || row.guestId" class="link" :title="row.userId || row.guestId || ''" @click="emit('filter', { actor: actor(row) })">
                {{ row.userId ? 'Аккаунт' : 'Гость' }} · {{ (row.userId || row.guestId)?.slice(0, 8) }}
              </button>
              <span v-else>Без ID</span>
            </td>
            <td>
              <button v-if="row.sessionId && actor(row)" class="link" :title="row.sessionId" @click="onlySession(row)">
                {{ row.sessionId.slice(0, 8) }}
              </button>
              <span v-else>—</span>
            </td>
            <td :class="{ danger: row.failed }">
              {{ row.status ?? (row.failed ? 'Ошибка' : 'OK') }}<small v-if="row.code">{{ row.code }}</small>
            </td>
            <td>{{ ms(row.durationMs) }}</td><td>{{ size(row.bytes) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!report.items.length" class="empty">
      Событий с такими параметрами нет
    </p>
    <Pagination :page="page" :more="report.more" @next="emit('next', report.items[report.items.length - 1].id)" @previous="emit('previous')" />
  </section>
  <p class="note">
    Время приёма сервером. Нажмите на событие, ID или сессию для фильтрации. Служебные вызовы без ID не входят в аудиторию.
  </p>
</template>

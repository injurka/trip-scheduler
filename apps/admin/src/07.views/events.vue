<script setup lang="ts">
import type { Events } from '@injurka/trip-contract/admin'
import type { EventFilter, EventQuery } from '~/03.domain/telemetry'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import EventFilters from '~/04.features/journal/event-filters.vue'
import EventTable from '~/05.modules/events/event-table.vue'
import VisitorSummary from '~/05.modules/events/visitor-summary.vue'

const props = defineProps<{ report?: Events, query: EventQuery, page: number, fromLink: boolean }>()
const emit = defineEmits<{ sessions: [SessionFilter], filter: [EventFilter], previous: [], next: [number], first: [] }>()

function filter(changes: EventFilter) {
  const { actor, sessionId, source, errors, operation, screen, release, code, status, frame } = props.query
  emit('filter', { actor, sessionId, source, errors, operation, screen, release, code, status, frame, ...changes })
}
</script>

<template>
  <VisitorSummary
    v-if="query.actor" :actor="query.actor" :report="report"
    @clear="filter({ actor: undefined, sessionId: undefined })"
    @session="emit('filter', { actor: query.actor, sessionId: $event })"
  />
  <div v-if="query.actor" class="filters">
    <button class="link" @click="emit('sessions', { actor: query.actor })">
      Карточка посетителя
    </button>
    <button v-if="query.sessionId" class="link" @click="emit('sessions', { actor: query.actor, sessionId: query.sessionId })">
      Хронология сессии
    </button>
  </div>
  <EventFilters :query="query" @change="filter" @reset="emit('filter', {})" />
  <EventTable
    v-if="report" :report="report" :page="page" :from-link="fromLink" @first="emit('first')"
    @change="filter" @focus="emit('filter', $event)" @previous="emit('previous')" @next="emit('next', $event)"
  />
  <slot v-else />
  <p class="note">
    Время события в UTC. Нажмите на событие, ID или сессию для фильтрации. Служебные вызовы без ID не входят в аудиторию.
  </p>
</template>

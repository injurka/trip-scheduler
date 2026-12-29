<script setup lang="ts">
import type { Visitors } from '@injurka/trip-contract/admin'
import type { EventFilter, VisitorFilter, VisitorQuery } from '~/03.domain/telemetry'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import DirectoryFilters from '~/04.features/visitors/directory-filters.vue'
import DirectoryTable from '~/05.modules/visitors/directory-table.vue'

defineProps<{ query: VisitorQuery, report?: Visitors }>()
const emit = defineEmits<{ sessions: [SessionFilter], filter: [Partial<VisitorFilter>], journal: [EventFilter] }>()
</script>

<template>
  <DirectoryFilters :query="query" @filter="emit('filter', $event)" />
  <p v-if="query.activeOnly && report?.items.some(row => row.activeDays === 0)" class="note">
    Последние пять минут захватывают предыдущие сутки по UTC. Счётчики и журнал учитывают только выбранный период. Чтобы увидеть вчерашние события, расширьте период.
  </p>
  <DirectoryTable
    v-if="report" :report="report" :page="query.page"
    @page="emit('filter', { page: $event })" @sessions="emit('sessions', $event)" @journal="emit('journal', $event)"
  />
  <slot v-else />
  <p class="note">
    Нажмите на имя, чтобы открыть карточку и сессии. Значок истории открывает журнал. Часовой пояс и язык берутся из настроек устройства. Гостевой ID и значок меняются после очистки хранилища браузера.
    <template v-if="report?.items.some(row => row.environment?.geo)">
      <a class="link" href="https://db-ip.com/" target="_blank" rel="noopener noreferrer">DB-IP</a> определяет место приблизительно. При включённом VPN может отображаться город сервера.
    </template>
  </p>
</template>

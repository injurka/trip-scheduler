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
  <DirectoryTable
    v-if="report" :report="report" :page="query.page"
    @page="emit('filter', { page: $event })" @sessions="emit('sessions', $event)" @journal="emit('journal', $event)"
  />
  <slot v-else />
  <p class="note">
    Нажмите на имя, чтобы открыть карточку и сессии. Стрелка открывает журнал. Гостевой ID хранится в браузере. После очистки хранилища появится новый ID. Дни и сессии учитываются за выбранный период.
  </p>
</template>

<script setup lang="ts">
import type { PerformanceReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import magnify from '@iconify-icons/mdi/magnify'
import { KitSegments, KitSelect, KitTextField } from '~/02.kit'
import { operationTabs, useOperationFilters } from '~/04.features/performance/use-operation-filters'
import FailureTable from '~/05.modules/performance/failure-table.vue'
import OperationTable from '~/05.modules/performance/operation-table.vue'
import PerformanceSummary from '~/05.modules/performance/performance-summary.vue'

const props = defineProps<{ report: PerformanceReport }>()
const emit = defineEmits<{ journal: [EventFilter] }>()
const { selected, search, sort, sortOptions, rows, failures, select } = useOperationFilters(() => props.report)
function api(files: boolean) {
  select('api')
  if (files) {
    search.value = 'upload'
    sort.value = 'bytes'
  }
}
</script>

<template>
  <PerformanceSummary v-if="report.network || report.layoutShift" :report="report" @api="api" @journal="emit('journal', $event)" />
  <div class="filters">
    <KitSegments
      class="filter-tabs" label="Показатели производительности" :options="operationTabs" :model-value="selected"
      @update:model-value="select"
    />
    <KitTextField
      v-model="search" maxlength="160" class="filter-search" type="search" label="Поиск по таблице" hide-label :icon="magnify"
      placeholder="Поиск по таблице" aria-label="Поиск по таблице"
    />
    <KitSelect v-if="selected !== 'errors'" v-model="sort" class="filter-sort" label="Сортировка" :options="sortOptions" />
  </div>
  <div :key="selected" class="report-enter">
    <FailureTable v-if="selected === 'errors'" :failures="failures" @journal="emit('journal', $event)" />
    <OperationTable v-else :rows="rows" :api="selected === 'api'" @journal="emit('journal', $event)" />
  </div>
  <p v-if="selected === 'errors'" class="note">
    До 100 самых частых сочетаний операции и кода. Выберите операцию, чтобы открыть соответствующие ошибки в журнале.
  </p>
  <p v-else class="note">
    p50 — медиана. В p95 укладываются 95% замеров, в p99 — 99%.
    {{ selected === 'api' ? 'Время измеряется на сервере. Объём для tRPC — суммарный размер результатов в JSON до сжатия, для загрузок — размер принятых файлов и их частей.' : 'Запуск измеряется до монтирования приложения. FCP и LCP отражают отрисовку первого и основного контента. INP показывает задержку отклика на действия. Браузер передаёт только поддерживаемые показатели.' }}
  </p>
</template>

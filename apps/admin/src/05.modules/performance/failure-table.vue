<script setup lang="ts">
import type { PerformanceReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState } from '~/02.kit'
import { label, sources } from '~/03.domain/telemetry'

defineProps<{ failures: PerformanceReport['failures'] }>()
defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <section class="card sheet">
    <div class="table-wrap">
      <table data-table-id="errors" class="records stats">
        <thead><tr><th>Операция</th><th>Источник</th><th>Код</th><th>Повторы</th><th>Посетители</th><th>Последняя, UTC</th></tr></thead>
        <tbody>
          <tr v-for="row in failures" :key="[row.source, row.operation, row.code, row.status].join(':')">
            <td>
              <KitButton class="link" variant="ghost" @click="$emit('journal', { source: row.source, operation: row.operation, code: row.code, status: row.status, errors: true })">
                {{ label(row.operation) }}
              </KitButton>
            </td>
            <td data-label="Источник">
              {{ sources[row.source] }}
            </td>
            <td data-label="Код" class="danger">
              {{ row.status }} {{ row.code }}
            </td>
            <td data-label="Повторы">
              {{ num(row.hits) }}
            </td>
            <td data-label="Посетители">
              {{ num(row.visitors) }}
            </td>
            <td data-label="Последняя, UTC">
              {{ date(row.lastSeen) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-if="!failures.length">
      Ошибок с такими параметрами нет
    </KitEmptyState>
  </section>
</template>

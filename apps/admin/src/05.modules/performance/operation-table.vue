<script setup lang="ts">
import type { PerformanceReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { ms, num, pct, size } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState } from '~/02.kit'
import { label, sources } from '~/03.domain/telemetry'

defineProps<{ rows: PerformanceReport['operations'], api: boolean }>()
defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <section class="card sheet">
    <div class="table-wrap">
      <table :data-table-id="api ? 'api' : 'client'" class="records stats">
        <thead>
          <tr>
            <th>Операция</th><th>{{ api ? 'Источник' : 'Экран' }}</th>
            <th>Замеры</th><th>Посетители</th><th>p50</th><th>p95</th><th>p99</th><th>Максимум</th>
            <template v-if="api">
              <th>Ошибки</th><th>Объём</th>
            </template>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="[row.source, row.operation, row.screen].join(':')">
            <td>
              <KitButton class="link" variant="ghost" @click="$emit('journal', { source: row.source, operation: row.operation, screen: row.screen ?? undefined })">
                {{ label(row.operation) }}
              </KitButton>
            </td>
            <td :data-label="api ? 'Источник' : 'Экран'">
              {{ row.screen ? label(row.screen) : sources[row.source] }}
            </td>
            <td data-label="Замеры">
              {{ num(row.hits) }}
            </td>
            <td data-label="Посетители">
              {{ num(row.visitors) }}
            </td>
            <td data-label="p50">
              {{ ms(row.p50) }}
            </td>
            <td data-label="p95">
              <strong>{{ ms(row.p95) }}</strong>
            </td>
            <td data-label="p99">
              {{ ms(row.p99 ?? null) }}
            </td>
            <td data-label="Максимум">
              {{ ms(row.max) }}
            </td>
            <template v-if="api">
              <td data-label="Ошибки" :class="{ danger: row.errors }">
                {{ num(row.errors) }} · {{ pct(row.errors, row.hits) }}
              </td>
              <td data-label="Объём">
                {{ size(row.bytes) }}
              </td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-if="!rows.length">
      Замеров с такими параметрами нет
    </KitEmptyState>
  </section>
</template>

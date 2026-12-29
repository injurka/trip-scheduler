<script setup lang="ts">
import type { InfrastructureReport } from '@injurka/trip-contract/admin'
import { slowDbMs } from '@injurka/trip-contract/admin'
import { ms, num, size } from '~/01.shared/lib/format'
import { KitEmptyState, KitMeter } from '~/02.kit'

defineProps<{ report: InfrastructureReport }>()
</script>

<template>
  <div class="split">
    <section class="card sheet">
      <div class="heading">
        <h2>Размеры таблиц</h2>
        <small>Сейчас, с индексами · топ-20</small>
      </div>
      <div v-if="report.tables.length" class="table-wrap">
        <table data-table-id="sizes">
          <thead><tr><th>Таблица</th><th>Объём</th></tr></thead>
          <tbody>
            <tr v-for="row in report.tables" :key="row.name">
              <td>
                {{ row.name }}
                <KitMeter :label="row.name" :value="row.bytes" :max="report.tables[0].bytes" />
              </td>
              <td>{{ size(row.bytes) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <KitEmptyState v-else>
        Размеры таблиц недоступны
      </KitEmptyState>
    </section>
    <section class="card sheet">
      <div class="heading">
        <h2>Медленные операции БД</h2>
        <small>За период от {{ ms(slowDbMs) }} · топ-20</small>
      </div>
      <div v-if="report.slow.length" class="table-wrap">
        <table data-table-id="slow">
          <thead><tr><th>Операция API</th><th>Вызовы</th><th>Максимум</th></tr></thead>
          <tbody>
            <tr v-for="row in report.slow" :key="`${row.table}.${row.operation}`">
              <td>{{ row.table }}<small>{{ row.operation }}</small></td>
              <td>{{ num(row.calls) }}</td>
              <td>{{ ms(row.maxMs) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <KitEmptyState v-else>
        Медленных операций не зарегистрировано
      </KitEmptyState>
    </section>
  </div>
</template>

<style scoped>
.table-wrap { max-height: 395px; }
th { position: sticky; top: 0; z-index: 1; }
td:first-child { white-space: normal; overflow-wrap: anywhere; }
.meter { margin-top: 6px; height: 4px; }
</style>

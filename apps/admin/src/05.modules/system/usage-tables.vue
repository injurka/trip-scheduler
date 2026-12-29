<script setup lang="ts">
import type { SystemReport } from '@injurka/trip-contract/system-report'
import { num, size, usd } from '~/01.shared/lib/format'
import { KitEmptyState } from '~/02.kit'
import { label } from '~/03.domain/telemetry'

defineProps<{ media: SystemReport['storage']['media'], ai: SystemReport['ai'] }>()
</script>

<template>
  <section class="card sheet">
    <h2>Сохранённые вложения</h2>
    <div v-if="media.length" class="table-wrap">
      <table data-table-id="media" class="records stats">
        <thead><tr><th>Раздел</th><th>Файлы</th><th>Объём</th><th>Новых</th><th>Объём новых</th></tr></thead>
        <tbody>
          <tr v-for="m in media" :key="m.placement">
            <td>{{ label(m.placement) }}</td>
            <td data-label="Файлы">
              {{ num(m.files) }}
            </td>
            <td data-label="Объём">
              {{ size(m.bytes) }}
            </td>
            <td data-label="Новых">
              {{ num(m.newFiles) }}
            </td>
            <td data-label="Объём новых">
              {{ size(m.newBytes) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      Вложений пока нет
    </KitEmptyState>
  </section>
  <section class="card sheet">
    <h2>Использование ИИ за период</h2>
    <div v-if="ai.length" class="table-wrap">
      <table data-table-id="models" class="records stats">
        <thead><tr><th>Модель</th><th>Аккаунты</th><th>Запросы</th><th>Входные токены</th><th>Выходные токены</th><th>Оценка, USD</th></tr></thead>
        <tbody>
          <tr v-for="m in ai" :key="m.model">
            <td>{{ m.model }}</td>
            <td data-label="Аккаунты">
              {{ num(m.users) }}
            </td>
            <td data-label="Запросы">
              {{ num(m.requests) }}
            </td>
            <td data-label="Входные токены">
              {{ num(m.inputTokens) }}
            </td>
            <td data-label="Выходные токены">
              {{ num(m.outputTokens) }}
            </td>
            <td data-label="Оценка, USD">
              {{ usd(m.estimatedUsd) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      Запросов за этот период нет
    </KitEmptyState>
  </section>
</template>

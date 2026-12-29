<script setup lang="ts">
import type { AiReport } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import { num, pct } from '~/01.shared/lib/format'
import { KitEmptyState, KitMeter, KitSegments } from '~/02.kit'
import { useViewOption } from '~/03.domain/preferences/view-options'
import { usd } from './price'

const props = defineProps<{ report: AiReport }>()
const names: Record<string, string> = {
  aiTripConceptProposal: 'Концепция поездки',
  aiTripGeneration: 'Генерация поездки',
  obsidianDay: 'Импорт плана дня',
  bookingGeneration: 'Бронирования',
  checklistMatch: 'Чек-лист',
  checklistVoiceTranscribe: 'Голосовой чек-лист',
  financesGeneration: 'Финансы',
  memoryGeneration: 'Воспоминания',
  memoryVoiceTranscribe: 'Голосовые воспоминания',
  weatherGeneration: 'Погода',
  postGeneration: 'Публикации',
  canvasGeneration: 'Генерация холста',
  trackQualityAnalysis: 'Качество трека',
  templateGeneration: 'Шаблон дня',
}
function featureName(operation: string) {
  const [name, suffix] = operation.split(':')
  return (names[name] || name) + (suffix === 'repair' ? ' · исправление' : '')
}
const options = [
  { value: 'models', label: 'Модели' },
  { value: 'features', label: 'Функции' },
] as const
const selected = useViewOption<typeof options[number]['value']>('costs', 'models', options.map(item => item.value))
const rows = computed(() => selected.value === 'models'
  ? props.report.models.map(row => ({ ...row, name: row.model }))
  : props.report.features.map(row => ({ ...row, name: featureName(row.operation) })))
</script>

<template>
  <section class="card sheet">
    <div class="heading">
      <h2>Структура расходов</h2>
      <KitSegments v-model="selected" label="Группировка расходов" :options="options" />
    </div>
    <div v-if="rows.length" class="table-wrap">
      <table class="records stats">
        <thead>
          <tr>
            <th>{{ selected === 'models' ? 'Модель' : 'Функция' }}</th><th>Расходы</th><th>Доля</th>
            <th>Запросы</th><th>За запрос</th><th>Аккаунты</th><th>Вход</th><th>Выход</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.name">
            <td>{{ row.name }}</td>
            <td data-label="Расходы">
              {{ usd(row.estimatedUsd) }}
            </td>
            <td data-label="Доля">
              {{ pct(row.estimatedUsd, report.totals.estimatedUsd) }}
              <KitMeter :max="report.totals.estimatedUsd" :value="row.estimatedUsd" :label="row.name" />
            </td>
            <td data-label="Запросы">
              {{ num(row.requests) }}
            </td>
            <td data-label="За запрос">
              {{ usd(row.estimatedUsd / row.requests) }}
            </td>
            <td data-label="Аккаунты">
              {{ num(row.users) }}
            </td>
            <td data-label="Входные токены">
              {{ num(row.inputTokens) }}
            </td>
            <td data-label="Выходные токены">
              {{ num(row.outputTokens) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      Записей о токенах за период нет
    </KitEmptyState>
  </section>
</template>

<style scoped>
.meter { min-width: 62px; margin-top: 5px; }
</style>

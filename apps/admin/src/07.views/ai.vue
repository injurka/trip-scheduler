<script setup lang="ts">
import type { AiReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, KitDisclosure, Tiles } from '~/02.kit'
import AiCosts from '~/05.modules/insights/ai-costs.vue'
import AiProvider from '~/05.modules/insights/ai-provider.vue'
import { usd } from '~/05.modules/insights/price'

const props = defineProps<{ report: AiReport }>()
defineEmits<{ journal: [EventFilter] }>()
const calendar = computed(() => {
  const { current } = props.report
  return [
    { title: 'Сегодня', value: usd(current.todayUsd), detail: 'С полуночи UTC' },
    { title: 'Неделя', value: usd(current.weekUsd), detail: 'С понедельника', color: 'blue' },
    { title: 'Месяц', value: usd(current.monthUsd), detail: 'С первого числа', color: 'plum' },
    { title: 'Прогноз на месяц', value: usd(current.forecastUsd), detail: 'При текущем темпе', color: 'sand' },
  ]
})
const tiles = computed(() => {
  const { totals: t, trend } = props.report
  return [
    { title: 'Расходы', value: usd(t.estimatedUsd), detail: 'Оценка в долларах США', sparkline: trend.map(row => row.estimatedUsd) },
    { title: 'Запросы', value: num(t.requests), detail: `Аккаунтов · ${num(t.users)}`, color: 'blue', sparkline: trend.map(row => row.requests) },
    { title: 'Средняя стоимость', value: usd(t.requests ? t.estimatedUsd / t.requests : null), detail: 'За запрос с токенами', color: 'sand' },
    { title: 'Токены', value: num(t.inputTokens + t.outputTokens), detail: `Вход ${num(t.inputTokens)} · Выход ${num(t.outputTokens)}`, color: 'plum' },
  ]
})
</script>

<template>
  <h2>Текущие расходы на {{ date(report.current.asOf) }} UTC</h2>
  <Tiles :items="calendar" />
  <p class="note">
    Верхний блок всегда показывает текущие календарные периоды UTC. Прогноз равен расходам с начала месяца,
    делённым на прошедшую долю месяца. В начале месяца оценка особенно чувствительна к единичным запросам.
  </p>
  <h2>За выбранный период</h2>
  <Tiles :items="tiles" />
  <AiCosts :report="report" />
  <section v-if="report.totals.requests" class="card">
    <KitDisclosure label="Расходы по дням">
      <div class="table-wrap" role="region" aria-label="Расходы по дням" tabindex="0">
        <table>
          <thead><tr><th>Дата, UTC</th><th>Запросы</th><th>Расходы</th></tr></thead>
          <tbody>
            <tr v-for="row in report.trend" :key="row.date">
              <td>{{ row.date.split('-').reverse().join('.') }}</td>
              <td>{{ num(row.requests) }}</td>
              <td>{{ usd(row.estimatedUsd) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </KitDisclosure>
  </section>
  <p class="note">
    Оценка использует сохранённые входные и выходные токены и текущие тарифы моделей. Изменение тарифов влияет и на прошлые периоды.
    Один пользовательский запрос может вызвать несколько обращений к моделям.
  </p>
  <AiProvider :report="report" />
  <div class="filters">
    <KitButton @click="$emit('journal', { operation: 'aiTrip.proposeConcept' })">
      Журнал концепций
    </KitButton>
    <KitButton @click="$emit('journal', { operation: 'aiTrip.generate' })">
      Журнал запуска генераций
    </KitButton>
  </div>
</template>

<style scoped>
.table-wrap { max-height: 360px; margin-top: 10px; }
thead th { position: sticky; top: 0; }
</style>

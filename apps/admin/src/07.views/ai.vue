<script setup lang="ts">
import type { AiReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import { date, num, pct, usd } from '~/01.shared/lib/format'
import { KitButton, KitDisclosure, KitMeter, Tiles } from '~/02.kit'
import AiCosts from '~/05.modules/insights/ai-costs.vue'
import AiProvider from '~/05.modules/insights/ai-provider.vue'
import GenerationSummary from '~/05.modules/insights/generation-summary.vue'

const props = defineProps<{ report: AiReport, unavailable?: boolean }>()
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
  <section v-if="report.budget" class="card budget">
    <div class="heading">
      <h2>Суточный бюджет</h2>
      <a class="link" href="#alerts" data-metric="dailyUsd">Настроить уведомление</a>
    </div>
    <div class="spend">
      <strong>{{ usd(report.current.todayUsd) }} из {{ usd(report.budget.dailyUsd) }}</strong>
      <KitMeter
        label="Доля суточного бюджета" :max="100"
        :value="Math.min(100, report.current.todayUsd / report.budget.dailyUsd * 100)"
      />
      <b :class="{ danger: report.current.todayUsd >= report.budget.dailyUsd }">{{ pct(report.current.todayUsd, report.budget.dailyUsd) }}</b>
    </div>
    <small>
      <template v-if="report.current.todayUsd >= report.budget.dailyUsd">Порог достигнут. </template>
      Уведомление {{ report.budget.enabled ? 'включено' : 'выключено' }}. Превышение порога не блокирует запросы.
    </small>
  </section>
  <p class="note">
    Верхний блок всегда показывает текущие календарные периоды UTC. Прогноз равен расходам с начала месяца,
    делённым на прошедшую долю месяца. В начале месяца оценка особенно чувствительна к единичным запросам.
  </p>
  <h2>За выбранный период</h2>
  <GenerationSummary v-if="report.generations && (!unavailable || report.generations.started)" :runs="report.generations" />
  <Tiles :items="tiles" />
  <AiCosts :report="report" />
  <section v-if="report.totals.requests" class="card">
    <KitDisclosure label="Расходы по дням">
      <div class="table-wrap" role="region" aria-label="Расходы по дням" tabindex="0">
        <table data-table-id="daily-costs" aria-label="Расходы по дням">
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
  <AiProvider v-if="!unavailable || report.provider.attempts" :report="report" />
  <div v-if="!unavailable" class="filters">
    <KitButton @click="$emit('journal', { operation: 'aiTrip.proposeConcept' })">
      Журнал концепций
    </KitButton>
    <KitButton @click="$emit('journal', { operation: 'aiTrip.generate' })">
      Журнал запуска генераций
    </KitButton>
  </div>
</template>

<style scoped>
.spend { display: grid; grid-template-columns: auto 1fr auto; gap: 8px 18px; align-items: center; margin-bottom: 6px; overflow-wrap: anywhere; }
.budget .link { font-size: 13px; }
@container (max-width: 560px) {
  .spend { grid-template-columns: minmax(0, 1fr) minmax(0, auto); }
  .spend .meter { grid-area: 2 / 1 / 3 / -1; }
}
.table-wrap { max-height: 360px; margin-top: 10px; }
thead th { position: sticky; top: 0; }
</style>

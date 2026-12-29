<script setup lang="ts">
import type { AiReport } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import { date, ms, num, pct } from '~/01.shared/lib/format'
import { KitEmptyState, Tiles } from '~/02.kit'

const props = defineProps<{ report: AiReport }>()
const tiles = computed(() => {
  const p = props.report.provider
  return [
    { title: 'Вызовы моделей', value: num(p.attempts), detail: `Успешные · ${num(p.attempts - p.errors)}` },
    { title: 'Успех', value: pct(p.attempts - p.errors, p.attempts), detail: `Ошибки · ${num(p.errors)}`, color: 'blue' },
    { title: 'Средний ответ', value: ms(p.averageMs), detail: `p95 · ${ms(p.p95)}`, color: 'plum' },
    { title: 'Повторы', value: num(p.repair + p.fallback + p.retry), detail: `Из них с заменой модели · ${num(p.fallback)}`, color: 'sand' },
  ]
})
</script>

<template>
  <h2>Ответы провайдера ИИ</h2>
  <Tiles v-if="report.provider.attempts" :items="tiles" />
  <section class="card sheet">
    <div v-if="report.providerModels.length" class="table-wrap">
      <table data-table-id="provider-models" aria-label="Вызовы моделей" class="records stats">
        <thead>
          <tr>
            <th>Модель</th><th>Вызовы</th><th>Успех</th><th>Ошибки</th><th>Среднее</th><th>p95</th>
            <th>Замены</th><th>Исправления</th><th>Перегенерации</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in report.providerModels" :key="row.model">
            <td>{{ row.model }}</td>
            <td data-label="Вызовы">
              {{ num(row.attempts) }}
            </td>
            <td data-label="Успех">
              {{ pct(row.attempts - row.errors, row.attempts) }}
            </td>
            <td data-label="Ошибки">
              {{ num(row.errors) }}
            </td>
            <td data-label="Среднее">
              {{ ms(row.averageMs) }}
            </td>
            <td data-label="p95">
              {{ ms(row.p95) }}
            </td>
            <td data-label="Замены">
              {{ num(row.fallback) }}
            </td>
            <td data-label="Исправления">
              {{ num(row.repair) }}
            </td>
            <td data-label="Перегенерации">
              {{ num(row.retry) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      Замеров обращений к провайдеру за этот период нет
    </KitEmptyState>
  </section>
  <section v-if="report.failures.length" class="card sheet">
    <h2>Ошибки провайдера</h2>
    <div class="table-wrap">
      <table data-table-id="provider-errors" class="records stats">
        <thead><tr><th>Модель</th><th>Код</th><th>Ошибки</th><th>Последняя, UTC</th></tr></thead>
        <tbody>
          <tr v-for="row in report.failures" :key="row.model + row.errorCode">
            <td>{{ row.model }}</td>
            <td data-label="Код" class="danger">
              {{ row.errorCode }}
            </td>
            <td data-label="Ошибки">
              {{ num(row.hits) }}
            </td>
            <td data-label="Последняя, UTC">
              {{ date(row.lastSeen) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
  <p class="note">
    Замеры доступны с момента включения сбора за последние 90 дней. Успех означает, что провайдер вернул ответ.
    Время включает внутренние повторы SDK. Отдельно считаем переключения на резервную модель,
    исправления JSON и повторную генерацию частей поездки. Вызовы с ошибкой могут не иметь записи о токенах.
  </p>
</template>

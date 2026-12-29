<script setup lang="ts">
import type { TripsReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import { num, pct } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState, KitMeter, Tiles } from '~/02.kit'

const props = defineProps<{ report: TripsReport }>()
defineEmits<{ journal: [EventFilter] }>()
const sources = { manual: 'Вручную', import: 'Импорт', ai: 'С помощью ИИ', unknown: 'Источник неизвестен' }
const tiles = computed(() => {
  const { total, authors, shared, published } = props.report
  return [
    { title: 'Создано поездок', value: num(total), detail: 'Сохранились к моменту отчёта' },
    { title: 'Авторов', value: num(authors), detail: `Поездок на автора · ${authors ? num(total / authors) : '—'}`, color: 'blue' },
    { title: 'С участниками', value: num(shared), detail: `Доля · ${pct(shared, total)}`, color: 'plum' },
    { title: 'Публичные', value: num(published), detail: `Доля · ${pct(published, total)}`, color: 'sand' },
  ]
})
</script>

<template>
  <Tiles :items="tiles" />
  <section class="card sheet">
    <h2>Как создают поездки</h2>
    <div v-if="report.total" class="table-wrap">
      <table class="records stats">
        <thead>
          <tr>
            <th>Источник</th><th>Поездки</th><th>Доля</th><th>Авторы</th><th>Черновики</th>
            <th>В планах</th><th>Завершены</th><th>Дни</th><th>Активности</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in report.sources" :key="row.source">
            <td>{{ sources[row.source] }}</td>
            <td data-label="Поездки">
              {{ num(row.count) }}
            </td>
            <td data-label="Доля">
              {{ pct(row.count, report.total) }}
              <KitMeter :max="report.total" :value="row.count" :label="sources[row.source]" />
            </td>
            <td data-label="Авторы">
              {{ num(row.authors) }}
            </td>
            <td data-label="Черновики">
              {{ num(row.draft) }}
            </td>
            <td data-label="В планах">
              {{ num(row.planned) }}
            </td>
            <td data-label="Завершены">
              {{ num(row.completed) }}
            </td>
            <td data-label="Дни">
              {{ num(row.days) }}
            </td>
            <td data-label="Активности">
              {{ num(row.activities) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      За выбранный период нет сохранённых поездок
    </KitEmptyState>
  </section>
  <p class="note">
    Отчёт показывает текущее состояние поездок, созданных за период. Участники считаются без автора.
    При ручном создании и импорте источник сообщает клиент. Старые записи и клиенты без этой метки попадают в «Источник неизвестен».
    К ИИ относятся поездки, созданные генератором на сервере.
  </p>
  <div class="filters">
    <KitButton @click="$emit('journal', { operation: 'trip.create' })">
      Запросы на создание
    </KitButton>
    <KitButton @click="$emit('journal', { operation: 'aiTrip.generate' })">
      Запуски генерации
    </KitButton>
  </div>
</template>

<style scoped>
.meter { min-width: 62px; margin-top: 5px; }
</style>

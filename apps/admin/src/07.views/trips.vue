<script setup lang="ts">
import type { TripsReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import { num, pct } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState, KitMeter, Tiles } from '~/02.kit'

const props = defineProps<{ report: TripsReport, unavailable?: boolean }>()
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
    <div v-if="report.total" class="source-summary">
      <div v-for="row in report.sources" :key="row.source">
        <span>{{ sources[row.source] }}</span>
        <KitMeter :max="report.total" :value="row.count" :label="sources[row.source]" />
        <b>{{ pct(row.count, report.total) }}</b>
      </div>
    </div>
    <div v-if="report.total" class="table-wrap">
      <table data-table-id="sources" class="records stats">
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
  <template v-if="report.activation?.length && !unavailable">
    <section class="card sheet">
      <h2>Активация поездок за первую неделю</h2>
      <div class="table-wrap">
        <table data-table-id="activation" class="records stats">
          <thead>
            <tr>
              <th>Источник</th><th>За 24 ч</th><th>В расчёте за неделю</th><th>С активностью</th><th>С возвратом</th>
              <th>Активация</th><th>Моложе недели</th><th>Нет истории</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in report.activation" :key="row.source">
              <td>{{ sources[row.source] }}</td>
              <td data-label="За 24 ч">
                {{ row.eligibleDay && row.withActivityDay != null ? pct(row.withActivityDay, row.eligibleDay) : '—' }}
                <small v-if="row.eligibleDay && row.withActivityDay != null">{{ num(row.withActivityDay) }} из {{ num(row.eligibleDay) }}</small>
              </td>
              <td data-label="В расчёте за неделю">
                {{ num(row.eligible) }}
              </td>
              <td data-label="С активностью">
                {{ num(row.withActivity) }}
              </td>
              <td data-label="С возвратом">
                {{ num(row.returned) }}
              </td>
              <td data-label="Активация">
                {{ pct(row.returned, row.eligible) }}
                <KitMeter v-if="row.eligible" :max="row.eligible" :value="row.returned" :label="`Активация · ${sources[row.source]}`" />
              </td>
              <td data-label="Моложе недели">
                {{ num(row.immature) }}
              </td>
              <td data-label="Нет истории">
                {{ num(row.unknown) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <p class="note">
      В первом столбце считаем долю поездок с первой активностью за 24 часа среди поездок старше суток с известной историей.
      Из поездок, созданных за период, считаем долю тех, где появилась активность и автор снова открыл эту поездку
      в другой день UTC после создания. Оба шага должны уложиться в первые 168 часов, в том числе за пределами периода.
      Учитываем сохранившиеся активности, включая импортированные. Исключаем незавершённые недели,
      даты вне истории событий и поездки с неизвестным временем добавления активности.
    </p>
  </template>
  <div v-if="!unavailable" class="filters">
    <KitButton @click="$emit('journal', { operation: 'trip.create' })">
      Запросы на создание
    </KitButton>
    <KitButton @click="$emit('journal', { operation: 'aiTrip.generate' })">
      Запуски генерации
    </KitButton>
  </div>
</template>

<style scoped>
.source-summary { display: none; }
@media (max-width: 700px) {
  .source-summary { display: grid; padding: 4px 12px 14px; gap: 6px; font-size: 12px; }
  .source-summary > div { display: grid; grid-template-columns: 2fr 1fr 54px; align-items: center; gap: 6px; }
  .source-summary b { text-align: right; }
}
.meter { min-width: 62px; margin-top: 5px; }
</style>

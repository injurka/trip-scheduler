<script setup lang="ts">
import type { FunnelsReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import { num, pct } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState, KitMeter, KitSegments } from '~/02.kit'
import { useViewOption } from '~/03.domain/preferences/view-options'
import { actions, label } from '~/03.domain/telemetry'

const props = defineProps<{ report: FunnelsReport }>()
defineEmits<{ journal: [EventFilter] }>()
const options = [
  { value: 'trip.section', label: 'Разделы поездки' },
  { value: 'page.view', label: 'Страницы' },
] as const
const selected = useViewOption<typeof options[number]['value']>('openings', 'trip.section', options.map(item => item.value))
const openings = computed(() => props.report.openings.filter(row => row.operation === selected.value))
</script>

<template>
  <section class="card sheet">
    <div class="heading">
      <h2>Открытия без действий</h2>
      <KitSegments v-model="selected" label="Что открывали" :options="options" />
    </div>
    <div v-if="openings.length" class="table-wrap">
      <table data-table-id="openings" class="records stats">
        <thead>
          <tr><th>Экран</th><th>Посетители</th><th>Открытия</th><th>С действием</th><th>Без действий</th><th>Доля без действий</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in openings" :key="row.screen">
            <td>
              <KitButton variant="ghost" @click="$emit('journal', { operation: row.operation, screen: row.screen })">
                {{ label(row.screen) }}
              </KitButton>
            </td>
            <td data-label="Посетители">
              {{ num(row.visitors) }}
            </td>
            <td data-label="Открытия">
              {{ num(row.hits) }}
            </td>
            <td data-label="С действием">
              {{ num(row.hits - row.withoutAction) }}
            </td>
            <td data-label="Без действий">
              {{ num(row.withoutAction) }}
            </td>
            <td data-label="Доля без действий">
              {{ pct(row.withoutAction, row.hits) }}
              <KitMeter violet :value="row.withoutAction" :max="row.hits" :label="label(row.screen)" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      Открытий с известной сессией за период нет
    </KitEmptyState>
  </section>
  <p class="note">
    После открытия ищем успешный вызов из таблицы функций в той же сессии до следующего перехода или конца периода.
    Для разделов смена вкладки тоже завершает наблюдение. Чтение и локальные изменения без запроса сюда не попадают.
    Совпадение по времени не подтверждает, что действие связано с открытым экраном.
  </p>
  <section class="card sheet">
    <h2>Использование функций</h2>
    <div v-if="report.features.length" class="table-wrap features">
      <table data-table-id="usage" class="records stats">
        <thead><tr><th>Действие</th><th>Посетители</th><th>Успешные вызовы</th><th>Ошибки</th><th>Успех</th></tr></thead>
        <tbody>
          <tr v-for="row in report.features" :key="row.operation">
            <td>
              <KitButton variant="ghost" @click="$emit('journal', { operation: row.operation })">
                {{ actions[row.operation] || row.operation }}
              </KitButton>
            </td>
            <td data-label="Посетители">
              {{ num(row.visitors) }}
            </td>
            <td data-label="Успешные вызовы">
              {{ num(row.hits) }}
            </td>
            <td data-label="Ошибки">
              <KitButton v-if="row.errors" variant="ghost" @click="$emit('journal', { operation: row.operation, errors: true })">
                <span class="danger">{{ num(row.errors) }}</span>
              </KitButton>
              <template v-else>
                0
              </template>
            </td>
            <td data-label="Успех">
              {{ pct(row.hits, row.hits + row.errors) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <KitEmptyState v-else>
      Отслеживаемых действий за период нет
    </KitEmptyState>
  </section>
</template>

<style scoped>
.meter { margin-top: 6px; }
.features { max-height: 510px; }
td button { padding: 2px 6px; min-height: 30px; text-align: left; color: var(--link); }
</style>

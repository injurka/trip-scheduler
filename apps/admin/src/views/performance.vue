<script setup lang="ts">
import type { PerformanceReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '../queries'
import { computed, ref } from 'vue'
import { date, label, ms, num, pct, size, sources } from '../format'

const props = defineProps<{ report: PerformanceReport }>()
defineEmits<{ journal: [EventFilter] }>()
const options = { client: 'Загрузка клиента', api: 'API и файлы', errors: 'Ошибки' }
const selected = ref<keyof typeof options>('client')
const sort = ref<'p95' | 'hits' | 'bytes' | 'errors'>('hits')
const search = ref('')
function match(...fields: (string | null)[]) {
  return fields.join(' ').toLowerCase().includes(search.value.toLowerCase().trim())
}
const rows = computed(() => props.report.operations
  .filter(row => (row.source === 'client') === (selected.value === 'client') && match(row.operation, row.screen, label(row.operation), label(row.screen)))
  .sort((a, b) => (b[sort.value] ?? -1) - (a[sort.value] ?? -1)))
const failures = computed(() => props.report.failures.filter(row => match(row.operation, label(row.operation), row.code, String(row.status ?? ''))))
</script>

<template>
  <div class="filters">
    <div class="switch">
      <button v-for="(title, key) in options" :key="key" :aria-pressed="selected === key" @click="selected = key; search = ''; sort = 'hits'">
        {{ title }}
      </button>
    </div>
    <input v-model="search" type="search" placeholder="Поиск по таблице" aria-label="Поиск по таблице">
    <select v-if="selected !== 'errors'" v-model="sort" aria-label="Сортировка">
      <option value="hits">
        По числу замеров
      </option><option value="p95">
        По времени p95
      </option>
      <option v-if="selected === 'api'" value="errors">
        По ошибкам
      </option>
      <option v-if="selected === 'api'" value="bytes">
        По объёму
      </option>
    </select>
  </div>
  <section v-if="selected === 'errors'" class="card sheet">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Операция</th><th>Источник</th><th>Код</th><th>Повторы</th><th>Посетители</th><th>Последняя, UTC</th></tr></thead>
        <tbody>
          <tr v-for="row in failures" :key="[row.source, row.operation, row.code, row.status].join(':')">
            <td>
              <button class="link" @click="$emit('journal', { source: row.source, operation: row.operation, errors: true })">
                {{ label(row.operation) }}
              </button>
            </td>
            <td>{{ sources[row.source] }}</td><td class="danger">
              {{ row.status }} {{ row.code }}
            </td>
            <td>{{ num(row.hits) }}</td><td>{{ num(row.visitors) }}</td><td>{{ date(row.lastSeen) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!failures.length" class="empty">
      Ошибок с такими параметрами нет
    </p>
  </section>
  <section v-else class="card sheet">
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Операция</th><th>{{ selected === 'api' ? 'Источник' : 'Экран' }}</th>
            <th>Замеры</th><th>Посетители</th><th>p50</th><th>p95</th><th>Максимум</th>
            <template v-if="selected === 'api'">
              <th>Ошибки</th><th>Объём</th>
            </template>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="[row.source, row.operation, row.screen].join(':')">
            <td>
              <button class="link" @click="$emit('journal', { source: row.source, operation: row.operation, screen: row.screen ?? undefined })">
                {{ label(row.operation) }}
              </button>
            </td>
            <td>{{ row.screen ? label(row.screen) : sources[row.source] }}</td><td>{{ num(row.hits) }}</td><td>{{ num(row.visitors) }}</td>
            <td>{{ ms(row.p50) }}</td><td><strong>{{ ms(row.p95) }}</strong></td><td>{{ ms(row.max) }}</td>
            <template v-if="selected === 'api'">
              <td :class="{ danger: row.errors }">
                {{ num(row.errors) }} · {{ pct(row.errors, row.hits) }}
              </td><td>{{ size(row.bytes) }}</td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!rows.length" class="empty">
      Замеров с такими параметрами нет
    </p>
  </section>
  <p v-if="selected === 'errors'" class="note">
    До 100 самых частых сочетаний операции и кода. Выберите операцию, чтобы увидеть все её ошибки.
  </p>
  <p v-else class="note">
    p50 — медиана. В p95 укладываются 95% замеров.
    {{ selected === 'api' ? 'Измеряется обработка операции на сервере. Объём учитывает загружаемые файлы и отдельные части.' : 'Запуск измеряется до монтирования приложения, загрузка страницы — до окончания события load. LCP доступен при поддержке браузером.' }}
  </p>
</template>

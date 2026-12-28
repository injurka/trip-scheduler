<script setup lang="ts">
import type { Visitors } from '@injurka/trip-contract/admin'
import type { EventFilter, VisitorQuery } from '../queries'
import right from '@iconify-icons/mdi/chevron-right'
import searchIcon from '@iconify-icons/mdi/magnify'
import { Icon } from '@iconify/vue'
import { ref } from 'vue'
import Pagination from '../components/pagination.vue'
import { actor, date, num } from '../format'

const props = defineProps<{ query: VisitorQuery, report?: Visitors }>()
const emit = defineEmits<{ filter: [Partial<Omit<VisitorQuery, 'kind' | 'days'>>], journal: [EventFilter] }>()
const search = ref(props.query.search)
const groups = { all: 'Все', user: 'Аккаунты', guest: 'Гости' }
function resetSearch() {
  search.value = ''
  emit('filter', { search: '', page: 1 })
}
</script>

<template>
  <div class="filters">
    <div class="switch">
      <button v-for="(title, key) in groups" :key="key" :aria-pressed="query.audience === key" @click="emit('filter', { audience: key, page: 1 })">
        {{ title }}
      </button>
    </div>
    <form class="search" @submit.prevent="emit('filter', { search: search.trim(), page: 1 })">
      <input v-model="search" type="search" placeholder="Имя или часть ID" maxlength="80" aria-label="Имя или часть ID" @search="!search && resetSearch()">
      <button aria-label="Найти">
        <Icon :icon="searchIcon" />
      </button>
    </form>
    <select :value="query.sort" aria-label="Сортировка" @change="emit('filter', { sort: ($event.target as HTMLSelectElement).value as VisitorQuery['sort'], page: 1 })">
      <option value="recent">
        Сначала недавние
      </option><option value="views">
        По просмотрам
      </option>
      <option value="errors">
        По ошибкам
      </option><option value="sessions">
        По сессиям
      </option>
    </select>
    <label class="auto"><input type="checkbox" :checked="query.activeOnly" @change="emit('filter', { activeOnly: !query.activeOnly, page: 1 })">Активны за 5 минут</label>
    <button v-if="query.search" class="chip" @click="resetSearch">
      {{ query.search }} ×
    </button>
  </div>
  <section v-if="report" class="card sheet">
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Посетитель</th><th>Был в сети, UTC</th><th>Дни</th><th>Сессии</th><th>Просмотры</th><th>API</th><th>Ошибки</th><th /></tr>
        </thead>
        <tbody>
          <tr v-for="row in report.items" :key="row.userId ? `u${row.userId}` : `g${row.guestId}`">
            <td>
              <button class="link identity" @click="emit('journal', { actor: actor(row) })">
                <strong>{{ row.userId ? row.name || 'Аккаунт' : 'Гость' }}</strong>
                <code>{{ row.userId || row.guestId }}</code>
              </button>
            </td>
            <td>{{ date(row.lastSeen) }}</td><td>{{ num(row.activeDays) }}</td>
            <td>{{ num(row.sessions) }}</td><td>{{ num(row.views) }}</td><td>{{ num(row.requests) }}</td>
            <td :class="{ danger: row.errors }">
              {{ num(row.errors) }}
            </td>
            <td>
              <button class="link" aria-label="Открыть журнал" @click="emit('journal', { actor: actor(row) })">
                <Icon :icon="right" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!report.items.length" class="empty">
      Посетителей с такими параметрами нет
    </p>
    <Pagination :more="report.more" :page="query.page" @next="emit('filter', { page: query.page + 1 })" @previous="emit('filter', { page: query.page - 1 })" />
  </section>
  <p class="note">
    Выберите посетителя, чтобы увидеть его журнал. Гостевой ID хранится в браузере. После очистки хранилища появится новый ID. Дни и сессии учитываются за выбранный период.
  </p>
</template>

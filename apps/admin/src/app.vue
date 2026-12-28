<script setup lang="ts">
import type { Period, ReportQuery } from '@injurka/trip-contract/admin'
import type { EventFilter, VisitorQuery } from './queries'
import people from '@iconify-icons/mdi/account-group-outline'
import adoption from '@iconify-icons/mdi/chart-box-outline'
import speed from '@iconify-icons/mdi/chart-timeline-variant'
import close from '@iconify-icons/mdi/close'
import exit from '@iconify-icons/mdi/logout'
import menu from '@iconify-icons/mdi/menu'
import reload from '@iconify-icons/mdi/refresh'
import server from '@iconify-icons/mdi/server-outline'
import history from '@iconify-icons/mdi/timeline-clock-outline'
import dashboard from '@iconify-icons/mdi/view-dashboard-outline'
import { Icon } from '@iconify/vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { logout, session, useReport } from './api'
import Brand from './components/brand.vue'
import Adoption from './views/adoption.vue'
import EventLog from './views/events.vue'
import Login from './views/login.vue'
import Overview from './views/overview.vue'
import Performance from './views/performance.vue'
import System from './views/system.vue'
import Visitors from './views/visitors.vue'

const pages = {
  overview: { title: 'Обзор', icon: dashboard },
  adoption: { title: 'Использование', icon: adoption },
  visitors: { title: 'Посетители', icon: people },
  performance: { title: 'Производительность', icon: speed },
  events: { title: 'Журнал событий', icon: history },
  system: { title: 'Система', icon: server },
} as const
const periods: Period[] = [1, 7, 30, 90]
type Page = keyof typeof pages
const mobileMenu = ref(false)
const live = ref(false)
const days = ref<Period>(7)
const page = ref<Page>(currentPage())
const directory = ref<Omit<VisitorQuery, 'kind' | 'days'>>(defaults())
const filters = ref<EventFilter>({})
const cursors = ref<number[]>([])

function defaults() {
  return { audience: 'all', search: '', page: 1, sort: 'recent' } as const
}
function currentPage(): Page {
  const name = location.hash.slice(1)
  return Object.hasOwn(pages, name) ? name as Page : 'overview'
}

function route() {
  mobileMenu.value = false
  page.value = currentPage()
  document.title = `${pages[page.value].title} · Trip Scheduler`
  window.scrollTo(0, 0)
}
function navigate(name: Page) {
  if (name === 'events') {
    filters.value = {}
    cursors.value = []
  }
  location.hash = name
  route()
}
function activeVisitors() {
  directory.value = { ...defaults(), activeOnly: true }
  navigate('visitors')
}

function journal(filter: EventFilter) {
  filters.value = filter
  cursors.value = []
  location.hash = 'events'
  route()
}

const query = computed<ReportQuery>(() => {
  const kind = page.value
  const period = days.value
  if (kind === 'events')
    return { kind, days: period, errors: false, ...filters.value, before: cursors.value.at(-1) }
  if (kind === 'visitors')
    return { kind, days: period, ...directory.value }
  return { kind, days: period }
})
const { data, error, loading, updated, refresh } = useReport(() => query.value)
watch(days, () => {
  cursors.value = []
  directory.value.page = 1
}, { flush: 'sync' })
watch(session, (value) => {
  if (!value) {
    directory.value = defaults()
    filters.value = {}
    live.value = false
    cursors.value = []
    navigate('overview')
  }
})

const mobile = window.matchMedia('(max-width: 1020px)')
function closeMenu() {
  mobileMenu.value = false
}

let timer: number
onMounted(() => {
  route()
  window.addEventListener('hashchange', route)
  mobile.addEventListener('change', closeMenu)
  timer = window.setInterval(() => {
    if (session.value && live.value && !document.hidden)
      refresh()
  }, 60000)
})
onUnmounted(() => {
  clearInterval(timer)
  window.removeEventListener('hashchange', route)
  mobile.removeEventListener('change', closeMenu)
})
</script>

<template>
  <Login v-if="!session" />
  <div v-else class="shell" @keydown.esc="mobileMenu = false">
    <div class="mobile">
      <Brand />
      <button aria-label="Меню" :aria-expanded="mobileMenu" @click="mobileMenu = !mobileMenu">
        <Icon :icon="mobileMenu ? close : menu" />
      </button>
    </div>
    <button v-if="mobileMenu" class="shade" aria-label="Закрыть меню" @click="mobileMenu = false" />
    <aside :class="{ open: mobileMenu }">
      <Brand />
      <nav>
        <template v-for="(item, key) in pages" :key="key">
          <h3 v-if="key === 'overview' || key === 'performance'">
            {{ key === 'overview' ? 'Аудитория' : 'Мониторинг' }}
          </h3>
          <a :href="`#${key}`" :aria-current="page === key ? 'page' : undefined" @click.prevent="navigate(key)">
            <Icon :icon="item.icon" />{{ item.title }}
          </a>
        </template>
      </nav>
      <div class="profile">
        <span>{{ session.admin.name?.slice(0, 1).toUpperCase() || 'А' }}</span>
        <div><strong>{{ session.admin.name || 'Администратор' }}</strong><small>Администратор</small></div>
        <button aria-label="Выйти" title="Выйти" @click="logout">
          <Icon :icon="exit" />
        </button>
      </div>
    </aside>
    <main class="content" :inert="mobileMenu">
      <header class="toolbar">
        <div>
          <h1>{{ pages[page].title }}</h1>
          <p role="status">
            {{ loading ? 'Обновление…' : updated ? `Обновлено в ${updated} UTC` : 'Время в UTC' }}
          </p>
        </div>
        <div class="tools">
          <div class="switch" aria-label="Период">
            <button v-for="n in periods" :key="n" :aria-pressed="days === n" @click="days = n">
              {{ n === 1 ? 'Сегодня' : `${n} дней` }}
            </button>
          </div>
          <button :disabled="loading" aria-label="Обновить" title="Обновить" @click="refresh">
            <Icon :class="{ spin: loading }" :icon="reload" />
          </button>
          <label class="auto"><input v-model="live" type="checkbox"> Каждую минуту</label>
        </div>
      </header>
      <div v-if="error" class="notice" role="alert">
        <span>{{ error }} {{ data ? 'Показаны данные последнего успешного обновления.' : '' }}</span>
        <button @click="refresh">
          Повторить
        </button>
      </div>
      <div v-if="!data && loading" class="card empty">
        Загружаем данные…
      </div>
      <Overview v-if="data?.kind === 'overview'" :report="data" :days="days" @journal="journal" @visitors="activeVisitors" />
      <Visitors
        v-if="query.kind === 'visitors'"
        :report="data?.kind === 'visitors' ? data : undefined" :query="query"
        @filter="directory = { ...directory, ...$event }" @journal="journal"
      />
      <Adoption v-if="data?.kind === 'adoption'" :report="data" @journal="journal" />
      <Performance v-if="data?.kind === 'performance'" :report="data" @journal="journal" />
      <EventLog
        v-if="query.kind === 'events'" :report="data?.kind === 'events' ? data : undefined" :query="query"
        :page="cursors.length + 1" @filter="journal" @previous="cursors.pop()" @next="cursors.push($event)"
      />
      <System v-if="data?.kind === 'system'" :report="data" />
    </main>
  </div>
</template>

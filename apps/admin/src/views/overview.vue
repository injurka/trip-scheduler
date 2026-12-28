<script setup lang="ts">
import type { Overview, Period } from '@injurka/trip-contract/admin'
import type { EventFilter } from '../queries'
import people from '@iconify-icons/mdi/account-group-outline'
import right from '@iconify-icons/mdi/chevron-right'
import eye from '@iconify-icons/mdi/eye-outline'
import speed from '@iconify-icons/mdi/lightning-bolt-outline'
import pulse from '@iconify-icons/mdi/pulse'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import Tiles from '../components/tiles.vue'
import Trend from '../components/trend.vue'
import { label, ms, num, pct } from '../format'

const props = defineProps<{ report: Overview, days: Period }>()
defineEmits<{ journal: [EventFilter], visitors: [] }>()
const totals = computed(() => props.report.totals)
const tiles = computed(() => {
  const t = totals.value
  return [
    { title: 'Посетители', icon: people, value: num(t.guests + t.users), detail: `Аккаунты ${num(t.users)} · Гости ${num(t.guests)}` },
    { title: 'Просмотры', icon: eye, color: 'blue', value: num(t.views), detail: `Сессии ${num(t.sessions)}` },
    { title: 'Запросы API', icon: pulse, color: 'sand', value: num(t.requests), detail: `Ответ p95 · ${ms(t.apiP95)}` },
    { title: 'Запуск p95', icon: speed, color: 'plum', value: ms(t.readyP95), detail: `Замеры ${num(t.readySamples)}` },
  ]
})
const groups = computed(() => [
  { title: 'Экраны', key: 'page.view' },
  { title: 'Разделы поездки', key: 'trip.section' },
].map(group => ({ ...group, items: props.report.usage.filter(row => row.operation === group.key) })))
</script>

<template>
  <Tiles :items="tiles" />
  <div class="quick">
    <button @click="$emit('visitors')">
      <i />Активны за 5 минут <b>{{ num(totals.active) }}</b><Icon :icon="right" />
    </button>
    <span v-if="days > 1">Заходили в разные дни <b>{{ num(totals.returning) }}</b></span>
    <button @click="$emit('journal', { errors: true })">
      Ошибки <b :class="{ danger: totals.errors }">{{ num(totals.errors) }}</b>
      <small v-if="totals.requests">В API {{ pct(totals.apiErrors, totals.requests) }}</small>
      <Icon :icon="right" />
    </button>
  </div>
  <div class="split wide">
    <Trend :rows="report.trend" :hourly="days === 1" />
    <section class="card">
      <div class="heading">
        <h2>Платформы</h2><small>По просмотрам</small>
      </div>
      <div v-if="!report.platforms.length" class="empty">
        Просмотров пока нет
      </div>
      <div v-for="platform in report.platforms" :key="platform.platform" class="platform">
        <div><strong>{{ label(platform.platform) }}</strong><span>{{ num(platform.views) }} · {{ pct(platform.views, totals.views) }}</span></div>
        <progress :max="totals.views" :value="platform.views" />
        <small>Посетители {{ num(platform.visitors) }}</small>
      </div>
    </section>
  </div>
  <div class="split">
    <section v-for="group in groups" :key="group.key" class="card ranks">
      <div class="heading">
        <h2>{{ group.title }}</h2><small>Посетители / открытия</small>
      </div>
      <div v-if="!group.items.length" class="empty">
        За этот период открытий нет
      </div>
      <div class="rank-list">
        <button
          v-for="item in group.items" :key="item.screen ?? ''"
          @click="$emit('journal', { operation: item.operation, screen: item.screen ?? undefined })"
        >
          {{ label(item.screen) }}
          <progress :max="group.items[0].hits" :value="item.hits" />
          <span>{{ num(item.visitors) }} / <b>{{ num(item.hits) }}</b></span>
          <Icon :icon="right" />
        </button>
      </div>
    </section>
  </div>
  <p class="note">
    Посетители — уникальные аккаунты и гостевые ID. Один человек может попасть в обе группы. Для p95 приведено время, в которое укладывается 95% замеров.
  </p>
</template>

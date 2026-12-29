<script setup lang="ts">
import type { Overview } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import people from '@iconify-icons/mdi/account-group-outline'
import right from '@iconify-icons/mdi/chevron-right'
import eye from '@iconify-icons/mdi/eye-outline'
import speed from '@iconify-icons/mdi/lightning-bolt-outline'
import pulse from '@iconify-icons/mdi/pulse'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { ms, num, pct } from '~/01.shared/lib/format'
import { KitButton, Tiles } from '~/02.kit'
import { comparison, duration, periodCaption } from './comparison'

const props = defineProps<{ report: Overview, hourly: boolean, customRange?: boolean }>()
defineEmits<{ journal: [EventFilter], visitors: [] }>()
const totals = computed(() => props.report.totals)
const insights = computed(() => props.report.insights)
const incomplete = computed(() => {
  const info = insights.value
  return info && (info.start < info.telemetryCutoff || info.compareStart < info.telemetryCutoff)
})
const tiles = computed(() => {
  const { totals: t, insights: info, trend } = props.report
  const previous = incomplete.value ? undefined : info?.previous
  return [
    {
      title: 'Посетители',
      icon: people,
      value: num(t.guests + t.users),
      detail: `Аккаунты ${num(t.users)} · Гости ${num(t.guests)}`,
      sparkline: trend.map(row => row.guests + row.users),
      comparison: previous && comparison(t.guests + t.users, previous.visitors),
    },
    {
      title: 'Просмотры',
      icon: eye,
      color: 'blue',
      value: num(t.views),
      detail: `Сессии ${num(t.sessions)}`,
      sparkline: trend.map(row => row.views),
      comparison: previous && comparison(t.views, previous.views),
    },
    {
      title: 'Запросы API',
      icon: pulse,
      color: 'sand',
      value: num(t.requests),
      detail: `Ответ p95 · ${ms(t.apiP95)}`,
      sparkline: trend.map(row => row.requests),
      comparison: previous && comparison(t.requests, previous.requests),
    },
    {
      title: 'Запуск p95',
      icon: speed,
      color: 'plum',
      value: ms(t.readyP95),
      detail: `Замеры ${num(t.readySamples)}`,
      sparkline: info?.trend.map(row => row.readyP95),
      comparison: previous && comparison(t.readyP95, previous.readyP95, ms, true),
    },
  ]
})

const activity = computed(() => {
  const info = insights.value
  const { totals: t, trend } = props.report
  if (!info)
    return []
  const { previous } = info
  return [
    {
      title: 'Регистрации',
      value: num(info.registrations),
      detail: 'Новые аккаунты',
      sparkline: info.trend.map(row => row.registrations),
      comparison: comparison(info.registrations, previous.registrations),
    },
    {
      title: 'Поездки',
      color: 'blue',
      value: num(info.trips),
      detail: 'Создано за период',
      sparkline: info.trend.map(row => row.trips),
      comparison: comparison(info.trips, previous.trips),
    },
    {
      title: 'Средняя сессия',
      color: 'plum',
      value: duration(info.sessionMs),
      detail: 'В пределах периода',
      sparkline: info.trend.map(row => row.sessionMs),
      comparison: incomplete.value ? undefined : comparison(info.sessionMs, previous.sessionMs, duration),
    },
    {
      title: 'Ошибки',
      color: 'sand',
      value: num(t.errors),
      detail: `В API · ${num(t.apiErrors)} из ${num(t.requests)}`,
      sparkline: trend.map(row => row.errors),
      comparison: incomplete.value ? undefined : comparison(t.errors, previous.errors, num, true),
    },
  ]
})
const active = [
  { key: 'dau', name: 'DAU', days: 'день' },
  { key: 'wau', name: 'WAU', days: '7 дней' },
  { key: 'mau', name: 'MAU', days: '30 дней' },
] as const
</script>

<template>
  <p v-if="insights" class="note">
    {{ periodCaption(insights.start, insights.end) }} · Сравнение с {{ periodCaption(insights.compareStart, insights.compareEnd) }} · UTC
  </p>
  <p v-if="incomplete" class="note">
    Часть периода выходит за 90 дней хранения событий. Для посещаемости, сессий и ошибок показываем только доступные данные без сравнения.
  </p>
  <Tiles :items="tiles" />
  <Tiles v-if="insights" :items="activity" />
  <div class="quick">
    <KitButton variant="ghost" @click="$emit('visitors')">
      <i />{{ customRange ? 'Последние 5 минут периода' : 'Онлайн за 5 минут' }} <b>{{ num(totals.active) }}</b><Icon :icon="right" />
    </KitButton>
    <span v-if="!hourly">Заходили в разные дни <b>{{ num(totals.returning) }}</b></span>
    <KitButton variant="ghost" @click="$emit('journal', { errors: true })">
      Ошибки <b :class="{ danger: totals.errors }">{{ num(totals.errors) }}</b>
      <small v-if="totals.requests">В API {{ pct(totals.apiErrors, totals.requests) }}</small>
      <Icon :icon="right" />
    </KitButton>
  </div>
  <section v-if="insights" class="card rolling">
    <div>
      <h2>Активная аудитория</h2>
      <small>Уникальные посетители с просмотром за указанный срок до конца периода</small>
    </div>
    <div v-for="metric in active" :key="metric.key">
      <small>{{ metric.name }} · {{ metric.days }}</small>
      <b>{{ num(insights[metric.key]) }}</b>
      <small v-if="!incomplete">Было {{ num(insights.previous[metric.key]) }}</small>
    </div>
  </section>
</template>

<style scoped>
.rolling { display: grid; align-items: center; grid-template-columns: minmax(0, 2fr) repeat(3, minmax(0, 1fr)); gap: var(--gap); }
.rolling b { display: block; font-size: 21px; }
.rolling > div + div { border-left: 1px solid var(--line); padding-left: var(--gap); }
@media (max-width: 770px) {
  .rolling { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .rolling > div:first-child { grid-column: 1 / -1; }
  .rolling > div + div { border: 0; padding: 0; overflow-wrap: anywhere; }
}
.quick { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; color: var(--muted); font-size: 13px; margin-block: -7px; }
.quick button { padding: 0 10px; max-width: 100%; }
.quick b { color: var(--ink); font-size: 14px; margin-left: 3px; overflow-wrap: anywhere; }
.quick i { width: 8px; height: 8px; flex-shrink: 0; border-radius: 50%; background: var(--success); box-shadow: 0 0 0 4px color-mix(in srgb, var(--success) 16%, transparent); margin-right: 4px; }
.quick svg { color: var(--muted); font-size: 17px; transition: transform .18s var(--ease), color .18s; }
.quick .danger { color: var(--danger-text); }
@media (hover: hover) {
  .quick button:hover svg { color: var(--accent); transform: translateX(2px); }
}
@media (max-width: 520px) {
  .quick { gap: 0; margin-block: -4px; }
  .quick > span { padding: 5px 10px; overflow-wrap: anywhere; }
}
</style>

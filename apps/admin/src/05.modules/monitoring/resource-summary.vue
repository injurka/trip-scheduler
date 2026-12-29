<script setup lang="ts">
import type { InfrastructureReport, InfrastructureSample } from '@injurka/trip-contract/admin'
import chip from '@iconify-icons/mdi/chip'
import clock from '@iconify-icons/mdi/clock-outline'
import memory from '@iconify-icons/mdi/memory'
import pulse from '@iconify-icons/mdi/pulse'
import { alertWindowMinutes } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import { ms, num, pct, size } from '~/01.shared/lib/format'
import { KitMeter, Tiles } from '~/02.kit'
import { resourceValue, uptime } from '~/03.domain/monitoring/resources'
import { useViewOption } from '~/03.domain/preferences/view-options'

const props = defineProps<{ sample: InfrastructureSample, trend: InfrastructureReport['trend'] }>()
const metric = useViewOption<string>('metric', '')
function choose(key: string) {
  return () => {
    metric.value = key
  }
}
const tiles = computed(() => {
  const { sample: s, trend } = props
  return [
    { title: 'CPU процесса', action: choose('cpuPercent'), icon: chip, value: resourceValue('cpuPercent', s.cpuPercent), detail: '100% на одно ядро', sparkline: trend.map(p => p.cpuPercent) },
    { title: 'Память RSS', action: choose('rssBytes'), icon: memory, value: size(s.rssBytes), detail: `Куча JS · ${size(s.heapBytes)}`, sparkline: trend.map(p => p.rssBytes), color: 'blue' },
    { title: 'Цикл событий', action: choose('lagMs'), icon: clock, value: ms(s.lagMs), detail: 'Максимальная задержка', sparkline: trend.map(p => p.lagMs), color: 'sand' },
    { title: 'Запросы в секунду', action: choose('rps'), icon: pulse, value: resourceValue('rps', s.rps), detail: `За ${alertWindowMinutes} мин · ${s.requests === null ? '—' : num(s.requests)}`, sparkline: trend.map(p => p.rps), color: 'plum' },
  ]
})
const groups = computed(() => {
  const { sample: s } = props
  return [
    { title: 'Сервер API', items: {
      'Время работы': uptime(s.uptimeSeconds),
      'Задержка p95 / p99': `${ms(s.p95Ms)} / ${ms(s.p99Ms)}`,
      'Ошибки API': s.errorPercent === null ? '—' : `${num(s.errorPercent)}%`,
      'Потеряно событий': s.dropped === null ? '—' : num(s.dropped),
    } },
    { title: 'PostgreSQL', items: {
      'Соединения / лимит': `${num(s.connections)} / ${num(s.maxConnections)}`,
      'Активные': num(s.activeConnections),
      'Пул API / лимит': `${num(s.poolTotal)} / ${num(s.poolMax)}`,
      'Ожидают соединения': num(s.poolWaiting),
    }, meter: { label: 'Загрузка PostgreSQL', value: s.connections, max: s.maxConnections } },
    { title: 'Хранилище', items: {
      'Размер БД': size(s.databaseBytes),
      'Файлы в квотах': size(s.storageBytes),
      'Диск сервера API': size(s.totalBytes),
      'Свободно': size(s.freeBytes),
    }, meter: s.totalBytes && s.freeBytes !== null
      ? { label: 'Занято или зарезервировано на диске', value: s.totalBytes - s.freeBytes, max: s.totalBytes }
      : null },
    { title: 'Сеть сервера', items: {
      'Получено в секунду': resourceValue('receivedBps', s.receivedBps),
      'Отправлено в секунду': resourceValue('sentBps', s.sentBps),
    }, note: 'Сумма по интерфейсам Linux без локального трафика. Скорость появится со второго замера, если сервер видит сетевые счётчики.' },
  ]
})
</script>

<template>
  <Tiles :items="tiles" />
  <slot />
  <div class="split">
    <section v-for="group in groups" :key="group.title" class="card">
      <h2>{{ group.title }}</h2>
      <dl>
        <div v-for="(value, title) in group.items" :key="title">
          <dt>{{ title }}</dt><dd>{{ value }}</dd>
        </div>
      </dl>
      <template v-if="group.meter">
        <small>{{ group.meter.label }} · {{ pct(group.meter.value, group.meter.max) }}</small>
        <KitMeter v-bind="group.meter" />
      </template>
      <p v-if="group.note" class="note">
        {{ group.note }}
      </p>
    </section>
  </div>
</template>

<style scoped>
dl { margin-top: 12px; }
dl div { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-top: 1px solid var(--line); }
dt { color: var(--muted); }
dd { text-align: right; }
small { margin: 8px 0; }
p { margin-top: 12px; }
</style>

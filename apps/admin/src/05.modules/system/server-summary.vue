<script setup lang="ts">
import type { Report } from '@injurka/trip-contract/admin'
import accounts from '@iconify-icons/mdi/account-group-outline'
import cloud from '@iconify-icons/mdi/cloud-outline'
import database from '@iconify-icons/mdi/database-outline'
import files from '@iconify-icons/mdi/file-document-multiple-outline'
import trip from '@iconify-icons/mdi/map-marker-path'
import map from '@iconify-icons/mdi/map-outline'
import pulse from '@iconify-icons/mdi/pulse'
import server from '@iconify-icons/mdi/server-outline'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { ms, num, pct, size } from '~/01.shared/lib/format'
import { KitNotice, Tiles } from '~/02.kit'

const props = defineProps<{ report: Extract<Report, { kind: 'system' }> }>()
const metrics: Record<string, string> = {
  'CPU · 100% на ядро': 'cpuPercent',
  'Память RSS / куча': 'rssBytes',
  'Соединения с БД / лимит': 'connections',
  'Размер БД': 'databaseBytes',
}
const tiles = computed(() => {
  const { product: p, storage: s, database: d } = props.report
  return [
    { title: 'Аккаунты', icon: accounts, value: num(p.users), detail: `За период +${num(p.newUsers)}` },
    { title: 'Поездки', icon: trip, color: 'blue', value: num(p.trips), detail: `За период +${num(p.newTrips)}` },
    { title: 'Файлы в квотах', icon: files, color: 'sand', value: size(s.usedBytes), detail: `${pct(s.usedBytes, s.quotaBytes)} от ${size(s.quotaBytes)}` },
    { title: 'PostgreSQL', icon: database, color: 'plum', value: size(d.sizeBytes), detail: `Проверка связи · ${ms(d.pingMs)}` },
  ]
})
const groups = computed(() => {
  const { product: p, process: runtime, database: db, recorder: log, storage } = props.report
  const uptime = runtime.uptimeSeconds
  return [
    { title: 'Сервер API', icon: server, items: {
      'Время работы': `${Math.floor(uptime / 86400)} дн. ${Math.floor(uptime / 3600) % 24} ч ${Math.floor(uptime / 60) % 60} мин`,
      'Размер БД': size(db.sizeBytes),
      'CPU · 100% на ядро': `${num(runtime.cpuPercent)}%`,
      'Память RSS / куча': `${size(runtime.rssBytes)} / ${size(runtime.heapUsedBytes)}`,
      'Соединения с БД / лимит': `${db.poolTotal} / ${db.poolMax}`,
      'Свободно / ожидают': `${db.poolIdle} / ${db.poolWaiting}`,
    } },
    { title: 'Сбор событий', icon: pulse, items: {
      'Приём': log.enabled ? 'Включён' : 'Отключён',
      'Хранение': `${log.retentionDays} дней`,
      'В очереди': num(log.pending),
      'Записано с запуска': num(log.stored),
      'Потеряно с запуска': num(log.dropped),
      ...log.duplicates !== undefined && {
        'Повторные доставки': num(log.duplicates),
        'Переполнение очереди': num(log.overflow ?? 0),
        'Ошибки записи': num(log.writeFailures ?? 0),
      },
    } },
    { title: 'Поездки и публикации', icon: map, items: {
      'Публичные поездки': num(p.publicTrips),
      'Черновики / планы / завершены': [p.draftTrips, p.plannedTrips, p.completedTrips].map(num).join(' / '),
      'Активности': num(p.activities),
      'Воспоминания': num(p.memories),
      'Публикации / комментарии': `${num(p.posts)} / ${num(p.comments)}`,
    } },
    { title: 'Хранилище', icon: cloud, items: {
      'Добавлено файлов за период': num(storage.media.reduce((sum, item) => sum + item.newFiles, 0)),
      'Их объём': size(storage.media.reduce((sum, item) => sum + item.newBytes, 0)),
      'Аккаунты на лимите': num(storage.usersAtLimit),
      'Задачи очистки': num(storage.cleanupPending),
      'Из них с повторами': num(storage.cleanupRetries),
    } },
  ]
})
</script>

<template>
  <Tiles :items="tiles" />
  <KitNotice v-if="!report.recorder.enabled || report.recorder.dropped">
    {{ report.recorder.enabled ? `Потеряно событий с запуска процесса — ${num(report.recorder.dropped)}. Данные могут быть неполными.` : 'Сбор событий отключён на сервере.' }}
  </KitNotice>
  <div class="split">
    <section v-for="group in groups" :key="group.title" class="card">
      <h2><Icon :icon="group.icon" />{{ group.title }}</h2>
      <dl>
        <div v-for="(value, key) in group.items" :key="key">
          <dt>
            <a v-if="metrics[key]" href="#infrastructure" class="link" :data-metric="metrics[key]">{{ key }} ↗</a>
            <template v-else>
              {{ key }}
            </template>
          </dt>
          <dd>{{ value }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>

<style scoped>
h2 { display: flex; align-items: center; gap: 9px; }
h2 svg { color: var(--accent); font-size: 21px; }
dl { margin-top: 15px; }
dl div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 0;
  border-top: 1px solid var(--line);
  overflow-wrap: anywhere;
}
dl div:last-child { padding-bottom: 0; }
dt { color: var(--muted); }
dd { text-align: right; }
@media (max-width: 520px) {
  dl div { font-size: 13px; gap: 10px; }
}
</style>

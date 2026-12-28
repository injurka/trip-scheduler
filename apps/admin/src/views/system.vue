<script setup lang="ts">
import type { Report } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import Tiles from '../components/tiles.vue'
import { date, label, ms, num, pct, size } from '../format'

const props = defineProps<{ report: Extract<Report, { kind: 'system' }> }>()
const tiles = computed(() => {
  const { product: p, storage: s, database: d } = props.report
  return [
    { title: 'Аккаунты', value: num(p.users), detail: `За период +${num(p.newUsers)}` },
    { title: 'Поездки', value: num(p.trips), detail: `За период +${num(p.newTrips)}` },
    { title: 'Файлы в квотах', value: size(s.usedBytes), detail: `${pct(s.usedBytes, s.quotaBytes)} от ${size(s.quotaBytes)}` },
    { title: 'PostgreSQL', value: size(d.sizeBytes), detail: `Проверка связи · ${ms(d.pingMs)}` },
  ]
})
const groups = computed(() => {
  const { product: p, process: runtime, database: db, recorder: log, storage } = props.report
  const uptime = runtime.uptimeSeconds
  return [
    { title: 'Сервер API', items: {
      'Время работы': `${Math.floor(uptime / 86400)} дн. ${Math.floor(uptime / 3600) % 24} ч ${Math.floor(uptime / 60) % 60} мин`,
      'CPU · 100% на ядро': `${num(runtime.cpuPercent)}%`,
      'Память RSS / куча': `${size(runtime.rssBytes)} / ${size(runtime.heapUsedBytes)}`,
      'Соединения с БД / лимит': `${db.poolTotal} / ${db.poolMax}`,
      'Свободно / ожидают': `${db.poolIdle} / ${db.poolWaiting}`,
    } },
    { title: 'Сбор событий', items: {
      'Приём': log.enabled ? 'Включён' : 'Отключён',
      'Хранение': `${log.retentionDays} дней`,
      'В очереди': num(log.pending),
      'Записано с запуска': num(log.stored),
      'Потеряно с запуска': num(log.dropped),
    } },
    { title: 'Поездки и публикации', items: {
      'Публичные поездки': num(p.publicTrips),
      'Черновики / планы / завершены': [p.draftTrips, p.plannedTrips, p.completedTrips].map(num).join(' / '),
      'Активности': num(p.activities),
      'Воспоминания': num(p.memories),
      'Публикации / комментарии': `${num(p.posts)} / ${num(p.comments)}`,
    } },
    { title: 'Хранилище', items: {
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
  <div v-if="!report.recorder.enabled || report.recorder.dropped" class="notice">
    {{ report.recorder.enabled ? `Потеряно событий с запуска процесса — ${num(report.recorder.dropped)}. Данные могут быть неполными.` : 'Сбор событий отключён на сервере.' }}
  </div>
  <div class="split">
    <section v-for="group in groups" :key="group.title" class="card">
      <h2>{{ group.title }}</h2>
      <dl>
        <div v-for="(value, key) in group.items" :key="key">
          <dt>{{ key }}</dt><dd>{{ value }}</dd>
        </div>
      </dl>
    </section>
  </div>
  <section class="card sheet">
    <h2>Сохранённые вложения</h2>
    <div v-if="report.storage.media.length" class="table-wrap">
      <table>
        <thead><tr><th>Раздел</th><th>Файлы</th><th>Объём</th><th>Новых</th><th>Объём новых</th></tr></thead>
        <tbody>
          <tr v-for="m in report.storage.media" :key="m.placement">
            <td>{{ label(m.placement) }}</td><td>{{ num(m.files) }}</td><td>{{ size(m.bytes) }}</td><td>{{ num(m.newFiles) }}</td><td>{{ size(m.newBytes) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="empty">
      Вложений пока нет
    </p>
  </section>
  <section class="card sheet">
    <h2>Использование ИИ за период</h2>
    <div v-if="report.ai.length" class="table-wrap">
      <table>
        <thead><tr><th>Модель</th><th>Аккаунты</th><th>Запросы</th><th>Входные токены</th><th>Выходные токены</th><th>Оценка, USD</th></tr></thead>
        <tbody>
          <tr v-for="m in report.ai" :key="m.model">
            <td>{{ m.model }}</td><td>{{ num(m.users) }}</td><td>{{ num(m.requests) }}</td><td>{{ num(m.inputTokens) }}</td>
            <td>{{ num(m.outputTokens) }}</td><td>{{ m.estimatedUsd.toFixed(4) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="empty">
      Запросов за этот период нет
    </p>
  </section>
  <p class="note">
    Снимок на {{ date(report.capturedAt) }} UTC. Ресурсы и очередь показаны для ответившего процесса. CPU измерен за 250 мс. Расходы ИИ рассчитаны по текущим ценам моделей.
  </p>
</template>

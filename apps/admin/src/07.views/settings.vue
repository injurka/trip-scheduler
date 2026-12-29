<script setup lang="ts">
import type { Report } from '@injurka/trip-contract/admin'
import type { Preferences } from '~/03.domain/preferences'
import { KitButton, KitSegments, KitSelect, KitSwitch } from '~/02.kit'
import { intervals } from '~/03.domain/preferences'

defineProps<{ report: Extract<Report, { kind: 'settings' }> }>()
const prefs = defineModel<Preferences>('prefs', { required: true })
const live = defineModel<boolean>('live', { required: true })
const themes = [
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
  { value: 'system', label: 'Системная' },
] as const
const frequency = intervals.map(value => ({ value: String(value), label: value === 30 ? '30 секунд' : value === 60 ? '1 минута' : value === 120 ? '2 минуты' : '5 минут' }))
function interval(value: string) {
  prefs.value.seconds = intervals.find(n => n === Number(value)) ?? 60
}
</script>

<template>
  <div class="split">
    <section class="card">
      <h2>Оформление</h2>
      <p>Системная тема меняется вместе с настройкой устройства.</p>
      <KitSegments v-model="prefs.theme" label="Тема" :options="themes" />
    </section>
    <section class="card">
      <h2>Обновление данных</h2>
      <p>В скрытой вкладке таймер пропускает обновления.</p>
      <div class="filters">
        <KitSwitch v-model="live" label="Автоматически" />
        <KitSelect :model-value="String(prefs.seconds)" :options="frequency" label="Интервал" @update:model-value="interval" />
      </div>
    </section>
    <section class="card">
      <h2>Личные настройки</h2>
      <p>Сохранено наборов фильтров · {{ prefs.saved.length }}. Настройки таблиц привязаны к этому браузеру и аккаунту.</p>
      <KitButton @click="prefs.hidden = {}">
        Показывать все столбцы
      </KitButton>
    </section>
    <section class="card">
      <h2>Сбор данных</h2>
      <strong>{{ report.enabled ? 'Включён' : 'Отключён' }}</strong>
      <p>Сервер хранит события {{ report.retentionDays }} дней. За пределами этого окна статистика может быть неполной.</p>
    </section>
  </div>
</template>

<style scoped>
.card { display: flex; flex-direction: column; align-items: start; gap: 14px; }
strong { color: var(--accent); }
</style>

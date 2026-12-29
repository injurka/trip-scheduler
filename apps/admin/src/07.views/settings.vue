<script setup lang="ts">
import type { Report } from '@injurka/trip-contract/admin'
import type { Preferences } from '~/03.domain/preferences'
import check from '@iconify-icons/mdi/check-circle'
import system from '@iconify-icons/mdi/theme-light-dark'
import moon from '@iconify-icons/mdi/weather-night'
import sun from '@iconify-icons/mdi/weather-sunny'
import { Icon } from '@iconify/vue'
import { apiHost } from '~/00.infrastructure'
import { palettes, themeNames } from '~/01.shared/theme'
import { KitButton, KitSegments, KitSelect, KitSwitch } from '~/02.kit'
import { intervals } from '~/03.domain/preferences'
import { pages } from '~/06.layouts/navigation'

defineProps<{ report?: Extract<Report, { kind: 'settings' }>, loading: boolean }>()
const prefs = defineModel<Preferences>('prefs', { required: true })
function move(index: number, delta: number) {
  const list = [...(prefs.value.favorites ?? [])]
  const [page] = list.splice(index, 1)
  list.splice(index + delta, 0, page)
  prefs.value.favorites = list
}
const themes = [
  { value: 'light', label: 'Светлая', icon: sun, name: themeNames.light, colors: Object.values(palettes.light) },
  { value: 'dark', label: 'Тёмная', icon: moon, name: themeNames.dark, colors: Object.values(palettes.dark) },
  { value: 'system', label: 'Системная', icon: system, name: 'Как на устройстве', colors: [] },
] as const
const frequency = intervals.map(value => ({ value: String(value), label: value === 30 ? '30 секунд' : value === 60 ? '1 минута' : value === 120 ? '2 минуты' : '5 минут' }))
function interval(value: string) {
  prefs.value.seconds = intervals.find(n => n === Number(value)) ?? 60
}

function moveTheme(event: KeyboardEvent) {
  const index = themes.findIndex(option => option.value === prefs.value.theme)
  const next = (index + 1) % themes.length
  const prev = (index + themes.length - 1) % themes.length
  const positions: Record<string, number> = {
    ArrowLeft: prev,
    ArrowUp: prev,
    ArrowRight: next,
    ArrowDown: next,
    Home: 0,
    End: themes.length - 1,
  }
  if (!Object.hasOwn(positions, event.key) || !(event.currentTarget instanceof HTMLElement))
    return
  event.preventDefault()
  const target = positions[event.key]
  prefs.value.theme = themes[target].value
  event.currentTarget.querySelectorAll('button')[target]?.focus()
}
</script>

<template>
  <div class="split">
    <section class="card appearance">
      <h2>Оформление</h2>
      <div class="themes" role="group" aria-label="Тема" @keydown="moveTheme">
        <KitButton
          v-for="theme in themes" :key="theme.value" class="preset" :class="{ system: theme.value === 'system' }"
          :aria-pressed="prefs.theme === theme.value" :tabindex="prefs.theme === theme.value ? 0 : -1"
          @click="prefs.theme = theme.value"
        >
          <span v-if="theme.colors.length" class="swatches" aria-hidden="true">
            <span v-for="(color, index) in theme.colors" :key="index" :style="{ backgroundColor: color }" />
          </span>
          <span class="mode">
            <Icon :icon="theme.icon" />
            <span>{{ theme.label }}</span>
            <Icon v-if="prefs.theme === theme.value" class="selected" :icon="check" />
          </span>
          <span class="name">{{ theme.name }}</span>
        </KitButton>
      </div>
    </section>
    <section class="card">
      <h2>Обновление данных</h2>
      <p>Настройки сохраняются для вашего аккаунта в этом браузере. В скрытой вкладке обновления приостанавливаются.</p>
      <div class="filters">
        <KitSwitch v-model="prefs.autoRefresh" label="Автоматически" />
        <KitSelect :model-value="String(prefs.seconds)" :options="frequency" label="Интервал" @update:model-value="interval" />
      </div>
    </section>
    <section class="card">
      <h2>Личные настройки</h2>
      <KitSegments label="Плотность таблиц" :model-value="prefs.density ?? 'compact'" :options="[{ value: 'compact', label: 'Компактно' }, { value: 'comfortable', label: 'Свободно' }] as const" @update:model-value="prefs.density = $event" />
      <p>Звёздочка в меню закрепляет раздел в избранном. Можно выбрать до шести разделов.</p>
      <div v-for="(key, i) of prefs.favorites" :key="key" class="favorite">
        <span>{{ pages[key]?.title }}</span>
        <KitButton :disabled="i === 0" :aria-label="`Выше · ${pages[key]?.title}`" @click="move(i, -1)">
          ↑
        </KitButton>
        <KitButton :disabled="i + 1 === prefs.favorites?.length" :aria-label="`Ниже · ${pages[key]?.title}`" @click="move(i, 1)">
          ↓
        </KitButton>
      </div>
      <p>Сохранено наборов фильтров · {{ prefs.saved.length }}. Настройки таблиц привязаны к этому браузеру и аккаунту.</p>
      <KitButton @click="prefs.hidden = {}">
        Показывать все столбцы
      </KitButton>
    </section>
    <section class="card">
      <h2>Сбор данных</h2>
      <p class="host">
        Сервер · {{ apiHost() }}
      </p>
      <template v-if="report">
        <strong>{{ report.enabled ? 'Включён' : 'Отключён' }}</strong>
        <p>Сервер хранит события {{ report.retentionDays }} дней. За пределами этого окна статистика может быть неполной.</p>
      </template>
      <p v-else>
        {{ loading ? 'Уточняем состояние сбора…' : 'Статус сервера недоступен. Личные настройки можно менять.' }}
      </p>
    </section>
  </div>
</template>

<style scoped>
.host { overflow-wrap: anywhere; }
.favorite { display: flex; align-items: center; gap: 6px; }
.favorite span { margin-right: auto; }
.card { display: flex; flex-direction: column; align-items: start; gap: 14px; }
.appearance { container-type: inline-size; }
.filters { align-self: stretch; }
.themes { width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
@container (max-width: 311px) {
  .themes { grid-template-columns: minmax(0, 1fr); }
}
.themes .preset {
  flex-direction: column;
  justify-content: start;
  align-items: stretch;
  text-align: left;
  padding: 10px;
  gap: 5px;
  color: var(--ink);
}
.swatches {
  height: 26px;
  display: flex;
  overflow: hidden;
  border-radius: 5px;
  border: 1px solid var(--line);
  margin-bottom: 5px;
}
.swatches span { flex: 1; }
.mode { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }
.mode svg { font-size: 17px; }
.selected { margin-left: auto; }
.name { font-weight: 610; color: var(--ink); }
.themes .system { grid-column: 1 / -1; flex-direction: row; align-items: center; flex-wrap: wrap; column-gap: 12px; }
.system .mode { flex: auto; font-size: 13px; }
.system .name { color: var(--muted); font-size: 12px; font-weight: 450; }
.themes .preset[aria-pressed=true] {
  background-color: color-mix(in srgb, var(--accent) 5%, var(--surface));
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.preset[aria-pressed=true] :is(.mode, .name) { color: var(--link); }
strong { color: var(--link); }
</style>

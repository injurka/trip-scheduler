<script setup lang="ts">
import type { DateWindow, Report, ReportQuery } from '@injurka/trip-contract/admin'
import type { Preferences } from '~/03.domain/preferences'
import type { ViewOptions } from '~/03.domain/preferences/view-options'
import type { EventFilter } from '~/03.domain/telemetry'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import bookmark from '@iconify-icons/mdi/bookmark-outline'
import calendar from '@iconify-icons/mdi/calendar-range'
import close from '@iconify-icons/mdi/close'
import compareIcon from '@iconify-icons/mdi/compare-horizontal'
import more from '@iconify-icons/mdi/dots-horizontal'
import magnify from '@iconify-icons/mdi/magnify'
import { Icon } from '@iconify/vue'
import { computed, onMounted, onUnmounted, ref, toRef, useTemplateRef, watch } from 'vue'
import { KitButton, KitCalendar, KitCopy, KitDialog, KitSelect, KitSwitch, KitTextField } from '~/02.kit'
import { asCsv, reportCsv, saveFile, tableValue } from './export'
import Search from './search.vue'
import { defaultTable, useTables } from './use-tables'

type Page = ReportQuery['kind']
const props = defineProps<{
  root: HTMLElement | null
  pages: Record<Page, { title: string, icon: { body: string } }>
  query: ReportQuery
  data?: Report
  link: string
  view: ViewOptions
}>()
const emit = defineEmits<{ restore: [query: ReportQuery, view?: ViewOptions], navigate: [key: Page], journal: [filter: EventFilter], visitors: [term: string], sessions: [filter: SessionFilter, range?: DateWindow] }>()
const prefs = defineModel<Preferences>('prefs', { required: true })
const range = defineModel<DateWindow>('range')
const compare = defineModel<DateWindow>('compare')
const dialog = ref<'saved' | 'range' | 'compare' | 'search' | 'tools'>()
const name = ref('')
const filterName = useTemplateRef('filterName')
const id = ref('')
const tables = useTables(toRef(props, 'root'), () => props.query.kind, prefs.value)
const table = computed(() => tables.value.find(item => item.id === id.value) ?? defaultTable(tables.value))
const options = computed(() => tables.value.map(item => ({ value: item.id, label: item.label })))
const dateLabel = (dates: DateWindow) => [dates.from, dates.to].map(value => value.split('-').reverse().join('.')).join(' – ')
const filename = computed(() => `trip-scheduler-${props.query.kind}-${new Date().toISOString().slice(0, 10)}`)

function changeColumns(key: string, index: number, visible: boolean) {
  const hidden = prefs.value.hidden[key] ?? []
  prefs.value.hidden[key] = visible ? hidden.filter(column => column !== index) : [...hidden, index]
}

function openSessions(filter: SessionFilter, period?: DateWindow) {
  dialog.value = undefined
  emit('sessions', filter, period)
}

function save() {
  const title = name.value.trim()
  if (!title)
    return
  const saved = prefs.value.saved.filter(item => item.title !== title)
  const query = { ...props.query }
  if ('page' in query)
    query.page = 1
  if (query.kind === 'sessions') {
    delete query.after
    if (query.content)
      query.content = { ...query.content, page: 1 }
  }
  if (query.kind === 'events')
    delete query.before
  prefs.value.saved = [{ title, query, view: { ...props.view } }, ...saved].slice(0, 30)
  // Clearing the field disables the submit button. Keep keyboard focus in the dialog.
  filterName.value?.focus()
  name.value = ''
}

function csv() {
  if (!table.value)
    return
  const { element, headers, id } = table.value
  const rows = Array.from(element.rows).map(row => Array.from(row.cells)
    .filter(cell => headers[cell.cellIndex] && !prefs.value.hidden[id]?.includes(cell.cellIndex))
    .map(tableValue))
  saveFile(`${filename.value}.csv`, asCsv(rows), 'text/csv;charset=utf-8')
}

function shortcut(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK' && !document.querySelector('[aria-modal=true]')) {
    event.preventDefault()
    dialog.value = 'search'
  }
}
function setDates(value?: DateWindow) {
  if (dialog.value === 'compare')
    compare.value = value
  else
    range.value = value
  dialog.value = undefined
}
onMounted(() => document.addEventListener('keydown', shortcut))
onUnmounted(() => document.removeEventListener('keydown', shortcut))
watch(() => props.query.kind, () => {
  dialog.value = undefined
  id.value = ''
})
</script>

<template>
  <div class="report-tools">
    <button class="search" @click="dialog = 'search'">
      <Icon :icon="magnify" />Поиск <kbd>Ctrl K</kbd>
    </button>
    <template v-if="query.kind !== 'settings'">
      <button :class="{ active: range }" @click="dialog = 'range'">
        <Icon :icon="calendar" />{{ range ? dateLabel(range) : 'Даты' }}
      </button>
      <button v-if="query.kind === 'overview'" :class="{ active: compare }" @click="dialog = 'compare'">
        <Icon :icon="compareIcon" />{{ compare ? dateLabel(compare) : 'Сравнить' }}
      </button>
      <button aria-label="Сохранённые фильтры" @click="dialog = 'saved'">
        <Icon :icon="bookmark" />Сохранённые
      </button>
    </template>
    <button aria-label="Действия с отчётом" @click="dialog = 'tools'">
      <Icon :icon="more" />
    </button>
  </div>
  <Search
    v-if="dialog === 'search'" :pages="pages" @close="dialog = undefined"
    @navigate="dialog = undefined; emit('navigate', $event)" @journal="dialog = undefined; emit('journal', $event)"
    @visitors="dialog = undefined; emit('visitors', $event)" @sessions="openSessions"
  />
  <KitDialog v-if="dialog === 'range' || dialog === 'compare'" :title="dialog === 'range' ? 'Период отчёта' : 'Период для сравнения'" @close="dialog = undefined">
    <KitCalendar :initial="dialog === 'range' ? range : compare" :max="new Date().toISOString().slice(0, 10)" :limit="90" @apply="setDates" />
    <button class="link" @click="setDates()">
      {{ dialog === 'range' ? 'Вернуть стандартный период' : 'Сравнивать с предыдущим периодом' }}
    </button>
  </KitDialog>
  <KitDialog v-if="dialog === 'saved'" title="Сохранённые фильтры" @close="dialog = undefined">
    <form class="save" @submit.prevent="save">
      <KitTextField ref="filterName" v-model="name" type="text" label="Название набора" maxlength="60" placeholder="Например, ошибки API за неделю" />
      <KitButton type="submit" variant="primary" :disabled="!name.trim()">
        Сохранить
      </KitButton>
    </form>
    <p>До 30 наборов хранятся в этом браузере для вашей учётной записи. Одинаковое название обновляет набор.</p>
    <div v-for="(item, i) of prefs.saved" :key="item.title" class="saved">
      <button class="link" @click="dialog = undefined; emit('restore', item.query, item.view)">
        {{ item.title }} <small>{{ pages[item.query.kind].title }}</small>
      </button>
      <KitButton icon-only variant="ghost" :aria-label="`Удалить ${item.title}`" @click="prefs.saved.splice(i, 1)">
        <Icon :icon="close" />
      </KitButton>
    </div>
  </KitDialog>
  <KitDialog v-if="dialog === 'tools'" title="Действия с отчётом" @close="dialog = undefined">
    <div class="actions">
      <KitCopy :value="link" label="Копировать ссылку на отчёт">
        Копировать ссылку на отчёт
      </KitCopy>
      <p>Ссылка включает параметры запроса, в том числе поиск и ID. Доступ к данным требует входа администратора.</p>
      <p>JSON содержит весь ответ API, включая скрытые столбцы, имена и идентификаторы при их наличии. Проверьте файл перед передачей.</p>
      <KitButton :disabled="!data" @click="saveFile(`${filename}.json`, JSON.stringify(data, null, 2), 'application/json')">
        Скачать текущий ответ JSON
      </KitButton>
      <KitButton v-if="data && !table" @click="saveFile(`${filename}.csv`, reportCsv(data), 'text/csv;charset=utf-8')">
        Скачать поля отчёта CSV
      </KitButton>
      <template v-if="table">
        <h2>Столбцы и экспорт</h2>
        <KitSelect v-if="options.length > 1" label="Таблица" :options="options" :model-value="table.id" @update:model-value="id = $event" />
        <div class="columns">
          <template v-for="(column, i) in table.headers" :key="i">
            <KitSwitch v-if="i && column" :label="column" :model-value="!prefs.hidden[table.id]?.includes(i)" @update:model-value="changeColumns(table.id, i, $event)" />
          </template>
        </div>
        <KitButton variant="ghost" :aria-disabled="!prefs.hidden[table.id]?.length" @click="prefs.hidden[table.id]?.length && (prefs.hidden[table.id] = [])">
          Вернуть все столбцы таблицы
        </KitButton>
        <KitButton variant="primary" @click="csv">
          Скачать видимые столбцы CSV
        </KitButton>
        <p>Экспортируется текущая страница выбранной таблицы.</p>
      </template>
    </div>
  </KitDialog>
</template>

<style scoped>
.report-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-block: -6px -4px; }
.report-tools button { background: transparent; padding: 6px 9px; color: var(--muted); font-weight: 520; font-size: 13px; border-radius: 9px; }
.report-tools button:hover, .report-tools .active { background: var(--accent-soft); color: var(--link); }
.report-tools svg { font-size: 18px; }
.search { margin-right: auto; }
kbd { font: inherit; font-size: 11px; border: 1px solid var(--field-line); padding: 1px 5px; border-radius: 5px; }
.save, .saved { display: flex; gap: 10px; align-items: end; margin-block: 14px; }
.saved { align-items: center; justify-content: space-between; border-top: 1px solid var(--line); margin-bottom: 0; padding-top: 10px; }
.saved button { overflow-wrap: anywhere; }
.save .field { flex: 1; }
.actions { display: grid; gap: 14px; }
.actions [aria-disabled=true] { opacity: .65; cursor: default; }
.columns { display: flex; flex-wrap: wrap; gap: 6px 18px; }
@media (max-width: 590px) {
  kbd { display: none; }
  .report-tools { gap: 2px; margin-block: -6px; }
  .report-tools button { padding: 6px 4px; font-size: 12px; gap: 4px; min-height: 36px; }
  .report-tools svg { font-size: 16px; }
}
@media (max-width: 380px) {
  .report-tools button:not(.search):not(:last-child) svg { display: none; }
}
</style>

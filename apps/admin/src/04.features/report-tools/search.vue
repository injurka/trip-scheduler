<script setup lang="ts">
import type { AdminMatch, DateWindow, ReportQuery } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import magnify from '@iconify-icons/mdi/magnify'
import { Icon } from '@iconify/vue'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { KitDialog, KitTextField } from '~/02.kit'
import { useLookup } from '~/03.domain/reports/lookup'
import { actions, clientOperations } from '~/03.domain/telemetry'

type Page = ReportQuery['kind']
const props = defineProps<{ pages: Record<Page, { title: string, icon: { body: string } }> }>()
const emit = defineEmits<{ close: [], navigate: [key: Page], journal: [filter: EventFilter], visitors: [term: string], sessions: [filter: SessionFilter, range?: DateWindow] }>()
const term = ref('')
const text = computed(() => term.value.trim())
const needle = computed(() => text.value.toLowerCase())
const matches = computed(() => (Object.keys(props.pages) as Page[]).filter(key => props.pages[key].title.toLowerCase().includes(needle.value)))
const operations = computed(() => needle.value ? Object.entries({ ...actions, ...clientOperations }).filter(([id, name]) => `${id} ${name}`.toLowerCase().includes(needle.value)).slice(0, 6) : [])
const { results, pending, failed } = useLookup(() => text.value)
const list = useTemplateRef('list')
const types = { session: 'Сессия', user: 'Пользователь', trip: 'Поездка', post: 'Пост' }
const links = computed(() => {
  const value = text.value
  const items: { label: string, filter: EventFilter }[] = []
  if (/^[1-5]\d\d$/.test(value))
    items.push({ label: 'HTTP', filter: { status: Number(value) } })
  if (/^v?\d+\./.test(value))
    items.push({ label: 'Версия', filter: { release: value } })
  if (/^[\w.\-/]+$/.test(value)) {
    if (!operations.value.some(([id]) => id === value))
      items.push({ label: 'Операция', filter: { operation: value } })
    items.push({ label: 'Код', filter: { code: value } })
    if (!items.some(item => item.filter.release))
      items.push({ label: 'Версия', filter: { release: value } })
  }
  return items
})
function open(item: AdminMatch) {
  if (item.kind === 'session') {
    emit('sessions', { actor: item.actor, sessionId: item.id }, { from: item.from, to: item.to })
    return
  }
  const actor = { kind: 'user' as const, id: item.userId }
  const tab = item.kind === 'user' ? 'profile' : item.kind === 'trip' ? 'trips' : 'posts'
  emit('sessions', { actor, content: { tab, scope: 'others', page: 1, ...(item.kind !== 'user' && { id: item.id }) } })
}
function move(delta: number) {
  const buttons = Array.from(list.value?.querySelectorAll('button') ?? [])
  if (buttons.length) {
    const current = buttons.findIndex(item => item === document.activeElement)
    buttons[(current + delta + buttons.length) % buttons.length]?.focus()
  }
}
const queued = ref('')
watch(text, () => {
  queued.value = ''
})
watch(pending, (loading) => {
  if (!loading && queued.value && queued.value === text.value) {
    queued.value = ''
    choose()
  }
})
function choose() {
  if (matches.value[0])
    emit('navigate', matches.value[0])
  else if (pending.value && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(text.value))
    queued.value = text.value
  else if (results.value[0])
    open(results.value[0])
  else if (operations.value[0])
    emit('journal', { operation: operations.value[0][0] })
  else if (links.value[0] && (/^v?\d+\.|^[1-5]\d\d$/.test(text.value)))
    emit('journal', links.value[0].filter)
  else if (needle.value)
    emit('visitors', text.value)
}
</script>

<template>
  <KitDialog title="Поиск по панели" @close="emit('close')">
    <KitTextField v-model="term" label="Раздел, действие, имя или ID" hide-label placeholder="Раздел, действие, имя или ID" type="search" :icon="magnify" maxlength="80" @keydown.down.prevent="move(1)" @keydown.enter.prevent="choose" />
    <p>Поиск по имени, публичному названию или полному ID. Для журнала введите версию, операцию, код или HTTP-статус.</p>
    <div ref="list" class="matches" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)">
      <button v-for="key in matches" :key="key" @click="emit('navigate', key)">
        <Icon :icon="pages[key].icon" />{{ pages[key].title }}
      </button>
      <span role="status">{{ pending ? 'Ищем в базе…' : failed ? 'Поиск в базе недоступен. Разделы и фильтры работают.' : '' }}</span>
      <button v-for="(item, i) of results" :key="i" @click="open(item)">
        <span>{{ types[item.kind] }} · {{ item.kind === 'session' ? item.from : item.title || 'Без публичного названия' }}
          <small>{{ item.id }}<template v-if="item.kind === 'session'"> · {{ item.actor.kind === 'user' ? 'Пользователь' : 'Гость' }} {{ item.actor.id.slice(0, 8) }}</template></small>
        </span>
      </button>
      <button v-for="[operation, name] in operations" :key="operation" @click="emit('journal', { operation })">
        {{ name }} <small>{{ operation }}</small>
      </button>
      <button v-for="item in links" :key="item.label" @click="emit('journal', item.filter)">
        {{ item.label }} · {{ text }}
      </button>
      <button v-if="needle" @click="emit('visitors', text)">
        <Icon :icon="magnify" />Найти «{{ text }}» среди посетителей
      </button>
    </div>
  </KitDialog>
</template>

<style scoped>
.matches { max-height: 51dvh; overflow-y: auto; margin-top: 12px; }
p, [role=status] { font-size: 13px; margin-top: 10px; }
button { width: 100%; padding: 11px 12px; border-radius: 10px; justify-content: flex-start; text-align: left; gap: 12px; overflow-wrap: anywhere; }
button svg { color: var(--accent); }
button:hover, button:focus-visible { background: var(--accent-soft); color: var(--link); outline-offset: -2px; }
small { display: block; margin-left: auto; }
</style>

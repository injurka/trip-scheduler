<script setup lang="ts">
import type { IssueCommand, IssuesReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import type { IssuesQuery, SessionFilter } from '~/03.domain/telemetry/queries'
import { ref, watch } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, KitDisclosure, KitEmptyState, KitSelect, KitSparkline, KitTextField, Pagination } from '~/02.kit'
import { actions, label, sources } from '~/03.domain/telemetry'

const props = defineProps<{ report?: IssuesReport, pending: boolean, query: IssuesQuery }>()
const emit = defineEmits<{ command: [command: IssueCommand], journal: [filter: EventFilter], sessions: [filter: SessionFilter], page: [n: number], state: [value: IssuesQuery['state']], search: [value: string], sort: [value: 'hits' | 'visitors'] }>()
const term = ref(props.query.search ?? '')
const reasons = ref<Record<number, string>>({})
const sorting = [
  { value: 'hits', label: 'По повторам' },
  { value: 'visitors', label: 'По числу посетителей' },
] as const
function update(group: IssuesReport['groups'][number], state: IssueCommand['state']) {
  const reason = reasons.value[group.eventId]?.trim()
  emit('command', { eventId: group.eventId, revision: group.revision, state, ...reason && { reason } })
}
watch(() => props.report, (current, previous) => {
  for (const group of previous?.groups ?? []) {
    if (group.revision !== current?.groups.find(row => row.eventId === group.eventId)?.revision)
      delete reasons.value[group.eventId]
  }
})
watch(() => props.query.search, (termValue) => {
  term.value = termValue ?? ''
})
const states = [
  { value: 'new', label: 'Новая' },
  { value: 'investigating', label: 'В работе' },
  { value: 'resolved', label: 'Исправлена' },
  { value: 'ignored', label: 'Игнорируется' },
] as const
const filters = [
  { value: '', label: 'Все статусы' },
  ...states,
  { value: 'regressed', label: 'Повтор после исправления' },
] as const
function openGroup(group: IssuesReport['groups'][number], release?: string) {
  emit('journal', {
    source: group.source,
    operation: group.operation,
    errors: true,
    code: group.code,
    status: group.status,
    frame: group.stack?.split('\n')[0] ?? null,
    release,
  })
}
</script>

<template>
  <form class="filters" @submit.prevent="emit('search', term.trim())">
    <KitTextField v-model="term" label="Поиск ошибок" hide-label type="search" class="filter-search" placeholder="Операция, код или статус" maxlength="80" @clear="emit('search', '')" />
    <KitSelect label="Фильтр по статусу" :options="filters" :model-value="query.state ?? ''" @update:model-value="emit('state', $event || undefined)" />
    <KitSelect label="Сортировка ошибок" :options="sorting" :model-value="query.sort ?? 'hits'" @update:model-value="emit('sort', $event)" />
    <KitButton type="submit">
      Найти
    </KitButton>
  </form>
  <slot v-if="!report" />
  <template v-else>
    <KitEmptyState v-if="!report.groups.length" class="card">
      Ошибок с такими параметрами нет
    </KitEmptyState>
    <article v-for="group in report.groups" :key="group.eventId" class="card">
      <div class="heading">
        <div>
          <small :class="{ danger: group.regressed }">{{ group.regressed ? 'Повтор после исправления · ' : '' }}{{ sources[group.source] }} · {{ group.status }} {{ group.code || 'Ошибка' }}</small>
          <h2>{{ actions[group.operation] || label(group.operation) }}</h2>
          <small v-if="group.updatedBy && group.revision">
            {{ group.state === 'investigating' ? 'Ответственный' : 'Статус изменил' }} · {{ group.updatedBy }} · {{ date(group.revision) }} UTC
          </small>
        </div>
        <KitSelect
          :label="`Статус ${group.operation}`" :options="states" :model-value="group.state" :disabled="pending"
          @update:model-value="update(group, $event)"
        />
      </div>
      <p v-if="group.delayed" class="late">
        Получено после исправления · {{ date(group.delayed.receivedAt) }} UTC.
        Событие произошло {{ date(group.delayed.occurredAt) }} UTC · {{ group.delayed.release || 'Версия не передана' }}.
      </p>
      <div class="summary">
        <div><small>Повторы</small><strong class="danger">{{ num(group.hits) }}</strong></div>
        <div><small>Посетители</small><strong>{{ num(group.visitors) }}</strong></div>
        <div><small>Первое событие, UTC</small>{{ date(group.firstSeen) }}</div>
        <div><small>Последнее, UTC</small>{{ date(group.lastSeen) }}</div>
        <KitSparkline v-if="group.daily.length > 1" :values="group.daily.map(d => d.hits)" label="Повторы по дням с ошибками" />
      </div>
      <div class="filters">
        <button class="link" @click="openGroup(group)">
          События этой группы
        </button>
        <button v-if="group.lastActor && group.sessionId" class="link" @click="emit('sessions', { actor: group.lastActor, sessionId: group.sessionId, focus: group.lastEventId })">
          Открыть сессию
        </button>
      </div>
      <KitDisclosure label="Причина смены статуса">
        <KitTextField
          :model-value="reasons[group.eventId] ?? ''" type="text" label="Комментарий запишется при выборе нового статуса"
          maxlength="300" :disabled="pending" @update:model-value="reasons[group.eventId] = $event"
        />
      </KitDisclosure>
      <KitDisclosure label="По дням и версиям">
        <div class="chips">
          <template v-for="v of group.releaseCounts" :key="v.release || '-'">
            <button v-if="v.release" class="link" @click="openGroup(group, v.release)">
              {{ v.release }} · {{ v.hits }}
            </button>
            <span v-else>Версия не передана · {{ v.hits }}</span>
          </template>
        </div>
        <div class="chips">
          <span v-for="d of group.daily" :key="d.date">{{ d.date }} · {{ d.hits }}</span>
        </div>
        <pre v-if="group.stack">{{ group.stack }}</pre>
      </KitDisclosure>
    </article>
    <Pagination :page="query.page" :more="report.more" @next="emit('page', query.page + 1)" @previous="emit('page', query.page - 1)" />
  </template>
  <p class="note">
    Группировка по источнику, операции, коду, статусу и первой строке стека. Статус общий для всех администраторов.
    Статус «В работе» назначает ответственным того, кто его выбрал. Только события, возникшие после исправления, снова открывают группу.
  </p>
</template>

<style scoped>
.summary { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 30px; border-block: 1px solid var(--line); padding-block: 12px; margin-bottom: 8px; }
.heading > div, .late { min-width: 0; overflow-wrap: anywhere; }
.late { margin-bottom: 10px; padding: 8px 10px; border-radius: 8px; background: var(--surface-soft); }
.summary strong { font-size: 19px; }
.summary svg { color: var(--danger-text); flex: 1 1 120px; max-width: 180px; }
.chips { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.chips span, .chips button, pre { background: var(--surface-soft); padding: 6px 10px; border-radius: 9px; font-size: 12px; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>

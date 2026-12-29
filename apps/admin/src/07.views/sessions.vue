<script setup lang="ts">
import type { SessionsReport, Source } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import type { SessionFilter, SessionsQuery } from '~/03.domain/telemetry/queries'
import { watch } from 'vue'
import { date, ms, num } from '~/01.shared/lib/format'
import { KitButton, KitCopy, KitEmptyState, KitSelect, KitSwitch, Pagination } from '~/02.kit'
import { useCursorPages } from '~/03.domain/reports/use-cursor-pages'
import { label } from '~/03.domain/telemetry'
import Profile from '~/05.modules/sessions/profile.vue'
import Timeline from '~/05.modules/sessions/timeline.vue'

const props = defineProps<{ report?: SessionsReport, query: SessionsQuery }>()
const emit = defineEmits<{ sessions: [filter: SessionFilter], journal: [filter: EventFilter], visitors: [] }>()
const { cursor, fromLink, page: timelinePage, reset, next, previous } = useCursorPages()
const options = [
  { value: '', label: 'Все источники' },
  { value: 'client', label: 'Клиент' },
  { value: 'trpc', label: 'tRPC' },
  { value: 'http', label: 'HTTP' },
] as const
watch(() => props.query, (query, prior) => {
  if (query.after !== cursor.value || query.sessionId !== prior?.sessionId || query.source !== prior?.source
    || query.errors !== prior?.errors || query.actor?.id !== prior?.actor?.id || query.range !== prior?.range || query.days !== prior?.days) {
    reset(query.after)
  }
}, { immediate: true })
function filter(errors: boolean, source?: Source) {
  const { actor, sessionId } = props.query
  emit('sessions', { actor, sessionId, errors, source })
}
function paginate(delta: -1 | 0 | 1) {
  const { actor, sessionId, errors, page, source } = props.query
  if (!sessionId) {
    emit('sessions', { actor, errors, page: page + delta })
    return
  }
  if (delta === 0) {
    reset()
  }
  else if (delta > 0) {
    const row = props.report?.timeline.at(-1)
    if (!row)
      return
    next(row.id)
  }
  else {
    previous()
  }
  emit('sessions', { actor, sessionId, errors, source, after: cursor.value })
}
</script>

<template>
  <div class="filters">
    <KitButton v-if="query.actor" @click="query.sessionId ? emit('sessions', { actor: query.actor }) : emit('visitors')">
      {{ query.sessionId ? 'К посетителю' : 'К списку посетителей' }}
    </KitButton>
    <KitSelect v-if="query.sessionId" label="Источник" :model-value="query.source ?? ''" :options="options" @update:model-value="filter(!!query.errors, $event || undefined)" />
    <KitSwitch :model-value="!!query.errors" :label="query.sessionId ? 'Только ошибки' : 'Сессии с ошибками'" @update:model-value="filter($event, query.source)" />
    <button v-if="query.actor" class="link" @click="emit('sessions', {})">
      Все сессии
    </button>
  </div>
  <slot v-if="!report" />
  <template v-else-if="query.sessionId">
    <section class="card">
      <div class="heading">
        <h2>{{ report.items[0]?.name || (query.actor?.kind === 'guest' ? 'Гость' : 'Аккаунт') }}</h2>
        <KitButton @click="emit('journal', { actor: query.actor, sessionId: query.sessionId })">
          Открыть журнал
        </KitButton>
      </div>
      <code>Сессия · {{ query.sessionId }} <KitCopy :value="query.sessionId" /></code>
      <p v-if="report.items[0]">
        {{ [label(report.items[0].platform), report.items[0].os, report.items[0].browser, report.items[0].release].filter(Boolean).join(' · ') }}
      </p>
    </section>
    <Timeline :rows="report.timeline" @journal="emit('journal', { ...$event, actor: query.actor, sessionId: query.sessionId })" />
    <Pagination
      :page="timelinePage" :from-link="fromLink" :more="report.moreEvents"
      @first="paginate(0)" @previous="paginate(-1)" @next="paginate(1)"
    />
  </template>
  <template v-else>
    <Profile v-if="query.actor && report.profile" :actor="query.actor" :profile="report.profile" @sessions="emit('sessions', $event)" @journal="emit('journal', $event)" />
    <section class="card sheet">
      <h2>{{ query.actor ? 'Сессии посетителя' : 'Последние сессии' }}</h2>
      <KitEmptyState v-if="!report.items.length">
        Сессий за выбранный период нет
      </KitEmptyState>
      <div v-else class="table-wrap">
        <table class="records stats">
          <thead><tr><th>Сессия</th><th>Посетитель</th><th>Начало, UTC</th><th>Интервал</th><th>События</th><th>Ошибки</th></tr></thead>
          <tbody>
            <tr v-for="item in report.items" :key="item.actor.kind + item.actor.id + item.id">
              <td>
                <button class="link" @click="emit('sessions', { actor: item.actor, sessionId: item.id })">
                  {{ item.id.slice(0, 8) }} · {{ label(item.platform) }}
                </button><KitCopy :value="item.id" />
              </td>
              <td data-label="Посетитель">
                <button class="link" @click="emit('sessions', { actor: item.actor })">
                  {{ item.name || (item.actor.kind === 'guest' ? 'Гость' : 'Аккаунт') }} · {{ item.actor.id.slice(0, 8) }}
                </button>
              </td>
              <td data-label="Начало, UTC">
                {{ date(item.first) }}
              </td>
              <td data-label="Интервал">
                {{ item.events === 1 ? '—' : ms(Date.parse(item.last) - Date.parse(item.first)) }}
              </td>
              <td data-label="События">
                {{ num(item.events) }}
              </td>
              <td data-label="Ошибки" :class="{ danger: item.errors }">
                {{ num(item.errors) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pagination :page="query.page" :more="report.more" @previous="paginate(-1)" @next="paginate(1)" />
    </section>
    <p class="note">
      Интервал между первым и последним событием в выбранном периоде включает паузы и фоновую активность.
    </p>
  </template>
</template>

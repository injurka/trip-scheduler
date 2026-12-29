<script setup lang="ts">
import type { SessionsReport, Source } from '@injurka/trip-contract/admin'
import type { useCursorPages } from '~/03.domain/reports/use-cursor-pages'
import type { EventFilter } from '~/03.domain/telemetry'
import type { SessionFilter, SessionsQuery } from '~/03.domain/telemetry/queries'
import { computed } from 'vue'
import { date, ms, num } from '~/01.shared/lib/format'
import { KitButton, KitCopy, KitEmptyState, KitSegments, KitSelect, KitSwitch, Pagination } from '~/02.kit'
import { accountTabs, scopes } from '~/03.domain/author'
import { label } from '~/03.domain/telemetry'
import { useAccountTabs } from '~/04.features/author/use-account-tabs'
import VisitorLocation from '~/04.features/visitors/location.vue'
import ContentReport from '~/05.modules/author/content-report.vue'
import Profile from '~/05.modules/sessions/profile.vue'
import Timeline from '~/05.modules/sessions/timeline.vue'

const props = defineProps<{ report?: SessionsReport, query: SessionsQuery, unavailable?: boolean, timeline: ReturnType<typeof useCursorPages> }>()
const emit = defineEmits<{ sessions: [filter: SessionFilter], journal: [filter: EventFilter], visitors: [] }>()
const { cursor, focus, fromLink, page: timelinePage, reset, next, previous } = props.timeline
const { origin, back, select, change, viewer } = useAccountTabs(() => props.query, filter => emit('sessions', filter))
const hasGeo = computed(() => props.report?.items.some(item => item.geo))
const sessionGeo = computed(() => props.report?.items[0]?.geo)
const options = [
  { value: '', label: 'Все источники' },
  { value: 'client', label: 'Клиент' },
  { value: 'trpc', label: 'tRPC' },
  { value: 'http', label: 'HTTP' },
] as const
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
  emit('sessions', { actor, sessionId, errors, source, after: cursor.value, focus: focus.value })
}
</script>

<template>
  <div class="filters" :class="{ content: query.content }">
    <KitButton v-if="origin" @click="back">
      К аудитории автора
    </KitButton>
    <KitButton v-if="query.content?.id" @click="select(query.content.tab)">
      {{ query.content.tab === 'trips' ? 'К поездкам автора' : 'К постам автора' }}
    </KitButton>
    <KitButton v-else-if="query.actor" @click="query.sessionId ? emit('sessions', { actor: query.actor }) : emit('visitors')">
      {{ query.sessionId ? 'К посетителю' : 'К списку посетителей' }}
    </KitButton>
    <KitSelect v-if="query.sessionId" label="Источник" :model-value="query.source ?? ''" :options="options" @update:model-value="filter(!!query.errors, $event || undefined)" />
    <KitSegments
      v-if="query.actor?.kind === 'user' && !query.sessionId" class="account-tabs"
      :model-value="query.content?.tab ?? 'activity'" :options="accountTabs" label="Карточка аккаунта"
      @update:model-value="select"
    />
    <button v-if="query.actor && !query.content" class="link all-sessions" @click="emit('sessions', {})">
      Все сессии
    </button>
    <KitSelect
      v-if="query.content" compact class="compact-scope" label="Чьи просмотры" :model-value="query.content.scope" :options="scopes"
      @update:model-value="change({ scope: $event })"
    />
    <KitSwitch v-if="!query.content" :model-value="!!query.errors" :label="query.sessionId ? 'Только ошибки' : 'Сессии с ошибками'" @update:model-value="filter($event, query.source)" />
    <KitSegments
      v-if="query.content" class="scope" label="Чьи просмотры" :model-value="query.content.scope" :options="scopes"
      @update:model-value="change({ scope: $event })"
    />
  </div>
  <slot v-if="!report" />
  <template v-else-if="query.content">
    <ContentReport
      v-if="report.content" :unavailable="unavailable" :report="report.content" :query="query.content"
      @change="change" @open="viewer"
    />
    <KitEmptyState v-else>
      Эта версия сервера ещё не поддерживает аналитику автора.
    </KitEmptyState>
  </template>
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
      <div v-if="sessionGeo" class="session-location">
        <VisitorLocation :geo="sessionGeo" />
        <small>
          Последнее место по IP · <time :datetime="sessionGeo.observedAt">{{ date(sessionGeo.observedAt) }} UTC</time>
          · <a class="link" href="https://db-ip.com/" target="_blank" rel="noopener noreferrer">DB-IP</a>
        </small>
      </div>
    </section>
    <Timeline :focus="query.focus" :rows="report.timeline" @journal="emit('journal', { ...$event, actor: query.actor, sessionId: query.sessionId })" />
    <Pagination
      :page="timelinePage" :from-link="fromLink" :more="report.moreEvents"
      @first="paginate(0)" @previous="paginate(-1)" @next="paginate(1)"
    />
  </template>
  <template v-else>
    <Profile v-if="query.actor && report.profile" :actor="query.actor" :profile="report.profile" @tab="select" @sessions="emit('sessions', $event)" @journal="emit('journal', $event)" />
    <section class="card sheet">
      <h2>{{ query.actor ? 'Сессии посетителя' : 'Последние сессии' }}</h2>
      <KitEmptyState v-if="!report.items.length">
        Сессий за выбранный период нет
      </KitEmptyState>
      <div v-else class="table-wrap">
        <table data-table-id="sessions" data-table-primary class="records stats">
          <thead>
            <tr>
              <th>Сессия</th><th>Посетитель</th>
              <th :hidden="!hasGeo" class="place">
                Место по IP
              </th>
              <th>Начало, UTC</th><th>Интервал</th><th>События</th><th>Ошибки</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in report.items" :key="item.actor.kind + item.actor.id + item.id">
              <td>
                <span class="session-link">
                  <button class="link" @click="emit('sessions', { actor: item.actor, sessionId: item.id })">
                    {{ item.id.slice(0, 8) }} · {{ label(item.platform) }}
                  </button>
                  <KitCopy :value="item.id" />
                </span>
                <small v-if="item.browser || item.release" class="session-environment">{{ [item.browser, item.release].filter(Boolean).join(' · ') }}</small>
              </td>
              <td data-label="Посетитель">
                <button class="link" @click="emit('sessions', { actor: item.actor })">
                  {{ item.name || (item.actor.kind === 'guest' ? 'Гость' : 'Аккаунт') }} · {{ item.actor.id.slice(0, 8) }}
                </button>
              </td>
              <td :hidden="!hasGeo" class="place" data-label="Место по IP">
                <VisitorLocation v-if="item.geo" :geo="item.geo" />
                <template v-else>
                  —
                </template>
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
      <template v-if="hasGeo">
        Для каждой сессии показано последнее известное место по IP.
        <template v-if="!report.profile?.summary.environment?.geo">
          Источник · <a class="link" href="https://db-ip.com/" target="_blank" rel="noopener noreferrer">DB-IP</a>
        </template>
      </template>
    </p>
  </template>
</template>

<style scoped>
.session-environment { overflow-wrap: anywhere; white-space: normal; }
.scope, .account-tabs + .all-sessions { margin-left: auto; }
.compact-scope { display: none; }
@container (max-width: 820px) {
  .scope { display: none; }
  .compact-scope { display: inline-flex; margin-left: auto; }
  .account-tabs { width: 100%; }
}
@container (max-width: 335px) {
  .content > .action { font-size: 12px; padding-inline: 8px; }
}
@media (max-width: 380px) {
  .account-tabs { --segment-padding: 4px; --segment-size: 11px; }
}
.session-location {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 18px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.session-location time { white-space: nowrap; }
.session-link { display: inline-flex; align-items: center; max-width: 100%; }
.place, th:nth-child(2), td:nth-child(2) { text-align: left; }
td:nth-child(2) .link { white-space: normal; overflow-wrap: anywhere; }
@container (max-width: 930px) {
  th, td { white-space: normal; }
}
@media (min-width: 701px) {
  @container (max-width: 800px) {
    .place :deep(svg) { display: none; }
  }
}
</style>

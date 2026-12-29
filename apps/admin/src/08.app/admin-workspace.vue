<script setup lang="ts">
import type { Incident, Period, ReportQuery } from '@injurka/trip-contract/admin'
import type { Auth } from '~/03.domain/auth'
import type { ViewOptions } from '~/03.domain/preferences/view-options'
import type { Page } from '~/06.layouts/navigation'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { date } from '~/01.shared/lib/format'
import { KitButton, KitNotice } from '~/02.kit'
import { usePreferences } from '~/03.domain/preferences'
import { provideViewOptions } from '~/03.domain/preferences/view-options'
import { useReport } from '~/03.domain/reports'
import { useCommands } from '~/03.domain/reports/commands'
import { coverage } from '~/03.domain/reports/coverage'
import { provideLookup } from '~/03.domain/reports/lookup'
import { provideDrafts } from '~/04.features/monitoring/rule-drafts'
import { useAutoRefresh } from '~/04.features/report-controls/use-auto-refresh'
import ReportTools from '~/04.features/report-tools/report-tools.vue'
import Attention from '~/05.modules/overview/attention.vue'
import ReportSkeleton from '~/05.modules/report-loading/report-skeleton.vue'
import AdminLayout from '~/06.layouts/admin-layout.vue'
import { pages } from '~/06.layouts/navigation'
import ReportLayout from '~/06.layouts/report-layout.vue'
import Adoption from '~/07.views/adoption.vue'
import EventLog from '~/07.views/events.vue'
import Overview from '~/07.views/overview.vue'
import Performance from '~/07.views/performance.vue'
import System from '~/07.views/system.vue'
import Visitors from '~/07.views/visitors.vue'
import { lazyReport } from './lazy-report'
import ManagementPages from './management-pages.vue'
import { onTraversal } from './router'
import { useReportHistory } from './use-report-history'
import { useReportResume } from './use-report-resume'
import { parseLink, reportLink, useReportSelection } from './use-report-selection'

const props = defineProps<{ auth: Auth, page: Page }>()
const emit = defineEmits<{ navigate: [page: Page] }>()
const Sessions = lazyReport('sessions', () => import('~/07.views/sessions.vue'))
const Issues = lazyReport('issues', () => import('~/07.views/issues.vue'))
const Sync = lazyReport('sync', () => import('~/07.views/sync.vue'))
const Releases = lazyReport('releases', () => import('~/07.views/releases.vue'))
const Infrastructure = lazyReport('infrastructure', () => import('~/07.views/infrastructure.vue'))
const Retention = lazyReport('retention', () => import('~/07.views/retention.vue'))
const Funnels = lazyReport('funnels', () => import('~/07.views/funnels.vue'))
const Trips = lazyReport('trips', () => import('~/07.views/trips.vue'))
const Ai = lazyReport('ai', () => import('~/07.views/ai.vue'))

const modelDays = defineModel<Period>('days', { required: true })
const days = ref(modelDays.value)
const { prefs, persisted } = usePreferences(props.auth.session.value!.admin.id)
const { view, restoreView } = provideViewOptions(() => props.page)
provideLookup(props.auth)
const { drafts, focusRule } = provideDrafts()
const root = useTemplateRef('reportPage')
const origin = location.href.split('#')[0]
const { query, directory, timeline, journal, releasePlatform, issueSort, selectPage, openJournal, openActiveVisitors, openDirectory, openSessions, range, compare, restore, issuePage, issueSearch, issueState } = useReportSelection(
  () => props.page,
  () => days.value,
  page => emit('navigate', page),
)
function period(value: number) {
  range.value = undefined
  days.value = modelDays.value = value as Period
}
function applyQuery(input: ReportQuery, state?: ViewOptions, move = true) {
  restoreView(input.kind, state)
  period(input.days)
  restore(input, move)
}
function openStartup() {
  restoreView('performance', { tab: 'client', search: 'app.ready' })
  selectPage('performance')
}
function followLink() {
  const request = parseLink(location.hash)
  if (request) {
    history.replaceState({ entry: crypto.randomUUID() }, '', `#${request.query.kind}`)
    applyQuery(request.query, request.view, false)
  }
}
const resumed = useReportResume(() => query.value, () => view.value)
if (resumed)
  applyQuery(resumed.query, resumed.view, false)
else
  followLink()

useReportHistory(() => ({ query: query.value, view: view.value }), (input, state) => applyQuery(input, state, false), journal, timeline)
function attend(target: 'issues' | 'incidents' | 'ai' | 'system') {
  if (target === 'issues')
    applyQuery({ kind: 'issues', days: days.value, range: range.value, page: 1, state: 'regressed' })
  else if (target === 'incidents')
    applyQuery({ kind: 'incidents', days: 1 }, { filter: 'open' })
  else
    applyQuery({ kind: target, days: 1 })
}
function inspect(target: 'events' | 'infrastructure' | 'alerts', row: Incident) {
  const time = Date.parse(row.openedAt)
  const from = new Date(time - 15 * 60000).toISOString()
  const to = new Date(time + 15 * 60000).toISOString()
  const range = { from: from.slice(0, 10), to: new Date(Math.min(Date.now(), Date.parse(to))).toISOString().slice(0, 10) }
  if (target === 'events') {
    applyQuery({ kind: target, days: 1, range, window: { from, to }, errors: row.metric === 'newErrorVisitors' })
  }
  else if (target === 'infrastructure') {
    applyQuery({ kind: target, days: 1, range }, { metric: row.metric })
  }
  else {
    focusRule.value = row.metric
    selectPage(target)
  }
}
function routeLink(event: MouseEvent) {
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[data-metric]')
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button)
    return
  const metric = link.dataset.metric
  if (link.hash === '#alerts') {
    event.preventDefault()
    focusRule.value = metric
    selectPage('alerts')
  }
  else if (link.hash === '#infrastructure') {
    event.preventDefault()
    applyQuery({ kind: 'infrastructure', days: days.value, range: range.value }, { metric })
  }
}
const { data, loading, updated, error, refresh, invalidate } = useReport(() => query.value, props.auth)
const title = computed(() => {
  const request = query.value
  if (request.kind === 'sessions' && request.content) {
    const owner = data.value?.kind === 'sessions' ? data.value.content?.owner?.name : undefined
    const name = { trips: 'Поездки', posts: 'Посты', profile: 'Профиль' }[request.content.tab]
    return owner ? `${name} · ${owner}` : name
  }
  if (request.kind === 'sessions' && request.actor)
    return request.sessionId ? 'Хронология сессии' : 'Карточка посетителя'
  return pages[request.kind].title
})

const historyStatus = computed(() => coverage(query.value, data.value?.freshness))
const unavailable = computed(() => historyStatus.value === 'unavailable' && !['overview', 'trips', 'ai', 'funnels', 'alerts', 'incidents', 'infrastructure'].includes(props.page)
  && !(query.value.kind === 'sessions' && query.value.content))
const incidentCount = ref(0)
watch(data, (report) => {
  if (report)
    incidentCount.value = report.freshness?.attention?.incidents ?? 0
})
const { pending, submit: send, failure, success } = useCommands(props.auth.session, props.auth.expire, invalidate)
async function submit(command: Parameters<typeof send>[0]) {
  if (pending.value)
    return
  await send(command)
  if (success.value && 'kind' in command && command.kind === 'saveRule')
    drafts.delete(command.metric)
}
watch(() => props.page, (page) => {
  if (page !== 'alerts')
    focusRule.value = undefined
})
useAutoRefresh(refresh, () => prefs.value.autoRefresh, () => prefs.value.seconds)

onTraversal(followLink)
</script>

<template>
  <AdminLayout v-model:prefs="prefs" :incidents="incidentCount" :drafts="drafts.size" :page="page" :title="title" :name="auth.session.value?.admin.name" @open-incidents="attend('incidents')" @logout="auth.logout" @navigate="selectPage">
    <ReportLayout
      v-model:prefs="prefs" :title="title" :days="days" :custom="!!range" :settings="page === 'settings'"
      :loading="loading" :updated="updated" :error="error" :freshness="data?.freshness" :persisted="persisted"
      @period="period" @refresh="refresh"
    >
      <template #tools>
        <ReportTools
          v-model:prefs="prefs" v-model:range="range" v-model:compare="compare" :root="root" :pages="pages"
          :data="unavailable ? undefined : data" :query="query" :view="view" :link="origin + reportLink(query, view)"
          @restore="applyQuery" @navigate="selectPage" @journal="openJournal" @visitors="openDirectory" @sessions="openSessions"
        />
      </template>
      <KitNotice v-if="failure" role="alert">
        {{ failure }}<template #action>
          <KitButton @click="failure = ''">
            Закрыть
          </KitButton>
        </template>
      </KitNotice>
      <div v-if="success" role="status" class="saved-toast report-enter">
        {{ success }}
      </div>
      <Attention v-if="page === 'overview' && data?.freshness" :freshness="data.freshness" @open="attend" />
      <KitNotice v-if="historyStatus && data?.freshness?.telemetryCutoff">
        <template v-if="historyStatus === 'outside'">
          Интервал журнала не пересекается с периодом отчёта. Измените даты или уберите интервал.
        </template>
        <template v-else>
          <template v-if="['alerts', 'incidents', 'infrastructure'].includes(page)">
            {{ historyStatus === 'unavailable' ? 'Архив за период вне срока хранения.' : 'Часть архива вне срока хранения.' }} Текущие показатели и открытые инциденты доступны.
          </template>
          <template v-else>
            {{ historyStatus === 'unavailable' ? 'Период за пределами хранения. Статистика событий недоступна.' : 'События сохранились только за часть периода.' }}
          </template>
          Граница хранения · {{ date(data.freshness.telemetryCutoff) }} UTC.
          <template v-if="['trips', 'sessions', 'overview'].includes(page)">
            Записи продукта не зависят от срока хранения событий.
          </template>
        </template>
        <template #action>
          <KitButton v-if="historyStatus === 'outside'" @click="journal.resetPeriod()">
            Убрать интервал
          </KitButton>
          <KitButton v-else @click="period(7)">
            За последние 7 дней
          </KitButton>
        </template>
      </KitNotice>
      <div v-if="!unavailable" :key="page" ref="reportPage" class="report-page" :aria-busy="loading" @click="routeLink">
        <ManagementPages
          v-if="page === 'alerts' || page === 'incidents' || page === 'settings'"
          v-model:prefs="prefs" :page="page" :data="data" :loading="loading" :pending="pending" @inspect="inspect" @command="submit"
        />
        <Visitors
          v-else-if="query.kind === 'visitors'"
          :report="data?.kind === 'visitors' ? data : undefined" :query="query"
          @filter="directory.change" @journal="openJournal" @sessions="openSessions"
        >
          <ReportSkeleton v-if="loading" kind="visitors" />
        </Visitors>
        <EventLog
          v-else-if="query.kind === 'events'" :report="data?.kind === 'events' ? data : undefined" :query="query"
          :page="journal.page.value" :from-link="journal.fromLink.value" @first="journal.firstPage" @filter="openJournal" @sessions="openSessions" @previous="journal.previous" @next="journal.next"
        >
          <ReportSkeleton v-if="loading" kind="events" />
        </EventLog>
        <Sessions v-else-if="query.kind === 'sessions'" :unavailable="historyStatus === 'unavailable'" :timeline="timeline" :report="data?.kind === 'sessions' ? data : undefined" :query="query" @sessions="openSessions" @journal="openJournal" @visitors="selectPage('visitors')">
          <ReportSkeleton v-if="loading" kind="sessions" />
        </Sessions>
        <Issues v-else-if="query.kind === 'issues'" :report="data?.kind === 'issues' ? data : undefined" :query="query" :pending="pending" @command="submit" @sessions="openSessions" @journal="openJournal" @sort="issuePage = 1; issueSort = $event" @page="issuePage = $event" @state="issuePage = 1; issueState = $event" @search="issuePage = 1; issueSearch = $event">
          <ReportSkeleton v-if="loading" kind="issues" />
        </Issues>
        <Overview
          v-else-if="data?.kind === 'overview'" v-model:hidden="prefs.hiddenOverview"
          :custom-range="!!range" :report="data" :days="days"
          @journal="openJournal" @visitors="openActiveVisitors" @directory="openDirectory()" @performance="openStartup"
        />
        <Adoption v-else-if="data?.kind === 'adoption'" :report="data" @journal="openJournal" />
        <Performance v-else-if="data?.kind === 'performance'" :report="data" @journal="openJournal" />
        <System v-else-if="data?.kind === 'system'" :report="data" />
        <Sync v-else-if="data?.kind === 'sync'" :report="data" @journal="openJournal" />
        <Releases v-else-if="data?.kind === 'releases'" v-model:platform="releasePlatform" :report="data" @journal="openJournal" />
        <Infrastructure v-else-if="data?.kind === 'infrastructure'" :report="data" />
        <Retention v-else-if="data?.kind === 'retention'" :report="data" @journal="openJournal" />
        <Funnels v-else-if="data?.kind === 'funnels'" :unavailable="historyStatus === 'unavailable'" :report="data" @journal="openJournal" />
        <Trips v-else-if="data?.kind === 'trips'" :unavailable="historyStatus === 'unavailable'" :report="data" @journal="openJournal" />
        <Ai v-else-if="data?.kind === 'ai'" :unavailable="historyStatus === 'unavailable'" :report="data" @journal="openJournal" />
        <ReportSkeleton v-else-if="loading" :kind="query.kind" />
      </div>
    </ReportLayout>
  </AdminLayout>
</template>

<style scoped>
.report-page { display: flex; flex-direction: column; min-width: 0; gap: var(--gap); }
.saved-toast { position: fixed; bottom: 24px; left: 50%; translate: -50%; z-index: 20; background: var(--ink); color: var(--surface); padding: 12px 20px; border-radius: 12px; box-shadow: var(--shadow); }
</style>

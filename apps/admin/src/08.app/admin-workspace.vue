<script setup lang="ts">
import type { Period, ReportQuery } from '@injurka/trip-contract/admin'
import type { Auth } from '~/03.domain/auth'
import type { ViewOptions } from '~/03.domain/preferences/view-options'
import type { Page } from '~/06.layouts/navigation'
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { KitButton, KitNotice } from '~/02.kit'
import { usePreferences } from '~/03.domain/preferences'
import { provideViewOptions } from '~/03.domain/preferences/view-options'
import { useReport } from '~/03.domain/reports'
import { useCommands } from '~/03.domain/reports/commands'
import { useAutoRefresh } from '~/04.features/report-controls/use-auto-refresh'
import ReportTools from '~/04.features/report-tools/report-tools.vue'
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
const root = useTemplateRef('reportPage')
const origin = location.href.split('#')[0]
const { query, directory, journal, selectPage, openJournal, openActiveVisitors, openDirectory, openSessions, range, compare, restore, issuePage, issueSearch, issueState } = useReportSelection(
  () => props.page,
  () => days.value,
  page => emit('navigate', page),
)
function period(value: number) {
  range.value = undefined
  days.value = modelDays.value = value as Period
}
function applyQuery(input: ReportQuery, state?: ViewOptions) {
  restoreView(input.kind, state)
  period(input.days)
  restore(input)
}
function openStartup() {
  restoreView('performance', { tab: 'client', search: 'app.ready' })
  selectPage('performance')
}
function followLink() {
  const request = parseLink(location.hash)
  if (request) {
    history.replaceState(null, '', `#${request.query.kind}`)
    applyQuery(request.query, request.view)
  }
}
const resumed = useReportResume(() => query.value, () => view.value)
if (resumed)
  applyQuery(resumed.query, resumed.view)
else
  followLink()

const title = computed(() => {
  const request = query.value
  if (request.kind === 'sessions' && request.actor)
    return request.sessionId ? 'Хронология сессии' : 'Карточка посетителя'
  return pages[request.kind].title
})

const { data, loading, updated, error, refresh, invalidate } = useReport(() => query.value, props.auth)
const { pending, submit, failure, success } = useCommands(props.auth.session, props.auth.expire, invalidate)
useAutoRefresh(refresh, () => prefs.value.autoRefresh, () => prefs.value.seconds)

onMounted(() => window.addEventListener('hashchange', followLink))
onUnmounted(() => window.removeEventListener('hashchange', followLink))
</script>

<template>
  <AdminLayout :page="page" :title="title" :name="auth.session.value?.admin.name" @logout="auth.logout" @navigate="selectPage">
    <ReportLayout
      v-model:prefs="prefs" :title="title" :days="days" :custom="!!range" :settings="page === 'settings'"
      :loading="loading" :updated="updated" :error="error" :freshness="data?.freshness" :persisted="persisted"
      @period="period" @refresh="refresh"
    >
      <template #tools>
        <ReportTools
          v-model:prefs="prefs" v-model:range="range" v-model:compare="compare" :root="root" :pages="pages"
          :data="data" :query="query" :view="view" :link="origin + reportLink(query, view)"
          @restore="applyQuery" @navigate="selectPage" @journal="openJournal" @visitors="openDirectory"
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
      <div :key="page" ref="reportPage" class="report-page" :aria-busy="loading">
        <ManagementPages
          v-if="page === 'alerts' || page === 'incidents' || page === 'settings'"
          v-model:prefs="prefs" :page="page" :data="data" :loading="loading" :pending="pending" @command="submit"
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
        <Sessions v-else-if="query.kind === 'sessions'" :report="data?.kind === 'sessions' ? data : undefined" :query="query" @sessions="openSessions" @journal="openJournal" @visitors="selectPage('visitors')">
          <ReportSkeleton v-if="loading" kind="sessions" />
        </Sessions>
        <Issues v-else-if="query.kind === 'issues'" :report="data?.kind === 'issues' ? data : undefined" :query="query" :pending="pending" @command="submit" @sessions="openSessions" @journal="openJournal" @page="issuePage = $event" @state="issuePage = 1; issueState = $event" @search="issuePage = 1; issueSearch = $event">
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
        <Releases v-else-if="data?.kind === 'releases'" :report="data" @journal="openJournal" />
        <Infrastructure v-else-if="data?.kind === 'infrastructure'" :report="data" />
        <Retention v-else-if="data?.kind === 'retention'" :report="data" @journal="openJournal" />
        <Funnels v-else-if="data?.kind === 'funnels'" :report="data" @journal="openJournal" />
        <Trips v-else-if="data?.kind === 'trips'" :report="data" @journal="openJournal" />
        <Ai v-else-if="data?.kind === 'ai'" :report="data" @journal="openJournal" />
        <ReportSkeleton v-else-if="loading" :kind="query.kind" />
      </div>
    </ReportLayout>
  </AdminLayout>
</template>

<style scoped>
.report-page { display: flex; flex-direction: column; min-width: 0; gap: var(--gap); }
.saved-toast { position: fixed; bottom: 24px; left: 50%; translate: -50%; z-index: 20; background: var(--ink); color: var(--surface); padding: 12px 20px; border-radius: 12px; box-shadow: var(--shadow); }
</style>

import type { DateWindow, Period, ReportQuery } from '@injurka/trip-contract/admin'
import type { ViewOptions } from '~/03.domain/preferences/view-options'
import type { EventFilter } from '~/03.domain/telemetry'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import type { Page } from '~/06.layouts/navigation'
import { reportQuerySchema } from '@injurka/trip-contract/admin'
import { computed, ref, watch } from 'vue'
import { parseViewOptions } from '~/03.domain/preferences/view-options'
import { useCursorPages } from '~/03.domain/reports/use-cursor-pages'
import { useJournal } from '~/04.features/journal/use-journal'
import { useDirectory } from '~/04.features/visitors/use-directory'

export function reportLink(query: ReportQuery, view?: ViewOptions) {
  const params = new URLSearchParams({ report: JSON.stringify(query) })
  if (view && Object.keys(view).length)
    params.set('view', JSON.stringify(view))
  return `#${query.kind}?${params}`
}

export function parseLink(hash: string) {
  try {
    const [page, search] = hash.slice(1).split('?')
    const params = new URLSearchParams(search)
    const report = params.get('report')
    const view = params.get('view') ?? '{}'
    if (!report || report.length > 4096 || view.length > 2048)
      return
    const parsed = reportQuerySchema.safeParse(JSON.parse(report))
    if (parsed.success && parsed.data.kind === page)
      return { query: parsed.data, view: parseViewOptions(parsed.data.kind, JSON.parse(view)) }
  }
  catch {
    return undefined
  }
}

export function useReportSelection(page: () => Page, days: () => Period, navigate: (page: Page) => void) {
  const timeline = useCursorPages()
  const directory = useDirectory(days)
  const journal = useJournal(days)
  const range = ref<DateWindow>()
  const compare = ref<DateWindow>()
  const session = ref<SessionFilter>({})
  const issueSort = ref<Extract<ReportQuery, { kind: 'issues' }>['sort']>()
  const releasePlatform = ref<Extract<ReportQuery, { kind: 'releases' }>['platform']>()
  const issuePage = ref(1)
  const issueSearch = ref('')
  const issueState = ref<Extract<ReportQuery, { kind: 'issues' }>['state']>()

  const query = computed<ReportQuery>(() => {
    const kind = page()
    if (kind === 'settings')
      return { kind, days: 7 }
    const period = { days: days(), ...(range.value && { range: range.value }) }
    switch (kind) {
      case 'events': return { ...journal.query.value, ...period }
      case 'visitors': return { ...directory.query.value, ...period }
      case 'sessions': return { kind, ...period, page: 1, ...session.value }
      case 'releases': return { kind, ...period, ...(releasePlatform.value && { platform: releasePlatform.value }) }
      case 'issues': return { kind, ...period, ...(issueSort.value && { sort: issueSort.value }), page: issuePage.value, state: issueState.value, ...(issueSearch.value && { search: issueSearch.value }) }
      case 'overview': return { kind, ...period, ...(compare.value && { compare: compare.value }) }
      default: return { kind, ...period }
    }
  })

  watch([days, range], () => {
    journal.resetPeriod()
    timeline.reset()
    directory.change({ page: 1 })
    const { content } = session.value
    session.value = { ...session.value, page: 1, after: undefined, focus: undefined, content: content && { ...content, page: 1 } }
    issuePage.value = 1
  }, { flush: 'sync' })

  function openJournal(filter: EventFilter) {
    journal.select(filter)
    navigate('events')
  }

  function openSessions(filter: SessionFilter, dates?: DateWindow) {
    if (dates)
      range.value = dates
    if (filter.sessionId !== session.value.sessionId || timeline.cursor.value !== filter.after || timeline.focus.value !== filter.focus)
      timeline.reset(filter.after, filter.focus)
    session.value = filter
    navigate('sessions')
  }

  function openActiveVisitors() {
    directory.showActive()
    navigate('visitors')
  }

  function openDirectory(search = '') {
    directory.change({ search, activeOnly: false, audience: 'all', sort: 'recent', page: 1 })
    navigate('visitors')
  }

  function selectPage(name: Page) {
    if (name === 'events')
      journal.select({})
    if (name === 'sessions')
      session.value = {}
    if (name === 'issues') {
      issuePage.value = 1
      issueSearch.value = ''
      issueState.value = undefined
      issueSort.value = undefined
    }
    navigate(name)
  }

  function restore(input: ReportQuery, move = true) {
    range.value = input.range
    compare.value = input.kind === 'overview' ? input.compare : undefined
    if (input.kind === 'events') {
      const { kind, days, range, before, ...filter } = input
      journal.select(filter, before)
    }
    if (input.kind === 'visitors') {
      const { kind, days, range, ...filter } = input
      directory.change({ activeOnly: false, ...filter })
    }
    if (input.kind === 'releases')
      releasePlatform.value = input.platform
    if (input.kind === 'issues') {
      issueSort.value = input.sort
      issueState.value = input.state
      issueSearch.value = input.search ?? ''
      issuePage.value = input.page
    }
    if (input.kind === 'sessions') {
      const { kind, days, range, ...filter } = input
      timeline.reset(filter.after, filter.focus)
      session.value = filter
    }
    if (move)
      navigate(input.kind)
  }
  return { query, directory, timeline, journal, selectPage, openDirectory, openActiveVisitors, openJournal, openSessions, range, compare, restore, releasePlatform, issueSort, issuePage, issueSearch, issueState }
}

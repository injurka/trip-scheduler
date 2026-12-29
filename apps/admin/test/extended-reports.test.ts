import { reportQuerySchema } from '@injurka/trip-contract/admin'
import { expect, it } from 'bun:test'
import { parsePreferences } from '../src/03.domain/preferences'
import { asCsv, reportCsv } from '../src/04.features/report-tools/export'
import { parseLink, reportLink } from '../src/08.app/use-report-selection'

it('round trips a share link and rejects malformed or cross-report state', () => {
  const request = { kind: 'events', days: 7, errors: true, code: null, release: '2.61.0', range: { from: '2026-04-04', to: '2026-04-04' } } as const
  expect(parseLink(reportLink(request))).toEqual({ query: request, view: {} })
  const performance = { kind: 'performance', days: 7 } as const
  expect(parseLink(reportLink(performance, { tab: 'api', search: 'trip.', audience: 'guests' })))
    .toEqual({ query: performance, view: { tab: 'api', search: 'trip.' } })
  expect(parseLink(reportLink(request).replace('#events', '#settings'))).toBeUndefined()
  expect(parseLink('#events?report=%xx')).toBeUndefined()
  expect(reportQuerySchema.safeParse({ ...request, range: { from: '2026-04-04', to: '2026-04-01' } }).success).toBeFalse()
})

it('preserves a trip ranking in a link and keeps author reports separate from visitor sessions', () => {
  const actor = { kind: 'user', id: '14848476-ed4a-4b1f-b914-a1de5e739293' } as const
  const content = { tab: 'trips', id: 'd04188ac-79f1-4ba6-b5ac-f8411bf38d39', scope: 'others', page: 2 } as const
  const query = { kind: 'sessions', days: 7, page: 1, actor, content } as const
  const view = { rank: 'visitors' }
  expect(parseLink(reportLink(query, view))).toEqual({ query, view })
  for (const patch of [
    { actor: undefined },
    { actor: { ...actor, kind: 'guest' } },
    { content: { ...content, tab: 'profile' } },
    { content: { ...content, page: 0 } },
    { page: 2 },
    { sessionId: actor.id },
    { after: 12 },
    { errors: true },
  ]) {
    expect(reportQuerySchema.safeParse({ ...query, ...patch }).success).toBeFalse()
  }
})

it('rejects invalid local settings and guards CSV formula prefixes', () => {
  expect(parsePreferences({ autoRefresh: 'true', hiddenOverview: ['trend', 1, 'trend', ' ', null, 'apiP95'] }))
    .toMatchObject({ autoRefresh: false, hiddenOverview: ['trend', 'apiP95'] })
  expect(reportCsv({ groups: [{ operation: '=x', hits: 0 }] })).toContain('"groups[0].operation";"\'=x"\r\n"groups[0].hits";"0"')
  expect(parsePreferences({ theme: 'broken', seconds: -4, saved: [null, 8], hidden: { 'events-0': [0, 1, -3] } }))
    .toEqual({ theme: 'light', autoRefresh: false, seconds: 60, saved: [], hidden: { 'events-0': [1] }, hiddenOverview: [] })
  expect(asCsv([['=danger()', '  +run', 'abc;"xyz"']])).toBe('\uFEFF"\'=danger()";"\'  +run";"abc;""xyz"""')
})

import type { FunnelsReport } from '@injurka/trip-contract/admin'
import type { SQL } from 'drizzle-orm'
import type { Read } from './shared'
import { telemetryEvents as e, generationRuns } from 'db/schema'
import { and, between, count, countDistinct, desc, eq, inArray, isNotNull, like, lte, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { countWhere, identified, readInsights } from './shared'

const actions = [
  'user.signUp',
  'user.verifyEmail',
  'user.signIn',
  'user.update',
  'trip.create',
  'trip.update',
  'trip.addParticipant',
  'trip.getOrCreateShareSlug',
  'trip.generateWeather',
  'day.create',
  'day.update',
  'day.generateNote',
  'day.generateTemplate',
  'activity.create',
  'activity.update',
  'activity.reschedule',
  'tripSection.create',
  'tripSection.update',
  'note.create',
  'note.update',
  'memory.create',
  'memory.update',
  'memory.generate',
  'aiTrip.proposeConcept',
  'aiTrip.generate',
  '/api/upload',
  '/api/upload/multipart/complete',
  '/api/llm/booking/generate',
  '/api/llm/finances/generate',
  '/api/llm/checklist/match',
  'comment.create',
  'post.create',
  'post.update',
  'post.toggleLike',
  'post.toggleSave',
]

interface Step { operation: string, screen?: string }
const view = (screen: string): Step => ({ operation: 'page.view', screen })
const action = (operation: string): Step => ({ operation })
const routes = [
  { name: 'Регистрация по почте', steps: [view('sign-up'), action('user.signUp'), action('user.verifyEmail')] },
  { name: 'Создание поездки', steps: [view('trip-list'), action('trip.create'), view('trip-info')] },
  { name: 'Планирование дня', steps: [view('trip-info'), { operation: 'trip.section', screen: 'day' }, action('activity.create')] },
  { name: 'Запуск генерации с ИИ', steps: [view('trip-list'), action('aiTrip.proposeConcept'), action('aiTrip.generate')] },
  { name: 'Создание поста', steps: [view('post-list'), view('post-create'), action('post.create')] },
]

// Unlike the visitor paths, these conversions require the same object and
// owner. A repeated edit of one published post cannot convert a second draft.
async function outcomes(tx: Read, range: SQL, end: Date) {
  const started = and(range, eq(e.source, 'trpc'), isNotNull(e.userId), eq(e.failed, false))
  const published = alias(e, 'published')
  const [publication] = await tx
    .select({
      starts: countDistinct(e.id),
      tracked: countDistinct(e.resultId),
      completed: sql`count(distinct ${e.resultId}) filter (where
      ${e.code} = 'POST_COMPLETED' or ${published.id} is not null)`.mapWith(Number),
    })
    .from(e)
    .leftJoin(published, and(
      eq(published.userId, e.userId),
      eq(published.resultId, e.resultId),
      eq(published.operation, 'post.update'),
      eq(published.source, 'trpc'),
      eq(published.failed, false),
      eq(published.code, 'POST_COMPLETED'),
      sql`(${published.occurredAt}, ${published.id}) > (${e.occurredAt}, ${e.id})`,
      lte(published.occurredAt, end),
    ))
    .where(and(started, eq(e.operation, 'post.create')))
  const [generation] = await tx
    .select({
      starts: count(),
      tracked: count(generationRuns.id),
      completed: countWhere(and(eq(generationRuns.outcome, 'done'), lte(generationRuns.finishedAt, end))!),
    })
    .from(e)
    .leftJoin(generationRuns, and(eq(generationRuns.id, e.resultId), eq(generationRuns.userId, e.userId)))
    .where(and(started, eq(e.operation, 'aiTrip.generate')))
  return { publication, generation }
}

async function journeys(tx: Read, range: SQL) {
  // Encode the small fixed vocabulary as single characters. Matching a prefix
  // with gaps preserves time order and counts each actor once, even on retries.
  const steps = routes.flatMap(route => route.steps)
  const code = (step: Step) => {
    const index = steps.findIndex(s => s.operation === step.operation && s.screen === step.screen)
    return String.fromCodePoint(65 + index)
  }
  const cases = steps.map((step) => {
    const match = and(eq(e.operation, step.operation), step.screen ? eq(e.screen, step.screen) : undefined)
    return sql`when ${match} then ${code(step)}`
  })
  const paths = tx
    .select({
      dimension: sql<'all' | 'platform' | 'release'>`case
      when grouping(${e.platform}) = 0 then 'platform'
      when grouping(${e.release}) = 0 then 'release'
      else 'all' end`.as('dimension'),
      segment: sql<string | null>`coalesce(${e.platform}, ${e.release})`.as('segment'),
      path: sql<string>`string_agg(case ${sql.join(cases, sql` `)} end, '' order by ${e.occurredAt}, ${e.id})`.as('path'),
    })
    .from(e)
    .where(and(range, identified, eq(e.failed, false), inArray(e.operation, steps.map(step => step.operation))))
    .groupBy(e.userId, e.guestId, sql`grouping sets ((), (${e.platform}), (${e.release}))`)
    .as('paths')
  const template = routes.map(route => ({
    ...route,
    steps: route.steps.map((step, index) => ({
      ...step,
      prefix: route.steps.slice(0, index + 1).map(code).join('%'),
    })),
  }))
  const counts = Object.fromEntries(template.flatMap(route =>
    route.steps.map(({ prefix }) => [prefix, countWhere(like(paths.path, `%${prefix}%`))] as const)))
  const groups = await tx
    .select({ dimension: paths.dimension, segment: paths.segment, counts })
    .from(paths)
    .groupBy(paths.dimension, paths.segment)
    .orderBy(desc(count()), paths.dimension, paths.segment)
    .limit(60)
  const values = groups.find(row => row.dimension === 'all')?.counts
  return template.map(route => ({
    name: route.name,
    steps: route.steps.map(({ prefix, ...step }) => ({ ...step, visitors: values?.[prefix] ?? 0 })),
    segments: (['platform', 'release'] as const).flatMap(dimension => groups
      .filter(row => row.dimension === dimension && row.segment && row.counts[route.steps[0].prefix])
      .map(row => ({
        dimension,
        value: row.segment!,
        started: row.counts[route.steps[0].prefix],
        converted: row.counts[route.steps.at(-1)!.prefix],
      }))
      .sort((a, b) => b.started - a.started)
      .slice(0, 6)),
  }))
}

async function openings(tx: Read, range: SQL, operation: 'page.view' | 'trip.section') {
  // The next relevant event is either a successful action, the next boundary
  // (page/section), or nothing. A page remains open when its section changes.
  const boundaries = operation === 'page.view' ? ['page.view'] : ['page.view', 'trip.section']
  const sequence = tx.select({
    user: e.userId,
    guest: e.guestId,
    operation: e.operation,
    screen: e.screen,
    acted: sql`lead(${inArray(e.operation, actions)}, 1, false)
      over (partition by ${e.userId}, ${e.guestId}, ${e.sessionId} order by ${e.occurredAt}, ${e.id})`.as('acted'),
  }).from(e).where(and(range, identified, isNotNull(e.sessionId), eq(e.failed, false), inArray(e.operation, [...boundaries, ...actions]))).as('sequence')

  const rows = await tx.select({
    screen: sql<string>`${sequence.screen}`,
    hits: count(),
    visitors: sql`count(distinct (${sequence.user}, ${sequence.guest}))`.mapWith(Number),
    withoutAction: countWhere(sql`not ${sequence.acted}`),
  }).from(sequence).where(and(eq(sequence.operation, operation), isNotNull(sequence.screen))).groupBy(sequence.screen).orderBy(desc(count()), sequence.screen)

  return rows.map(row => ({ operation, ...row }))
}

export function getFunnelsReport(start: Date, end: Date): Promise<FunnelsReport> {
  const range = between(e.occurredAt, start, end)
  return readInsights('funnels', async (tx) => {
    const hits = countWhere(eq(e.failed, false))
    const features = await tx.select({
      operation: e.operation,
      hits,
      visitors: sql`count(distinct (${e.userId}, ${e.guestId}))
        filter (where not ${e.failed} and ${identified})`.mapWith(Number),
      errors: countWhere(eq(e.failed, true)),
    }).from(e).where(and(range, inArray(e.operation, actions))).groupBy(e.operation).orderBy(desc(hits), e.operation)

    return {
      kind: 'funnels',
      outcomes: await outcomes(tx, range, end),
      funnels: await journeys(tx, range),
      openings: [...await openings(tx, range, 'page.view'), ...await openings(tx, range, 'trip.section')],
      features,
    }
  })
}

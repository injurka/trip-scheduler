import { AsyncLocalStorage } from 'node:async_hooks'
import { db } from 'db'
import { generationRuns } from 'db/schema'
import { measureDbQuery } from '~/lib/db-monitoring'

export type GenerationOutcome = NonNullable<typeof generationRuns.$inferSelect.outcome>

// A job may have several concurrent prompts, repairs and fallbacks. Attribute
// token records to their actual job, never by matching users and timestamps.
const context = new AsyncLocalStorage<{ id: string, userId: string }>()
export function generationFor(userId: string) {
  const job = context.getStore()
  return job?.userId === userId ? job.id : undefined
}

type Run = Pick<typeof generationRuns.$inferInsert, 'id' | 'userId' | 'createdAt'>
function record(run: Run, outcome?: GenerationOutcome) {
  // Either insert can finish first. A late start must never erase the result.
  return measureDbQuery('admin_generation_runs', 'insert', async () => {
    const result = outcome && { outcome, finishedAt: new Date() }
    const query = db.insert(generationRuns).values({ ...run, ...result })
    if (result)
      await query.onConflictDoUpdate({ target: generationRuns.id, set: result })
    else
      await query.onConflictDoNothing()
  }).catch(() => console.warn('[LLM] Не удалось сохранить метрику генерации'))
}

export async function trackGeneration(id: string, userId: string, work: () => Promise<GenerationOutcome>) {
  if (process.env.TELEMETRY_ENABLED === 'false')
    return work()

  const run = { id, userId, createdAt: new Date() }
  const started = record(run)
  let outcome: GenerationOutcome = 'error'
  try {
    outcome = await context.run(run, work)
    return outcome
  }
  finally {
    await Promise.all([started, record(run, outcome)])
  }
}

import { describe, expect, it } from 'bun:test'
import { ScheduleInputSchema } from './activity.schemas'

const before = { startTime: '23:50', endTime: '00:20', status: 'none' } as const
const dayId = crypto.randomUUID()
const change = { id: crypto.randomUUID(), before, after: { ...before, status: 'skipped' } } as const

describe('activity.reschedule', () => {
  it('accepts a night interval and strips unrelated fields', () => {
    const after = { ...change.after, title: 'unexpected' }
    expect(ScheduleInputSchema.parse({ dayId, changes: [{ ...change, after }] }).changes).toEqual([change])
  })
  it('rejects empty or repeated rows', () => {
    for (const changes of [[], [change, change]])
      expect(ScheduleInputSchema.safeParse({ dayId, changes }).success).toBe(false)
  })
  it('requires valid clock values on both sides of an edit', () => {
    for (const field of ['before', 'after']) {
      const row = { ...change, [field]: { ...before, startTime: '24:00' } }
      expect(ScheduleInputSchema.safeParse({ dayId, changes: [row] }).success).toBe(false)
    }
  })
})

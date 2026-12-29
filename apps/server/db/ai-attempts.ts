import { bigserial, index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

// No prompt, response body, raw provider message or account identifier.
export const aiAttempts = pgTable('ai_attempts', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  model: text('model').notNull(),
  kind: text('kind', { enum: ['initial', 'retry', 'repair', 'fallback'] }).notNull(),
  durationMs: integer('duration_ms').notNull(),
  errorCode: text('error_code'),
}, t => [index('ai_attempts_time_idx').on(t.createdAt)])

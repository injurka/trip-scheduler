import { z } from 'zod'
import { MarkdownStyleIdSchema } from './markdown'
import { META_KIND_LIMIT } from './meta-kind'

export const DayMetaInfoSchema = z.object({
  kind: z.string().trim().min(1).max(META_KIND_LIMIT).optional(),
  styleId: MarkdownStyleIdSchema.optional(),
  id: z.string().uuid(),
  title: z.string(),
  subtitle: z.string().optional().nullable(),
  icon: z.string().optional().nullable(),
  color: z.string().optional().nullable(),
  content: z.string().optional().nullable(),
})

export type DayMetaInfo = z.infer<typeof DayMetaInfoSchema>

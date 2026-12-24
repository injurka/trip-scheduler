import { z } from 'zod'
import { markdownLimits } from './markdown-limits'

export const MarkdownStyleIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/)
const accent = z.string().regex(/^(?:badge|theme|#[\da-fA-F]{6})$/)

export const MarkdownStyleSchema = z.object({
  id: MarkdownStyleIdSchema,
  name: z.string().trim().min(1).max(markdownLimits.name),
  layout: z.enum(['outline', 'ledger', 'cards', 'rows', 'bullets', 'numbered']),
  accent,
  gap: z.number().int().min(0).max(markdownLimits.spacing),
  padding: z.number().int().min(0).max(markdownLimits.spacing),
  radius: z.number().int().min(0).max(markdownLimits.spacing),
  tint: z.number().int().min(0).max(markdownLimits.tint),
  stripe: z.boolean(),
  labels: z.enum(['normal', 'accent', 'heading']),
  pills: z.boolean(),
  times: z.boolean(),
  amounts: z.boolean(),
  totals: z.boolean(),
  headings: z.boolean(),
  stripedTables: z.boolean(),
}).strict()

export type MarkdownStyle = z.infer<typeof MarkdownStyleSchema>
export type MarkdownAppearance = Omit<MarkdownStyle, 'id' | 'name'>

export const MarkdownLibrarySchema = z.object({
  version: z.literal(1),
  styles: z.array(MarkdownStyleSchema).max(markdownLimits.styles),
  rules: z.array(z.object({
    by: z.enum(['kind', 'title', 'contains']),
    match: z.string().trim().min(1).max(markdownLimits.match),
    styleId: MarkdownStyleIdSchema,
  }).strict()).max(markdownLimits.rules),
}).strict().refine((library) => {
  const ids = new Set(library.styles.map(style => style.id))
  return ids.size === library.styles.length && !ids.has('standard')
    && library.rules.every(rule => rule.styleId === 'standard' || ids.has(rule.styleId))
}, 'Некорректные ссылки на стили')
export type MarkdownLibrary = z.infer<typeof MarkdownLibrarySchema>

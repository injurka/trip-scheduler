import type { ReportQuery } from '@injurka/trip-contract/admin'
import type { ViewOptions } from './view-options'
import { reportQuerySchema } from '@injurka/trip-contract/admin'
import { onScopeDispose, ref, watch } from 'vue'
import { preferencesFor } from '~/00.infrastructure'
import { parseViewOptions } from './view-options'

export const intervals = [30, 60, 120, 300] as const
export type Interval = typeof intervals[number]
export type Theme = 'light' | 'dark' | 'system'
export interface SavedReport {
  title: string
  query: ReportQuery
  view?: ViewOptions
}
export interface Preferences {
  theme: Theme
  seconds: Interval
  saved: SavedReport[]
  hidden: Record<string, number[]>
}

export function parsePreferences(value: unknown): Preferences {
  const defaults: Preferences = { theme: 'light', seconds: 60, saved: [], hidden: {} }
  if (!value || typeof value !== 'object')
    return defaults
  const stored = value as Partial<Preferences>
  if (stored.theme === 'system' || stored.theme === 'dark')
    defaults.theme = stored.theme
  if (stored.seconds && intervals.includes(stored.seconds))
    defaults.seconds = stored.seconds
  if (Array.isArray(stored.saved)) {
    for (const item of stored.saved.slice(0, 30)) {
      const parsed = reportQuerySchema.safeParse(item?.query)
      if (parsed.success && typeof item?.title === 'string')
        defaults.saved.push({ query: parsed.data, view: parseViewOptions(parsed.data.kind, item.view), title: item.title.slice(0, 60) })
    }
  }
  for (const [table, columns] of Object.entries(stored.hidden ?? {})) {
    if (/^[a-z]+-\d+(?:-\d+)?$/.test(table) && Array.isArray(columns))
      defaults.hidden[table] = columns.filter(i => Number.isInteger(i) && i > 0 && i < 50)
  }
  return defaults
}

export function usePreferences(id: string) {
  const storage = preferencesFor(id)
  const prefs = ref(parsePreferences(storage.read()))
  const persisted = ref(true)
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  function theme() {
    document.documentElement.dataset.theme = prefs.value.theme === 'system' ? (media.matches ? 'dark' : 'light') : prefs.value.theme
  }
  watch(() => prefs.value.theme, theme, { immediate: true })
  watch(prefs, (value) => {
    persisted.value = storage.save(value)
  }, { deep: true })
  media.addEventListener('change', theme)
  onScopeDispose(() => {
    media.removeEventListener('change', theme)
    delete document.documentElement.dataset.theme
  })
  return { prefs, persisted }
}

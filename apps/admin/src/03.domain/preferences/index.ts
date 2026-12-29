import type { ReportQuery } from '@injurka/trip-contract/admin'
import type { Theme } from './theme'
import type { ViewOptions } from './view-options'
import { reportQuerySchema } from '@injurka/trip-contract/admin'
import { ref, watch } from 'vue'
import { preferencesFor } from '~/00.infrastructure'
import { useAccountTheme } from './theme'
import { parseViewOptions } from './view-options'

export const intervals = [30, 60, 120, 300] as const
export type Interval = typeof intervals[number]
export type { Theme } from './theme'
export interface SavedReport {
  title: string
  query: ReportQuery
  view?: ViewOptions
}
export interface Preferences {
  density?: 'compact' | 'comfortable'
  favorites?: ReportQuery['kind'][]
  collapsed?: string[]
  theme: Theme
  autoRefresh: boolean
  hiddenOverview: string[]
  seconds: Interval
  saved: SavedReport[]
  hidden: Record<string, number[]>
}

export function parsePreferences(value: unknown): Preferences {
  const defaults: Preferences = { theme: 'light', autoRefresh: false, seconds: 60, saved: [], hidden: {}, hiddenOverview: [] }
  if (!value || typeof value !== 'object')
    return defaults
  const stored = value as Partial<Preferences>
  if (stored.density === 'comfortable')
    defaults.density = stored.density
  if (Array.isArray(stored.favorites))
    defaults.favorites = [...new Set(stored.favorites.filter(item => item !== 'settings' && typeof item === 'string' && /^[a-z]{2,20}$/.test(item)))].slice(0, 6)
  if (Array.isArray(stored.collapsed))
    defaults.collapsed = [...new Set(stored.collapsed.filter(item => typeof item === 'string' && item.length <= 40))].slice(0, 10)
  defaults.autoRefresh = stored.autoRefresh === true
  if (Array.isArray(stored.hiddenOverview)) {
    const keys = stored.hiddenOverview.filter(key => typeof key === 'string' && /^[a-z][a-z0-9]{0,39}$/i.test(key))
    defaults.hiddenOverview = [...new Set(keys)].slice(0, 50)
  }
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
    if (/^[a-z]+-(?:\d+(?:-\d+)?|[a-z][a-z0-9-]{0,49})$/.test(table) && Array.isArray(columns))
      defaults.hidden[table] = columns.filter(i => Number.isInteger(i) && i > 0 && i < 50)
  }
  return defaults
}

export function usePreferences(id: string) {
  const storage = preferencesFor(id)
  const raw = storage.read()
  const initial = parsePreferences(raw)
  const theme = useAccountTheme(raw && typeof raw === 'object' && 'theme' in raw ? initial.theme : undefined)
  const prefs = ref({ ...initial, theme: theme.value })
  const persisted = ref(true)
  watch(() => prefs.value.theme, (value) => {
    theme.value = value
  }, { flush: 'sync' })
  watch(prefs, (value) => {
    persisted.value = storage.save(value)
  }, { deep: true })
  if (theme.value !== initial.theme && raw)
    persisted.value = storage.save(prefs.value)
  return { prefs, persisted }
}

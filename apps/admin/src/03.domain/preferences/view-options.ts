import type { ReportQuery } from '@injurka/trip-contract/admin'
import type { InjectionKey } from 'vue'
import { computed, hasInjectionContext, inject, provide, reactive } from 'vue'

type Kind = ReportQuery['kind']
const keys = {
  sessions: ['rank'],
  retention: ['audience'],
  performance: ['tab', 'sort', 'search'],
  overview: ['trend'],
  releases: ['release', 'baseline', 'filter', 'sort', 'tolerance', 'limits'],
  adoption: ['all'],
  incidents: ['filter'],
  infrastructure: ['metric'],
  ai: ['costs'],
  funnels: ['openings'],
} as const satisfies Partial<Record<Kind, readonly string[]>>
type Option = typeof keys[keyof typeof keys][number]
export type ViewOptions = Partial<Record<Option, string | boolean>>
const context: InjectionKey<() => ViewOptions> = Symbol('view-options')

export function parseViewOptions(kind: Kind, input: unknown): ViewOptions {
  const result: ViewOptions = {}
  if (!input || typeof input !== 'object' || !(kind in keys))
    return result
  for (const key of keys[kind as keyof typeof keys]) {
    const value = (input as ViewOptions)[key]
    if (typeof value === 'boolean' || (typeof value === 'string' && value.length <= 160))
      result[key] = value
  }
  return result
}

// The state lives for one signed-in workspace. Changing a local tab never triggers an API request.
export function provideViewOptions(kind: () => Kind) {
  const reports = reactive<Record<string, ViewOptions>>(Object.fromEntries(Object.keys(keys).map(key => [key, {}])))
  const view = computed(() => reports[kind()] ?? {})
  function restoreView(target: Kind, state?: ViewOptions) {
    reports[target] = parseViewOptions(target, state)
  }
  provide(context, () => view.value)
  return { view, restoreView }
}

export function useViewOption<T extends string | boolean>(key: Option, initial: T, allowed?: readonly T[]) {
  const local = reactive<ViewOptions>({})
  const current = hasInjectionContext() ? inject(context, () => local) : () => local
  return computed<T>({
    get() {
      const value = current()[key]
      return typeof value === typeof initial && (!allowed || allowed.includes(value as T)) ? value as T : initial
    },
    set(value) {
      current()[key] = value
    },
  })
}

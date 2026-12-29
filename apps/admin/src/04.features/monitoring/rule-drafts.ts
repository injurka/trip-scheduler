import type { AlertMetric } from '@injurka/trip-contract/admin'
import type { InjectionKey, Ref } from 'vue'
import { inject, provide, ref, shallowReactive } from 'vue'

interface Draft {
  enabled: boolean
  telegram: boolean
  input: string
  reason: string
  revision: number
}

type Drafts = Map<AlertMetric, Draft>
const key: InjectionKey<{ drafts: Drafts, focusRule: Ref<string | undefined> }> = Symbol('rule-drafts')
export function provideDrafts() {
  const drafts = shallowReactive<Drafts>(new Map())
  const state = { drafts, focusRule: ref<string>() }
  provide(key, state)
  return state
}
export function useDrafts() {
  return inject(key)!
}

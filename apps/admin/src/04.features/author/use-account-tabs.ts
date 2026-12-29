import type { ContentQuery } from '@injurka/trip-contract/admin'
import type { AccountTab } from '~/03.domain/author'
import type { SessionFilter, SessionsQuery } from '~/03.domain/telemetry/queries'
import { ref, watch } from 'vue'

export function useAccountTabs(query: () => SessionsQuery, open: (filter: SessionFilter) => void) {
  const origin = ref<SessionFilter>()
  let listPage = 1
  watch([() => query().days, () => query().range], () => {
    origin.value = undefined
    listPage = 1
  })
  watch(() => query().actor, (actor) => {
    if (!actor)
      origin.value = undefined
  })
  function select(tab: AccountTab) {
    const { actor, content } = query()
    if (!actor || actor.kind !== 'user')
      return
    if (tab === 'activity') {
      open({ actor })
      return
    }
    const page = content?.tab === tab && content.id ? listPage : 1
    open({ actor, content: { tab, page, scope: content?.scope ?? 'others' } })
  }
  function change(patch: Partial<ContentQuery>) {
    const { actor, content } = query()
    if (!actor || !content)
      return
    if (patch.id)
      listPage = content.page
    if (patch.scope)
      listPage = 1
    open({ actor, content: { ...content, page: 1, ...patch } })
  }
  function viewer(filter: SessionFilter) {
    const { actor, content } = query()
    origin.value = { actor, content }
    open(filter)
  }
  function back() {
    if (origin.value)
      open(origin.value)
    origin.value = undefined
  }
  return { origin, back, select, change, viewer }
}

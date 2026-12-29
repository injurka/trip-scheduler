import type { MetroSystemDetails } from '~/components/03.domain/metro'
import type { Day } from '~/shared/types/models/activity'
import { computed, shallowReactive, watch } from 'vue'
import { metroMapRoutes } from '~/components/03.domain/metro/lib/metro-map-routes'
import { metroService } from '~/shared/services/database/metro.service'

export function useTripMetro(days: () => Day[], enabled: () => boolean) {
  const systems = shallowReactive(new Map<string, MetroSystemDetails>())
  const pending = shallowReactive(new Set<string>())
  const failed = shallowReactive(new Set<string>())
  const sections = computed(() => days().flatMap(day => day.activities.flatMap(activity =>
    (activity.sections ?? []).flatMap((section) => {
      if (section.type !== 'metro' || section.mode !== 'city' || !section.systemId)
        return []

      return [{ dayId: day.id, activity, section, systemId: section.systemId }]
    }))))
  const ids = computed(() => [...new Set(sections.value.map(entry => entry.systemId))])

  async function load(id: string) {
    if (pending.has(id) || systems.has(id))
      return

    pending.add(id)
    failed.delete(id)

    try {
      const details = await metroService.getDetails(id)

      if (details)
        systems.set(id, details)
      else
        failed.add(id)
    }
    catch {
      failed.add(id)
    }
    finally {
      pending.delete(id)
    }
  }

  function reload() {
    if (enabled())
      ids.value.forEach(load)
  }

  watch([ids, enabled], reload, { immediate: true })

  const rides = computed(() => enabled()
    ? sections.value.flatMap(({ dayId, activity, section, systemId }) => {
        const system = systems.get(systemId)

        return system ? metroMapRoutes(section, system).map(ride => ({ ...ride, dayId, activity })) : []
      })
    : [])
  const hasMetro = computed(() => ids.value.length > 0)
  const hasError = computed(() => ids.value.some(id => failed.has(id)))
  const incomplete = computed(() => rides.value.length < sections.value.reduce((sum, entry) => sum + entry.section.rides.length, 0))

  return {
    rides,
    hasMetro,
    hasError,
    incomplete,
    pending,
    reload,
  }
}

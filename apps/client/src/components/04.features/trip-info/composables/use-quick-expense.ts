import type { Activity } from '~/shared/types/models/activity'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useModuleStore } from './use-trip-info-module'
import { useTripPermissions } from './use-trip-permissions'

export function useQuickExpense() {
  const { plan, ui, sections } = useModuleStore(['plan', 'ui', 'sections'])
  const { canEdit } = useTripPermissions()
  const router = useRouter()
  const available = computed(() => canEdit.value && sections.sections.some(s => s.type === 'finances'))

  function openExpense(activity?: Activity, date?: string) {
    if (!available.value)
      return

    ui.setInteractionMode('edit')
    ui.quickExpense = {
      title: activity?.title ?? '',
      date: date ?? plan.getSelectedDay?.date?.slice(0, 10),
      sourceActivityId: activity?.id,
    }
    void router.push({ query: { section: 'finances' } })
  }

  return { available, openExpense }
}

import type { Ref } from 'vue'
import type { Day } from '~/shared/types/models/activity'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { waitForDialogHistory } from '~/components/01.kit/kit-dialog-with-close/composables/use-dialog-history'
import { tripDayQuery } from './trip-day-link'

export function useTripDayPreview(days: Ref<Day[]>, isNotes: Ref<boolean>) {
  const router = useRouter()
  const previewDays = ref<string[]>([])
  const dayPreviewVisible = ref(false)
  const previewIndex = computed(() => days.value.findIndex(day => day.id === previewDays.value.at(-1)))
  const previewDay = computed(() => days.value[previewIndex.value])

  function navigateToDay(query: { day: string, view: string }) {
    if (!isNotes.value) {
      void router.push({ query })

      return
    }

    if (!dayPreviewVisible.value)
      previewDays.value = [query.day]
    else if (previewDay.value?.id !== query.day)
      previewDays.value.push(query.day)

    dayPreviewVisible.value = true
  }
  async function openPreviewDay() {
    const day = previewDay.value?.id

    if (!day)
      return

    dayPreviewVisible.value = false
    await waitForDialogHistory()
    await router.push({ query: { day, view: 'plan' } })
  }

  function resolveDay(title: string) {
    const query = tripDayQuery(title, days.value)

    if (!query)
      return

    return {
      href: router.resolve({ query }).href,
      navigate: () => navigateToDay(query),
    }
  }

  return {
    previewDay,
    previewIndex,
    dayPreviewVisible,
    previewDays,
    openPreviewDay,
    resolveDay,
  }
}

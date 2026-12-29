import type { Ref } from 'vue'
import type { GalleryState } from '../../../store/gallery-state'
import type MemoriesGroup from '../ui/memories-group.vue'
import type { GroupedMemory } from './use-memories-view'
import { useMediaQuery, useStorage } from '@vueuse/core'
import { computed, nextTick, watch } from 'vue'

export function useGalleryNavigation(
  state: GalleryState,
  groups: Ref<GroupedMemory[]>,
  dayRefs: Ref<InstanceType<typeof MemoriesGroup>[] | null>,
  gallery: Ref<HTMLElement | null>,
  isFullscreen: Ref<boolean>,
) {
  const desktop = useMediaQuery('(min-width: 1120px)')
  const sidebarOpen = useStorage('trip-scheduler-gallery-sidebar', true)
  const allCollapsed = computed(() => groups.value.every(group => state.collapsedDays.has(group.date)))

  const lastFrame = computed(() => {
    if (!state.lastViewedId)
      return

    for (const group of groups.value) {
      const index = group.items.findIndex(item => item.id === state.lastViewedId)

      if (index >= 0)
        return { date: group.date, index, id: group.items[index].id }
    }
  })

  function scrollToStart() {
    if (isFullscreen.value)
      gallery.value?.scrollTo({ top: 0, behavior: 'instant' })
    else if (gallery.value && gallery.value.getBoundingClientRect().top < 0)
      gallery.value.scrollIntoView({ block: 'start', behavior: 'instant' })
  }

  function toggleDay(date: string) {
    if (!state.collapsedDays.delete(date))
      state.collapsedDays.add(date)
  }

  function toggleAll() {
    const expand = allCollapsed.value

    for (const { date } of groups.value) {
      if (expand)
        state.collapsedDays.delete(date)
      else
        state.collapsedDays.add(date)
    }
  }

  async function jumpToDay(date: string) {
    state.filterDay = 'all'
    state.collapsedDays.delete(date)
    await nextTick()

    if (date === 'all')
      scrollToStart()
    else
      dayRefs.value?.find(group => group.date === date)?.getElement()?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }

  async function revealLastFrame(focus = false) {
    await nextTick()
    const frame = lastFrame.value

    if (!frame)
      return

    const group = dayRefs.value?.find(day => day.date === frame.date)

    if (state.collapsedDays.has(frame.date))
      group?.getElement()?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    else
      await group?.reveal(frame.index, focus)
  }

  // Once, after the trip data and virtual row placeholders mount again.
  if (state.lastViewedId) {
    watch(() => !!dayRefs.value?.length, () => {
      requestAnimationFrame(() => void revealLastFrame())
    }, { flush: 'post', once: true })
  }

  watch(() => state.filterDay, day => state.collapsedDays.delete(day))
  watch(() => [state.filterDay, state.sortType, state.filterRating, state.videosOnly, state.withComment, state.withGeo], scrollToStart, { flush: 'post' })

  return {
    desktop,
    sidebarOpen,
    allCollapsed,
    lastFrame,
    toggleDay,
    toggleAll,
    jumpToDay,
    revealLastFrame,
  }
}

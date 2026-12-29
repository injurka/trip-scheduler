import type { Ref } from 'vue'
import type { GroupedMemory } from './use-memories-view'
import type { ImageViewerImage } from '~/components/01.kit/kit-image-viewer'
import { computed, ref, watch } from 'vue'
import { useDialogHistory } from '~/components/01.kit/kit-dialog-with-close'
import { memoryToViewerImage } from '~/components/03.domain/trip-info/lib/helpers'

export function useGalleryViewer(groups: Ref<GroupedMemory[]>) {
  const viewerOpen = ref(false)
  const viewerDay = ref<string>()
  const viewerIndex = ref(0)

  useDialogHistory('gallery-viewer', viewerOpen)

  const viewerGroups = computed(() => viewerDay.value
    ? groups.value.filter(group => group.date === viewerDay.value)
    : groups.value)

  const viewerImages = computed(() => {
    if (!viewerOpen.value)
      return []

    return viewerGroups.value.flatMap(group => group.items.map(memoryToViewerImage))
      .filter((image): image is ImageViewerImage => !!image)
  })

  function openViewer(memoryId: string, day?: string) {
    viewerDay.value = day
    viewerOpen.value = true
    viewerIndex.value = viewerImages.value.findIndex(image => image.meta?.memoryId === memoryId)

    if (viewerIndex.value < 0)
      viewerOpen.value = false
  }

  // Keep the same frame through rating updates, inserts and removals.
  watch(viewerImages, (images, previous) => {
    if (!viewerOpen.value)
      return

    if (!images.length) {
      viewerOpen.value = false

      return
    }

    const currentId = previous[viewerIndex.value]?.meta?.memoryId

    if (currentId) {
      const index = images.findIndex(image => image.meta?.memoryId === currentId)
      viewerIndex.value = index < 0 ? Math.min(viewerIndex.value, images.length - 1) : index
    }
  })

  const frame = computed(() => {
    let index = viewerIndex.value

    for (const group of viewerGroups.value) {
      if (index < group.items.length)
        return { date: group.title, day: group.date, memory: group.items[index] }

      index -= group.items.length
    }
  })

  const nextViewerDay = computed(() => {
    if (!viewerDay.value || viewerIndex.value !== viewerImages.value.length - 1)
      return

    const index = groups.value.findIndex(group => group.date === viewerDay.value)

    return index >= 0 ? groups.value[index + 1] : undefined
  })

  return {
    viewerOpen,
    viewerDay,
    nextViewerDay,
    viewerImages,
    viewerIndex,
    frame,
    openViewer,
  }
}

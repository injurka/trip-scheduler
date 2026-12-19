import type { ComputedRef, Ref } from 'vue'
import type { TimelineGroup } from '../../types'
import type { ImageViewerImage } from '~/components/01.kit/kit-image-viewer'
import type { CustomImageViewerImageMeta } from '~/components/03.domain/trip-info/lib/helpers'
import type { IMemory } from '~/components/03.domain/trip-info/models/types'
import { Time } from '@internationalized/date'
import { useImageViewer } from '~/components/01.kit/kit-image-viewer'
import { useModuleStore } from '~/components/04.features/trip-info/composables'

interface UseSharedMemoryViewerProps {
  galleryImages: Ref<ImageViewerImage[]> | ComputedRef<ImageViewerImage[]>
  timelineGroups: Ref<TimelineGroup[]> | ComputedRef<TimelineGroup[]>
}

function getMemoryImageDate(meta: CustomImageViewerImageMeta, memory?: IMemory): Date | null {
  if (memory?.timestamp)
    return new Date(memory.timestamp)

  if (!meta.takenAt)
    return null

  const baseDate = new Date(meta.takenAt)

  if (!meta.timezoneOffset)
    return baseDate

  return new Date(baseDate.getTime() + meta.timezoneOffset * 60 * 1000)
}

function getMemoryActivityTitle(memoryId: string | undefined, groups: TimelineGroup[]): string {
  if (!memoryId)
    return ''

  return groups.find(group => group.memories.some((memory: IMemory) => memory.id === memoryId))?.title ?? ''
}

export function useSharedMemoryViewer(props: UseSharedMemoryViewerProps) {
  const { memories, plan } = useModuleStore(['memories', 'plan'])
  const { updateMemory } = memories
  const { getSelectedDay } = storeToRefs(plan)

  const imageViewer = useImageViewer()
  const activeViewerComment = ref('')
  const activeViewerActivityTitle = ref('')
  const activeViewerTime = shallowRef<Time | null>(null)

  const formattedActiveViewerTime = computed(() => {
    if (!activeViewerTime.value)
      return ''

    const hours = String(activeViewerTime.value.hour).padStart(2, '0')
    const minutes = String(activeViewerTime.value.minute).padStart(2, '0')

    return `${hours}:${minutes}`
  })

  function openImageViewer(memory: IMemory) {
    if (!memory.image)
      return

    const imageList = props.galleryImages.value ?? []

    if (!imageList.length)
      return

    const startIndex = imageList.findIndex((img) => {
      const meta = img.meta as CustomImageViewerImageMeta | undefined

      return meta?.memoryId === memory.id
    })

    if (startIndex !== -1)
      imageViewer.open(imageList, startIndex)
  }

  function saveViewerComment() {
    const meta = imageViewer.currentImage.value?.meta as CustomImageViewerImageMeta | undefined

    if (meta?.memoryId) {
      const original = memories.memories.find((m: IMemory) => m.id === meta.memoryId)

      if (original && activeViewerComment.value !== original.comment)
        updateMemory({ id: meta.memoryId, comment: activeViewerComment.value })
    }
  }

  function saveViewerTime() {
    const meta = imageViewer.currentImage.value?.meta as CustomImageViewerImageMeta | undefined
    const day = getSelectedDay.value

    if (!meta?.memoryId || !activeViewerTime.value || !day || !day.date)
      return

    const original = memories.memories.find((m: IMemory) => m.id === meta.memoryId)

    if (!original)
      return

    const datePart = day.date.split('T')[0]
    const h = activeViewerTime.value.hour.toString().padStart(2, '0')
    const m = activeViewerTime.value.minute.toString().padStart(2, '0')
    const newTimestamp = `${datePart}T${h}:${m}:00.000Z`

    if (newTimestamp !== original.timestamp)
      updateMemory({ id: meta.memoryId, timestamp: newTimestamp })
  }

  watch(imageViewer.currentImage, (newImage) => {
    if (!newImage?.meta)
      return

    const meta = newImage.meta as CustomImageViewerImageMeta
    activeViewerComment.value = newImage.caption ?? ''

    const memoryId = meta.memoryId
    const correspondingMemory = memories.memories.find((memory: IMemory) => memory.id === memoryId)
    const dateToUse = getMemoryImageDate(meta, correspondingMemory)

    activeViewerTime.value = dateToUse
      ? new Time(dateToUse.getUTCHours(), dateToUse.getUTCMinutes())
      : null
    activeViewerActivityTitle.value = getMemoryActivityTitle(memoryId, props.timelineGroups.value)
  }, { deep: true })

  return {
    imageViewer,
    activeViewerComment,
    activeViewerActivityTitle,
    activeViewerTime,
    formattedActiveViewerTime,
    openImageViewer,
    saveViewerComment,
    saveViewerTime,
  }
}

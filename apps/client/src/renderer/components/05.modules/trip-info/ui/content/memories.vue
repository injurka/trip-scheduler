<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useDropZone } from '@vueuse/core'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { TripMemoriesView } from '~/components/04.features/trip-info/trip-memories'

const { ui, memories } = useModuleStore(['ui', 'memories'])
const { activeView, isViewMode } = storeToRefs(ui)

const dropZoneRef = ref<HTMLDivElement | null>(null)

const { isOverDropZone } = useDropZone(dropZoneRef, { onDrop })

function onDrop(files: File[] | null) {
  if (!files || activeView.value !== 'memories' || isViewMode.value)
    return

  const mediaFiles = files.filter(file => file.type.startsWith('image/') || file.type.startsWith('video/'))

  if (mediaFiles.length > 0)
    memories.enqueueFilesForUpload(mediaFiles)
}
</script>

<template>
  <TripMemoriesView ref="dropZoneRef" />

  <div v-if="isOverDropZone && activeView === 'memories' && !isViewMode" class="drop-overlay">
    <div class="drop-overlay-content">
      <Icon icon="mdi:upload-multiple" />
      <span>Перетащите файлы сюда для загрузки</span>
    </div>
  </div>
</template>

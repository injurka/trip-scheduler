<script setup lang="ts">
import type { GalleryMemory } from '../composables/use-memories-view'
import { computed, useTemplateRef } from 'vue'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitMap } from '~/components/01.kit/kit-map'
import { mediaLocation } from '../composables/use-memories-view'

interface Props {
  memory: GalleryMemory
}

const props = defineProps<Props>()
const visible = defineModel<boolean>('visible', { required: true })
const portal = useTemplateRef('portal')
const coords = computed(() => mediaLocation(props.memory.image))
</script>

<template>
  <!-- Mount after the viewer has made its existing siblings inert. -->
  <Teleport v-if="visible && coords" to="body">
    <div ref="portal" class="frame-map-layer" />
    <KitDialogWithClose
      v-if="portal"
      v-model:visible="visible"
      :portal-target="portal"
      title="Место съёмки"
      icon="mdi:map-marker-outline"
      :description="`${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`"
      :max-width="820"
    >
      <KitMap
        :center="[coords.lon, coords.lat]"
        :markers="[{ id: memory.id, coords, title: 'Место съёмки' }]"
        :zoom="15"
        :auto-pan="false"
        :with-fullscreen-control="false"
        height="min(58dvh, 500px)"
      />
    </KitDialogWithClose>
  </Teleport>
</template>

<style scoped lang="scss">
.frame-map-layer {
  position: fixed;
  inset: 0;
  z-index: calc(var(--z-image-viewer, 1002) + 1);
}
</style>

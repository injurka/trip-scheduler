<script setup lang="ts">
import { KitMarkdownViewer } from '~/components/01.kit/kit-markdown-viewer'
import { useModuleStore } from '../../composables/use-trip-info-module'
import { GallerySection } from '../../gallery-section'
import { dayCanvasBlocks } from '../lib/day-canvas'
import MetroSection from './sections/metro-section.vue'

interface Props {
  markdown: string
  placeholder?: string
}

const props = defineProps<Props>()
const { plan } = useModuleStore(['plan'])
const blocks = computed(() => dayCanvasBlocks(props.markdown, plan.getActivitiesForSelectedDay.flatMap(activity => activity.sections?.filter(section => section.type === 'metro') ?? [])))
</script>

<template>
  <div class="canvas-preview">
    <KitMarkdownViewer v-if="!blocks.length" :placeholder="placeholder" />
    <template v-for="(block, index) in blocks" :key="index">
      <KitMarkdownViewer v-if="block.type === 'markdown'" :markdown="block.text" />
      <GallerySection
        v-else-if="block.type === 'gallery'"
        :section="block"
        compact
        readonly
      />
      <div v-else class="canvas-metro">
        <strong>{{ block.title }}</strong>
        <MetroSection :section="block" readonly />
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.canvas-preview {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.canvas-metro {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
</style>

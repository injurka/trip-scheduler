<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useObjectUrl } from '@vueuse/core'
import { ref } from 'vue'

interface Props { file: File }
const props = defineProps<Props>()
const src = useObjectUrl(() => props.file)
const failed = ref(false)
</script>

<template>
  <div class="thumb">
    <Icon v-if="failed" icon="mdi:image-outline" />
    <img
      v-else
      :src="src"
      alt=""
      loading="lazy"
      decoding="async"
      @error="failed = true"
    >
  </div>
</template>

<style scoped>
.thumb {
  display: grid;
  place-items: center;
  aspect-ratio: 4 / 3;
  background: var(--bg-secondary-color);
  border-radius: var(--r-s);
  overflow: hidden;
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  min-height: 0;
}
</style>

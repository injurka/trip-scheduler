<script setup lang="ts">
import type { TripMedia } from '~/shared/types/models/trip'
import { Icon } from '@iconify/vue'
import { computed, ref, watch } from 'vue'
import { isVideoMedia } from '~/components/03.domain/trip-info/lib/helpers'
import { vResolveSrc } from '~/shared/directives/image'
import { coverUrl } from '../composables/use-memories-view'

interface Props {
  media?: TripMedia
}

const props = defineProps<Props>()
const ready = ref(false)
const video = computed(() => props.media && isVideoMedia(props.media))
const preview = computed(() => coverUrl(props.media))

watch(preview, () => {
  ready.value = false
})
</script>

<template>
  <span class="day-cover" aria-hidden="true">
    <Icon v-if="!ready" :icon="video ? 'mdi:video-outline' : 'mdi:image-outline'" />
    <img
      v-if="preview"
      :key="preview"
      v-resolve-src="preview"
      alt=""
      :class="{ ready }"
      @load="ready = true"
    >
  </span>
</template>

<style scoped lang="scss">
.day-cover {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--cover-size, 36px);
  aspect-ratio: 1;
  flex: none;
  border-radius: var(--r-m);
  overflow: hidden;
  color: var(--fg-secondary-color);
  background: var(--bg-tertiary-color);

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;

    &.ready {
      opacity: 1;
    }
  }
}
</style>

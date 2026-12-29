<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useIntersectionObserver } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { getThumbHashDataUrl } from '~/shared/lib/thumbhash'
import { resolveApiUrl } from '~/shared/lib/url'

interface Props {
  src: string
  thumbhash?: string
  poster?: string
  alt?: string
}

const props = withDefaults(defineProps<Props>(), {
  poster: '',
  alt: 'Видео',
})

const container = ref<HTMLElement | null>(null)
const nearby = ref(typeof IntersectionObserver === 'undefined')
const frameReady = ref(false)
const posterFailed = ref(false)
const videoFailed = ref(false)

const preview = computed(() => getThumbHashDataUrl(props.thumbhash || null))
const videoUrl = computed(() => resolveApiUrl(props.src))
const posterUrl = computed(() => props.poster && !posterFailed.value ? resolveApiUrl(props.poster) : '')
const showVideo = computed(() =>
  videoUrl.value && !posterUrl.value && !videoFailed.value && (nearby.value || frameReady.value))

watch(() => [props.src, props.poster], () => {
  frameReady.value = false
  posterFailed.value = false
  videoFailed.value = false
})

useIntersectionObserver(container, ([entry]) => {
  nearby.value = !!entry?.isIntersecting
}, { rootMargin: '400px' })
</script>

<template>
  <div ref="container" class="post-video-thumbnail" :aria-label="alt">
    <img
      v-if="preview && !frameReady"
      :src="preview"
      alt=""
      class="video-poster"
    >
    <img
      v-if="posterUrl"
      :src="posterUrl"
      :alt="alt"
      class="video-poster"
      loading="lazy"
      @error="posterFailed = true"
    >

    <video
      v-if="showVideo"
      :key="videoUrl"
      :src="videoUrl"
      :aria-label="alt"
      class="video-frame"
      :class="{ 'is-ready': frameReady }"
      muted
      playsinline
      :preload="frameReady ? 'none' : 'auto'"
      @loadeddata="frameReady = true"
      @error="videoFailed = true"
    />

    <div v-if="!posterUrl && (!frameReady || videoFailed)" class="video-thumbnail-placeholder">
      <Icon :icon="videoFailed ? 'mdi:video-off-outline' : 'mdi:video-outline'" />
    </div>
  </div>
</template>

<style scoped lang="scss">
.post-video-thumbnail {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #242424;
}

.video-poster,
.video-frame,
.video-thumbnail-placeholder {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.video-poster,
.video-frame {
  object-fit: cover;
}

.video-frame {
  opacity: 0;
  transition: opacity 160ms ease-out;

  &.is-ready {
    opacity: 1;
  }
}

.video-thumbnail-placeholder {
  display: grid;
  place-items: center;
  color: rgb(255 255 255 / 45%);
  font-size: 2rem;
  pointer-events: none;
}
</style>

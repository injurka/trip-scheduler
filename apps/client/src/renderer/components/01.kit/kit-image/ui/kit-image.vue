<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { AspectRatio } from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, onMounted, readonly, ref, watch } from 'vue'
import smthWrongImage from '~/assets/images/smth-wrong.png'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { useConnectivity } from '~/shared/lib/connectivity'
import { getOfflineImageUrl } from '~/shared/lib/offline-cache'
import { getThumbHashAverageColor, getThumbHashDataUrl } from '~/shared/lib/thumbhash'
import { resolveApiUrl } from '~/shared/lib/url'

interface Props {
  /**
   * Объект с путями к различным версиям изображения.
   * @example { small: 'path/to/img-sm.webp', medium: 'path/to/img-md.webp' }
   */
  variants?: {
    small?: string
    medium?: string
    large?: string
    thumbhash?: string
  } | null
  /**
   * Компактный Base64 ThumbHash для мгновенного плавного плейсхолдера.
   */
  thumbhash?: string | null
  /**
   * URL изображения, используемый напрямую при отключённых адаптивных вариантах.
   */
  src?: string
  alt?: string
  aspectRatio?: number
  objectFit?: 'cover' | 'contain' | 'fill' | 'none' | 'scale-down'
  loading?: 'lazy' | 'eager'
  responsive?: boolean
  showLoadingIndicator?: boolean
  smoothLoading?: boolean
  /**
   * Таймаут в миллисекундах, после которого загрузка считается неудачной.
   * Установлено в 0 (отключено) по умолчанию, чтобы избежать ложных ошибок при медленном интернете.
   */
  loadTimeout?: number
}

const props = withDefaults(defineProps<Props>(), {
  variants: undefined,
  thumbhash: undefined,
  src: '',
  alt: '',
  aspectRatio: undefined,
  objectFit: 'cover',
  loading: 'lazy',
  responsive: true,
  showLoadingIndicator: false,
  smoothLoading: false,
  loadTimeout: 0,
})

const { isOnline } = useConnectivity()

const isLoading = ref(true)
const hasError = ref(false)

defineExpose({
  isLoading: readonly(isLoading),
  hasError: readonly(hasError),
  retry,
})

const previewLoaded = ref(false)
const isAborted = ref(false)
const retryCount = ref(0)
const cachedSrc = ref<string | null>(null)
let cacheRequest = 0
const imageRef = ref<HTMLImageElement | null>(null)
const loadTimeoutId = ref<ReturnType<typeof setTimeout> | undefined>()
const indicatorTimeoutId = ref<ReturnType<typeof setTimeout> | undefined>()
const isIndicatorVisible = ref(false)
const imageObserver = ref<IntersectionObserver | undefined>()

const resolvedVariants = computed(() => {
  if (!props.variants)
    return {}

  return {
    small: resolveApiUrl(props.variants.small),
    medium: resolveApiUrl(props.variants.medium),
    large: resolveApiUrl(props.variants.large),
  }
})
const resolvedSrc = computed(() => resolveApiUrl(props.src))
const useResponsiveSources = computed(() => isOnline.value && !cachedSrc.value && props.responsive)
const previewSrc = computed(() => {
  const { small, medium, large } = resolvedVariants.value
  const targets = props.responsive ? [medium, large] : [resolvedSrc.value]

  return isOnline.value && targets.some(url => url && url !== small) ? small : undefined
})
const imageSourceKey = computed(() => JSON.stringify([
  isOnline.value,
  props.responsive,
  resolvedSrc.value,
  resolvedVariants.value.small,
  resolvedVariants.value.medium,
  resolvedVariants.value.large,
]))
const activeThumbhash = computed(() => props.thumbhash || props.variants?.thumbhash || null)
const thumbHashDataUrl = computed(() => getThumbHashDataUrl(activeThumbhash.value))
const hasPreview = computed(() => previewLoaded.value || !!thumbHashDataUrl.value)
const thumbHashAvgColor = computed(() => getThumbHashAverageColor(activeThumbhash.value))
const imageStyle = computed(() => {
  const isLoaded = !isLoading.value && !hasError.value
  const hasThumbhash = Boolean(thumbHashDataUrl.value)

  return {
    objectFit: props.objectFit,
    opacity: isLoaded ? 1 : 0,
    filter: isLoaded || hasThumbhash ? 'blur(0)' : 'blur(10px)',
    transform: isLoaded || hasThumbhash ? 'scale(1)' : 'scale(1.1)',
  }
})

watch(imageSourceKey, () => {
  releaseCachedSrc()

  previewLoaded.value = false
  isLoading.value = true
  hasError.value = false
  isAborted.value = false
  retryCount.value = 0
  cleanupObserver()
  clearLoadTimers()

  if (!isOnline.value) {
    void restoreCachedImage().then((restored) => {
      if (!restored && !isOnline.value) {
        isLoading.value = false
        hasError.value = true
      }
    })
  }

  if (!props.src) {
    isLoading.value = false

    return
  }

  nextTick(() => {
    if (imageRef.value) {
      if (imageRef.value.complete && imageRef.value.naturalWidth > 0) {
        handleLoad()

        return
      }

      if (props.loading === 'eager') {
        startLoadTimers()
      }
      else {
        setupIntersectionObserver()
      }
    }
  })
}, { immediate: true })

function retry() {
  if (props.src && hasError.value) {
    isLoading.value = true
    hasError.value = false
    isAborted.value = false
    retryCount.value++

    nextTick(() => {
      if (imageRef.value) {
        if (imageRef.value.complete && imageRef.value.naturalWidth > 0) {
          handleLoad()

          return
        }

        if (props.loading === 'eager') {
          startLoadTimers()
        }
        else {
          setupIntersectionObserver()
        }
      }
    })
  }
}
function releaseCachedSrc() {
  cacheRequest++

  if (cachedSrc.value)
    URL.revokeObjectURL(cachedSrc.value)

  cachedSrc.value = null
}
async function restoreCachedImage() {
  const request = ++cacheRequest

  for (const url of new Set([resolvedVariants.value.small, resolvedVariants.value.medium, resolvedVariants.value.large, resolvedSrc.value])) {
    if (!url)
      continue

    const blobUrl = await getOfflineImageUrl(url)

    if (request !== cacheRequest) {
      if (blobUrl)
        URL.revokeObjectURL(blobUrl)

      return false
    }

    if (blobUrl) {
      cachedSrc.value = blobUrl
      hasError.value = false
      isLoading.value = true

      return true
    }
  }

  return false
}
function handleLoad(event?: Event) {
  if ((event && event.target !== imageRef.value) || isAborted.value)
    return

  clearLoadTimers()
  cleanupObserver()
  isLoading.value = false
  hasError.value = false
}
async function handleError(event?: Event) {
  if ((event && event.target !== imageRef.value) || isAborted.value)
    return

  const sourceKey = imageSourceKey.value

  if (!cachedSrc.value && await restoreCachedImage())
    return

  if (sourceKey !== imageSourceKey.value)
    return

  clearLoadTimers()
  cleanupObserver()
  isLoading.value = false
  hasError.value = true
}
function handleTimeout() {
  clearLoadTimers()
  isAborted.value = true
  isLoading.value = false
  hasError.value = true
}
function clearLoadTimers() {
  clearTimeout(loadTimeoutId.value)
  clearTimeout(indicatorTimeoutId.value)
  isIndicatorVisible.value = false
}
function startLoadTimers() {
  clearLoadTimers()

  if (props.showLoadingIndicator) {
    indicatorTimeoutId.value = setTimeout(() => {
      isIndicatorVisible.value = isLoading.value
    }, 500)
  }

  if (props.loadTimeout > 0) {
    loadTimeoutId.value = setTimeout(() => {
      if (isLoading.value) {
        handleTimeout()
      }
    }, props.loadTimeout)
  }
}
function setupIntersectionObserver() {
  if (typeof window === 'undefined' || !imageRef.value)
    return

  cleanupObserver()

  imageObserver.value = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        startLoadTimers()
        cleanupObserver()
      }
    })
  }, { threshold: 0.1 })

  imageObserver.value.observe(imageRef.value)
}
function cleanupObserver() {
  if (imageObserver.value) {
    imageObserver.value.disconnect()
    imageObserver.value = undefined
  }
}

onMounted(() => {
  if (!isOnline.value) {
    void restoreCachedImage().then((restored) => {
      if (!restored && !isOnline.value) {
        isLoading.value = false
        hasError.value = true
      }
    })
  }
})

onBeforeUnmount(() => {
  releaseCachedSrc()
  clearLoadTimers()
  cleanupObserver()
})
</script>

<template>
  <component
    :is="aspectRatio ? AspectRatio : 'div'"
    :ratio="aspectRatio"
    class="kit-image-wrapper"
  >
    <div class="kit-image-container" :class="{ 'has-smooth-loading': smoothLoading }">
      <transition :name="smoothLoading ? 'image-underlay' : 'faded'">
        <div
          v-if="isLoading || (hasError && hasPreview)"
          class="placeholder-wrapper"
          :style="thumbHashAvgColor ? { backgroundColor: thumbHashAvgColor } : undefined"
        >
          <slot name="loader">
            <img
              v-if="thumbHashDataUrl"
              :src="thumbHashDataUrl"
              class="thumbhash-placeholder"
              :style="{ objectFit: props.objectFit }"
              alt=""
            >
            <div
              v-else-if="smoothLoading || !previewLoaded"
              class="neutral-placeholder"
              :class="{ 'has-loading-gradient': smoothLoading }"
              aria-hidden="true"
            />
          </slot>
        </div>
      </transition>

      <transition name="faded">
        <div v-if="hasError && !hasPreview" class="placeholder-wrapper">
          <slot name="error">
            <div class="error-placeholder">
              <img :src="smthWrongImage" alt="Ошибка загрузки" class="error-image">
            </div>
          </slot>
        </div>
      </transition>

      <transition name="image-underlay" :css="smoothLoading && !isLoading">
        <img
          v-if="previewSrc && (isLoading || hasError)"
          :key="imageSourceKey"
          :src="previewSrc"
          class="image-preview"
          :class="{ 'is-loaded': previewLoaded }"
          :style="{ objectFit: props.objectFit }"
          :loading="loading"
          :decoding="smoothLoading ? 'async' : undefined"
          alt=""
          aria-hidden="true"
          @load="previewLoaded = true"
        >
      </transition>
      <picture v-if="src && !isAborted" :key="`${imageSourceKey}:${retryCount}`">
        <source
          v-if="useResponsiveSources && resolvedVariants.large"
          :srcset="resolvedVariants.large"
          media="(min-width: 1200px)"
        >
        <source
          v-if="useResponsiveSources && resolvedVariants.medium"
          :srcset="resolvedVariants.medium"
          media="(min-width: 600px)"
        >
        <source
          v-if="useResponsiveSources && resolvedVariants.small"
          :srcset="resolvedVariants.small"
        >

        <img
          ref="imageRef"
          :src="cachedSrc || (isOnline ? (useResponsiveSources && resolvedVariants.small) || resolvedSrc : undefined)"
          class="image"
          :alt="alt"
          :loading="loading"
          decoding="async"
          :style="imageStyle"
          @load="handleLoad"
          @error="handleError"
        >
      </picture>
      <KitBtn
        v-if="hasError"
        class="image-load-status image-retry"
        size="xs"
        color="secondary"
        variant="text"
        icon="mdi:refresh"
        aria-label="Повторить загрузку изображения"
        data-kit-tooltip="Повторить загрузку изображения"
        @click.stop="retry"
      />
      <span
        v-else-if="showLoadingIndicator && isIndicatorVisible"
        class="image-load-status image-loading-indicator"
        role="status"
        aria-label="Загружается изображение"
      >
        <Icon icon="mdi:loading" aria-hidden="true" />
      </span>
    </div>
  </component>
</template>

<style lang="scss">
.kit-image-wrapper {
  width: 100%;
  height: 100%;
  border-radius: inherit;
}

.kit-image-container {
  --kit-image-fade-duration: 400ms;

  &.has-smooth-loading {
    --kit-image-fade-duration: 280ms;
  }

  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: inherit;
  background-color: var(--bg-tertiary-color);

  .placeholder-wrapper,
  .image,
  picture {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;

    .neutral-placeholder {
      width: 100%;
      height: 100%;
      background: var(--bg-tertiary-color);

      &.has-loading-gradient {
        background-image: linear-gradient(
          135deg,
          color-mix(in srgb, var(--fg-primary-color) 7%, transparent),
          transparent 75%
        );
      }
    }

    .thumbhash-placeholder {
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
  }

  .image-preview {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    pointer-events: none;

    &.is-loaded {
      opacity: 1;
    }
  }

  &.has-smooth-loading .image-preview {
    transition:
      opacity var(--kit-image-fade-duration) ease-out,
      transform 0.3s ease;
  }

  .image-load-status {
    position: absolute;
    right: 8px;
    bottom: 8px;
    z-index: 3;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    padding: 0;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 50%;
    background: rgba(18, 18, 20, 0.68);
    color: #fff;
    line-height: 1;
  }

  .image-loading-indicator {
    width: 22px;
    height: 22px;
    font-size: 13px;
    pointer-events: none;

    svg {
      @media (prefers-reduced-motion: no-preference) {
        animation: kit-image-loading-spin 0.9s linear infinite;
      }
    }
  }

  .image-retry {
    width: 28px;
    height: 28px;

    &:hover:not(:disabled) {
      background: rgba(18, 18, 20, 0.9);
      color: #fff;
      border-color: rgba(255, 255, 255, 0.4);
    }

    &:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 2px;
    }
  }

  .image {
    transition:
      transform 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94),
      filter 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94),
      opacity var(--kit-image-fade-duration) ease-out;
  }

  .image-underlay-leave-active {
    // Keep the layer under the incoming image until it is fully opaque.
    animation: kit-image-underlay-hold var(--kit-image-fade-duration) step-end;
  }

  &.has-smooth-loading {
    @media (prefers-reduced-motion: reduce) {
      .image,
      .image-preview {
        transition: none;
      }

      .image-underlay-leave-active {
        animation: none;
      }
    }
  }

  .error-placeholder {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    background-color: var(--bg-tertiary-color);
    border-radius: inherit;
  }

  .error-image {
    width: 50%;
    height: 50%;
    object-fit: contain;
    opacity: 0.5;
  }
}

@keyframes kit-image-underlay-hold {
  to {
    visibility: hidden;
  }
}

@keyframes kit-image-loading-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>

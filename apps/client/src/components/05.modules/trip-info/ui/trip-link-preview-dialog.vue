<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { ref, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'
import { useConnectivity } from '~/shared/lib/connectivity'
import { isTauri } from '~/shared/lib/env'
import { openTripLink } from '../composables/use-trip-link-preview'

interface Props {
  url: URL
}

const props = defineProps<Props>()
const visible = defineModel<boolean>('visible', { required: true })
const { isOnline } = useConnectivity()
const loading = ref(true)
const actionLabel = isTauri ? 'Открыть в браузере' : 'Открыть в новой вкладке'

watch([visible, () => props.url, isOnline], () => {
  if (visible.value)
    loading.value = true
})
</script>

<template>
  <KitDialogWithClose
    v-model:visible="visible"
    :title="url.host"
    icon="mdi:web"
    :max-width="1440"
    content-class="trip-link-preview-dialog"
  >
    <template #header-actions>
      <KitBtn
        icon="mdi:open-in-new"
        class="open-link"
        size="sm"
        variant="text"
        color="secondary"
        :data-kit-tooltip="actionLabel"
        :aria-label="actionLabel"
        @click="openTripLink(url)"
      />
    </template>

    <div class="preview">
      <div v-if="!isOnline" class="unavailable" role="status">
        <Icon icon="mdi:wifi-off" width="32" />
        Для предпросмотра нужен интернет
      </div>
      <template v-else>
        <div
          v-if="loading"
          class="loading"
          role="status"
          aria-label="Загрузка сайта"
        >
          <KitSkeleton height="4px" color="var(--fg-accent-color)" />
        </div>
        <iframe
          :key="url.href"
          :src="url.href"
          :title="`Предпросмотр ${url.host}`"
          sandbox="allow-scripts allow-same-origin"
          referrerpolicy="no-referrer"
          @load="loading = false"
        />
      </template>
    </div>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
:global(.dialog-content-wrapper.trip-link-preview-dialog) {
  --dialog-scroll-inset: 0px;

  height: 94dvh;
  max-height: calc(
    var(--visible-height, 100dvh) - var(--safe-area-inset-top, 0px) - var(--safe-area-inset-bottom, 0px) - 24px
  );
  width: calc(100% - var(--safe-area-inset-left, 0px) - var(--safe-area-inset-right, 0px) - 32px);
  padding: 0;
  gap: 0;
  overflow: hidden;
}

:global(.trip-link-preview-dialog .dialog-header) {
  padding: 2px 4px 2px 12px;
  border-bottom: 1px solid var(--border-secondary-color);
}

:global(.trip-link-preview-dialog .title-container) {
  gap: 7px;
}

:global(.trip-link-preview-dialog .title-icon) {
  flex-shrink: 0;
  font-size: 1rem;
  color: var(--fg-secondary-color);
}

:global(.trip-link-preview-dialog .dialog-title) {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 500;
}

:global(.trip-link-preview-dialog .dialog-actions.has-header-actions) {
  gap: 0;
}

.preview {
  position: relative;
  height: 100%;
  overflow: hidden;
  background: var(--bg-secondary-color);
}

iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: none;
  color-scheme: normal;
}

.loading {
  position: absolute;
  inset: 0 0 auto;
  pointer-events: none;
}

.open-link {
  width: 38px;
  border-radius: var(--r-full);
}

.open-link:focus-visible {
  outline: 2px solid var(--fg-accent-color);
  outline-offset: -4px;
}

.unavailable {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  height: 100%;
  padding: 16px;
  color: var(--fg-secondary-color);
  text-align: center;
}

@include media-down(sm) {
  :global(.dialog-content-wrapper.trip-link-preview-dialog) {
    width: 100%;
    padding-inline: var(--safe-area-inset-left, 0px) var(--safe-area-inset-right, 0px);
    padding-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));
    max-height: calc(var(--visible-height, 100dvh) - max(8px, var(--safe-area-inset-top, 0px)));
  }
}
</style>

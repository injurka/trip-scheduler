<script setup lang="ts">
import { Icon } from '@iconify/vue'

interface Props {
  loading?: boolean
  hasPhotos?: boolean
}

defineProps<Props>()
</script>

<template>
  <div class="gallery-status" :class="{ 'is-loading': loading }" role="status">
    <div class="status-icon" aria-hidden="true">
      <Icon icon="mdi:image-filter-hdr" />
      <span class="loading-ring" />
    </div>

    <div class="status-copy">
      <div class="loading-copy" :aria-hidden="!loading">
        <p>Загружаем фотографии…</p>
      </div>
      <div class="empty-copy" :aria-hidden="loading">
        <p>Фотографий не найдено</p>
        <span v-if="!hasPhotos">Добавляйте фото в ленту дня или через меню загрузки.</span>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.gallery-status {
  display: grid;
  justify-items: center;
  align-content: center;
  min-height: 176px;
  padding: 24px 16px;
  gap: 12px;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  text-align: center;
}

.status-icon {
  position: relative;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: var(--r-full);
  background: var(--bg-tertiary-color);
  color: var(--fg-secondary-color);
  font-size: 26px;
}

.loading-ring {
  position: absolute;
  inset: 0;
  border: 2px solid transparent;
  border-top-color: var(--fg-accent-color);
  border-radius: inherit;
}

.status-copy {
  display: grid;

  > * {
    grid-area: 1 / 1;
  }

  p {
    margin: 0;
    color: var(--fg-secondary-color);
    font-size: 1rem;
    font-weight: 500;
  }

  span {
    display: block;
    margin-top: 4px;
    color: var(--fg-tertiary-color);
    font-size: 0.875rem;
  }
}

.loading-ring,
.loading-copy,
.is-loading .empty-copy {
  visibility: hidden;
  opacity: 0;
}

.is-loading {
  .loading-ring,
  .loading-copy {
    visibility: visible;
    opacity: 1;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .loading-ring,
  .loading-copy,
  .empty-copy {
    transition:
      opacity 240ms ease,
      visibility 240ms;
  }

  .loading-ring {
    animation: rotate-ring 950ms linear infinite paused;
  }

  .is-loading .loading-ring {
    animation-play-state: running;
  }
}

@keyframes rotate-ring {
  to {
    transform: rotate(360deg);
  }
}
</style>

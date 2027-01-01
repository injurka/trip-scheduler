<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { KitBtn } from '~/components/01.kit/kit-btn'

interface Props {
  loading: boolean
  error?: boolean
  hasMedia?: boolean
  emptyDay?: string
  readonly?: boolean
}

defineProps<Props>()
defineEmits<{ retry: [], reset: [] }>()
</script>

<template>
  <div class="gallery-status" role="status">
    <div class="status-icon" aria-hidden="true">
      <Icon :icon="error ? 'mdi:alert-circle-outline' : 'mdi:image-filter-hdr'" />
      <span v-if="loading" class="loading-ring" />
    </div>

    <div class="status-copy">
      <p v-if="loading">
        Загружаем галерею…
      </p>
      <p v-else-if="error">
        Не удалось загрузить галерею
      </p>
      <p v-else-if="emptyDay">
        За {{ emptyDay }} пока нет фото и видео
      </p>
      <p v-else-if="hasMedia">
        По этим фильтрам нет фото и видео
      </p>
      <template v-else>
        <p>В поездке пока нет фото и видео</p>
        <span v-if="!readonly">Добавьте их в ленту дня или через меню загрузки.</span>
      </template>
    </div>
    <KitBtn
      v-if="!loading && error"
      size="sm"
      icon="mdi:refresh"
      @click="$emit('retry')"
    >
      Повторить
    </KitBtn>
    <KitBtn
      v-else-if="!loading && (hasMedia || emptyDay)"
      size="sm"
      variant="tonal"
      @click="$emit('reset')"
    >
      {{ emptyDay ? 'Все дни' : 'Сбросить фильтры' }}
    </KitBtn>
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

@media (prefers-reduced-motion: no-preference) {
  .loading-ring {
    animation: rotate-ring 950ms linear infinite;
  }
}

@keyframes rotate-ring {
  to {
    transform: rotate(360deg);
  }
}
</style>

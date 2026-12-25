<script setup lang="ts">
import type { TripNote } from '~/shared/services/api/model/types'
import { Icon } from '@iconify/vue'

interface Props {
  folders: TripNote[]
}

defineProps<Props>()
const emit = defineEmits<{ browse: [id: string | null] }>()
</script>

<template>
  <nav class="note-breadcrumbs" aria-label="Путь к папке">
    <button type="button" @click="emit('browse', null)">
      Библиотека
    </button>
    <template v-for="folder in folders" :key="folder.id">
      <Icon icon="mdi:chevron-right" aria-hidden="true" />
      <button type="button" :title="folder.title" @click="emit('browse', folder.id)">
        {{ folder.title }}
      </button>
    </template>
  </nav>
</template>

<style scoped lang="scss">
.note-breadcrumbs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px 6px;
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;

  button {
    max-width: min(250px, 100%);
    padding-block: 4px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    &:hover,
    &:focus-visible {
      color: var(--fg-accent-color);
      text-decoration: underline;
    }

    &:focus-visible {
      outline: 2px solid var(--fg-accent-color);
      outline-offset: 2px;
    }
  }
}
</style>

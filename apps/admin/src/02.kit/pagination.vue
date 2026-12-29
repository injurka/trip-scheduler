<script setup lang="ts">
import left from '@iconify-icons/mdi/chevron-left'
import right from '@iconify-icons/mdi/chevron-right'
import { Icon } from '@iconify/vue'
import KitButton from './button.vue'

defineProps<{ page: number, more: boolean, fromLink?: boolean }>()
defineEmits<{ next: [], previous: [], first: [] }>()
</script>

<template>
  <footer v-if="fromLink || page > 1 || more" class="pager">
    <KitButton v-if="fromLink" @click="$emit('first')">
      К началу
    </KitButton>
    <KitButton v-if="!fromLink || page > 1" :disabled="page === 1" @click="$emit('previous')">
      <Icon :icon="left" />Назад
    </KitButton>
    <span v-if="!fromLink" aria-live="polite">Страница {{ page }}</span>
    <KitButton :disabled="!more" @click="$emit('next')">
      Далее<Icon :icon="right" />
    </KitButton>
  </footer>
</template>

<style scoped>
.pager { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 13px 16px; border-top: 1px solid var(--line); font-size: 13px; color: var(--muted); }
@media (max-width: 520px) {
  .pager { padding: 8px; font-size: 12px; gap: 4px; }
  .pager button { padding-inline: 8px; gap: 2px; }
}
</style>

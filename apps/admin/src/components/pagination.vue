<script setup lang="ts">
import left from '@iconify-icons/mdi/chevron-left'
import right from '@iconify-icons/mdi/chevron-right'
import { Icon } from '@iconify/vue'

defineProps<{ page: number, more: boolean }>()
defineEmits<{ next: [], previous: [] }>()
</script>

<template>
  <footer v-if="page > 1 || more" class="pager">
    <button :disabled="page === 1" @click="$emit('previous')">
      <Icon :icon="left" />Назад
    </button>
    Страница {{ page }}
    <button :disabled="!more" @click="$emit('next')">
      Далее<Icon :icon="right" />
    </button>
  </footer>
</template>

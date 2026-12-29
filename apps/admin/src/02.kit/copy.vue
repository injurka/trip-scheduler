<script setup lang="ts">
import check from '@iconify-icons/mdi/check'
import copy from '@iconify-icons/mdi/content-copy'
import { Icon } from '@iconify/vue'
import { onUnmounted, ref } from 'vue'
import { vTooltip } from './tooltip'

const props = defineProps<{ value: string, label?: string }>()
const message = ref('')
let timer: number
async function write() {
  try {
    await navigator.clipboard.writeText(props.value)
    message.value = 'Скопировано'
  }
  catch {
    message.value = 'Копирование недоступно'
  }
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    message.value = ''
  }, 2200)
}
onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <button v-tooltip type="button" class="copy" :aria-label="label || 'Копировать ID'" @click="write">
    <Icon :icon="message === 'Скопировано' ? check : copy" />
    <slot />
  </button>
  <span v-if="message" role="status" class="copy-status">{{ message }}</span>
</template>

<style scoped>
.copy { min-height: 30px; min-width: 30px; border-radius: 8px; color: var(--accent); font-size: 13px; padding: 4px; }
.copy:hover { background: var(--accent-soft); }
.copy svg { font-size: 16px; }
.copy-status { font-size: 12px; color: var(--muted); margin-left: 6px; }
</style>

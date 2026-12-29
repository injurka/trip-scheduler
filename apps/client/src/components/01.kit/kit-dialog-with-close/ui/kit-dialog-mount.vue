<script setup lang="ts">
import { provide, ref } from 'vue'
import { dialogContentCountKey } from '../composables/dialog-mount'

interface Props {
  open: boolean
}

defineProps<Props>()

// Keep lazy forms alive until Reka has removed the last animated dialog.
const contentCount = ref(0)
provide(dialogContentCountKey, contentCount)
</script>

<template>
  <slot v-if="open || contentCount > 0" />
</template>

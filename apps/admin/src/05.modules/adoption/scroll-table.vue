<script setup lang="ts">
import { onMounted, onUnmounted, ref, useTemplateRef } from 'vue'

defineProps<{ label: string, tall?: boolean }>()
const viewport = useTemplateRef<HTMLDivElement>('viewport')
const left = ref(false)
const right = ref(false)
let observer: ResizeObserver | undefined
function update() {
  const el = viewport.value
  if (!el)
    return
  left.value = el.scrollLeft > 1
  right.value = el.scrollWidth - el.clientWidth - el.scrollLeft > 1
}
onMounted(() => {
  const el = viewport.value!
  observer = new ResizeObserver(update)
  observer.observe(el)
  if (el.firstElementChild)
    observer.observe(el.firstElementChild)
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <small v-if="left || right" class="hint">{{ left ? '←' : '' }} Ещё столбцы {{ right ? '→' : '' }}</small>
  <div ref="viewport" class="table-wrap" :class="{ tall }" role="region" :aria-label="label" :tabindex="left || right || tall ? 0 : undefined" @scroll.passive="update">
    <slot />
  </div>
</template>

<style scoped>
.hint { padding: 0 15px 8px; text-align: center; color: var(--link); }
.tall { max-height: 65vh; }
</style>

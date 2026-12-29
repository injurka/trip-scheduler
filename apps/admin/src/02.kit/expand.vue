<script setup lang="ts">
import expand from '@iconify-icons/mdi/fullscreen'
import shrink from '@iconify-icons/mdi/fullscreen-exit'
import { Icon } from '@iconify/vue'
import { nextTick, onUnmounted, ref, useTemplateRef } from 'vue'
import KitButton from './button.vue'
import { vTooltip } from './tooltip'

defineProps<{ title: string }>()
const full = ref(false)
const panel = useTemplateRef('panel')
const toggle = useTemplateRef('toggle')
async function change(value: boolean) {
  full.value = value
  const app = document.getElementById('app')
  await nextTick()
  if (app && panel.value)
    app.inert = value
  toggle.value?.$el.focus({ preventScroll: true })
}
onUnmounted(() => {
  const app = document.getElementById('app')
  if (full.value && app)
    app.inert = false
})
</script>

<template>
  <Teleport to="body" :disabled="!full">
    <section
      ref="panel" class="expand" :class="{ full }" :role="full ? 'dialog' : undefined"
      :aria-modal="full || undefined" :aria-label="title" @keydown.esc="full && change(false)"
    >
      <div class="bar">
        <h2 v-if="full">
          {{ title }}
        </h2>
        <KitButton
          ref="toggle" v-tooltip icon-only variant="ghost"
          :aria-label="full ? 'Свернуть график' : 'Развернуть график'" @click="change(!full)"
        >
          <Icon :icon="full ? shrink : expand" />
        </KitButton>
      </div>
      <slot />
    </section>
  </Teleport>
</template>

<style scoped>
:global(html:has(.expand.full)) { overflow: hidden; }
.expand { display: flex; flex-direction: column; min-width: 0; flex: 1; position: relative; }
.bar { display: flex; justify-content: space-between; align-items: center; }
.bar button { margin-left: auto; --control-height: 32px; }
.full { position: fixed; inset: 0; z-index: 90; background: var(--surface); padding: clamp(14px, 3vw, 40px); overflow: auto; animation: enter .25s var(--ease); }
.full .bar { margin-bottom: 16px; }
.full :deep(.canvas) { flex: 1; height: auto; }
</style>

<script setup lang="ts">
import close from '@iconify-icons/mdi/close'
import { Icon } from '@iconify/vue'
import { onMounted, onUnmounted, useId, useTemplateRef } from 'vue'
import KitButton from './button.vue'

defineProps<{ title: string, wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const id = useId()
const panel = useTemplateRef('panel')
let previous: HTMLElement | null

function trap(event: KeyboardEvent) {
  if (event.key !== 'Tab')
    return
  const targets = Array.from(panel.value!.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [href], [tabindex="0"]'))
    .filter(el => el.tabIndex >= 0 && el.getClientRects().length && !el.closest('[inert]'))
  const first = targets[0]
  const last = targets.at(-1)
  if (document.activeElement === (event.shiftKey ? first : last)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first)?.focus()
  }
}

onMounted(() => {
  previous = document.activeElement as HTMLElement | null
  const app = document.getElementById('app')
  if (app)
    app.inert = true
  const target = panel.value?.querySelector('input') ?? panel.value?.querySelector('button')
  target?.focus({ preventScroll: true })
})
onUnmounted(() => {
  const app = document.getElementById('app')
  if (app)
    app.inert = false
  previous?.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <div class="veil" @click.self="emit('close')" @keydown.esc.stop="emit('close')" @keydown="trap">
      <section ref="panel" class="modal card" :class="{ wide }" role="dialog" :aria-labelledby="id" aria-modal="true">
        <header class="heading">
          <h2 :id="id">
            {{ title }}
          </h2>
          <KitButton icon-only variant="ghost" aria-label="Закрыть" @click="emit('close')">
            <Icon :icon="close" />
          </KitButton>
        </header>
        <slot />
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
:global(html:has(.veil)) { overflow: hidden; }
.veil { position: fixed; inset: 0; z-index: 100; display: grid; place-items: center; padding: 14px; background: var(--overlay); backdrop-filter: blur(5px); animation: dim .17s ease-out; }
.modal { width: min(510px, calc(100vw - 28px)); max-height: calc(100dvh - 28px); overflow: auto; box-shadow: 0 24px 80px color-mix(in srgb, var(--shade) 23%, transparent); animation: enter .25s var(--ease); }
.wide { width: min(850px, calc(100vw - 28px)); }
header { flex-wrap: nowrap; margin-bottom: 16px; }
@keyframes dim { from { opacity: 0; } }
</style>

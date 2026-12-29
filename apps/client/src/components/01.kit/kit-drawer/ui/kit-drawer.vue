<script lang="ts" setup>
import { Icon } from '@iconify/vue'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
} from 'reka-ui'
import { useId } from 'vue'
import { hasOpenModals, useDialogHistory } from '~/components/01.kit/kit-dialog-with-close/composables/use-dialog-history'

interface Props {
  side?: 'left' | 'right' | 'top' | 'bottom'
  class?: string
  width?: string
}

defineOptions({
  inheritAttrs: false,
})
const props = withDefaults(defineProps<Props>(), {
  side: 'left',
  width: '340px',
})
const visible = defineModel<boolean>('open', { required: true })

const dialogId = useId()

let returnFocus: HTMLElement | null = null

function handleOpenAutoFocus() {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
}
function handleCloseAutoFocus(event: Event) {
  event.preventDefault()

  if (returnFocus?.isConnected && !hasOpenModals())
    returnFocus.focus({ preventScroll: true })

  returnFocus = null
}

useDialogHistory(dialogId, visible)
</script>

<template>
  <DialogRoot v-model:open="visible">
    <DialogPortal>
      <DialogOverlay class="drawer-overlay" />
      <DialogContent
        class="drawer-content-wrapper"
        :class="[`drawer--${side}`, props.class]"
        :style="{ width: props.width }"
        @open-auto-focus="handleOpenAutoFocus"
        @close-auto-focus="handleCloseAutoFocus"
        @pointer-down-outside="(event) => {
          const originalEvent = event.detail.originalEvent
          const target = originalEvent.target as HTMLElement
          if (originalEvent.offsetX > target.clientWidth || originalEvent.offsetY > target.clientHeight)
            event.preventDefault()
        }"
      >
        <slot />
        <DialogClose as-child>
          <button class="close-button" aria-label="Закрыть">
            <Icon icon="mdi:close" />
          </button>
        </DialogClose>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style lang="scss" scoped>
.drawer-overlay {
  background-color: rgba(0, 0, 0, 0.4);
  position: fixed;
  inset: 0;
  z-index: 1000;

  &[data-state='open'] {
    animation: overlay-show 300ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }
  &[data-state='closed'] {
    animation: overlay-hide 250ms ease-in-out forwards;
  }
}

.drawer-content-wrapper {
  --drawer-right-inset: var(--safe-area-inset-right, 0px);

  position: fixed;
  background-color: var(--bg-primary-color);
  padding-left: var(--safe-area-inset-left, 0px);
  padding-right: var(--drawer-right-inset);
  z-index: 1001;
  box-shadow: var(--s-xl);
  display: flex;
  flex-direction: column;
  overflow: hidden;

  &:focus {
    outline: none;
  }

  &.drawer--left,
  &.drawer--right {
    top: var(--visible-top, 0px);
    // Keyboard-Aware: нижний край — граница видимой области над клавиатурой
    bottom: var(--keyboard-inset-height, 0px);
    max-height: var(--visible-height, 100dvh);
    max-width: 80vw;
    padding-top: var(--safe-area-inset-top, env(safe-area-inset-top, 0px));
    padding-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));
  }

  &.drawer--left {
    left: 0;
    border-right: 1px solid var(--border-secondary-color);
    @include media-up(sm) {
      --drawer-right-inset: 0px;
    }

    &[data-state='open'] {
      animation: slide-in-from-left 300ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    &[data-state='closed'] {
      animation: slide-out-to-left 250ms ease-in-out forwards;
    }
  }

  &.drawer--right {
    right: 0;
    border-left: 1px solid var(--border-secondary-color);
    @include media-up(sm) {
      padding-left: 0;
    }

    &[data-state='open'] {
      animation: slide-in-from-right 300ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    &[data-state='closed'] {
      animation: slide-out-to-right 250ms ease-in-out forwards;
    }
  }

  &.drawer--top,
  &.drawer--bottom {
    left: 0;
    right: 0;
    height: auto;
  }

  &.drawer--top {
    top: var(--visible-top, 0px);
    max-height: min(80vh, calc(var(--visible-height, 100dvh) - var(--safe-area-inset-bottom, 0px)));
    padding-top: var(--safe-area-inset-top, 0px);
    border-bottom: 1px solid var(--border-secondary-color);
    &[data-state='open'] {
      animation: slide-in-from-top 300ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    &[data-state='closed'] {
      animation: slide-out-to-top 250ms ease-in-out forwards;
    }
  }

  &.drawer--bottom {
    // Keyboard-Aware: шторка стоит на клавиатуре и не выше видимой области
    bottom: var(--keyboard-inset-height, 0px);
    max-height: min(
      calc(80vh - var(--safe-area-inset-bottom, 0px)),
      calc(var(--visible-height, 100dvh) - max(8px, var(--safe-area-inset-top, 0px)))
    );
    border-top: 1px solid var(--border-secondary-color);
    padding-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));
    &[data-state='open'] {
      animation: slide-in-from-bottom 300ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    &[data-state='closed'] {
      animation: slide-out-to-bottom 250ms ease-in-out forwards;
    }
  }
}

.close-button {
  position: absolute;
  top: 16px;
  right: calc(16px + var(--drawer-right-inset));
  background: transparent;
  border: none;
  padding: 4px;
  cursor: pointer;
  color: var(--fg-secondary-color);
  border-radius: var(--r-full);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.2s;
  font-size: 1.2rem;

  &:hover {
    background-color: var(--bg-hover-color);
    color: var(--fg-accent-color);
  }
}

.drawer--left .close-button,
.drawer--right .close-button,
.drawer--top .close-button {
  top: calc(16px + var(--safe-area-inset-top, env(safe-area-inset-top, 0px)));
}

@include media-down(sm) {
  .drawer-content-wrapper {
    &.drawer--left,
    &.drawer--right {
      width: 100%;
      max-width: 100%;
    }
  }
}

@keyframes overlay-show {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes overlay-hide {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}

@keyframes slide-in-from-left {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(0);
  }
}
@keyframes slide-out-to-left {
  from {
    transform: translateX(0);
  }
  to {
    transform: translateX(-100%);
  }
}

@keyframes slide-in-from-right {
  from {
    transform: translateX(100%);
  }
  to {
    transform: translateX(0);
  }
}
@keyframes slide-out-to-right {
  from {
    transform: translateX(0);
  }
  to {
    transform: translateX(100%);
  }
}

@keyframes slide-in-from-top {
  from {
    transform: translateY(-100%);
  }
  to {
    transform: translateY(0);
  }
}
@keyframes slide-out-to-top {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-100%);
  }
}

@keyframes slide-in-from-bottom {
  from {
    transform: translateY(100%);
  }
  to {
    transform: translateY(0);
  }
}
@keyframes slide-out-to-bottom {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .drawer-overlay[data-state],
  .drawer-content-wrapper[data-state] {
    animation: none !important;
    transition: none !important;
  }
}
</style>

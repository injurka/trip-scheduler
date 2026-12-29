<script setup lang="ts" generic="T extends string | number | symbol | object">
import type { KitDropdownItem } from '../models/types'
import { Icon } from '@iconify/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'

export interface Props<T extends string | number | symbol | object> {
  items?: KitDropdownItem<T>[]
  modelValue?: T | null
  side?: 'top' | 'bottom'
  sideOffset?: number
  align?: 'start' | 'center' | 'end'
  size?: 'sm' | 'md' | 'lg'
  portalTarget?: HTMLElement
  modal?: boolean
  contentClass?: string
  restoreFocus?: boolean
}

const props = withDefaults(defineProps<Props<T>>(), {
  items: () => [],
  modelValue: null,
  sideOffset: 8,
  align: 'start',
  size: 'md',
  portalTarget: undefined,
  modal: false,
  contentClass: undefined,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: T): void
}>()

const openModel = defineModel<boolean>('open')
const localOpen = ref(false)

const isOpen = computed({
  get() {
    return openModel.value !== undefined ? openModel.value : localOpen.value
  },
  set(val: boolean) {
    openModel.value = val
    localOpen.value = val
  },
})

function handleSelect(item: KitDropdownItem<T>) {
  emit('update:modelValue', item.value)
}
</script>

<template>
  <DropdownMenuRoot v-model:open="isOpen" :modal="props.modal">
    <DropdownMenuTrigger as-child>
      <slot name="trigger" />
    </DropdownMenuTrigger>

    <DropdownMenuPortal :to="props.portalTarget">
      <DropdownMenuContent
        class="kit-dropdown-content"
        :class="props.contentClass"
        :side="props.side"
        :side-offset="props.sideOffset"
        :align="props.align"
        @close-auto-focus="!props.restoreFocus && $event.preventDefault()"
      >
        <template v-if="props.items.length > 0">
          <DropdownMenuItem
            v-for="item in props.items"
            :key="String(item.value)"
            class="kit-dropdown-item"
            :disabled="item.disabled"
            :class="[`kit-dropdown-item--${size}`, { 'active': modelValue === item.value, 'is-destructive': item.isDestructive, 'is-disabled': item.disabled }]"
            @click="handleSelect(item)"
          >
            <Icon v-if="item.icon" :icon="item.icon" class="item-icon" />
            <span class="item-label">{{ item.label }}</span>
          </DropdownMenuItem>
        </template>

        <slot />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style lang="scss">
.kit-dropdown-content {
  padding: 6px;
  background: var(--bg-primary-color);
  border: 1px solid var(--border-primary-color);
  border-radius: var(--r-s);
  box-shadow: var(--s-l);
  z-index: 2100;
  min-width: 200px;

  max-height: var(--reka-dropdown-menu-content-available-height);
  max-width: var(--reka-dropdown-menu-content-available-width);
  overflow-y: auto;

  animation: kitDropdownFadeIn 0.15s ease-out;
}

@keyframes kitDropdownFadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.kit-dropdown-item {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: var(--r-xs);
  cursor: pointer;
  outline: none;

  &--sm {
    padding: 6px 10px;
    font-size: 0.875rem;

    .item-icon {
      font-size: 1rem;
    }
  }
  &--md {
    padding: 8px 12px;
    font-size: 0.95rem;
    .item-icon {
      font-size: 1.1rem;
    }
  }
  &--lg {
    padding: 10px 14px;
    font-size: 1rem;
    .item-icon {
      font-size: 1.2rem;
    }
  }

  &:hover,
  &[data-highlighted] {
    background-color: var(--bg-hover-color);
  }

  &.active {
    font-weight: 600;
    color: var(--fg-accent-color);
  }

  &.is-destructive {
    color: var(--fg-error-color);

    .item-icon {
      color: var(--fg-error-color);
    }

    &:hover,
    &[data-highlighted] {
      background-color: var(--bg-error-color);
      color: var(--fg-error-color);

      .item-icon {
        color: var(--fg-error-color);
      }
    }
  }

  &.is-disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.item-icon {
  color: var(--fg-secondary-color);
  flex-shrink: 0;
}

.item-label {
  flex-grow: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

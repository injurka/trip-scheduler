<script setup lang="ts">
import type { MapLayerOption } from '../models/types'
import type { TilePreset } from '~/shared/lib/maps/tile-presets'
import { Icon } from '@iconify/vue'
import { DropdownMenuItem, DropdownMenuPortal, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from 'reka-ui'
import { computed } from 'vue'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'

interface Props {
  layers: MapLayerOption[]
  activeLayerId?: string
  presets?: TilePreset[]
  selectedPresetId?: string
  portalTarget?: HTMLElement
}

const props = defineProps<Props>()
const emit = defineEmits<{
  select: [id: string]
  preset: [id: string]
  configure: []
}>()

const items = computed(() => props.layers
  .filter(layer => !props.presets || layer.id !== 'custom')
  .map(layer => ({ value: layer.id, label: layer.label, icon: layer.icon })))
const availablePresets = computed(() => props.presets?.filter(item => item.url))
const current = computed(() => props.activeLayerId === 'custom'
  ? availablePresets.value?.find(item => item.id === props.selectedPresetId)
  : undefined)
</script>

<template>
  <KitDropdown
    :items="items"
    :model-value="activeLayerId"
    :portal-target="portalTarget"
    align="end"
    @update:model-value="emit('select', $event)"
  >
    <template #trigger>
      <slot />
    </template>

    <template v-if="presets">
      <DropdownMenuSub>
        <DropdownMenuSubTrigger
          class="kit-dropdown-item kit-dropdown-item--md tile-menu-trigger"
          :class="{ active: current }"
          :data-kit-tooltip="current?.name"
        >
          <Icon :icon="current?.icon ?? 'mdi:map-plus'" class="item-icon" />
          <span class="item-label">{{ current?.name ?? 'Другие карты' }}</span>
          <Icon icon="mdi:chevron-right" class="item-icon" />
        </DropdownMenuSubTrigger>
        <DropdownMenuPortal :to="portalTarget">
          <DropdownMenuSubContent
            class="kit-dropdown-content tile-submenu"
            :side-offset="4"
            :collision-padding="8"
            sticky="always"
          >
            <DropdownMenuItem
              v-for="preset in availablePresets"
              :key="preset.id"
              class="kit-dropdown-item kit-dropdown-item--md"
              :class="{ active: current?.id === preset.id }"
              :data-kit-tooltip="preset.name"
              @select="emit('preset', preset.id)"
            >
              <Icon :icon="preset.icon" class="item-icon" />
              <span class="item-label">{{ preset.name }}</span>
              <Icon v-if="current?.id === preset.id" icon="mdi:check" />
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuPortal>
      </DropdownMenuSub>
      <DropdownMenuItem class="kit-dropdown-item kit-dropdown-item--md" @select="emit('configure')">
        <Icon icon="mdi:cog-outline" class="item-icon" />
        <span class="item-label">Настроить свои тайлы…</span>
      </DropdownMenuItem>
    </template>
  </KitDropdown>
</template>

<style scoped lang="scss">
.tile-menu-trigger {
  max-width: min(320px, 85vw);

  &[data-state='open'] {
    background-color: var(--bg-hover-color);
  }
}

.tile-submenu {
  z-index: 2101;
  max-width: min(340px, 100vw - 16px);
  overscroll-behavior: contain;
}
</style>

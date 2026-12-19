<script setup lang="ts">
import type { MapLayerOption } from '../models/types'
import type { TilePreset } from '~/shared/lib/maps/tile-presets'
import { KitBtn } from '~/components/01.kit/kit-btn'
import KitMapLayerMenu from './kit-map-layer-menu.vue'

interface Props {
  presets?: TilePreset[]
  selectedPresetId?: string
  portalTarget?: HTMLElement
  layers?: MapLayerOption[]
  activeLayerId?: string
}

withDefaults(defineProps<Props>(), {
  layers: () => [],
})
const emit = defineEmits<{
  (e: 'preset', id: string): void
  (e: 'configure'): void
  (e: 'zoomIn'): void
  (e: 'zoomOut'): void
  (e: 'update:activeLayerId', id: string): void
}>()
</script>

<template>
  <div class="kit-map-controls">
    <div class="control-group zoom-group">
      <KitBtn
        variant="text"
        color="secondary"
        icon="mdi:plus"
        size="sm"
        class="map-btn top"
        title="Приблизить"
        @click="emit('zoomIn')"
      />
      <div class="divider" />
      <KitBtn
        variant="text"
        color="secondary"
        icon="mdi:minus"
        size="sm"
        class="map-btn bottom"
        title="Отдалить"
        @click="emit('zoomOut')"
      />
    </div>

    <div v-if="layers.length > 0" class="control-group layer-group">
      <KitMapLayerMenu
        :layers="layers"
        :active-layer-id="activeLayerId"
        :presets="presets"
        :selected-preset-id="selectedPresetId"
        :portal-target="portalTarget"
        @select="emit('update:activeLayerId', $event)"
        @preset="emit('preset', $event)"
        @configure="emit('configure')"
      >
        <KitBtn
          variant="text"
          color="secondary"
          icon="mdi:layers-outline"
          size="sm"
          class="map-btn single"
          title="Слои карты"
          aria-label="Слои карты"
        />
      </KitMapLayerMenu>
    </div>
  </div>
</template>

<style scoped lang="scss">
.kit-map-controls {
  display: flex;
  flex-direction: column;
  gap: 10px;
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 20;
}

.control-group {
  display: flex;
  flex-direction: column;
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  overflow: hidden;
}

.divider {
  height: 1px;
  background-color: var(--border-secondary-color);
  width: 100%;
}

:deep(.map-btn) {
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 0;
  border: none;
  background-color: var(--bg-secondary-color);
  color: var(--fg-secondary-color);

  .kit-btn-content {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 100%;
  }

  .iconify {
    font-size: 1.2rem;
  }

  @include hover {
    &:not(:disabled) {
      background-color: var(--bg-secondary-color);
      background-image: linear-gradient(var(--bg-hover-color), var(--bg-hover-color));
      color: var(--fg-primary-color);
    }
  }

  &:not(:disabled):active {
    background-color: var(--bg-secondary-color);
    background-image: linear-gradient(var(--bg-hover-color), var(--bg-hover-color));
    color: var(--fg-primary-color);
  }
}
</style>

<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { ref, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitInput } from '~/components/01.kit/kit-input'
import { useToast } from '~/shared/composables/use-toast'
import { personalTileId } from '~/shared/lib/maps/tile-presets'
import { useAppSettingsStore } from '~/shared/store/app-settings.store'

const settings = useAppSettingsStore()
const toast = useToast()
const selectedId = ref('')
const localUrl = ref('')
const localName = ref('')
const localKey = ref('')

watch(() => settings.tileSettingsOpen, (isOpen) => {
  if (isOpen) {
    localKey.value = settings.customMapTilerKey
    selectPreset(settings.selectedPreset?.id ?? personalTileId)
  }
  else {
    saveChanges()
    settings.tileSettingsTarget = undefined
  }
})

function selectPreset(id: string) {
  const preset = settings.tilePresets.find(item => item.id === id)

  if (!preset)
    return

  selectedId.value = preset.id
  localUrl.value = preset.url
  localName.value = preset.name
}

function saveChanges() {
  const preset = settings.tilePresets.find(item => item.id === selectedId.value)
  const url = localUrl.value.trim()
  const name = localName.value.trim()

  settings.customMapTilerKey = localKey.value.trim()

  if (preset && (url !== preset.url || name !== preset.name))
    settings.saveTileSettings(preset.id, { url, name })
}

function switchPreset(id: string) {
  saveChanges()
  selectPreset(id)
}

function applyPreset() {
  saveChanges()

  if (!localUrl.value.trim())
    return

  settings.applyTilePreset(selectedId.value)
  settings.tileSettingsOpen = false
}

function resetPreset() {
  settings.saveTileSettings(selectedId.value)
  selectPreset(selectedId.value)
  toast.info('Настройки этой карты сброшены')
}
</script>

<template>
  <KitDialogWithClose
    v-model:visible="settings.tileSettingsOpen"
    :portal-target="settings.tileSettingsTarget"
    title="Настройка тайлов и карт"
  >
    <div class="dialog-body">
      <p class="dialog-desc">
        URL и название сохраняются автоматически для каждой карты.
      </p>

      <!-- Каталог пресетов -->
      <div class="form-group">
        <label class="group-label">
          <Icon icon="mdi:view-grid-outline" class="label-icon" />
          <span>Карты</span>
        </label>

        <div class="presets-grid">
          <button
            v-for="preset in settings.tilePresets"
            :key="preset.id"
            type="button"
            class="preset-card"
            :class="{ 'is-active': selectedId === preset.id }"
            :aria-pressed="selectedId === preset.id"
            :aria-label="preset.name"
            data-kit-tooltip
            @click="switchPreset(preset.id)"
            @dblclick="applyPreset"
          >
            <div class="preset-card-leading">
              <Icon :icon="preset.icon" class="preset-icon" />
              <div class="preset-meta">
                <span class="preset-name">{{ preset.name }}</span>
                <span v-if="preset.badge" class="preset-badge">{{ preset.badge }}</span>
              </div>
            </div>
            <div class="preset-check" :class="{ 'is-visible': selectedId === preset.id }">
              <Icon icon="mdi:check-circle" />
            </div>
          </button>
        </div>
        <span class="group-hint">
          Двойной клик сразу применяет карту. Быстрый выбор доступен в меню слоёв.
        </span>
      </div>

      <!-- Пользовательский URL тайлов -->
      <div class="form-group">
        <label class="group-label">
          <Icon icon="mdi:web" class="label-icon" />
          <span>URL тайлов или Style JSON</span>
        </label>
        <KitInput
          v-model="localUrl"
          aria-label="URL тайлов"
          placeholder="https://{s}.tile.example.com/{z}/{x}/{y}.png или ссылка на style.json"
          size="sm"
          @change="saveChanges"
        />
        <span class="group-hint">
          Поддерживаются растровые XYZ-шаблоны (с <code>{z}</code>, <code>{x}</code>, <code>{y}</code>) и прямые ссылки на MapLibre/Mapbox <code>style.json</code>.
        </span>
      </div>

      <!-- Название источника -->
      <div class="form-group">
        <label class="group-label">
          <Icon icon="mdi:format-title" class="label-icon" />
          <span>Название карты в меню</span>
        </label>
        <KitInput
          v-model="localName"
          aria-label="Название карты в меню"
          placeholder="Моя карта"
          size="sm"
          @change="saveChanges"
        />
      </div>

      <!-- Персональный MapTiler Key -->
      <div class="form-group key-section">
        <label class="group-label">
          <Icon icon="mdi:key-outline" class="label-icon" />
          <span>Персональный MapTiler API Key (опционально)</span>
        </label>
        <KitInput
          v-model="localKey"
          type="password"
          aria-label="Ключ MapTiler"
          placeholder="Например: aBcDeF1234567890..."
          size="sm"
          @change="saveChanges"
        />
        <span class="group-hint">
          Один ключ для всех карт MapTiler. Получить ключ можно на <a href="https://cloud.maptiler.com" target="_blank" rel="noopener">maptiler.com</a>.
        </span>
      </div>

      <!-- Футер с действиями -->
      <div class="dialog-actions">
        <KitBtn
          variant="subtle"
          color="secondary"
          size="sm"
          @click="resetPreset"
        >
          Сбросить карту
        </KitBtn>
        <div class="spacer" />
        <KitBtn
          variant="outlined"
          color="secondary"
          size="sm"
          @click="settings.tileSettingsOpen = false"
        >
          Закрыть
        </KitBtn>
        <KitBtn
          variant="solid"
          color="primary"
          size="sm"
          icon="mdi:check"
          :disabled="!localUrl.trim()"
          @click="applyPreset"
        >
          Применить
        </KitBtn>
      </div>
    </div>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
.dialog-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 4px 6px;
}

.dialog-desc {
  font-size: 0.85rem;
  color: var(--fg-secondary-color);
  line-height: 1.4;
  margin: 0;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;

  &.key-section {
    padding-top: 10px;
    border-top: 1px dashed var(--border-secondary-color);
  }

  .group-label {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--fg-primary-color);

    .label-icon {
      color: var(--fg-accent-color);
    }
  }

  .group-hint {
    font-size: 0.75rem;
    color: var(--fg-tertiary-color);
    line-height: 1.35;

    a {
      color: var(--fg-accent-color);
      text-decoration: none;
      &:hover {
        text-decoration: underline;
      }
    }

    code {
      font-size: 0.72rem;
      background: var(--bg-tertiary-color);
      padding: 1px 4px;
      border-radius: 3px;
    }
  }
}

.presets-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  gap: 8px;
  margin-top: 4px;
  max-height: 244px;
  overflow-y: auto;
}

.preset-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  background: var(--bg-tertiary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s, 8px);
  cursor: pointer;
  text-align: left;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;
  user-select: none;

  &:first-child {
    grid-column: 1 / -1;
  }

  &:hover {
    background: var(--bg-hover-color);
    border-color: var(--fg-accent-color);
  }

  &:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: -3px;
  }

  &.is-active {
    background: rgba(var(--fg-accent-color-rgb, 67, 99, 216), 0.12);
    border-color: var(--fg-accent-color);

    .preset-name {
      color: var(--fg-accent-color);
      font-weight: 600;
    }

    .preset-icon {
      color: var(--fg-accent-color);
    }
  }

  .preset-card-leading {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .preset-icon {
    font-size: 1.15rem;
    color: var(--fg-secondary-color);
    flex-shrink: 0;
  }

  .preset-meta {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .preset-name {
    font-size: 0.77rem;
    font-weight: 500;
    color: var(--fg-primary-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .preset-badge {
    font-size: 0.62rem;
    color: var(--fg-accent-color);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.3px;
  }

  .preset-check {
    font-size: 1rem;
    color: var(--fg-accent-color);
    opacity: 0;
    transform: scale(0.7);
    transition: all 0.15s ease;
    flex-shrink: 0;

    &.is-visible {
      opacity: 1;
      transform: scale(1);
    }
  }
}

.dialog-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--border-secondary-color);

  .spacer {
    flex-grow: 1;
  }
}
</style>

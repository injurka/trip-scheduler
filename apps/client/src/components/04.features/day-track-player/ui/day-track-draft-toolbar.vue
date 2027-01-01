<script setup lang="ts">
import { computed } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'

interface Props {
  count: number
  journey: boolean
  compare: boolean
  original: boolean
  committed: boolean
  busy: boolean
  error?: string
}

const props = defineProps<Props>()
const emit = defineEmits<{ discard: [], apply: [] }>()
const before = defineModel<boolean>('before', { required: true })
const status = computed(() => {
  if (props.committed)
    return 'Сохранено'

  return props.journey ? `Метро · ${props.count} уч.` : `Правок: ${props.count}`
})
</script>

<template>
  <div class="draft-toolbar" :aria-busy="busy">
    <div class="draft-toolbar-row">
      <span role="status">{{ status }}</span>
      <KitBtn
        v-if="compare && !committed"
        size="xs"
        variant="text"
        color="secondary"
        :disabled="busy || original"
        :aria-label="before ? 'Показать после правок' : 'Показать до правок'"
        @click="before = !before"
      >
        {{ before ? 'После' : 'До' }}
      </KitBtn>
      <KitBtn
        size="xs"
        variant="text"
        :disabled="busy"
        @click="emit('discard')"
      >
        {{ committed ? 'Закрыть' : 'Отменить' }}
      </KitBtn>
      <KitBtn size="xs" :disabled="busy" @click="emit('apply')">
        {{ busy ? 'Применяем…' : committed ? 'Загрузить' : 'Применить' }}
      </KitBtn>
    </div>
    <p v-if="error" class="draft-error" role="alert">
      {{ error }}
    </p>
  </div>
</template>

<style scoped lang="scss">
.draft-toolbar {
  container-type: inline-size;
  min-width: 0;
  border-bottom: 1px solid var(--border-secondary-color);
  padding-bottom: 8px;
  margin-bottom: 8px;
}
.draft-toolbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;

  > span {
    flex: 1 1 4.5rem;
    font-size: 0.75rem;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  :deep(.kit-btn) {
    flex: none;
    min-width: 36px;
    min-height: 40px;
    padding-inline: 6px;
  }
}

@container (max-width: 19rem) {
  .draft-toolbar-row {
    justify-content: space-between;

    > span {
      flex-basis: 100%;
    }
  }
}

.draft-error {
  width: 100%;
  margin: 0;
  font-size: 0.8rem;
  color: var(--fg-error-color);
  overflow-wrap: anywhere;
}
</style>

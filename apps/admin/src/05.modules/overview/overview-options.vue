<script setup lang="ts">
import tune from '@iconify-icons/mdi/tune-variant'
import { Icon } from '@iconify/vue'
import { ref } from 'vue'
import { KitButton, KitDialog, KitSwitch } from '~/02.kit'
import { groups } from './metrics'

const hidden = defineModel<string[]>('hidden', { required: true })
const draft = ref<string[]>()

function toggle(key: string, shown: boolean) {
  if (!draft.value)
    return
  draft.value = shown ? draft.value.filter(id => id !== key) : [...draft.value, key]
}

function apply() {
  if (draft.value)
    hidden.value = draft.value
  draft.value = undefined
}
</script>

<template>
  <KitButton class="configure" variant="ghost" aria-label="Настроить обзор" aria-haspopup="dialog" @click="draft = [...hidden]">
    <Icon :icon="tune" /><span>Настроить обзор</span>
  </KitButton>
  <KitDialog v-if="draft" wide title="Настроить обзор" @close="draft = undefined">
    <div class="groups">
      <section v-for="group in groups" :key="group.title" :aria-label="group.title">
        <h3>{{ group.title }}</h3>
        <div class="options">
          <KitSwitch
            v-for="(label, key) in group.items" :key="key" :label="label"
            :model-value="!draft.includes(key)" @update:model-value="toggle(key, $event)"
          />
        </div>
      </section>
    </div>
    <footer>
      <KitButton variant="ghost" :disabled="!draft.length" @click="draft = []">
        Показать всё
      </KitButton>
      <KitButton variant="primary" @click="apply">
        Применить
      </KitButton>
    </footer>
  </KitDialog>
</template>

<style scoped>
.configure { margin-left: auto; --control-height: 34px; padding-inline: 8px; }
.configure svg { font-size: 17px; }
.groups, .options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 24px; }
.groups section { border-top: 1px solid var(--line); padding-top: 12px; }
h3 { margin: 0 0 5px; font-size: 14px; font-weight: 610; }
.options { gap: 0 12px; }
.options button { justify-content: flex-start; }
footer { display: flex; justify-content: space-between; gap: 8px; position: sticky; bottom: -1px; background: var(--surface); padding-top: 12px; margin-top: 12px; border-top: 1px solid var(--line); }
@media (max-width: 760px) {
  .groups { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .configure { --control-height: 44px; }
  .configure span { display: none; }
  .configure svg { font-size: 20px; }
}
@media (max-width: 410px) {
  .options { grid-template-columns: 1fr; }
}
</style>

<script setup lang="ts">
import chevron from '@iconify-icons/mdi/chevron-down'
import { Icon } from '@iconify/vue'
import { ref, useId } from 'vue'

defineProps<{ label: string, icon?: { body: string } }>()
const expanded = ref(false)
const id = useId()
</script>

<template>
  <div class="disclosure">
    <button type="button" :aria-expanded="expanded" :aria-controls="id" @click="expanded = !expanded">
      <Icon v-if="icon" :icon="icon" />
      {{ label }}
      <Icon class="chevron" :icon="chevron" />
    </button>
    <div :id="id" class="contents" :class="{ expanded }" :inert="!expanded">
      <div>
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.disclosure { min-width: 0; }
button {
  background: transparent;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 550;
  padding: 6px 9px;
  margin-left: -9px;
  color: var(--accent);
}
button svg { font-size: 17px; }
button:hover, button[aria-expanded=true] { background: var(--accent-soft); }
.chevron { transition: transform .24s var(--ease); }
[aria-expanded=true] .chevron { transform: rotate(180deg); }
.contents {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows .27s var(--ease), opacity .2s;
}
.contents > div { min-height: 0; min-width: 0; overflow: hidden; }
.expanded { grid-template-rows: 1fr; opacity: 1; }
</style>

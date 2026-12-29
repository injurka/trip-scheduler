<script setup lang="ts">
import type { Incident, MonitoringCommand } from '@injurka/trip-contract/admin'
import { ref } from 'vue'
import { KitButton, KitDialog } from '~/02.kit'
import { alertInfo } from '~/03.domain/monitoring'

const props = defineProps<{ incident: Incident, pending: boolean }>()
const emit = defineEmits<{ command: [MonitoringCommand] }>()
const open = ref(false)

function confirmClose() {
  open.value = false
  emit('command', { kind: 'closeIncident', id: props.incident.id })
}
</script>

<template>
  <KitButton :disabled="pending" :aria-label="`Закрыть инцидент №${incident.id}`" @click="open = true">
    Закрыть
  </KitButton>
  <KitDialog v-if="open" :title="`Закрыть инцидент №${incident.id}?`" @close="open = false">
    <strong>{{ alertInfo[incident.metric].title }}</strong>
    <p>Инцидент останется в журнале. Повторные уведомления об этом превышении прекратятся до восстановления показателя.</p>
    <footer>
      <KitButton @click="open = false">
        Отмена
      </KitButton>
      <KitButton variant="primary" :disabled="pending" @click="confirmClose">
        Закрыть инцидент
      </KitButton>
    </footer>
  </KitDialog>
</template>

<style scoped>
p { margin: 8px 0 20px; }
footer { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
</style>

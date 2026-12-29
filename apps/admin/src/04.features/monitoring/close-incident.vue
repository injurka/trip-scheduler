<script setup lang="ts">
import type { Incident, MonitoringCommand } from '@injurka/trip-contract/admin'
import { ref } from 'vue'
import { KitButton, KitDialog, KitTextField } from '~/02.kit'
import { alertInfo } from '~/03.domain/monitoring'

const props = defineProps<{ incident: Incident, pending: boolean }>()
const emit = defineEmits<{ command: [MonitoringCommand] }>()
const open = ref<'close' | 'comment'>()
const reason = ref('')

function confirm() {
  const text = reason.value.trim()
  const id = props.incident.id
  if (props.pending || (!text && open.value === 'comment'))
    return
  emit('command', open.value === 'comment'
    ? { kind: 'commentIncident', id, reason: text }
    : { kind: 'closeIncident', id, ...text && { reason: text } })
  open.value = undefined
  reason.value = ''
}
</script>

<template>
  <button
    type="button" class="link" :disabled="pending" :aria-label="`Комментарий к инциденту №${incident.id}`"
    @click="open = 'comment'; reason = ''"
  >
    Комментарий
  </button>
  <KitButton v-if="!incident.closedAt" :disabled="pending" :aria-label="`Закрыть инцидент №${incident.id}`" @click="open = 'close'; reason = ''">
    Закрыть
  </KitButton>
  <KitDialog v-if="open" :title="open === 'close' ? `Закрыть инцидент №${incident.id}?` : `Комментарий к инциденту №${incident.id}`" @close="open = undefined">
    <form @submit.prevent="confirm">
      <strong>{{ alertInfo[incident.metric].title }}</strong>
      <p v-if="open === 'close'">
        Инцидент останется в журнале. Повторные уведомления об этом превышении прекратятся до восстановления показателя.
      </p>
      <KitTextField v-model="reason" type="text" :label="open === 'close' ? 'Причина закрытия (необязательно)' : 'Комментарий'" maxlength="300" />
      <small>Запись увидят другие администраторы в истории действий.</small>
      <footer>
        <KitButton @click="open = undefined">
          Отмена
        </KitButton>
        <KitButton type="submit" variant="primary" :disabled="pending || (open === 'comment' && !reason.trim())">
          {{ open === 'close' ? 'Закрыть инцидент' : 'Добавить комментарий' }}
        </KitButton>
      </footer>
    </form>
  </KitDialog>
</template>

<style scoped>
form { display: grid; gap: 12px; }
footer { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
</style>

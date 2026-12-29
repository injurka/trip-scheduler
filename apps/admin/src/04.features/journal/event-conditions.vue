<script setup lang="ts">
import type { EventFilter, EventQuery } from '~/03.domain/telemetry'
import { adminPlatforms, reportQuerySchema } from '@injurka/trip-contract/admin'
import { nextTick, reactive, ref, useTemplateRef } from 'vue'
import { KitButton, KitDialog, KitSelect, KitSwitch, KitTextField } from '~/02.kit'
import { label } from '~/03.domain/telemetry'

const props = defineProps<{ query: EventQuery }>()
const emit = defineEmits<{ close: [], change: [filter: EventFilter] }>()
const form = useTemplateRef('form')
const platforms = [
  { value: '', label: 'Все платформы' },
  ...adminPlatforms.map(value => ({ value, label: label(value) })),
] as const
const actors = [{ value: 'user', label: 'Аккаунт' }, { value: 'guest', label: 'Гость' }] as const
const { query } = props
const draft = reactive({
  operation: query.operation ?? '',
  screen: query.screen ?? '',
  platform: query.platform,
  release: query.release ?? '',
  actor: query.actor?.id ?? '',
  kind: query.actor?.kind ?? 'user',
  sessionId: query.sessionId ?? '',
  code: query.code ?? '',
  status: query.status?.toString() ?? '',
  frame: query.frame ?? '',
  noCode: query.code === null,
  noStatus: query.status === null,
  noFrame: query.frame === null,
  from: query.window?.from.slice(0, -1) ?? '',
  to: query.window?.to.slice(0, -1) ?? '',
})
const errors = ref<Record<string, string>>({})
const messages: Record<string, string> = {
  status: 'Укажите целое число от 100 до 599',
  actor: 'Укажите полный UUID посетителя',
  sessionId: 'Укажите полный UUID сессии',
  window: 'Заполните обе границы в UTC. Конец не может быть раньше начала.',
}

function isoTime(input: string) {
  const time = Date.parse(`${input}Z`)
  return Number.isFinite(time) ? new Date(time).toISOString() : ''
}

function submit() {
  const values: EventFilter = {
    operation: draft.operation.trim() || undefined,
    screen: draft.screen.trim() || undefined,
    release: draft.release.trim() || undefined,
    platform: draft.platform,
    actor: draft.actor.trim() ? { kind: draft.kind, id: draft.actor.trim() } : undefined,
    sessionId: draft.sessionId.trim() || undefined,
    code: draft.noCode ? null : draft.code.trim() || undefined,
    frame: draft.noFrame ? null : draft.frame.trim() || undefined,
    status: draft.noStatus ? null : draft.status.trim() ? Number(draft.status.trim()) : undefined,
    window: draft.from || draft.to ? { from: isoTime(draft.from), to: isoTime(draft.to) } : undefined,
  }
  const parsed = reportQuerySchema.safeParse({ ...query, ...values })
  errors.value = {}
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0])
      errors.value[field] = messages[field] || 'Проверьте значение'
    }
    nextTick(() => form.value?.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus())
    return
  }
  emit('change', values)
}
</script>

<template>
  <KitDialog title="Условия журнала" wide @close="emit('close')">
    <form ref="form" novalidate @submit.prevent="submit">
      <p>Все условия применяются одновременно. Указывайте точные значения, пустые поля не ограничивают выборку.</p>
      <div class="fields">
        <KitTextField v-model="draft.operation" type="text" label="Операция" placeholder="trip.create" maxlength="140" />
        <KitTextField v-model="draft.screen" type="text" label="Экран или раздел" placeholder="trip-info" maxlength="50" />
        <KitTextField v-model="draft.release" type="text" label="Релиз" placeholder="2.61.0" maxlength="80" />
        <KitSelect :model-value="draft.platform ?? ''" label="Платформа" :options="platforms" @update:model-value="draft.platform = $event || undefined" />
        <KitTextField v-model="draft.actor" type="text" label="ID посетителя" placeholder="UUID" :error="errors.actor" />
        <KitSelect v-model="draft.kind" label="Тип посетителя" :options="actors" />
        <KitTextField v-model="draft.sessionId" class="full" type="text" label="ID сессии" placeholder="UUID" :error="errors.sessionId" />
        <KitTextField v-model="draft.status" type="text" inputmode="numeric" label="Статус HTTP" placeholder="409" maxlength="3" :disabled="draft.noStatus" :error="errors.status" />
        <KitSwitch v-model="draft.noStatus" label="Без статуса" />
        <KitTextField v-model="draft.code" type="text" label="Код ошибки" placeholder="CONFLICT" maxlength="100" :disabled="draft.noCode" />
        <KitSwitch v-model="draft.noCode" label="Без кода" />
        <KitTextField v-model="draft.frame" type="text" label="Первая строка стека" placeholder="js:123:45" maxlength="100" :disabled="draft.noFrame" />
        <KitSwitch v-model="draft.noFrame" label="Без стека" />
      </div>
      <div class="times">
        <KitTextField v-model="draft.from" type="datetime-local" step="0.001" label="Начало, UTC" :error="errors.window" />
        <KitTextField v-model="draft.to" type="datetime-local" step="0.001" label="Конец, UTC" />
      </div>
      <p>Интервал уточняет выбранный период. Обе границы входят в выборку. При смене периода интервал сбрасывается.</p>
      <footer>
        <KitButton @click="emit('close')">
          Отмена
        </KitButton>
        <KitButton type="submit" variant="primary">
          Применить
        </KitButton>
      </footer>
    </form>
  </KitDialog>
</template>

<style scoped>
form { display: grid; gap: 14px; }
.fields, .times { display: grid; gap: 10px 20px; align-items: end; grid-template-columns: minmax(0, 1fr) minmax(180px, .7fr); }
.times { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
.full { grid-column: 1 / -1; }
.fields .toggle { justify-self: start; }
.fields :deep(:is(input, button)), .times :deep(input) { scroll-margin-block-end: 100px; }
footer {
  position: sticky; bottom: 0; display: flex; justify-content: flex-end; gap: 10px;
  border-top: 1px solid var(--line); padding-block: 10px; background: var(--surface);
  box-shadow: 0 20px var(--surface);
}
@media (max-width: 700px) {
  .times, .fields { grid-template-columns: minmax(0, 1fr); gap: 8px; }
}
</style>

<script setup lang="ts">
import type { AlertsReport, MonitoringCommand } from '@injurka/trip-contract/admin'
import { alertLimits } from '@injurka/trip-contract/admin'
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, KitNotice, KitSwitch, KitTextField } from '~/02.kit'
import { alertInfo, alertValue, parseThreshold } from '~/03.domain/monitoring'
import { useDrafts } from './rule-drafts'
import ThresholdPreview from './threshold-preview.vue'

const props = defineProps<{ rule: AlertsReport['rules'][number], ready: boolean, pending: boolean, stale: boolean, historicalAt?: string | null }>()
const emit = defineEmits<{ command: [MonitoringCommand] }>()
const info = computed(() => alertInfo[props.rule.metric])
const limits = computed(() => alertLimits[props.rule.metric])
const { drafts, focusRule } = useDrafts()
const form = useTemplateRef('form')
onMounted(() => {
  if (focusRule.value === props.rule.metric) {
    form.value?.focus({ preventScroll: true })
    form.value?.scrollIntoView({ block: 'center' })
    focusRule.value = undefined
  }
})
const draft = drafts.get(props.rule.metric)
const enabled = ref(draft?.enabled ?? props.rule.enabled)
const reason = ref(draft?.reason ?? '')
const telegram = ref(draft?.telegram ?? props.rule.telegram)
const input = ref(draft?.input ?? String(props.rule.threshold))
const revision = ref(draft?.revision ?? props.rule.revision)
const checked = ref(false)
const threshold = computed(() => parseThreshold(props.rule.metric, input.value))
const conflict = computed(() => revision.value !== props.rule.revision)
const dirty = computed(() => enabled.value !== props.rule.enabled || telegram.value !== props.rule.telegram || threshold.value !== props.rule.threshold)
const error = computed(() => threshold.value === null
  ? `Введите ${limits.value.integer ? 'целое число от 1' : 'число от 0,000001'} до ${num(limits.value.max)}`
  : undefined)

function reset() {
  reason.value = ''
  enabled.value = props.rule.enabled
  telegram.value = props.rule.telegram
  input.value = String(props.rule.threshold)
  revision.value = props.rule.revision
  checked.value = false
}

watch(() => props.rule, (current, previous) => {
  if (current.revision === revision.value)
    return
  const untouched = previous.revision === revision.value && previous.enabled === enabled.value
    && previous.telegram === telegram.value && previous.threshold === threshold.value
  if (untouched || !dirty.value)
    reset()
})
watch([enabled, telegram, input, reason, revision, dirty], () => {
  if (dirty.value)
    drafts.set(props.rule.metric, { enabled: enabled.value, telegram: telegram.value, input: input.value, reason: reason.value, revision: revision.value })
  else
    drafts.delete(props.rule.metric)
}, { immediate: true })
watch([enabled, telegram, input], () => {
  checked.value = false
})

function save() {
  if (props.pending || conflict.value || threshold.value === null || !dirty.value)
    return
  emit('command', {
    kind: 'saveRule',
    ...(reason.value.trim() && { reason: reason.value.trim() }),
    metric: props.rule.metric,
    enabled: enabled.value,
    telegram: telegram.value,
    threshold: threshold.value,
    revision: revision.value,
  })
}
</script>

<template>
  <form :id="`rule-${rule.metric}`" ref="form" tabindex="-1" class="card rule" @submit.prevent="save">
    <header>
      <h2>{{ info.title }}</h2>
      <strong :class="{ danger: rule.active }">{{ alertValue(rule.metric, rule.value) }}</strong>
    </header>
    <p>{{ info.hint }}</p>
    <small v-if="rule.muted">После ручного закрытия повторные уведомления приостановлены до нормализации.</small>
    <small v-if="rule.value === null">Недостаточно данных. {{ rule.lastMeasuredAt ? `Последний замер · ${date(rule.lastMeasuredAt)} UTC` : 'Нет полного замера.' }}</small>
    <div class="fields">
      <KitTextField
        v-model="input" type="text" :inputmode="limits.integer ? 'numeric' : 'decimal'"
        :label="`Порог, ${info.unit}`" :aria-label="`${info.title} · порог, ${info.unit}`"
        :disabled="pending" :error="error" maxlength="20"
      />
      <KitSwitch
        v-model="enabled" :disabled="pending" label="Правило"
        :aria-label="`${info.title} · правило`"
      />
      <KitSwitch
        v-model="telegram" :disabled="pending || (!ready && !telegram)" label="Telegram"
        :aria-label="`${info.title} · Telegram`"
      />
    </div>
    <small>
      <b v-if="rule.active" class="danger">Открыт инцидент · </b>
      За период открыто {{ num(rule.incidents) }}
      <template v-if="rule.updatedAt">
        · Правка {{ date(rule.updatedAt) }} UTC
      </template>
    </small>
    <template v-if="dirty">
      <KitTextField v-model="reason" label="Причина изменения (необязательно)" type="text" maxlength="300" :disabled="pending" />
      <div class="draft">
        <small>Черновик до выхода или перезагрузки</small>
        <button type="button" class="link" :disabled="pending" @click="reset">
          Сбросить
        </button>
      </div>
    </template>
    <KitNotice v-if="conflict">
      Правило изменилось. Загрузите новую версию перед сохранением.
      <template #action>
        <KitButton @click="reset">
          Загрузить
        </KitButton>
      </template>
    </KitNotice>
    <ThresholdPreview
      v-if="checked && threshold !== null" :rule="rule" :enabled="enabled" :threshold="threshold"
      :stale="stale" :historical-at="historicalAt"
    />
    <footer>
      <KitButton :disabled="pending || !!error" @click="checked = !checked">
        {{ checked ? 'Скрыть проверку' : 'Проверить' }}
      </KitButton>
      <KitButton type="submit" variant="primary" :disabled="pending || !dirty || !!error || conflict">
        Сохранить
      </KitButton>
    </footer>
  </form>
</template>

<style scoped>
.draft { display: flex; align-items: center; gap: 10px; justify-content: space-between; }
.rule:focus { outline: 2px solid var(--link); outline-offset: 3px; }
.rule { scroll-margin-block: 24px; display: flex; flex-direction: column; gap: 12px; }
header, footer, .fields { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
header, footer { justify-content: space-between; }
header strong { color: var(--link); font-size: 16px; }
header .danger { color: var(--danger-text); }
.fields { margin-top: auto; align-items: end; gap: 6px 16px; }
.fields > :first-child { flex: 1 1 120px; }
footer { border-top: 1px solid var(--line); padding-top: 14px; }
@media (max-width: 470px) {
  .fields > :first-child { flex-basis: 100%; }
}
</style>

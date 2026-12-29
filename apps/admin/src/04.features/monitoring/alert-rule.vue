<script setup lang="ts">
import type { AlertsReport, MonitoringCommand } from '@injurka/trip-contract/admin'
import { alertLimits } from '@injurka/trip-contract/admin'
import { computed, ref, watch } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, KitNotice, KitSwitch, KitTextField } from '~/02.kit'
import { alertInfo, alertValue, parseThreshold } from '~/03.domain/monitoring'

const props = defineProps<{ rule: AlertsReport['rules'][number], ready: boolean, pending: boolean }>()
const emit = defineEmits<{ command: [MonitoringCommand] }>()
const info = computed(() => alertInfo[props.rule.metric])
const limits = computed(() => alertLimits[props.rule.metric])
const enabled = ref(props.rule.enabled)
const telegram = ref(props.rule.telegram)
const input = ref(String(props.rule.threshold))
const revision = ref(props.rule.revision)
const checked = ref(false)
const threshold = computed(() => parseThreshold(props.rule.metric, input.value))
const conflict = computed(() => revision.value !== props.rule.revision)
const dirty = computed(() => enabled.value !== props.rule.enabled || telegram.value !== props.rule.telegram || threshold.value !== props.rule.threshold)
const error = computed(() => threshold.value === null
  ? `Введите ${limits.value.integer ? 'целое число от 1' : 'число от 0,000001'} до ${num(limits.value.max)}`
  : undefined)

function reset() {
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
watch([enabled, telegram, input], () => {
  checked.value = false
})

function save() {
  if (props.pending || conflict.value || threshold.value === null || !dirty.value)
    return
  emit('command', {
    kind: 'saveRule',
    metric: props.rule.metric,
    enabled: enabled.value,
    telegram: telegram.value,
    threshold: threshold.value,
    revision: revision.value,
  })
}
</script>

<template>
  <form class="card rule" @submit.prevent="save">
    <header>
      <h2>{{ info.title }}</h2>
      <strong :class="{ danger: rule.active }">{{ alertValue(rule.metric, rule.value) }}</strong>
    </header>
    <p>{{ info.hint }}</p>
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
    <KitNotice v-if="conflict">
      Правило изменилось. Загрузите новую версию перед сохранением.
      <template #action>
        <KitButton @click="reset">
          Загрузить
        </KitButton>
      </template>
    </KitNotice>
    <p v-if="checked && threshold !== null" role="status" class="preview">
      <template v-if="!enabled">
        Правило отключено.
      </template>
      <template v-else-if="rule.value === null">
        Пока недостаточно данных для проверки.
      </template>
      <template v-else>
        {{ alertValue(rule.metric, rule.value) }} {{ rule.value >= threshold ? '≥' : '<' }} {{ alertValue(rule.metric, threshold) }}.
        {{ rule.value >= threshold ? 'Порог достигнут.' : 'Порог не достигнут.' }}
      </template>
      Проверка без отправки и записи в журнал.
    </p>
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
.rule { display: flex; flex-direction: column; gap: 12px; }
header, footer, .fields { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
header, footer { justify-content: space-between; }
header strong { color: var(--link); font-size: 16px; }
header .danger { color: var(--danger-text); }
.fields { margin-top: auto; align-items: end; gap: 6px 16px; }
.fields > :first-child { flex: 1 1 120px; }
.preview { background: var(--accent-soft); color: var(--link); border-radius: 10px; padding: 10px 12px; }
footer { border-top: 1px solid var(--line); padding-top: 14px; }
@media (max-width: 470px) {
  .fields > :first-child { flex-basis: 100%; }
}
</style>

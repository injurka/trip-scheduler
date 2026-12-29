<script setup lang="ts">
import type { FunnelsReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { num, pct } from '~/01.shared/lib/format'
import { KitButton, KitMeter } from '~/02.kit'
import { actions, label } from '~/03.domain/telemetry'
import FeatureUsage from '~/05.modules/insights/feature-usage.vue'

defineProps<{ report: FunnelsReport }>()
defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <div class="split">
    <section v-for="funnel in report.funnels" :key="funnel.name" class="card">
      <div class="heading">
        <h2>{{ funnel.name }}</h2>
        <strong>{{ pct(funnel.steps[funnel.steps.length - 1].visitors, funnel.steps[0].visitors) }}</strong>
      </div>
      <div v-for="(step, index) in funnel.steps" :key="index" class="step">
        <KitButton variant="ghost" @click="$emit('journal', { operation: step.operation, screen: step.screen })">
          {{ index + 1 }}. {{ step.screen ? label(step.screen) : actions[step.operation] || step.operation }}
        </KitButton>
        <b>{{ num(step.visitors) }}</b>
        <KitMeter :max="funnel.steps[0].visitors" :value="step.visitors" :label="step.screen || step.operation" />
        <small v-if="index && funnel.steps[index - 1].visitors">
          Прошли {{ pct(step.visitors, funnel.steps[index - 1].visitors) }} ·
          Отсев {{ num(funnel.steps[index - 1].visitors - step.visitors) }}
          ({{ pct(funnel.steps[index - 1].visitors - step.visitors, funnel.steps[index - 1].visitors) }})
        </small>
      </div>
    </section>
  </div>
  <p class="note">
    Считаем уникальные аккаунты и гостевые ID, прошедшие шаги по порядку за период. Учитываем только успешные события.
    Общая конверсия считается от первого шага, отсев — от предыдущего.
    Шаги могут относиться к разным сессиям и поездкам. Нажатие открывает все события шага.
  </p>
  <FeatureUsage :report="report" @journal="$emit('journal', $event)" />
</template>

<style scoped>
.heading strong { color: var(--accent); font-size: 19px; }
.step { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 5px 10px; }
.step + .step { margin-top: 12px; }
.step button { min-height: 30px; justify-self: start; padding: 2px 4px; text-align: left; color: var(--ink); }
.meter, small { grid-column: 1 / -1; }
.meter { height: 10px; }
</style>

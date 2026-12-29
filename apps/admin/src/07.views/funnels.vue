<script setup lang="ts">
import type { FunnelsReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { num, pct } from '~/01.shared/lib/format'
import { KitButton, KitDisclosure, KitMeter } from '~/02.kit'
import { actions, label } from '~/03.domain/telemetry'
import FeatureUsage from '~/05.modules/insights/feature-usage.vue'
import FunnelOutcomes from '~/05.modules/insights/funnel-outcomes.vue'

defineProps<{ report: FunnelsReport, unavailable?: boolean }>()
defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <FunnelOutcomes
    v-if="unavailable && report.outcomes && (report.outcomes.publication.tracked || report.outcomes.generation.tracked)"
    :results="report.outcomes"
  />
  <div v-if="!unavailable" class="split">
    <FunnelOutcomes v-if="report.outcomes" :results="report.outcomes" />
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
      <KitDisclosure v-if="funnel.segments?.length" label="По платформам и версиям">
        <div v-for="row in funnel.segments" :key="row.dimension + row.value" class="segment">
          <span>{{ row.dimension === 'platform' ? label(row.value) : `Релиз · ${row.value}` }}</span>
          <small>{{ num(row.converted) }} из {{ num(row.started) }}</small>
          <b>{{ pct(row.converted, row.started) }}</b>
        </div>
        <p class="note">
          До шести групп каждого типа. Учитываем прохождение всех шагов на одной платформе или в одной версии.
          Один посетитель может попасть в несколько групп.
        </p>
      </KitDisclosure>
    </section>
  </div>
  <p v-if="!unavailable" class="note">
    В воронках посетителей считаем уникальные аккаунты и гостевые ID, прошедшие шаги по порядку за период. Учитываем только успешные события.
    Общая конверсия считается от первого шага, отсев — от предыдущего.
    Шаги могут относиться к разным сессиям и поездкам. Создание поста включает черновики.
    Нажатие открывает все события шага.
  </p>
  <FeatureUsage v-if="!unavailable" :report="report" @journal="$emit('journal', $event)" />
</template>

<style scoped>
.heading strong { color: var(--link); font-size: 19px; }
.step { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 5px 10px; }
.step + .step { margin-top: 12px; }
.step button { min-height: 30px; justify-self: start; padding: 2px 4px; text-align: left; color: var(--ink); }
.meter, .step small { grid-column: 1 / -1; }
.meter { height: 10px; }
.disclosure { margin-top: 10px; }
.segment { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 6px; font-size: 13px; overflow-wrap: anywhere; padding-block: 5px; border-top: 1px solid var(--line); }
.segment b { min-width: 4.5em; text-align: right; }
.disclosure .note { margin-top: 8px; }
</style>

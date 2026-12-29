<script setup lang="ts">
import type { AiReport } from '@injurka/trip-contract/admin'
import { computed } from 'vue'
import { num, pct, usd } from '~/01.shared/lib/format'
import { KitDisclosure, KitEmptyState } from '~/02.kit'

const props = defineProps<{ runs: NonNullable<AiReport['generations']> }>()
const finished = computed(() => props.runs.started - props.runs.pending)
</script>

<template>
  <section class="card">
    <div class="heading">
      <h2>Генерация поездок</h2>
      <small>По дате запуска задачи</small>
    </div>
    <template v-if="runs.started">
      <dl>
        <div>
          <dt>Запуски</dt>
          <dd>
            {{ num(runs.started) }}
            <small>Без результата · {{ num(runs.pending) }}</small>
          </dd>
        </div>
        <div>
          <dt>Созданы поездки</dt>
          <dd>
            {{ pct(runs.done, finished) }}
            <small>{{ num(runs.done) }} из {{ num(finished) }} завершённых</small>
          </dd>
        </div>
        <div>
          <dt>Ошибки</dt>
          <dd>
            <span :class="{ danger: runs.failed }">{{ num(runs.failed) }}</span>
            <small>Нужны уточнения · {{ num(runs.needsInput) }}</small>
          </dd>
        </div>
        <div>
          <dt>За готовую поездку</dt>
          <dd>
            {{ usd(runs.perSuccessUsd) }}
            <small>С учётом повторов и ошибок</small>
          </dd>
        </div>
      </dl>
      <p class="note">
        Записи о токенах есть у {{ num(runs.withUsage) }} из {{ num(finished) }} завершённых задач.
        <template v-if="runs.withUsage">
          Учтено {{ usd(runs.terminalUsd) }}, в том числе {{ usd(runs.unsuccessfulUsd) }} на задачи без готовой поездки.
        </template>
      </p>
      <KitDisclosure label="Как считаем результат и стоимость">
        <p class="note">
          Смотрим текущий итог задач, запущенных за период. Успех фиксируем после импорта поездки.
          Ошибки и запросы уточнений считаем отдельно. Задачи без итогового статуса исключаем из расчёта.
          Стоимость всех сохранённых вызовов завершённых задач делим на число готовых поездок.
          Учитываем повторы и исправления в рамках задачи, включая вызовы после конца периода.
          Отдельный подбор концепции до запуска сюда не входит. Прочерк означает, что готовых поездок нет
          или хотя бы для одной из них не записаны расходы.
        </p>
      </KitDisclosure>
    </template>
    <KitEmptyState v-else>
      За период нет отслеженных запусков. Для старых задач итог и стоимость не восстанавливаются.
    </KitEmptyState>
  </section>
</template>

<style scoped>
dl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
dl > div { overflow-wrap: anywhere; }
dt { font-size: 13px; color: var(--muted); }
dd { font-size: clamp(20px, 2vw, 26px); margin-block: 4px; font-weight: 600; }
dd small { margin-top: 4px; font-size: 12px; font-weight: 400; }
dl + .note { border-top: 1px solid var(--line); margin-top: 16px; padding-top: 12px; }
@container (max-width: 760px) {
  dl { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>

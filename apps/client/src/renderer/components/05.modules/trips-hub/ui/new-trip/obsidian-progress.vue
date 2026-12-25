<script setup lang="ts">
import type { ImportPlan } from '@injurka/obsidian-importer-core/types/index'
import type { ImportProgress } from './obsidian.worker'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'

interface Props {
  title: string
  plan?: ImportPlan
  progress: ImportProgress
  images: number
  notes: number
  documents: number
}
interface Step {
  key: ImportProgress['stage']
  label: string
  total?: number
}

const props = defineProps<Props>()
const steps = computed<Step[]>(() => {
  const {
    plan,
    images,
    notes,
    documents,
    progress,
  } = props

  if (progress.stage === 'rollback')
    return [{ key: 'rollback', label: 'Удаляем незавершённую поездку' }]

  if (!plan) {
    return [
      { key: 'folder', label: 'Проверка папки' },
      { key: 'route', label: 'Разбор маршрута', total: progress.total },
      { key: 'review', label: 'Подготовка предпросмотра' },
    ]
  }

  const stages: Step[] = [
    { key: 'trip', label: 'Создание путешествия' },
    { key: 'images', label: 'Изображения', total: images },
    { key: 'sections', label: 'Разделы путешествия' },
    { key: 'days', label: 'Дни маршрута', total: plan.days.length },
    { key: 'notes', label: 'Заметки', total: notes },
    { key: 'documents', label: 'Документы', total: documents },
    { key: 'activities', label: 'Активности', total: plan.stats.activities },
  ]

  return stages.filter(stage => stage.total !== 0 || stage.key === progress.stage)
})
const current = computed(() => steps.value.findIndex(step => step.key === props.progress.stage))
const done = computed(() => props.progress.done ?? 0)
</script>

<template>
  <section class="progress-view">
    <header>
      <strong>{{ title }}</strong>
      <span v-if="steps.length > 1" role="status">Этап {{ current + 1 }} из {{ steps.length }}</span>
    </header>
    <ol>
      <li
        v-for="(step, index) in steps"
        :key="step.key"
        :class="{ complete: index < current }"
        :aria-current="index === current ? 'step' : undefined"
      >
        <span class="marker" aria-hidden="true">
          <Icon v-if="index < current" icon="mdi:check" />
          <template v-else>{{ index + 1 }}</template>
        </span>
        <div class="content">
          <div class="line">
            <span>{{ step.label }}</span>
            <span v-if="step.total" class="count">
              <template v-if="index === current">{{ done }} / </template>{{ step.total }}
            </span>
          </div>
          <template v-if="index === current">
            <div
              class="meter"
              role="progressbar"
              :aria-label="step.label"
              :aria-valuenow="step.total ? done : undefined"
              :aria-valuemax="step.total || undefined"
            >
              <div v-if="step.total" :style="{ width: `${Math.min(100, 100 * done / step.total)}%` }" />
              <div v-else class="indeterminate" />
            </div>
            <div v-if="progress.detail" class="detail" :data-kit-tooltip="progress.detail">
              {{ progress.detail }}
            </div>
          </template>
        </div>
      </li>
    </ol>
    <footer>
      <Icon icon="mdi:information-outline" />
      {{ plan ? 'Оставьте вкладку открытой до завершения импорта.' : 'Перед загрузкой вы сможете проверить план.' }}
    </footer>
  </section>
</template>

<style scoped lang="scss">
.progress-view {
  color: var(--fg-primary-color);
  font-variant-numeric: tabular-nums;
}
header,
.line,
footer {
  display: flex;
  align-items: center;
  gap: 12px;
}
header,
.line {
  justify-content: space-between;
}
header {
  flex-wrap: wrap;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border-secondary-color);
}
strong {
  font-size: 1rem;
  font-weight: 600;
}
header span,
.detail,
footer,
.count {
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;
}
header span,
.count {
  white-space: nowrap;
}
ol {
  list-style: none;
  padding: 0;
  margin: 12px 0;
}
li {
  display: flex;
  gap: 12px;
  position: relative;
  padding: 9px 0;
  color: var(--fg-secondary-color);
}
li:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 35px;
  bottom: -7px;
  left: 12px;
  width: 1px;
  background: var(--border-secondary-color);
}
.marker {
  width: 24px;
  height: 24px;
  flex: none;
  display: grid;
  place-items: center;
  font-size: 0.75rem;
  font-weight: 600;
  border-radius: 50%;
  background: var(--bg-secondary-color);
}
.complete .marker {
  background: var(--bg-accent-overlay-color);
  color: var(--fg-accent-color);
  font-size: 1rem;
}
.content {
  flex: 1;
  min-width: 0;
}
.line {
  min-height: 24px;
}
[aria-current] {
  color: var(--fg-primary-color);
  .marker {
    background: var(--fg-accent-color);
    color: var(--bg-primary-color);
  }
  .line {
    font-weight: 600;
  }
  .count {
    color: var(--fg-accent-color);
  }
}
.meter {
  height: 6px;
  margin: 9px 0 6px;
  border-radius: 6px;
  background: var(--bg-secondary-color);
  overflow: hidden;
  div {
    height: 100%;
    border-radius: inherit;
    background: var(--fg-accent-color);
    transition: width 0.25s ease-out;
  }
}
.indeterminate {
  width: 36%;
  animation: slide 1.4s ease-in-out infinite alternate;
}
@keyframes slide {
  to {
    transform: translateX(178%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .meter div {
    animation: none;
    transition: none;
  }
}
.detail {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
footer {
  padding: 12px;
  gap: 8px;
  border-radius: var(--r-s);
  background: var(--bg-secondary-color);
  svg {
    flex: none;
    font-size: 1rem;
  }
}
</style>

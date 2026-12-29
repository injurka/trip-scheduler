<script setup lang="ts">
import type { AlertMetric, InfrastructureReport } from '@injurka/trip-contract/admin'
import type { Chart } from 'chart.js'
import { alertMinRequests } from '@injurka/trip-contract/admin'
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { date } from '~/01.shared/lib/format'
import { KitDisclosure, KitEmptyState, KitSelect } from '~/02.kit'
import { resources, resourceValue } from '~/03.domain/monitoring/resources'
import { useViewOption } from '~/03.domain/preferences/view-options'

const props = defineProps<{ report: InfrastructureReport }>()
type Metric = keyof typeof resources
const keys = Object.keys(resources) as Metric[]
const options = keys.map(value => ({ value, label: resources[value].name }))
const key = useViewOption<Metric>('metric', props.report.latest?.rps === null ? 'rssBytes' : 'rps', keys)
const points = computed(() => props.report.trend.map(row => row[key.value] ?? null))
const threshold = computed(() => props.report.thresholds?.[key.value as AlertMetric])
const events = computed(() => {
  const { trend, markers, intervalMinutes } = props.report
  const start = Date.parse(trend[0]?.time ?? '')
  const bins = trend.map(() => [] as NonNullable<InfrastructureReport['markers']>)
  for (const marker of markers ?? []) {
    if (marker.metric && marker.metric !== key.value)
      continue
    const index = Math.floor((Date.parse(marker.time) - start) / (intervalMinutes * 60000))
    bins[index]?.push(marker)
  }
  return bins
})
const marked = computed(() => events.value.some(bin => bin.length))
const eventLabels = (index: number) => events.value[index].map(row => `${date(row.time)} · ${row.label}`)
const hasValues = computed(() => points.value.some(value => value !== null))
const canvas = ref<HTMLCanvasElement>()
const plugin = shallowRef<typeof import('~/00.plugins/chart')>()
const failed = ref(false)
let chart: Chart<'line'> | undefined

function draw() {
  chart?.destroy()
  chart = undefined
  if (!canvas.value || !plugin.value)
    return
  const palette = plugin.value.chartPalette(canvas.value)
  const { intervalMinutes } = props.report
  const labels = props.report.trend.map(({ time }) => {
    const value = date(time)
    if (intervalMinutes < 60)
      return value.slice(6, 11)
    return value.slice(0, intervalMinutes < 1440 ? 11 : 5)
  })
  chart = new plugin.value.Chart<'line'>(canvas.value, {
    type: 'line',
    plugins: [{
      id: 'resource-events',
      afterDatasetsDraw({ ctx, scales, chartArea }) {
        ctx.save()
        if (threshold.value !== undefined) {
          ctx.setLineDash([6, 4])
          ctx.strokeStyle = palette.danger
          const y = scales.y.getPixelForValue(threshold.value)
          ctx.beginPath()
          ctx.moveTo(chartArea.left, y)
          ctx.lineTo(chartArea.right, y)
          ctx.stroke()
        }
        ctx.setLineDash([])
        events.value.forEach((bin, index) => {
          const x = scales.x.getPixelForValue(index)
          const types = new Set(bin.map(item => item.kind))
          types.forEach((type) => {
            const offset = type === 'release' ? 22 : type === 'closing' ? 13 : 4
            ctx.fillStyle = type === 'release' ? palette.blue : type === 'closing' ? palette.accent : palette.danger
            ctx.fillRect(x - 3, chartArea.top + offset, 6, 6)
          })
        })
        ctx.restore()
      },
    }],
    data: {
      labels,
      datasets: [{
        label: resources[key.value].name,
        data: points.value,
        borderColor: palette.accent,
        backgroundColor: palette.accent,
        pointHoverBackgroundColor: palette.accent,
        pointHoverBorderColor: palette.surface,
        borderWidth: 2,
        pointRadius: 2,
        pointHoverRadius: 5,
      }],
    },
    options: {
      responsive: false,
      maintainAspectRatio: false,
      animation: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        tooltip: {
          ...palette.tooltip,
          callbacks: {
            label: item => resourceValue(key.value, item.parsed.y),
            afterLabel: item => eventLabels(item.dataIndex).slice(0, 5),
          },
        },
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { ...palette.ticks, maxRotation: 0, maxTicksLimit: 7 } },
        y: { suggestedMin: threshold.value, suggestedMax: threshold.value, grid: palette.grid, border: { display: false }, ticks: { ...palette.ticks, maxTicksLimit: 6, callback: value => resourceValue(key.value, Number(value)) } },
      },
    },
  })
}

const theme = new MutationObserver(draw)
onMounted(async () => {
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] })
  try {
    plugin.value = await import('~/00.plugins/chart')
  }
  catch {
    failed.value = true
  }
})
watch([canvas, points, plugin], draw, { flush: 'post' })
onUnmounted(() => {
  theme.disconnect()
  chart?.destroy()
})
</script>

<template>
  <div class="heading">
    <KitSelect v-model="key" label="Показатель инфраструктуры" :options="options" />
    <small>{{ resources[key].method }} за {{ report.intervalMinutes }} мин · UTC</small>
  </div>
  <KitEmptyState v-if="!hasValues">
    По этому показателю пока нет замеров
  </KitEmptyState>
  <template v-else>
    <div v-if="threshold !== undefined || marked" class="legend">
      <small v-if="threshold !== undefined" class="threshold">Текущий порог · {{ resourceValue(key, threshold) }}</small>
      <template v-if="marked">
        <small class="opening">Открытие</small>
        <small class="closing">Закрытие</small>
        <small class="release">Смена версии API</small>
      </template>
    </div>
    <small v-if="threshold !== undefined && (key === 'errorPercent' || key === 'p95Ms')" class="note">
      На графике учтены все замеры. Правило проверяется только при {{ alertMinRequests }} запросах и более.
    </small>
    <div class="plot canvas">
      <KitEmptyState v-if="failed">
        График недоступен. Замеры приведены в таблице.
      </KitEmptyState>
      <canvas v-else-if="plugin" ref="canvas" :aria-label="resources[key].name" role="img" />
      <div v-else class="skeleton" role="status" aria-label="Загружаем график" />
    </div>
    <KitDisclosure label="Данные графика">
      <div class="table-wrap" role="region" aria-label="Данные графика" tabindex="0">
        <table data-table-id="trend">
          <thead>
            <tr>
              <th>Начало интервала, UTC</th><th>{{ resources[key].name }}</th><th v-if="marked">
                События, UTC
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in report.trend" :key="row.time">
              <td>{{ date(row.time) }}</td>
              <td>{{ resourceValue(key, row[key]) }}</td>
              <td v-if="marked" class="markers">
                {{ eventLabels(index).join(' · ') || '—' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </KitDisclosure>
  </template>
</template>

<style scoped>
.plot { min-height: 210px; height: clamp(210px, 30vh, 360px); position: relative; overflow: clip; margin-bottom: 10px; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-bottom: 10px; }
.legend small { display: flex; align-items: center; gap: 6px; }
.legend small::before { content: ''; width: 7px; height: 7px; background: var(--danger); }
.legend .closing::before { background: var(--accent); }
.legend .release::before { background: var(--blue); }
.legend .threshold::before { width: 16px; height: 0; border-top: 2px dashed var(--danger); }
.markers { white-space: normal; min-width: 180px; }
.plot > canvas, .plot > .skeleton { position: absolute; inset: 0; }
.table-wrap { max-height: 240px; }
th { position: sticky; top: 0; }
</style>

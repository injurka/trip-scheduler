<script setup lang="ts">
import type { Overview } from '@injurka/trip-contract/admin'
import { CategoryScale, Chart, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip } from 'chart.js'
import { onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps<{ rows: Overview['trend'], hourly: boolean }>()
Chart.register(CategoryScale, LinearScale, LineController, PointElement, LineElement, Filler, Tooltip)

const modes = {
  people: [['users', 'Аккаунты', '#207e78'], ['guests', 'Гости', '#7081df']],
  sessions: [['views', 'Просмотры', '#207e78'], ['sessions', 'Сессии', '#7081df']],
  api: [['requests', 'Запросы', '#207e78'], ['errors', 'Все ошибки', '#db644c']],
} as const
const selected = ref<keyof typeof modes>('people')
const canvas = ref<HTMLCanvasElement>()
let chart: Chart<'line'> | undefined

function draw() {
  chart?.destroy()
  if (!canvas.value)
    return
  const small = props.rows.length <= 14
  chart = new Chart(canvas.value, {
    type: 'line',
    data: {
      labels: props.rows.map(({ time }) => props.hourly ? time.slice(11, 16) : `${time.slice(8, 10)}.${time.slice(5, 7)}`),
      datasets: modes[selected.value].map(([key, title, color]) => ({
        label: title,
        data: props.rows.map(row => row[key]),
        borderColor: color,
        borderWidth: 2.5,
        cubicInterpolationMode: 'monotone',
        pointBackgroundColor: '#ffffff',
        pointRadius: small ? 3.5 : 0,
        pointHoverRadius: 5,
        fill: true,
        backgroundColor: `${color}0d`,
      })),
    },
    options: {
      locale: 'ru-RU',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { intersect: false, mode: 'index' },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0, maxTicksLimit: 8 } },
        y: { beginAtZero: true, suggestedMax: 1, ticks: { precision: 0, maxTicksLimit: 6 }, border: { display: false }, grid: { color: '#edf0f2' } },
      },
    },
  })
}
onMounted(draw)
watch([selected, () => props.rows], draw, { flush: 'post' })
onUnmounted(() => chart?.destroy())
</script>

<template>
  <section class="card trend">
    <div class="heading">
      <h2>Динамика</h2>
      <select v-model="selected" aria-label="Показатели графика">
        <option value="people">
          Посетители
        </option>
        <option value="sessions">
          Активность
        </option>
        <option value="api">
          Нагрузка
        </option>
      </select>
    </div>
    <div class="legend">
      <span v-for="[key, title, color] in modes[selected]" :key="key"><i :style="{ backgroundColor: color }" />{{ title }}</span>
      <small>{{ hourly ? 'По часам' : 'По дням' }} · UTC</small>
    </div>
    <div class="canvas">
      <canvas ref="canvas" aria-label="Динамика показателей" role="img" />
    </div>
    <details class="sr-data">
      <summary>Данные графика</summary>
      <table>
        <thead>
          <tr>
            <th>Дата, UTC</th><th v-for="[key, title] in modes[selected]" :key="key">
              {{ title }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.time">
            <td>{{ row.time.slice(0, hourly ? 16 : 10).replace('T', ' ') }}</td>
            <td v-for="[key] in modes[selected]" :key="key">
              {{ row[key] }}
            </td>
          </tr>
        </tbody>
      </table>
    </details>
  </section>
</template>

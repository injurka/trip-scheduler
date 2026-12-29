<script setup lang="ts">
import type { FeatureCollection } from 'geojson'
import { useElementVisibility, useEventListener, useMutationObserver, usePreferredReducedMotion, useRafFn, useResizeObserver } from '@vueuse/core'
import { geoEquirectangular, geoPath } from 'd3-geo'

const motion = usePreferredReducedMotion()

const canvas = ref<HTMLCanvasElement>()

const visible = useElementVisibility(canvas)

const points: number[][] = []
const tau = Math.PI * 2
let time = 0
let tilt = 0
let yaw = 0
let targetX = 0
let targetY = 0

const { pause, resume } = useRafFn(({ delta }) => {
  time += Math.min(delta, 64) / 1000
  yaw += (targetX - yaw) * 0.05
  tilt += (targetY - tilt) * 0.05
  draw()
}, { immediate: false })

let routes: string[] = []
let landColor = ''

watchEffect(() => !visible.value || motion.value === 'reduce' ? pause() : resume())

async function loadLand() {
  const response = await fetch('/ne_110m_land.geojson')
  const land: FeatureCollection = await response.json()
  const mask = Object.assign(document.createElement('canvas'), { width: 720, height: 360 })
  const ctx = mask.getContext('2d')!
  geoPath(geoEquirectangular().scale(720 / tau).translate([360, 180]), ctx)(land)
  ctx.fill()
  const pixels = ctx.getImageData(
    0,
    0,
    720,
    360,
  ).data

  for (let y = 2; y < 360; y += 3) {
    const lat = (y - 180) * tau / 720
    const radius = Math.cos(lat)

    for (let x = 0; x < 720; x += 3 / radius) {
      if (pixels[(y * 720 + Math.floor(x)) * 4 + 3]) {
        const lon = (x - 360) * tau / 720
        points.push([radius * Math.sin(lon), Math.sin(lat), radius * Math.cos(lon)])
      }
    }
  }

  draw()
}
function syncPalette() {
  if (!canvas.value)
    return

  const style = getComputedStyle(canvas.value)
  routes = ['--fg-accent-color', '--fg-primary-color', '--fg-highlight-color']
    .map(key => style.getPropertyValue(key).trim() || style.color)
  landColor = style.color
  draw()
}
function draw() {
  const ctx = canvas.value?.getContext('2d')

  if (!ctx)
    return

  const size = ctx.canvas.width
  const r = size * 0.335
  ctx.setTransform(
    r,
    0,
    0,
    r,
    size / 2,
    size / 2,
  )
  ctx.clearRect(
    -2,
    -2,
    4,
    4,
  )
  ctx.save()
  ctx.rotate(-0.19)
  const angle = time * 0.072 + yaw - 0.85
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const a = Math.cos(tilt + 0.38)
  const b = Math.sin(tilt + 0.38)
  ctx.fillStyle = landColor
  ctx.beginPath()

  for (const [x, y, z] of points) {
    const depth = z * c - x * s
    const front = depth * a - y * b

    if (front < 0)
      continue

    const px = x * c + z * s
    const py = y * a + depth * b
    const dot = 0.003 + front * 0.005
    ctx.moveTo(px + dot, py)
    ctx.arc(
      px,
      py,
      dot,
      0,
      tau,
    )
  }

  ctx.fill()
  ctx.restore()

  for (const [i, rotation] of [-0.46, 0.36, -1.08].entries()) {
    ctx.save()
    ctx.rotate(rotation + yaw / 5)
    const color = routes[i]
    const rx = 1.36 - i * 0.075
    const ry = 0.34 + i * 0.1 + tilt / 4
    const phase = time * (0.46 + i * 0.12) + i * 2.4 + 0.45
    ctx.beginPath()
    ctx.ellipse(
      0,
      0,
      rx,
      ry,
      0,
      0,
      tau,
    )
    ctx.lineWidth = 0.003
    ctx.strokeStyle = color
    ctx.globalAlpha = 0.38
    ctx.stroke()
    ctx.strokeStyle = color
    ctx.fillStyle = landColor
    ctx.shadowColor = color

    for (let j = 0; j <= 55; j++) {
      const t = phase + (j - 55) * 0.018
      ctx.globalAlpha = j / 55
      ctx.lineWidth = 0.009 * j / 55
      ctx.beginPath()
      ctx.ellipse(
        0,
        0,
        rx,
        ry,
        0,
        t - 0.02,
        t,
      )
      ctx.stroke()
    }

    ctx.shadowBlur = size * 0.018
    ctx.beginPath()
    ctx.arc(
      rx * Math.cos(phase),
      ry * Math.sin(phase),
      0.017,
      0,
      tau,
    )
    ctx.fill()
    ctx.fill()
    ctx.restore()
  }
}

useMutationObserver(typeof document === 'undefined' ? null : document.documentElement, syncPalette, {
  attributes: true,
  attributeFilter: ['data-theme', 'style'],
})
useEventListener('pointermove', (event) => {
  targetX = (event.clientX / window.innerWidth - 0.5) * 0.85
  targetY = (event.clientY / window.innerHeight - 0.5) * 0.55
})
useResizeObserver(canvas, ([entry]) => {
  if (!canvas.value)
    return

  canvas.value.width = canvas.value.height = Math.min(1600, entry.contentRect.width * devicePixelRatio)
  draw()
})

onMounted(() => {
  syncPalette()
  loadLand().catch(() => draw())
})
</script>

<template>
  <div class="globe" aria-hidden="true">
    <canvas ref="canvas" />
  </div>
</template>

<style scoped lang="scss">
.globe {
  position: absolute;
  pointer-events: none;
  width: min(81vw, 108vh);
  aspect-ratio: 1;
  left: 30%;
  top: 54%;
  transform: translate(-50%, -50%);

  &::before {
    content: '';
    position: absolute;
    inset: 16.5%;
    border-radius: 50%;
    background: radial-gradient(
      circle at 62% 69%,
      color-mix(in srgb, var(--fg-accent-color) 22%, var(--fg-primary-color)) 8%,
      color-mix(in srgb, var(--fg-accent-color) 68%, var(--fg-primary-color)) 52%,
      var(--fg-accent-color) 72%,
      var(--bg-primary-color) 85%
    );
    box-shadow:
      inset 0 0 12px #fff,
      inset 0 -12px 40px var(--fg-highlight-color),
      0 0 60px color-mix(in srgb, var(--fg-accent-color) 27%, transparent),
      -25px -20px 90px color-mix(in srgb, var(--fg-highlight-color) 33%, transparent);
  }
}

canvas {
  inset: 0;
  color: var(--bg-primary-color);
  position: absolute;
  width: 100%;
  height: 100%;
}

@media (max-width: 900px) {
  .globe {
    width: min(102vw, 59vh);
    top: 24vh;
    left: 50%;
  }
}
</style>

<script setup lang="ts">
import { useMutationObserver, useResizeObserver } from '@vueuse/core'

const canvas = ref<HTMLCanvasElement>()

// Draw once per resize. Use the theme foreground for subtle contour lines.
function drawContours() {
  const el = canvas.value

  if (!el)
    return

  const { clientWidth: width, clientHeight: height } = el

  if (!width || !height)
    return

  const ratio = Math.min(devicePixelRatio, 2)
  el.width = width * ratio
  el.height = height * ratio
  const ctx = el.getContext('2d')

  if (!ctx)
    return

  ctx.scale(ratio, ratio)
  ctx.strokeStyle = getComputedStyle(el).color
  const span = Math.min(width, height)

  for (const [cx, cy, phase] of [[0.04, 0.12, 1], [0.97, 0.86, 3], [0.18, 1.12, 5], [0.86, -0.22, 2]]) {
    for (let r = 24; r < span * 0.54; r += 15) {
      ctx.beginPath()

      for (let i = 0; i <= 360; i++) {
        const t = i * Math.PI / 180
        const radius = r * (1 + 0.14 * Math.sin(3 * t + phase) + 0.065 * Math.cos(5 * t + r / 95) + 0.025 * Math.sin(9 * t + phase))
        ctx.lineTo(width * cx + radius * Math.cos(t), height * cy + radius * Math.sin(t))
      }

      ctx.globalAlpha = (1 - r / (span * 0.54)) * (r % 75 === 24 ? 0.22 : 0.12)
      ctx.stroke()
    }
  }
}

useResizeObserver(canvas, drawContours)
useMutationObserver(typeof document === 'undefined' ? null : document.documentElement, drawContours, {
  attributes: true,
  attributeFilter: ['style', 'data-theme'],
})
</script>

<template>
  <canvas ref="canvas" aria-hidden="true" />
</template>

<style scoped>
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  color: var(--fg-primary-color);
  opacity: 0.48;
}
</style>

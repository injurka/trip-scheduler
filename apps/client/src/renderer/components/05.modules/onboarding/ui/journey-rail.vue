<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useEventListener, usePreferredReducedMotion, useResizeObserver } from '@vueuse/core'
import { onMounted, ref } from 'vue'

const emit = defineEmits<{ progress: [index: number] }>()

const motion = usePreferredReducedMotion()

const rail = ref<HTMLDivElement>()
const canvas = ref<HTMLCanvasElement>()
let stops: number[] = []
let width = 0
let height = 0

function xAt(y: number) {
  return width * (0.5 + 0.32 * Math.sin(y / 124))
}
function layout() {
  const el = rail.value
  const surface = canvas.value

  if (!el || !surface || !el.parentElement)
    return

  const rect = el.getBoundingClientRect()
  width = rect.width
  height = rect.height
  stops = Array.from(el.parentElement.querySelectorAll('.step-card, footer'), (step) => {
    const box = step.getBoundingClientRect()

    return box.top - rect.top + Math.min(box.height * 0.38, window.innerHeight * 0.38)
  })
  const scale = Math.min(2, window.devicePixelRatio)
  surface.width = width * scale
  surface.height = height * scale
  const ctx = surface.getContext('2d')

  if (!ctx)
    return

  ctx.scale(scale, scale)
  ctx.setLineDash([4, 6])
  ctx.lineWidth = 2

  for (let y = 0; y <= stops[3]; y += 2)
    ctx.lineTo(xAt(y), y)

  ctx.stroke()
  ctx.setLineDash([])

  for (const y of stops) {
    ctx.beginPath()
    ctx.arc(
      xAt(y),
      y,
      5,
      0,
      Math.PI * 2,
    )
    ctx.fill()
  }

  el.style.setProperty('--route-mask', `url(${surface.toDataURL()})`)
  update()
}
function update() {
  const el = rail.value

  if (!el || !stops.length)
    return

  const top = el.getBoundingClientRect().top
  const center = window.innerHeight * 0.55 - top
  const padding = Number.parseFloat(getComputedStyle(el.parentElement!.parentElement!).paddingBottom)
  const end = height + padding - window.innerHeight - 1
  const remaining = Math.max(1, end + window.innerHeight * 0.55 - stops[2])
  const finalLeg = Math.min(1, (center - stops[2]) / remaining)
  const y = center < stops[2] ? Math.max(0, center) : stops[2] + (stops[3] - stops[2]) * finalLeg
  const index = stops.filter(stop => y + 0.5 >= stop).length - 1
  emit('progress', index)
  el.style.setProperty('--distance', `${y}px`)
  el.style.setProperty('--across', `${xAt(y)}px`)
  const slope = width * 0.32 / 124 * Math.cos(y / 124)
  el.style.setProperty('--heading', `${Math.atan2(1, slope) + Math.PI / 4}rad`)
}

useResizeObserver(rail, layout)
useEventListener('scroll', update, { capture: true, passive: true })
useEventListener('resize', layout)

onMounted(layout)
</script>

<template>
  <div ref="rail" class="rail" aria-hidden="true">
    <canvas ref="canvas" hidden />
    <span v-if="motion !== 'reduce'" class="plane"><Icon ssr icon="mdi:airplane" /></span>
  </div>
</template>

<style scoped>
.rail {
  position: absolute;
  inset: 0 auto 0 0;
  width: 90px;
  pointer-events: none;
  color: var(--fg-accent-color);
}

.rail::before {
  content: '';
  position: absolute;
  inset: 0;
  mask: var(--route-mask, linear-gradient(transparent, transparent)) center / 100% 100%;
  background: linear-gradient(currentColor var(--distance), var(--border-primary-color) var(--distance));
}

.plane {
  position: absolute;
  top: var(--distance);
  left: var(--across);
  transform: translate(-50%, -50%) rotate(var(--heading));
  display: flex;
  font-size: 30px;
  filter: drop-shadow(0 0 6px var(--bg-primary-color));
}

@media (max-width: 800px) {
  .rail {
    width: 32px;
  }
  .plane {
    font-size: 21px;
  }
}
</style>

<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { usePreferredReducedMotion } from '@vueuse/core'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { ReliefMap } from '~/components/02.shared/travel-scene'

const router = useRouter()
const motion = usePreferredReducedMotion()
const leaving = ref(false)

function followPointer(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || motion.value === 'reduce')
    return

  const card = event.currentTarget as HTMLElement
  const rect = card.getBoundingClientRect()
  const x = (event.clientX - rect.left) / rect.width
  const y = (event.clientY - rect.top) / rect.height

  card.style.setProperty('--shadow-x', `${(0.5 - x) * 36}px`)
  card.style.setProperty('--shadow-y', `${(1 - y) * 36}px`)
  card.style.setProperty('--light-x', `${x * 100}%`)
  card.style.setProperty('--light-y', `${y * 100}%`)
  card.style.setProperty('--tilt-x', `${(0.5 - y) * 12}deg`)
  card.style.setProperty('--tilt-y', `${(x - 0.5) * 12}deg`)
}

function parallax(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || motion.value === 'reduce')
    return

  const page = event.currentTarget as HTMLElement
  page.style.setProperty('--dx', `${(event.clientX / window.innerWidth - 0.5) * 38}px`)
  page.style.setProperty('--dy', `${(event.clientY / window.innerHeight - 0.5) * 38}px`)
}

async function goToTrips(event: MouseEvent) {
  if (leaving.value)
    return

  leaving.value = true
  const card = event.currentTarget as HTMLElement
  let departure: Animation | undefined

  try {
    if (motion.value !== 'reduce') {
      departure = card.animate([
        { opacity: 1, scale: 1 },
        { opacity: 0, scale: 1.1 },
      ], { duration: 230, easing: 'ease-in', fill: 'forwards' })
      await departure.finished
    }

    await router.push(AppRoutePaths.Trip.List)
  }
  finally {
    leaving.value = false
    departure?.cancel()
  }
}
function goToOnboarding() {
  router.push(AppRoutePaths.Onboarding)
}
function goToUsefulLinks() {
  router.push(AppRoutePaths.UsefulLinks)
}
</script>

<template>
  <div class="welcome-page" @pointermove="parallax">
    <ReliefMap />
    <div class="sparkles" aria-hidden="true" />
    <div class="routes" aria-hidden="true">
      <div
        v-for="route in 2"
        :key="route"
        class="orbit"
        :class="{ return: route === 2 }"
      >
        <span class="flight"><Icon icon="mdi:airplane" /></span>
        <i v-for="index in 22" :key="index" class="trail" />
        <i class="destination" />
      </div>
    </div>

    <div class="welcome-card" @pointermove="followPointer" @click="goToTrips">
      <div class="card-glint" aria-hidden="true" />
      <div class="card-content">
        <div class="logo-accent">
          <Icon icon="mdi:map-marker-path" />
        </div>
        <h1 class="title">
          Trip Scheduler
        </h1>
        <p class="subtitle">
          Ваш умный помощник для создания идеальных маршрутов, организации
          планов и незабываемых впечатлений.
        </p>
        <KitBtn class="btn">
          <Icon icon="mdi:compass-rose" />
          <span>К моим путешествиям</span>
        </KitBtn>

        <button class="learn-more-link" type="button" @click.stop="goToOnboarding">
          Как устроен TripScheduler?
        </button>
      </div>
    </div>

    <div class="corner-actions">
      <button
        class="corner-action-btn"
        type="button"
        aria-label="Гид по приложению"
        data-kit-tooltip
        @click="goToOnboarding"
      >
        <Icon icon="mdi:compass-outline" class="link-icon" />
        <span class="link-text">Гид по приложению</span>
      </button>

      <button
        class="corner-action-btn"
        type="button"
        aria-label="Полезные ссылки"
        data-kit-tooltip
        @click="goToUsefulLinks"
      >
        <Icon icon="mdi:link-variant" class="link-icon" />
        <span class="link-text">Полезные ссылки</span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.welcome-page {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 24px;
  width: 100%;
  flex: 1;
  height: 100%;
  min-height: 100%;
  padding: calc(16px + var(--safe-area-inset-top)) calc(16px + var(--safe-area-inset-right))
    calc(16px + var(--safe-area-inset-bottom)) calc(16px + var(--safe-area-inset-left));
  // Только opacity: transform на предке делает его containing block для position: fixed
  // (.corner-actions), и кнопки уезжали вместе с контентом за нижний край экрана
  animation: fadeInOpacity 0.8s ease-out forwards;
  overflow: hidden;
  background: var(--bg-primary-color);

  &::before {
    content: '';
    position: absolute;
    inset: -15%;
    pointer-events: none;
    background:
      radial-gradient(ellipse at 32% 32%, color-mix(in srgb, var(--fg-accent-color) 20%, transparent), transparent 43%),
      radial-gradient(
        ellipse at 70% 75%,
        color-mix(in srgb, var(--fg-highlight-color) 16%, transparent),
        transparent 42%
      );
  }

  @media (min-width: 1024px) {
    flex-direction: row;
    align-items: center;
    gap: 40px;
  }
}

.sparkles {
  pointer-events: none;
  color: var(--fg-highlight-color);
  background:
    radial-gradient(circle at 20% 30%, currentColor 1.5px, transparent 3px) 0 0 / 317px 237px,
    radial-gradient(circle at 80% 70%, var(--fg-accent-color) 1px, transparent 2px) 0 0 / 223px 311px;
  opacity: 0.4;
  position: absolute;
  inset: 0;
  z-index: 0;
}

.corner-actions {
  position: fixed;
  bottom: calc(24px + var(--safe-area-inset-bottom));
  right: calc(24px + var(--safe-area-inset-right));
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 10px;
}

.corner-action-btn {
  display: flex;
  align-items: center;
  height: 44px;
  padding: 0 12px;
  background-color: rgba(var(--bg-secondary-color-rgb), 0.5);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--border-secondary-color);
  border-radius: 44px;
  color: var(--fg-secondary-color);
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.23, 1, 0.32, 1);
  box-shadow: var(--s-m);

  .link-icon {
    font-size: 1.2rem;
    flex-shrink: 0;
  }

  .link-text {
    font-weight: 500;
    font-size: 0.9rem;
    white-space: nowrap;
    max-width: 0;
    opacity: 0;
    overflow: hidden;
    transition: all 0.3s ease-in-out;
  }

  &:hover {
    gap: 12px;
    padding: 0 20px;
    color: var(--fg-accent-color);
    border-color: var(--border-primary-color);
    background-color: rgba(var(--bg-secondary-color-rgb), 0.7);

    .link-text {
      max-width: 200px;
      opacity: 1;
      margin-left: 4px;
    }
  }
}

.learn-more-link {
  margin-top: 14px;
  background: none;
  border: none;
  color: var(--fg-secondary-color);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  text-decoration: underline;
  transition: color 0.2s ease;

  &:hover {
    color: var(--fg-accent-color);
  }
}

@property --route-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 25deg;
}

.routes {
  position: absolute;
  width: min(91vw, 1340px);
  height: min(76vh, 820px);
  pointer-events: none;
  color: var(--fg-accent-color);
}

.orbit {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--fg-accent-color) 40%, transparent);
  transform: rotate(-13deg);

  &.return {
    inset: 2% 3%;
    transform: rotate(15deg);
    border-style: dashed;
    color: var(--fg-highlight-color);
    border-color: color-mix(in srgb, var(--fg-highlight-color) 34%, transparent);

    --start: -7s;
    .destination {
      offset-distance: 68%;
    }
  }
}

.flight,
.trail,
.destination {
  position: absolute;
  offset-path: ellipse(50% 50% at center);
}

.destination {
  offset-distance: 18%;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 5px color-mix(in srgb, currentColor 18%, transparent);
}

.flight {
  display: flex;
  font-size: 30px;
  filter: drop-shadow(0 0 7px currentColor);
  // mdi:airplane points diagonally up-right in its viewBox.
  offset-rotate: auto 45deg;
}

.trail {
  width: 7px;
  height: 2px;
  background: currentColor;
  border-radius: 50%;

  @for $i from 1 through 22 {
    &:nth-child(#{$i + 1}) {
      --lag: #{0.08s + $i * 0.035s};
      opacity: #{(23 - $i) * 0.034};
    }
  }
}

.welcome-card {
  position: relative;
  flex: none;
  z-index: 1;
  background: linear-gradient(125deg, rgba(var(--bg-primary-color-rgb), 0.96), rgba(var(--bg-primary-color-rgb), 0.76));
  backdrop-filter: blur(20px);
  border-radius: 56px 20px;
  box-shadow:
    inset 0 0 0 6px color-mix(in srgb, var(--bg-primary-color) 14%, transparent),
    0 24px 70px color-mix(in srgb, var(--fg-accent-color) 15%, transparent),
    0 4px 12px color-mix(in srgb, var(--fg-primary-color) 7%, transparent);
  max-width: 600px;
  width: 100%;
  cursor: pointer;

  &::before,
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    padding: 2px;
    background: conic-gradient(
      from var(--route-angle),
      var(--fg-accent-color),
      color-mix(in srgb, var(--bg-primary-color) 60%, transparent) 6%,
      color-mix(in srgb, var(--fg-accent-color) 15%, transparent) 30%,
      var(--fg-highlight-color) 49%,
      var(--bg-primary-color) 52%,
      color-mix(in srgb, var(--fg-accent-color) 14%, transparent) 75%,
      var(--fg-accent-color)
    );
    mask:
      linear-gradient(black 0 0) content-box,
      linear-gradient(black 0 0);
    mask-composite: exclude;
  }

  &::after {
    inset: -8px;
    border-radius: 64px 28px;
    padding: 1px;
    opacity: 0.65;
    transition: opacity 0.3s;
  }

  &:hover::after {
    opacity: 1;
    background: radial-gradient(
      circle at var(--light-x, 50%) var(--light-y, 50%),
      var(--fg-accent-color),
      transparent 55%
    );
  }
}

.card-glint {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    ellipse 52% 62% at var(--light-x, 50%) var(--light-y, 50%),
    color-mix(in srgb, var(--fg-highlight-color) 25%, transparent),
    color-mix(in srgb, var(--fg-accent-color) 12%, transparent) 42%,
    transparent
  );
}

@media (min-width: 721px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
  .welcome-card {
    transition:
      transform 0.42s ease-out,
      box-shadow 0.3s ease-out;

    .card-glint {
      transition: opacity 0.3s;
    }

    &:hover {
      transition-duration: 0.14s;
      box-shadow: var(--shadow-x, 0px) var(--shadow-y, 20px) 58px
        color-mix(in srgb, var(--fg-accent-color) 24%, transparent);
      transform: perspective(1000px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg)) scale(1.025);

      .card-glint {
        opacity: 1;
      }
    }
  }
}

@media (prefers-reduced-motion: no-preference) {
  .sparkles {
    transform: translate(var(--dx, 0), var(--dy, 0));
    transition: transform 0.65s ease-out;
  }
  .welcome-page::before {
    animation: ambient 14s ease-in-out infinite alternate;
  }
  .routes {
    animation: reveal 1.4s ease-out;
  }
  .destination {
    animation: pulse 2.8s ease-in-out infinite alternate;
  }
  .flight,
  .trail {
    animation: fly 24s linear infinite;
    animation-delay: calc(var(--start, -1s) + var(--lag, 0s));
  }
  .btn :deep(svg) {
    transition: transform 0.65s ease;
  }
  .btn:hover :deep(svg) {
    transform: rotate(135deg);
  }
  .welcome-card::before {
    animation: trace 9s linear infinite;
  }
  .welcome-card::after {
    animation: trace 13s linear infinite reverse;
  }
}

@media (prefers-reduced-motion: reduce) {
  .trail {
    display: none;
  }
  .return .flight {
    offset-distance: 50%;
  }
  .welcome-page,
  .welcome-card .logo-accent {
    animation: none;
  }
}

@keyframes fly {
  from {
    offset-distance: 0%;
    transform: scale(1);
  }
  25% {
    transform: scale(1.13);
  }
  75% {
    transform: scale(0.76);
    filter: opacity(0.65);
  }
  to {
    offset-distance: 100%;
    transform: scale(1);
  }
}

@keyframes ambient {
  to {
    transform: translate(8%, -7%) scale(1.1);
  }
}

@keyframes reveal {
  from {
    clip-path: circle(0%);
  }
  to {
    clip-path: circle(80%);
  }
}

@keyframes pulse {
  to {
    transform: scale(1.5);
    opacity: 0.55;
  }
}

@keyframes trace {
  to {
    --route-angle: 385deg;
  }
}

.card-content {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 48px;
  user-select: none;

  @include media-down(sm) {
    padding: 48px 16px;
  }

  .title {
    font-size: 2.75rem;
    font-weight: 700;
    color: var(--fg-primary-color);
    margin: 0 0 16px 0;
    line-height: 48px;
    letter-spacing: -1px;
    background: linear-gradient(90deg, var(--fg-accent-color), var(--fg-primary-color));
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;

    @include media-down(sm) {
      font-size: 2.4rem;
    }
  }

  .subtitle {
    font-size: 1.1rem;
    color: var(--fg-secondary-color);
    max-width: 450px;
    line-height: 1.6;
    margin-bottom: 32px;

    @include media-down(sm) {
      font-size: 1rem;
    }
  }

  .btn {
    border-radius: var(--r-xl);
  }
}

.logo-accent {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--fg-accent-color);
  font-size: 4rem;
  margin-bottom: 24px;
  animation: float 4s ease-in-out infinite;
  text-shadow: 0 0 20px var(--fg-accent-color);
}

@media (max-width: 720px) {
  .welcome-page {
    overflow-y: auto;
    justify-content: safe center;
    gap: 12px;
    padding-top: calc(24px + var(--safe-area-inset-top, 0px));
  }

  .routes,
  .sparkles,
  .learn-more-link,
  .welcome-card::before,
  .welcome-card::after {
    display: none;
  }

  .welcome-card {
    max-width: 360px;
    background: none;
    backdrop-filter: none;
    box-shadow: none;
    pointer-events: none;
  }

  .card-content {
    padding: 0 8px;

    .logo-accent {
      position: relative;
      width: 84px;
      height: 84px;
      margin-bottom: 28px;
      border-radius: 50%;
      background: var(--bg-primary-color);
      box-shadow: 0 8px 32px color-mix(in srgb, currentColor 16%, transparent);
      font-size: 46px;
      animation: none;

      &::before {
        content: '';
        position: absolute;
        inset: -10px -44px;
        border: 1px dashed color-mix(in srgb, currentColor 45%, transparent);
        border-radius: 50%;
        transform: rotate(-18deg);
      }

      &::after {
        content: '';
        position: absolute;
        top: 8px;
        right: -34px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: currentColor;
      }
    }

    .title {
      font-size: clamp(2rem, 10vw, 2.75rem);
      line-height: 1.15;
      margin-bottom: 14px;
    }

    .subtitle {
      margin: 0 0 32px;
      font-size: 1rem;
      line-height: 1.5;
      text-wrap: balance;
    }

    .btn {
      pointer-events: auto;
      width: 100%;
      min-height: 52px;
      font-size: 1rem;
    }
  }

  .corner-actions {
    position: relative;
    inset: auto;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0 12px;
  }

  .corner-action-btn,
  .corner-action-btn:hover {
    gap: 6px;
    padding: 0 4px;
    background: none;
    border: none;
    box-shadow: none;
    backdrop-filter: none;

    .link-text {
      max-width: none;
      margin: 0;
      opacity: 1;
      font-size: 0.8125rem;
    }
  }
}

@media (max-width: 720px) and (max-height: 480px) {
  .card-content .logo-accent {
    display: none;
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes fadeInOpacity {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes float {
  0% {
    transform: translateY(0px);
  }
  50% {
    transform: translateY(-10px);
  }
  100% {
    transform: translateY(0px);
  }
}
</style>

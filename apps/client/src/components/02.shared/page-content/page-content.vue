<script setup lang="ts">
interface Props {
  as?: 'section' | 'div'
  waves?: boolean
  solid?: boolean
  trailSide?: 'left' | 'right' | null
  trailKey?: string
}

withDefaults(defineProps<Props>(), {
  as: 'section',
  waves: true,
})

const emit = defineEmits<{
  trailEnd: []
}>()
</script>

<template>
  <component :is="as" class="content-wrapper" :class="{ 'page-content--solid': solid }">
    <div v-if="waves" class="page-content-waves" aria-hidden="true">
      <div class="page-content-waves-viewport">
        <div class="page-content-wave-blur page-content-wave-blur--soft" />
        <div class="page-content-wave-blur page-content-wave-blur--medium" />
        <div class="page-content-wave-blur page-content-wave-blur--strong" />
        <div
          v-if="trailSide"
          :key="trailKey"
          class="page-content-wave-trail"
          :class="`page-content-wave-trail--${trailSide}`"
          @animationend.self="emit('trailEnd')"
        />
      </div>
    </div>
    <slot />
  </component>
</template>

<style scoped lang="scss">
.page-content--solid {
  --page-content-background: var(--bg-primary-color);
}

.page-content-waves {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;

  @media (max-width: 768px) {
    display: none;
  }
}

.page-content-waves-viewport {
  --content-wave-period: 600px;
  --content-wave-fill-width: calc(var(--content-gradient-width) * 1.6);

  // Keep the backdrop filters viewport-sized on long itineraries.
  position: sticky;
  top: 0;
  height: min(100%, 100dvh);
}

.page-content-waves-viewport,
.page-content-wave-blur {
  &::before,
  &::after {
    content: '';
    position: absolute;
    inset-block: 0;
    width: calc(var(--content-gradient-width) * var(--content-wave-width-scale, 1));
    mask: url('../../../assets/svg/content-wave.svg') left var(--content-wave-offset, 0px) / 100%
      var(--content-wave-period) repeat-y;
  }

  &::before {
    right: 100%;
  }

  &::after {
    // Alternate the crests on opposite sides of the content.
    --content-wave-offset: calc(var(--content-wave-period) / 2);

    left: 100%;
    transform: scaleX(-1);
  }
}

.page-content-waves-viewport {
  &::before,
  &::after {
    width: var(--content-wave-fill-width);
    background-color: var(--page-content-background);
    transition: background-color 0.3s ease;
    mask-image: url('../../../assets/svg/content-wave.svg#fill');
  }
}

.page-content-wave-blur {
  &::before,
  &::after {
    z-index: -1;
    -webkit-backdrop-filter: blur(var(--content-wave-blur));
    backdrop-filter: blur(var(--content-wave-blur));
  }

  &--soft {
    --content-wave-width-scale: 3.2;
    --content-wave-blur: 8px;
  }

  &--medium {
    --content-wave-width-scale: 2.45;
    --content-wave-blur: 20px;
  }

  &--strong {
    --content-wave-width-scale: 1.8;
    --content-wave-blur: 42px;
  }
}

.page-content-wave-trail {
  position: absolute;
  z-index: 1;
  top: 140px;
  width: var(--content-wave-fill-width);
  height: 150px;
  background-color: var(--fg-secondary-color);
  mask: var(--page-content-wave-trail-mask) center / 100% 100% no-repeat;
  animation: page-content-wave-trail 1.65s ease-in-out;

  &--left {
    --page-content-wave-trail-mask: url('../../../assets/svg/content-wave.svg#trail-left');

    right: 100%;
  }

  &--right {
    --page-content-wave-trail-mask: url('../../../assets/svg/content-wave.svg#trail-right');

    left: 100%;
    transform: scaleX(-1);
  }
}

@keyframes page-content-wave-trail {
  0%,
  100% {
    opacity: 0;
  }

  28%,
  42% {
    opacity: 0.42;
  }
}
</style>

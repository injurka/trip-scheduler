<script setup lang="ts">
interface Props {
  type?: 'wave'
  width?: string | number
  height?: string | number
  borderRadius?: string
  color?: string
}

const props = withDefaults(defineProps<Props>(), {
  type: 'wave',
  width: '100%',
  height: '1.2em',
  borderRadius: '4px',
  color: 'color-mix(in srgb, var(--fg-primary-color) 10%, transparent)',
})

const style = computed(() => ({
  width: typeof props.width === 'number' ? `${props.width}px` : props.width,
  height: typeof props.height === 'number' ? `${props.height}px` : props.height,
  borderRadius: props.borderRadius,
  backgroundColor: props.color,
}))
</script>

<template>
  <div
    aria-hidden="true"
    class="kit-skeleton"
    :class="{ 'kit-skeleton--wave': type === 'wave' }"
    :style="style"
  />
</template>

<style lang="scss">
.kit-skeleton {
  color: transparent;
  display: block;
  user-select: none;
}

@media (prefers-reduced-motion: no-preference) {
  .kit-skeleton--wave {
    position: relative;
    overflow: hidden;
  }

  .kit-skeleton--wave::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(
      100deg,
      transparent 20%,
      color-mix(in srgb, var(--fg-primary-color) 7%, transparent),
      transparent 80%
    );
    transform: translateX(-100%);
    animation: kit-skeleton-wave 1.65s ease-in-out 160ms infinite;
  }
}

@keyframes kit-skeleton-wave {
  75%,
  100% {
    transform: translateX(100%);
  }
}
</style>

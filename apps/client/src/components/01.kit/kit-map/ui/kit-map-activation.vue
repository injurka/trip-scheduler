<script setup lang="ts">
defineEmits<{ activate: [] }>()
</script>

<template>
  <button
    type="button"
    class="map-activation"
    @click.stop="$emit('activate')"
    @contextmenu.prevent.stop="$emit('activate')"
  >
    <span>Нажмите, чтобы активировать карту</span>
  </button>
</template>

<style scoped lang="scss">
.map-activation {
  z-index: 200;
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: transparent;
  border: 0;
  cursor: pointer;

  span {
    padding: 8px 16px;
    background: rgba(0, 0, 0, 0.75);
    color: white;
    border-radius: var(--r-s);
    font-size: 0.9rem;
    font-weight: 500;
    transition: opacity 0.2s ease;
    box-shadow: var(--s-m);
  }

  @media (hover: hover) and (pointer: fine) {
    &:not(:hover, :focus-visible) span {
      opacity: 0;
    }
  }
}
</style>

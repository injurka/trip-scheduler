<script setup lang="ts">
withDefaults(defineProps<{
  variant?: 'secondary' | 'primary' | 'ghost'
  type?: 'button' | 'submit'
  iconOnly?: boolean
  busy?: boolean
  disabled?: boolean
}>(), { variant: 'secondary', type: 'button' })
</script>

<template>
  <button
    class="action" :class="[variant, { 'icon-only': iconOnly }]" :type="type"
    :aria-busy="busy || undefined" :disabled="disabled || busy"
  >
    <slot />
  </button>
</template>

<style scoped>
.action {
  min-height: var(--control-height);
  min-width: var(--control-height);
  padding: 0 14px;
  border-radius: var(--control-radius);
  border: 1px solid var(--field-line);
  background-color: var(--surface);
  box-shadow: 0 1px 2px #17273a08;
  color: var(--muted);
  font-weight: 550;
  font-size: 13px;
}
.icon-only { padding: 0; width: var(--control-height); }
.primary {
  background-color: var(--accent);
  border-color: transparent;
  color: white;
  box-shadow: 0 3px 6px #0e62561c, inset 0 1px #ffffff1a;
}
.ghost { border-color: transparent; background: transparent; box-shadow: none; }
.action:disabled:not([aria-busy]) { color: #8190a4; background: var(--surface-soft); border-color: var(--line); box-shadow: none; }
.action[aria-busy] { cursor: progress; }
@media (hover: hover) {
  .action:not(:disabled):hover {
    color: var(--accent);
    background-color: var(--accent-soft);
    border-color: #9dcfc6;
    box-shadow: 0 2px 6px #116e6712;
  }
  .primary:not(:disabled):hover { background-color: #095d56; border-color: #095d56; box-shadow: 0 5px 14px #0b625832; color: white; }
  .ghost:not(:disabled):hover { background-color: var(--accent-soft); box-shadow: none; border-color: transparent; }
}
</style>

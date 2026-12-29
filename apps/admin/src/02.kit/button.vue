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
  box-shadow: 0 1px 2px var(--bg-pressed-color);
  color: var(--muted);
  font-weight: 550;
  font-size: 13px;
}
.icon-only { padding: 0; width: var(--control-height); }
.primary {
  background-color: var(--action);
  border-color: transparent;
  color: var(--on-accent);
  box-shadow: 0 3px 6px color-mix(in srgb, var(--accent) 11%, transparent), inset 0 1px color-mix(in srgb, var(--on-accent) 10%, transparent);
}
.ghost { border-color: transparent; background: transparent; box-shadow: none; }
.action:disabled:not([aria-busy]) { color: var(--muted); background: var(--surface-soft); border-color: var(--line); box-shadow: none; }
.action[aria-busy] { cursor: progress; }
@media (hover: hover) {
  .action:not(:disabled):hover {
    color: var(--link);
    background-color: var(--accent-soft);
    border-color: var(--border-accent-color);
    box-shadow: 0 2px 6px var(--bg-accent-overlay-color);
  }
  .primary:not(:disabled):hover { background-color: var(--action-hover); border-color: var(--action-hover); box-shadow: 0 5px 14px var(--bg-accent-overlay-color); color: var(--on-accent); }
  .ghost:not(:disabled):hover { background-color: var(--accent-soft); box-shadow: none; border-color: transparent; }
}
</style>

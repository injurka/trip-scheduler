<script setup lang="ts">
import close from '@iconify-icons/mdi/close'
import eyeOff from '@iconify-icons/mdi/eye-off-outline'
import eye from '@iconify-icons/mdi/eye-outline'
import { Icon } from '@iconify/vue'
import { ref, useAttrs, useId, useTemplateRef } from 'vue'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{
  type: 'search' | 'email' | 'password' | 'text' | 'datetime-local'
  label: string
  icon?: { body: string }
  error?: string
  hideLabel?: boolean
}>(), { hideLabel: false })
const emit = defineEmits<{ clear: [] }>()
const model = defineModel<string>({ required: true })
const attrs = useAttrs()
const id = useId()
const input = useTemplateRef('input')
const revealed = ref(false)

function inputAttrs() {
  const { class: _class, style: _style, ...input } = attrs
  return input
}

function focus() {
  input.value?.focus()
}

function clear() {
  if (props.type !== 'search' || !model.value)
    return
  model.value = ''
  emit('clear')
  focus()
}

defineExpose({ focus, isValid: () => input.value?.validity.valid })
</script>

<template>
  <div class="field" :class="attrs.class" :style="attrs.style">
    <label :for="id" :class="{ 'sr-only': hideLabel }">{{ label }}</label>
    <div class="box" :class="{ invalid: error }">
      <Icon v-if="icon" class="prefix" :icon="icon" />
      <input
        :id="id" ref="input" v-model="model" v-bind="inputAttrs()"
        :type="revealed ? 'text' : type" :aria-invalid="error ? true : undefined"
        :aria-describedby="error ? `${id}-error` : undefined"
        @keydown.esc="clear"
      >
      <button
        v-if="type === 'password'" type="button" class="suffix"
        :aria-label="revealed ? 'Скрыть пароль' : 'Показать пароль'" @click="revealed = !revealed"
      >
        <Icon :icon="revealed ? eyeOff : eye" />
      </button>
      <button v-else-if="type === 'search' && model" type="button" class="suffix" aria-label="Очистить поиск" @click="clear">
        <Icon :icon="close" />
      </button>
      <slot />
    </div>
    <p v-if="error" :id="`${id}-error`" class="danger" role="alert">
      {{ error }}
    </p>
  </div>
</template>

<style scoped>
.field { display: grid; grid-template-columns: minmax(0, 1fr); gap: 7px; min-width: 0; }
label { font-size: 13px; font-weight: 570; }
.box {
  display: flex;
  align-items: center;
  min-height: var(--control-height);
  min-width: 0;
  padding: 0 4px 0 12px;
  color: var(--muted);
  border-radius: var(--control-radius);
  background: var(--surface);
  border: 1px solid var(--field-line);
  box-shadow: 0 1px 2px var(--bg-pressed-color);
  transition: box-shadow .2s, color .2s, border-color .2s;
}
.box:hover { border-color: var(--border-accent-color); }
.box:focus-within { border-color: var(--border-focus-color); box-shadow: var(--focus-ring); color: var(--link); }
.box.invalid { border-color: var(--border-error-color); color: var(--danger-text); }
.box.invalid:focus-within { box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger) 17%, transparent); }
.prefix { margin-right: 9px; font-size: 18px; }
input { flex: 1; width: 100%; color: var(--ink); outline: none; line-height: 1.4; padding-block: 6px; }
input[type="datetime-local"] { min-width: 0; }
input::placeholder { color: var(--muted); }
input::-ms-reveal { display: none; }
input::-webkit-search-cancel-button { appearance: none; }
.suffix {
  width: calc(var(--control-height) - 10px);
  height: calc(var(--control-height) - 10px);
  flex-shrink: 0;
  border-radius: 7px;
  color: var(--muted);
}
.suffix:hover { color: var(--link); background: var(--accent-soft); }
.suffix svg { font-size: 18px; }
@media (max-width: 770px) {
  input { font-size: 16px; }
}
@media (forced-colors: active) {
  input:focus-visible { outline: 1px solid Highlight; }
}
</style>

<script setup lang="ts">
import type { MarkdownStyle } from '@injurka/trip-contract/markdown'
import { markdownLimits } from '@injurka/trip-contract/markdown-limits'
import { KitSwitch } from '~/components/01.kit/kit-switch'

const style = defineModel<MarkdownStyle>({ required: true })

const sliders = [
  ['padding', 'Отступы'],
  ['gap', 'Интервал'],
  ['radius', 'Скругление'],
  ['tint', 'Фон'],
] as const
const switches = [
  ['times', 'Время'],
  ['amounts', 'Суммы в тексте'],
  ['totals', 'Итог'],
  ['pills', 'Код'],
  ['headings', 'Заголовки'],
  ['stripedTables', 'Строки таблиц'],
  ['stripe', 'Полоса слева'],
] as const

const accent = computed({
  get: () => style.value.accent.startsWith('#') ? 'custom' : style.value.accent,
  set: (value: string) => {
    style.value.accent = value === 'custom' ? '#e16936' : value
  },
})
</script>

<template>
  <div class="settings">
    <label>Название <input v-model="style.name" :maxlength="markdownLimits.name"></label>
    <label>Вид списка
      <select v-model="style.layout">
        <option value="outline">Тема и описание</option>
        <option value="ledger">Категория и сумма</option>
        <option value="cards">Карточки</option>
        <option value="rows">Строки с разделителями</option>
        <option value="bullets">Маркеры</option>
        <option value="numbered">Нумерация</option>
      </select>
    </label>
    <label v-if="style.layout !== 'ledger' && style.layout !== 'outline'">Жирный текст
      <select v-model="style.labels">
        <option value="normal">Обычный</option>
        <option value="accent">Акцентный</option>
        <option value="heading">Заголовок пункта</option>
      </select>
    </label>
    <label>Акцент
      <span class="accent">
        <select v-model="accent">
          <option value="badge">Цвет метатега</option>
          <option value="theme">Цвет темы</option>
          <option value="custom">Свой цвет</option>
        </select>
        <input
          v-if="accent === 'custom'"
          v-model="style.accent"
          type="color"
          aria-label="Свой цвет"
        >
      </span>
    </label>
    <div class="sliders">
      <label v-for="[key, text] in sliders" :key="key">
        {{ text }}
        <input
          v-model.number="style[key]"
          type="range"
          min="0"
          :max="key === 'tint' ? markdownLimits.tint : markdownLimits.spacing"
        >
        <output>{{ style[key] }}{{ key === 'tint' ? '%' : 'px' }}</output>
      </label>
    </div>
    <div class="options">
      <label v-for="[key, text] in switches" :key="key">
        <KitSwitch v-model="style[key]" size="sm" :aria-label="text" />{{ text }}
      </label>
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings,
label,
.sliders,
.options {
  display: grid;
  min-width: 0;
  gap: 10px;
  align-items: center;
}
label {
  grid-template-columns: 38% minmax(0, 1fr);
}
.accent {
  display: flex;
  align-items: center;
  gap: 6px;
}
.accent select {
  flex: 1;
}
input[type='color'] {
  padding: 0;
  border: 0;
  width: 30px;
}
.sliders,
.options {
  padding-top: 14px;
  border-top: 1px solid var(--border-secondary-color);
}
.sliders label {
  grid-template-columns: 6rem 1fr 3rem;
}
input {
  min-width: 0;
  accent-color: var(--fg-accent-color);
}
output {
  text-align: right;
  color: var(--fg-secondary-color);
  font-variant-numeric: tabular-nums;
}
.options {
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 14px 6px;
}
.options label {
  grid-template-columns: auto 1fr;
  cursor: pointer;
}
</style>

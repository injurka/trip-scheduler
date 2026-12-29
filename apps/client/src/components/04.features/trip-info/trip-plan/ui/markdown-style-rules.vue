<script setup lang="ts">
import type { MarkdownLibrary } from '@injurka/trip-contract/markdown'
import { markdownLimits } from '@injurka/trip-contract/markdown-limits'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { kindNames } from '../lib/markdown-library'

interface Props {
  styles: MarkdownLibrary['styles']
  selected: string
}

defineProps<Props>()
const rules = defineModel<MarkdownLibrary['rules']>({ required: true })
const listId = useId()

function move(index: number, step: number) {
  const [rule] = rules.value.splice(index, 1)
  rules.value.splice(index + step, 0, rule)
}
</script>

<template>
  <section>
    <strong>Автоматическое назначение</strong>
    <p>Срабатывает первое совпадение сверху. Ручной выбор в блоке имеет приоритет.</p>
    <p>Для нового типа введите такое же название, как в поле «Тип информации» блока. Для своих блоков Obsidian используйте имя из [!ТИП].</p>
    <datalist :id="listId">
      <option v-for="[key, name] in kindNames" :key="key" :value="key">
        {{ name }}
      </option>
    </datalist>
    <div v-for="(rule, i) in rules" :key="i" class="rule">
      <select v-model="rule.by" aria-label="Условие">
        <option value="kind">
          Тип
        </option>
        <option value="title">
          Заголовок
        </option>
        <option value="contains">
          Заголовок содержит
        </option>
      </select>
      <input
        v-model="rule.match"
        :maxlength="markdownLimits.match"
        :list="rule.by === 'kind' ? listId : undefined"
        aria-label="Значение"
      >
      <select v-model="rule.styleId" aria-label="Назначить стиль">
        <option value="standard">
          Стандартное
        </option>
        <option v-for="s in styles" :key="s.id" :value="s.id">
          {{ s.name }}
        </option>
      </select>
      <div>
        <KitBtn
          size="xs"
          variant="text"
          icon="mdi:arrow-up"
          aria-label="Выше"
          :disabled="!i"
          @click="move(i, -1)"
        />
        <KitBtn
          size="xs"
          variant="text"
          icon="mdi:arrow-down"
          aria-label="Ниже"
          :disabled="i === rules.length - 1"
          @click="move(i, 1)"
        />
        <KitBtn
          size="xs"
          variant="text"
          icon="mdi:close"
          aria-label="Удалить правило"
          @click="rules.splice(i, 1)"
        />
      </div>
    </div>
    <KitBtn
      size="sm"
      variant="outlined"
      :disabled="rules.length >= markdownLimits.rules"
      @click="rules.push({ by: 'contains', match: '', styleId: selected || 'standard' })"
    >
      Добавить правило
    </KitBtn>
  </section>
</template>

<style scoped lang="scss">
.rule {
  display: grid;
  grid-template-columns: 1fr 1fr 1.2fr auto;
  gap: 8px;
  margin: 12px 0;
  align-items: center;
}
p {
  color: var(--fg-secondary-color);
  margin: 8px 0;
}
@media (max-width: 760px) {
  .rule {
    grid-template-columns: 1fr 1fr;
    padding: 10px;
    background: var(--bg-secondary-color);
    border-radius: var(--r-s);
  }
  .rule > div {
    display: flex;
    justify-content: space-between;
  }
}
</style>

<script setup lang="ts">
import type { CountryInfo } from '../models/types'
import { Icon } from '@iconify/vue'

interface Props {
  country: CountryInfo
}

defineProps<Props>()
</script>

<template>
  <section class="tips" aria-label="Советы для поездки">
    <h2>{{ country.id === 'global' ? 'Перед поездкой' : country.name }}</h2>
    <p v-if="country.id !== 'global'">
      {{ country.description }}
    </p>
    <ul>
      <li v-for="tip in country.tips" :key="tip.title">
        <Icon :icon="tip.icon || 'mdi:lightbulb-outline'" :class="{ warning: tip.type === 'warning' }" aria-hidden="true" />
        <div>
          <h3>{{ tip.title }}</h3>
          <p>{{ tip.text }}</p>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped lang="scss">
.tips {
  margin-top: 1rem;
  padding: 1.25rem;
  background: var(--surface);
  border-radius: var(--r-l);
  border: 1px solid var(--border-secondary-color);
}

h2,
h3 {
  margin: 0;
  font-size: 1rem;
}

h2 {
  font-size: 1.25rem;
}

p {
  margin: 0.375rem 0 0;
  color: var(--fg-secondary-color);
  font-size: 0.925rem;
  line-height: 1.55;
}

ul {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 23rem), 1fr));
  padding: 0;
  gap: 1.25rem;
  margin: 1rem 0 0;
}

li {
  display: flex;
  gap: 0.625rem;
  overflow-wrap: anywhere;

  svg {
    flex: none;
    color: var(--accent-ink);
    font-size: 1.375rem;
  }
  .warning {
    color: var(--fg-error-color);
  }
}
</style>

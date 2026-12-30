<script setup lang="ts">
import type { CountryInfo, ServiceLink } from '../models/types'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { COUNTRIES_DATA, LINK_CATEGORIES } from '../lib/data'

interface Props {
  link: ServiceLink
  country: CountryInfo
}

const props = defineProps<Props>()
const visible = defineModel<boolean>('visible', { required: true })
const topics = computed(() => LINK_CATEGORIES.filter(item => props.link.categories.includes(item.id)))
const notes = computed(() => {
  const { link, country } = props

  return COUNTRIES_DATA
    .filter(item => country.id === 'global' || item.id === country.id)
    .map(item => ({
      country: item,
      warning: link.blockedIn?.find(entry => entry.countryId === item.id)?.reason,
      note: link.countryNotes?.[item.id],
    }))
    .filter(item => item.warning || item.note)
})
</script>

<template>
  <KitDialogWithClose
    v-model:visible="visible"
    :title="link.name"
    :max-width="520"
  >
    <div class="details">
      <div class="topics">
        <span v-for="topic in topics" :key="topic.id">
          <Icon :icon="topic.icon" /> {{ topic.title }}
        </span>
      </div>
      <p>{{ link.description }}</p>
      <section v-for="item in notes" :key="item.country.id" class="note">
        <h3>
          {{ item.country.flag }} {{ item.country.name }}
          <Icon v-if="item.warning" icon="mdi:alert-outline" aria-label="Есть ограничения" />
        </h3>
        <p>{{ item.warning || item.note }}</p>
      </section>
    </div>
    <template #footer>
      <a :href="link.url" target="_blank" rel="noopener noreferrer">
        Перейти на сайт
        <Icon icon="mdi:arrow-top-right" />
      </a>
    </template>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
.details {
  display: grid;
  gap: 1rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.topics,
.topics span,
h3,
a {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

.topics {
  flex-wrap: wrap;
  gap: 0.625rem 1rem;
  color: var(--fg-secondary-color);
  font-size: 0.875rem;
}

p,
h3 {
  margin: 0;
  font-size: 1rem;
}

.note {
  padding-top: 1rem;
  border-top: 1px solid var(--border-secondary-color);

  svg {
    color: var(--fg-error-color);
  }
  p {
    margin-top: 0.25rem;
    color: var(--fg-secondary-color);
  }
}

a {
  padding: 0.75rem 1rem;
  border-radius: var(--r-s);
  background: var(--bg-inverted-color);
  color: var(--fg-inverted-color);
  font-weight: 600;
  text-decoration: none;
}
</style>

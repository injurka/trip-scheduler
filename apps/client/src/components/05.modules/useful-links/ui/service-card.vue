<script setup lang="ts">
import type { CategoryId, CountryInfo, ServiceLink } from '../models/types'
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { LINK_CATEGORIES } from '../lib/data'

interface Props {
  link: ServiceLink
  country: CountryInfo
  category: CategoryId | 'all'
  saved: boolean
  list: boolean
}

const props = defineProps<Props>()
defineEmits<{ save: [], details: [] }>()

const domain = new URL(props.link.url).hostname
const imageFailed = ref(false)
const topic = computed(() => LINK_CATEGORIES.find(item => item.id === (
  props.category === 'all' ? props.link.categories[0] : props.category
))!)
const restriction = computed(() => props.link.blockedIn?.find(block => block.countryId === props.country.id))
const popular = computed(() => props.link.popularIn?.includes(props.country.id))
</script>

<template>
  <li class="service" :class="{ 'is-list': list }">
    <div class="identity">
      <div class="logo">
        <Icon v-if="imageFailed" :icon="topic.icon" aria-hidden="true" />
        <img
          v-else
          :src="`https://www.google.com/s2/favicons?domain=${domain}&sz=64`"
          alt=""
          loading="lazy"
          width="42"
          height="42"
          referrerpolicy="no-referrer"
          @error="imageFailed = true"
        >
        <span
          v-if="!restriction && popular"
          class="popular"
          title="Популярный сервис"
          role="img"
          aria-label="Популярный сервис"
        >
          <Icon icon="mdi:star" aria-hidden="true" />
        </span>
      </div>
      <div>
        <h3>
          <a :href="link.url" target="_blank" rel="noopener noreferrer">
            {{ link.shortName || link.name }}
            <Icon icon="mdi:arrow-top-right" aria-hidden="true" />
          </a>
        </h3>
        <span class="domain">{{ domain.replace(/^www\./, '') }}</span>
      </div>
    </div>

    <KitBtn
      class="save"
      :icon="saved ? 'mdi:bookmark' : 'mdi:bookmark-outline'"
      variant="text"
      :color="saved ? 'primary' : 'secondary'"
      :aria-label="`${saved ? 'Удалить из избранного' : 'Добавить в избранное'}: ${link.name}`"
      :aria-pressed="saved"
      @click="$emit('save')"
    />

    <p class="summary">
      {{ restriction?.reason || link.summary }}
    </p>
    <div class="meta">
      <span v-if="restriction" class="warning">
        <Icon icon="mdi:alert-outline" aria-hidden="true" />
        Есть ограничения
      </span>
      <span v-else class="topic" :class="`topic--${topic.id}`">
        <Icon :icon="topic.icon" aria-hidden="true" />
        {{ topic.title }}
      </span>
      <KitBtn
        size="sm"
        variant="text"
        color="secondary"
        class="info"
        icon="mdi:information-outline"
        title="Подробнее"
        :aria-label="`Подробнее: ${link.name}`"
        aria-haspopup="dialog"
        @click="$emit('details')"
      />
    </div>
  </li>
</template>

<style scoped lang="scss">
.service {
  position: relative;
  display: grid;
  grid-template-areas:
    'identity save'
    'summary summary'
    'meta meta';
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto 1fr auto;
  padding: 1.125rem;
  border-radius: var(--r-l);
  background: var(--surface);
  border: 1px solid var(--border-secondary-color);
  box-shadow: var(--s-xs);
  transition:
    border-color 0.18s,
    box-shadow 0.18s;
  overflow-wrap: anywhere;

  &:has(a:hover),
  &:has(a:focus-visible) {
    border-color: var(--fg-accent-color);
    box-shadow: var(--s-s);

    a,
    a svg {
      color: var(--accent-ink);
    }
  }
}

.identity {
  grid-area: identity;
  display: flex;
  gap: 0.75rem;
  align-items: center;
}

.logo {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  width: 2.625rem;
  height: 2.625rem;
  color: var(--fg-secondary-color);
  background: var(--bg-secondary-color);
  font-size: 1.5rem;
  border-radius: var(--r-m);

  img {
    width: 100%;
    height: 100%;
    border-radius: inherit;
    background: white;
    object-fit: contain;
  }
}

h3 {
  font-size: 1.0625rem;
  letter-spacing: -0.02em;
  line-height: 1.25;
  margin: 0;
}

a {
  display: inline-flex;
  align-items: baseline;
  gap: 0.2rem;
  text-decoration: none;
  color: var(--fg-primary-color);

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--r-l);
  }
  svg {
    flex: none;
    align-self: flex-start;
    margin-top: 0.1875rem;
    color: var(--fg-secondary-color);
    font-size: 0.95rem;
  }
}

.domain {
  display: block;
  font-size: 0.8125rem;
  margin-top: 0.125rem;
  color: var(--fg-secondary-color);
}

.save,
.info {
  position: relative;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border-radius: var(--r-s);
  margin-right: -0.625rem;
  color: var(--fg-secondary-color);

  &:hover,
  &[aria-pressed='true'] {
    color: var(--fg-accent-color);
  }
}

.save {
  grid-area: save;
  margin-top: -0.5625rem;
  margin-left: 0.125rem;
}

.summary {
  grid-area: summary;
  margin: 0.875rem 0 0.75rem;
  font-size: 0.90625rem;
  color: var(--fg-secondary-color);
  line-height: 1.5;
}

.meta {
  grid-area: meta;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.25rem;
  margin-bottom: -0.5rem;
}

.topic,
.warning {
  --tone: #417d73;

  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  border-radius: var(--r-s);
  color: color-mix(in srgb, var(--tone) 55%, var(--fg-primary-color));
  background: color-mix(in srgb, var(--tone) 11%, var(--surface));
  font-size: 0.75rem;
  font-weight: 550;
  padding: 0.325rem 0.5rem;
  line-height: 1.25;

  svg {
    flex-shrink: 0;
    font-size: 0.95rem;
  }

  &--payment,
  &--hotels {
    --tone: #9063bd;
  }
  &--flights,
  &--transport {
    --tone: #4a77b7;
  }
  &--food,
  &--activities {
    --tone: #c36430;
  }
  &--connectivity,
  &--info {
    --tone: #bc5678;
  }
}

.warning {
  --tone: var(--fg-error-color);
}

.popular {
  position: absolute;
  top: -0.375rem;
  right: -0.375rem;
  display: grid;
  place-items: center;
  border: 2px solid var(--surface);
  background: #ffe3a2;
  color: #a5630a;
  border-radius: 50%;
  font-size: 0.875rem;
  width: 1.375rem;
  height: 1.375rem;
  pointer-events: none;
}

@media (min-width: 601px) {
  .service.is-list {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 2fr) auto;
    grid-template-areas:
      'identity summary save'
      'identity meta save';
    column-gap: 1.25rem;
    align-items: center;
    .summary {
      margin: 0 0 0.25rem;
    }
    .save {
      margin-top: 0;
    }
    .meta {
      justify-content: flex-start;
    }
  }
}
</style>

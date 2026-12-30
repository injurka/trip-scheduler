<script setup lang="ts">
import type { ServiceLink } from '../models/types'
import { Icon } from '@iconify/vue'
import { useWindowScroll } from '@vueuse/core'
import { computed, defineAsyncComponent, ref, shallowRef, watch } from 'vue'
import illustration from '~/assets/images/travel-guide.webp'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitInput } from '~/components/01.kit/kit-input'
import { useUsefulLinks } from '../composables/use-useful-links'
import { COUNTRIES_DATA } from '../lib/data'
import CountryTips from './country-tips.vue'
import ServiceCard from './service-card.vue'
import ServiceDetails from './service-details.vue'

const {
  activeTab,
  selectedCountryId,
  selectedCategory,
  searchQuery,
  sortOrder,
  currentCountry,
  categories,
  results,
  favorites,
  savedLinks,
  toggleFavorite,
  clearFilters,
} = useUsefulLinks()

const { y: scrollTop } = useWindowScroll()
const catalog = ref<HTMLElement>()
const MetroMaps = defineAsyncComponent(() => import('./metro-maps.vue'))
const tabs = [
  { id: 'services', label: 'Сервисы', icon: 'mdi:apps' },
  { id: 'favorites', label: 'Избранное', icon: 'mdi:bookmark-outline' },
  { id: 'metro', label: 'Схемы метро', icon: 'mdi:subway-variant' },
] as const
const countryItems = COUNTRIES_DATA.map(country => ({ value: country.id, label: `${country.flag} ${country.name}` }))
const sortItems = [
  { value: 'default' as const, label: 'Сначала популярные', icon: 'mdi:sort-variant' },
  { value: 'alphabetical' as const, label: 'По алфавиту', icon: 'mdi:sort-alphabetical-ascending' },
]
const views = [
  { id: 'grid', label: 'Сетка', icon: 'mdi:view-grid-outline' },
  { id: 'list', label: 'Список', icon: 'mdi:format-list-bulleted' },
] as const
const view = ref<'grid' | 'list'>('grid')
const metroVisited = ref(false)
const showTips = ref(false)
const details = shallowRef<ServiceLink>()
const showDetails = ref(false)

const sortLabel = computed(() => sortItems.find(item => item.value === sortOrder.value)!.label)
const categoryItems = computed(() => categories.value.map(category => ({
  value: category.id,
  label: `${category.title} · ${category.count}`,
  icon: category.icon,
})))
const currentCategory = computed(() => categories.value.find(item => item.id === selectedCategory.value)!)
const emptyFavorites = computed(() => activeTab.value === 'favorites' && !savedLinks.value.length)
const heading = computed(() => {
  if (searchQuery.value.trim())
    return 'Результаты поиска'

  if (selectedCategory.value !== 'all')
    return currentCategory.value.title

  return activeTab.value === 'favorites' ? 'Избранное' : 'Все сервисы'
})

watch(activeTab, (tab) => {
  if (tab === 'metro')
    metroVisited.value = true
})

function returnToFilters() {
  catalog.value?.scrollIntoView({ block: 'start' })
  catalog.value?.querySelector('button')?.focus({ preventScroll: true })
}
function openDetails(link: ServiceLink) {
  details.value = link
  showDetails.value = true
}
</script>

<template>
  <section class="guide">
    <header class="intro">
      <h1>Полезные ссылки</h1>
      <p v-if="activeTab === 'metro'">
        Линии, станции и пересадки в городах мира
      </p>
      <p v-else-if="activeTab === 'favorites'">
        Сервисы, сохранённые на этом устройстве
      </p>
      <p v-else>
        Приложения, сайты и советы для путешествий
      </p>
      <img :src="illustration" alt="" class="illustration">
    </header>

    <nav class="sections" aria-label="Разделы полезных ссылок">
      <KitBtn
        v-for="tab in tabs"
        :key="tab.id"
        :icon="tab.icon"
        variant="text"
        color="secondary"
        :aria-pressed="activeTab === tab.id"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
        <span v-if="tab.id === 'favorites' && savedLinks.length" class="saved-count">{{ savedLinks.length }}</span>
      </KitBtn>
    </nav>

    <div v-show="activeTab !== 'metro'" ref="catalog" class="catalog">
      <div v-if="emptyFavorites" class="empty">
        <Icon icon="mdi:bookmark-outline" aria-hidden="true" />
        <h2>В избранном пока пусто</h2>
        <p>Нажмите на закладку в карточке, чтобы сохранить сервис на этом устройстве.</p>
        <KitBtn variant="outlined" color="secondary" @click="activeTab = 'services'">
          К сервисам
        </KitBtn>
      </div>
      <template v-else>
        <div class="filters">
          <KitDropdown v-model="selectedCountryId" :items="countryItems" restore-focus>
            <template #trigger>
              <KitBtn
                class="field country"
                variant="outlined"
                color="secondary"
                :aria-label="`Страна или регион: ${currentCountry.name}`"
              >
                <Icon v-if="currentCountry.id === 'global'" icon="mdi:earth" aria-hidden="true" />
                <span v-else class="flag" aria-hidden="true">{{ currentCountry.flag }}</span>
                <span class="country-name">{{ currentCountry.name }}</span>
                <Icon icon="mdi:chevron-down" aria-hidden="true" />
              </KitBtn>
            </template>
          </KitDropdown>

          <div class="search">
            <KitInput
              v-model="searchQuery"
              icon="mdi:magnify"
              placeholder="Поиск по сервисам"
              aria-label="Поиск сервисов"
              @keydown.esc="searchQuery = ''"
            >
              <template #append>
                <KitBtn
                  v-if="searchQuery"
                  icon="mdi:close"
                  aria-label="Очистить поиск"
                  variant="text"
                  color="secondary"
                  size="sm"
                  @mousedown.prevent
                  @click="searchQuery = ''"
                />
              </template>
            </KitInput>
          </div>

          <KitBtn
            v-if="currentCountry.tips?.length"
            class="tips-toggle"
            icon="mdi:lightbulb-outline"
            variant="text"
            :aria-expanded="showTips"
            aria-controls="country-tips"
            @click="showTips = !showTips"
          >
            <span>Советы<span class="tips-context">{{ currentCountry.id === 'global' ? ' в дорогу' : ' по стране' }}</span></span>
            <Icon :icon="showTips ? 'mdi:chevron-up' : 'mdi:chevron-down'" />
          </KitBtn>
        </div>

        <CountryTips v-show="showTips" id="country-tips" :country="currentCountry" />

        <div class="directory">
          <aside class="categories" aria-label="Категории сервисов">
            <h2>Категории</h2>
            <KitBtn
              v-for="category in categories"
              :key="category.id"
              :icon="category.icon"
              variant="text"
              color="secondary"
              :aria-pressed="selectedCategory === category.id"
              @click="selectedCategory = category.id"
            >
              {{ category.title }}
              <span>{{ category.count }}</span>
            </KitBtn>
          </aside>

          <div class="results">
            <div class="tools">
              <h2 aria-live="polite">
                {{ heading }} <span>{{ results.length }}</span>
              </h2>
              <KitDropdown v-model="selectedCategory" :items="categoryItems" restore-focus>
                <template #trigger>
                  <KitBtn
                    class="category-picker"
                    variant="text"
                    color="secondary"
                    :icon="currentCategory.icon"
                    :aria-label="`Категория: ${currentCategory.title}`"
                  >
                    {{ currentCategory.title }}
                    <span aria-live="polite">{{ results.length }}</span>
                    <Icon icon="mdi:chevron-down" />
                  </KitBtn>
                </template>
              </KitDropdown>
              <KitDropdown
                v-model="sortOrder"
                :items="sortItems"
                align="end"
                restore-focus
              >
                <template #trigger>
                  <KitBtn
                    variant="text"
                    color="secondary"
                    size="sm"
                    class="sort"
                    :aria-label="`Сортировка: ${sortLabel}`"
                  >
                    <Icon icon="mdi:sort-variant" />
                    <span>{{ sortLabel }}</span>
                    <Icon icon="mdi:chevron-down" />
                  </KitBtn>
                </template>
              </KitDropdown>

              <div class="views" role="group" aria-label="Вид каталога">
                <KitBtn
                  v-for="mode in views"
                  :key="mode.id"
                  :icon="mode.icon"
                  size="sm"
                  variant="text"
                  color="secondary"
                  :aria-pressed="view === mode.id"
                  :aria-label="mode.label"
                  @click="view = mode.id"
                />
              </div>
            </div>

            <ul v-if="results.length" class="services" :class="{ 'is-list': view === 'list' }">
              <ServiceCard
                v-for="link in results"
                :key="link.id"
                :link="link"
                :country="currentCountry"
                :category="selectedCategory"
                :saved="favorites.includes(link.id)"
                :list="view === 'list'"
                @save="toggleFavorite(link.id)"
                @details="openDetails(link)"
              />
            </ul>
            <div v-else class="empty">
              <Icon icon="mdi:magnify-remove-outline" aria-hidden="true" />
              <h3>Ничего не найдено</h3>
              <p>Попробуйте другое название или посмотрите все страны и категории.</p>
              <KitBtn variant="outlined" color="secondary" @click="clearFilters">
                Сбросить фильтры
              </KitBtn>
            </div>
          </div>
        </div>
        <KitBtn
          v-if="scrollTop > 600"
          class="back-to-filters"
          icon="mdi:arrow-up"
          variant="outlined"
          color="secondary"
          aria-label="К фильтрам"
          @click="returnToFilters"
        />
      </template>
    </div>

    <div v-if="metroVisited" v-show="activeTab === 'metro'" class="metro">
      <MetroMaps />
    </div>

    <ServiceDetails
      v-if="details"
      v-model:visible="showDetails"
      :link="details"
      :country="currentCountry"
    />
  </section>
</template>

<style scoped lang="scss">
.guide {
  --surface: color-mix(in srgb, var(--bg-primary-color) 45%, light-dark(white, var(--bg-secondary-color)));
  --accent-ink: color-mix(in srgb, var(--fg-accent-color), var(--fg-primary-color) 36%);
  --accent-wash: color-mix(in srgb, var(--fg-accent-color) 12%, var(--bg-primary-color));
  --rail: 15rem;
  --gutter: 2rem;

  padding-bottom: 3rem;
  line-height: 1.4;

  :deep(button:focus-visible),
  :deep(a:focus-visible) {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: 2px;
  }
}

.intro {
  position: relative;
  padding: 1.25rem 38% 1.5rem 0;

  h1 {
    margin: 0;
    font-weight: 750;
    font-size: clamp(2rem, 3.4vw, 2.75rem);
    line-height: 1.1;
    letter-spacing: -0.035em;
  }
  p {
    color: var(--fg-secondary-color);
    font-size: 1.0625rem;
    margin: 0.75rem 0 0;
  }
}

.illustration {
  position: absolute;
  right: 0.5rem;
  bottom: -2.25rem;
  width: min(37%, 25rem);
  pointer-events: none;
}

.sections {
  display: flex;
  gap: 1.75rem;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--border-secondary-color);

  .kit-btn {
    height: 3.25rem;
    padding: 0;
    font-size: 0.975rem;
    border-radius: 0;
    border: none;

    &:hover,
    &[aria-pressed='true'] {
      color: var(--accent-ink);
      background: transparent;
    }

    &[aria-pressed='true']::after {
      content: '';
      position: absolute;
      inset: auto 0 -1px;
      height: 3px;
      background: var(--fg-accent-color);
      border-radius: 3px;
    }
  }
}

.saved-count {
  font-size: 0.8125rem;
  color: var(--accent-ink);
}

.catalog {
  scroll-margin-top: calc(var(--header-height) + var(--safe-area-inset-top) + 1rem);
}

.back-to-filters.kit-btn {
  position: fixed;
  z-index: 1;
  right: max(1rem, (100vw - 1200px) / 2 - 3.5rem);
  bottom: calc(var(--safe-area-inset-bottom) + var(--footer-height) + 1rem);
  border-radius: var(--r-full);
  background: var(--surface);
  color: var(--fg-primary-color);
  box-shadow: var(--s-m);
}

.catalog,
.metro {
  margin-top: 1.5rem;
}

.filters {
  display: grid;
  grid-template-columns: var(--rail) 1fr auto;
  gap: 0.75rem;
  align-items: center;
}

.field,
.search :deep(input) {
  font-size: 1rem;
  height: 3.125rem;
  background-color: var(--surface);
  color: var(--fg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  box-shadow: var(--s-xs);
}

.field {
  padding: 0 0.875rem;
  text-align: left;
  height: auto;
  min-height: 3.125rem;

  :deep(.kit-btn-content) {
    width: 100%;
    gap: 0.625rem;
  }
  svg,
  .flag {
    font-size: 1.375rem;
    line-height: 1;
    flex-shrink: 0;
  }
  .country-name {
    overflow-wrap: anywhere;
  }
  svg:last-child {
    margin-left: auto;
    font-size: 1.125rem;
    color: var(--fg-secondary-color);
  }
}

.search {
  min-width: 0;
  margin-left: calc(var(--gutter) - 0.75rem);

  :deep(.input-icon-prefix) {
    font-size: 1.4rem;
    color: var(--fg-secondary-color);
    left: 1rem;
  }
  :deep(input.has-prefix-icon) {
    padding-left: 3rem;
    font-size: 1rem;

    &::placeholder {
      color: var(--fg-secondary-color);
      font-size: 0.9375rem;
    }
    &:focus {
      border-color: var(--fg-accent-color);
      box-shadow: 0 0 0 3px var(--accent-wash);
    }
  }
}

.tips-toggle.kit-btn {
  height: 3.125rem;
  padding: 0 0.875rem;
  background: var(--accent-wash);
  border-radius: var(--r-m);
  color: var(--accent-ink);

  &[aria-expanded='true'],
  &:hover {
    background: color-mix(in srgb, var(--fg-accent-color) 18%, var(--bg-primary-color));
  }
}

.directory {
  margin-top: 1.5rem;
  display: grid;
  grid-template-columns: var(--rail) minmax(0, 1fr);
  gap: var(--gutter);
}

.categories {
  display: flex;
  flex-direction: column;
  align-self: start;
  gap: 0.25rem;

  h2 {
    display: flex;
    align-items: center;
    min-height: 2.5rem;
    margin: 0 0 0.625rem 0.75rem;
    font-size: 0.8rem;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: var(--fg-secondary-color);
  }

  .kit-btn {
    text-align: left;
    font-size: 0.925rem;
    font-weight: 500;
    padding: 0.625rem 0.75rem;
    height: auto;
    min-height: 2.625rem;
    line-height: 1.3;
    border-radius: var(--r-m);
    color: var(--fg-primary-color);

    :deep(.kit-btn-content) {
      width: 100%;
      gap: 0.625rem;
    }
    :deep(svg) {
      flex-shrink: 0;
      color: var(--fg-secondary-color);
    }
    span {
      font-size: 0.8125rem;
      margin-left: auto;
      color: var(--fg-secondary-color);
    }
    &[aria-pressed='true'] {
      background: var(--accent-wash);
      color: var(--accent-ink);
      font-weight: 650;

      :deep(svg),
      span {
        color: inherit;
      }
    }
  }
}

.tools {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  min-height: 2.5rem;
  margin-bottom: 0.875rem;

  h2 {
    font-size: 1.375rem;
    letter-spacing: -0.035em;
    margin: 0;

    span {
      font-size: 1rem;
      color: var(--fg-secondary-color);
      font-weight: 500;
      margin-left: 0.25rem;
    }
  }
  .category-picker {
    display: none;
  }
  .sort {
    margin-left: auto;
    font-size: 0.875rem;
    font-weight: 500;
    padding: 0 0.375rem;

    svg {
      font-size: 1.125rem;
    }
  }
}

.views {
  display: flex;
  align-items: center;
  padding: 0.1875rem;
  background: var(--bg-secondary-color);
  border-radius: var(--r-s);

  .kit-btn {
    border-radius: var(--r-xs);
    height: 2rem;
    width: 2.25rem;

    &[aria-pressed='true'] {
      color: var(--accent-ink);
      background: var(--surface);
      box-shadow: var(--s-xs);
    }
  }
}

.services {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
  padding: 0;
  margin: 0;
  list-style: none;

  &.is-list {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.625rem;
  }
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.875rem;
  padding: 4rem 1rem;

  > svg {
    color: var(--fg-accent-color);
    font-size: 2.5rem;
  }
  h2,
  h3,
  p {
    margin: 0;
    max-width: 26rem;
  }
  p {
    color: var(--fg-secondary-color);
  }
}

@media (max-width: 1090px) {
  .guide {
    --rail: 14.5rem;
    --gutter: 1.25rem;
  }
  .services {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 850px) {
  .illustration {
    bottom: 0.625rem;
  }
  .categories,
  .tools h2 {
    display: none;
  }
  .directory {
    display: block;
  }
  .tools .category-picker {
    display: flex;
    height: auto;
    min-height: 2.5rem;
    padding: 0;
    font-size: 1rem;
    text-align: left;
    color: var(--fg-primary-color);

    span {
      color: var(--fg-secondary-color);
    }
    :deep(svg) {
      flex-shrink: 0;
    }
  }
  .search {
    margin-left: 0;
  }
  .filters {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.625rem;

    .search {
      grid-column: 1 / -1;
      grid-row: 2;
    }
  }
}

@media (max-width: 600px) {
  .intro {
    padding: 0.625rem 0 0.75rem;
    display: flex;
    gap: 0.625rem;
    align-items: center;
    justify-content: space-between;
    h1 {
      font-size: clamp(1.5rem, 6.5vw, 2rem);
    }
    p {
      display: none;
    }
  }
  .illustration {
    width: 32%;
    position: static;
    margin-block: -0.5rem;
    aspect-ratio: 960 / 392;
    object-fit: contain;
  }
  .sections {
    justify-content: space-between;
    gap: 0.25rem;
    .kit-btn {
      height: 2.75rem;
      font-size: 0.875rem;
      :deep(.kit-btn-content) {
        gap: 0.3rem;
      }
      :deep(svg) {
        font-size: 1.05rem;
      }
    }
  }
  .catalog,
  .metro,
  .directory {
    margin-top: 1rem;
  }
  .tips-toggle.kit-btn,
  .field {
    font-size: 0.875rem;
    padding: 0 0.625rem;
    min-height: 2.875rem;
    height: 100%;
    :deep(.kit-btn-content) {
      gap: 0.375rem;
    }
  }
  .tips-context,
  .views,
  .tools .sort span {
    display: none;
  }
  .tools {
    margin-bottom: 0.625rem;
    gap: 0.5rem;
  }
  .services {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
  }
}

@media (max-width: 380px) {
  .sections .kit-btn :deep(svg),
  .tips-toggle svg {
    display: none;
  }
}

@media (max-width: 364px) {
  .illustration {
    display: none;
  }
}
</style>

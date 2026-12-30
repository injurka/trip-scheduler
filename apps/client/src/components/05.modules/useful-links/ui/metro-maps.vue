<script setup lang="ts">
import type { MetroSystemDetails } from '~/components/03.domain/metro'
import { Icon } from '@iconify/vue'
import { computed, defineAsyncComponent, nextTick, onMounted, ref } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitInput } from '~/components/01.kit/kit-input'
import { metroService } from '~/shared/services/database/metro.service'

const MetroMap = defineAsyncComponent(() => import('~/components/03.domain/metro/ui/metro-map.vue'))
const query = ref('')
const vFocusOnMount = {
  mounted(button: HTMLButtonElement) {
    button.focus()
  },
}
let lastCity: HTMLElement | null = null
const systems = ref<{ id: string, city: string }[]>([])
const loading = ref(true)
const error = ref('')
const openingId = ref<string | null>(null)
const activeSystem = ref<MetroSystemDetails | null>(null)
const normalize = (value: string) => value.toLowerCase().replaceAll('ё', 'е').replaceAll('-', ' ')
const maps = computed(() => systems.value.filter(map => normalize(map.city).includes(normalize(query.value.trim()))))

async function showCities() {
  activeSystem.value = null
  await nextTick()
  lastCity?.focus()
}

async function loadSystems() {
  loading.value = true
  error.value = ''

  try {
    systems.value = await metroService.listSystems()
  }
  catch {
    error.value = 'Не удалось загрузить города. Попробуйте ещё раз.'
  }
  finally {
    loading.value = false
  }
}
async function openMap(id: string, event?: Event) {
  if (openingId.value)
    return

  lastCity = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null
  openingId.value = id
  error.value = ''

  try {
    const details = await metroService.getDetails(id)

    if (!details)
      throw new Error('Missing metro system')

    activeSystem.value = details
  }
  catch {
    error.value = 'Не удалось открыть карту. Попробуйте ещё раз.'
  }
  finally {
    openingId.value = null
  }
}
onMounted(loadSystems)
</script>

<template>
  <section v-if="activeSystem" aria-labelledby="active-metro-title">
    <MetroMap :system="activeSystem" :rides="[]">
      <template #toolbar-start>
        <div class="city-nav">
          <KitBtn
            v-focus-on-mount
            size="sm"
            variant="text"
            color="secondary"
            icon="mdi:arrow-left"
            aria-label="Вернуться к списку городов"
            @click="showCities"
          >
            Все города
          </KitBtn>
          <h2 id="active-metro-title">
            {{ activeSystem.city }}
          </h2>
        </div>
      </template>
    </MetroMap>
  </section>
  <section v-show="!activeSystem" aria-labelledby="metro-title">
    <div class="toolbar">
      <h2 id="metro-title">
        Города
        <span v-if="!loading && (!error || systems.length)" aria-live="polite">{{ maps.length }}</span>
      </h2>
      <div class="search">
        <KitInput
          v-model="query"
          icon="mdi:magnify"
          placeholder="Найти город"
          aria-label="Найти город"
          @keydown.esc="query = ''"
          @keydown.enter.prevent="maps.length === 1 && openMap(maps[0]!.id, $event)"
        />
        <KitBtn
          v-if="query"
          size="sm"
          variant="text"
          aria-label="Очистить поиск"
          @click="query = ''"
        >
          <Icon icon="mdi:close" />
        </KitBtn>
      </div>
    </div>
    <p v-if="loading" role="status">
      Загружаем города…
    </p>
    <ul v-else-if="maps.length" class="cities">
      <li v-for="map in maps" :key="map.id">
        <button
          type="button"
          :aria-disabled="openingId !== null"
          :aria-busy="openingId === map.id"
          :aria-label="`${map.city}: открыть карту метро`"
          @click="openMap(map.id, $event)"
        >
          {{ map.city }}
          <Icon :icon="openingId === map.id ? 'svg-spinners:180-ring' : 'mdi:chevron-right'" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <div v-else-if="!error" class="metro-empty" role="status">
      <Icon icon="mdi:map-search-outline" aria-hidden="true" />
      <p>{{ query.trim() ? 'Город не найден. Попробуйте другое название.' : 'В вашем каталоге пока нет городов метро.' }}</p>
      <KitBtn
        v-if="query.trim()"
        size="sm"
        variant="text"
        @click="query = ''"
      >
        Сбросить поиск
      </KitBtn>
    </div>

    <div v-if="error" class="metro-empty" role="alert">
      <p>{{ error }}</p>
      <KitBtn
        v-if="!systems.length"
        size="sm"
        variant="text"
        @click="loadSystems"
      >
        Повторить
      </KitBtn>
    </div>
  </section>
</template>

<style scoped lang="scss">
.city-nav {
  display: flex;
  align-items: center;
  gap: 0.75rem;

  button {
    flex-shrink: 0;
  }
  h2 {
    padding-left: 1rem;
    border-left: 1px solid var(--border-secondary-color);
    overflow-wrap: anywhere;
  }
}
.toolbar,
.search,
h2,
.cities button {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.toolbar {
  justify-content: space-between;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}
h2 {
  margin: 0;
  font-size: 1.375rem;
  letter-spacing: -0.035em;
  color: var(--fg-primary-color);

  span {
    font-size: 1rem;
    font-weight: 500;
    color: var(--fg-secondary-color);
  }
}
.search {
  width: min(100%, 20rem);
  position: relative;

  > :first-child {
    width: 100%;
  }
  :deep(input) {
    padding-right: 3rem;
    background: var(--surface);
    font-size: 1rem;
    border-radius: var(--r-m);

    &::placeholder {
      color: var(--fg-secondary-color);
      font-size: 0.9375rem;
    }
  }
  > :last-child:not(:first-child) {
    position: absolute;
    right: 0.25rem;
  }
}
.cities {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
  gap: 0.875rem;
}
.cities button {
  width: 100%;
  min-height: 3.75rem;
  padding: 0.75rem 1rem;
  border-radius: var(--r-m);
  border: 1px solid var(--border-secondary-color);
  background: var(--surface);
  color: var(--fg-primary-color);
  font: inherit;
  font-weight: 600;
  text-align: left;
  cursor: pointer;

  &::before {
    content: '';
    flex: none;
    width: 0.625rem;
    height: 0.625rem;
    border: 3px solid var(--fg-accent-color);
    border-radius: 50%;
  }
  svg {
    margin-left: auto;
    font-size: 1.25rem;
    color: var(--fg-secondary-color);
  }
  &:hover,
  &:focus-visible,
  &[aria-busy='true'] {
    border-color: var(--fg-accent-color);
    background: rgba(var(--bg-accent-overlay-color-rgb), 0.09);
  }
  &[aria-disabled='true'] {
    cursor: progress;
  }
}
.metro-empty {
  padding: 2rem 1rem;
  text-align: center;
  color: var(--fg-secondary-color);
}
@media (max-width: 600px) {
  .search {
    width: 100%;
  }
}
</style>

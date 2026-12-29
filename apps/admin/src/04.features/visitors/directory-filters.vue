<script setup lang="ts">
import type { VisitorFilter, VisitorQuery } from '~/03.domain/telemetry'
import close from '@iconify-icons/mdi/close'
import searchIcon from '@iconify-icons/mdi/magnify'
import { Icon } from '@iconify/vue'
import { ref, watch } from 'vue'
import { KitButton, KitSegments, KitSelect, KitSwitch, KitTextField } from '~/02.kit'

const props = defineProps<{ query: VisitorQuery }>()
const emit = defineEmits<{ filter: [Partial<VisitorFilter>] }>()
const expanded = ref(!!props.query.activeOnly || props.query.sort !== 'recent')
const search = ref(props.query.search)
watch(() => props.query.search, (value) => {
  search.value = value
})
const groups = [
  { value: 'all', label: 'Все' },
  { value: 'user', label: 'Аккаунты' },
  { value: 'guest', label: 'Гости' },
] as const
const sorts = [
  { value: 'recent', label: 'Сначала недавние' },
  { value: 'views', label: 'По просмотрам' },
  { value: 'errors', label: 'По ошибкам' },
  { value: 'sessions', label: 'По сессиям' },
] as const

function filter(change: Partial<VisitorFilter>) {
  emit('filter', { ...change, page: 1 })
}

function resetSearch() {
  search.value = ''
  filter({ search: '' })
}
</script>

<template>
  <div class="filters" :class="{ expanded }">
    <KitSegments
      class="filter-tabs" label="Тип посетителя" :options="groups" :model-value="query.audience"
      @update:model-value="filter({ audience: $event })"
    />
    <form class="filter-search" @submit.prevent="filter({ search: search.trim() })">
      <KitTextField
        v-model="search" type="search" label="Имя или часть ID" hide-label
        placeholder="Имя или часть ID" aria-label="Имя или часть ID" maxlength="80" @clear="resetSearch"
      >
        <KitButton class="submit" variant="ghost" type="submit" icon-only aria-label="Найти">
          <Icon :icon="searchIcon" />
        </KitButton>
      </KitTextField>
    </form>
    <KitButton class="more" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? 'Скрыть' : (query.sort !== 'recent' || query.activeOnly) ? 'Ещё •' : 'Ещё' }}
    </KitButton>
    <KitSelect
      class="filter-sort" label="Сортировка" :options="sorts" :model-value="query.sort"
      @update:model-value="filter({ sort: $event })"
    />
    <KitSwitch
      class="active"
      label="Активны за 5 минут" :model-value="query.activeOnly ?? false"
      @update:model-value="filter({ activeOnly: $event })"
    />
    <button v-if="query.search" type="button" class="chip" :aria-label="`Сбросить поиск по «${query.search}»`" @click="resetSearch">
      {{ query.search }}<Icon :icon="close" />
    </button>
  </div>
</template>

<style scoped>
.filter-search { min-width: 0; }
.submit { --control-height: 30px; --control-radius: 7px; flex: none; color: var(--link); }
.more { display: none; }
@media (max-width: 600px) {
  .filters { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; }
  .filter-tabs, .filter-sort, .active, .chip { grid-column: 1 / -1; }
  .filters:not(.expanded) :is(.filter-sort, .active) { display: none; }
  .more { display: flex; }
}
</style>

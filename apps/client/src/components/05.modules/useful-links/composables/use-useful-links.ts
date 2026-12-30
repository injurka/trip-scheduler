import type { CategoryId, ServiceLink } from '../models/types'
import { useStorage } from '@vueuse/core'
import { computed, ref } from 'vue'
import { COUNTRIES_DATA, LINK_CATEGORIES, SERVICE_LINKS } from '../lib/data'

function normalize(value: string) {
  return value.toLowerCase().replaceAll('ё', 'е')
}

function isInternational(link: ServiceLink) {
  return link.isGlobal || link.countries.includes('global')
}

function forCountry(link: ServiceLink, id: string) {
  return id === 'global' || isInternational(link) || link.countries.includes(id)
    || link.blockedIn?.some(block => block.countryId === id)
}

function matchesSearch(link: ServiceLink, countryId: string, query: string) {
  const fields = [
    link.name,
    link.shortName,
    link.summary,
    link.description,
    ...(countryId === 'global' ? Object.values(link.countryNotes ?? {}) : [link.countryNotes?.[countryId]]),
    ...(link.tags ?? []),
  ]

  return fields.some(field => field && normalize(field).includes(query))
}

function relevance(link: ServiceLink, countryId: string) {
  if (link.blockedIn?.some(block => block.countryId === countryId))
    return -1

  if (link.popularIn?.includes(countryId))
    return 4

  const local = countryId === 'global' ? isInternational(link) : link.countries.includes(countryId)

  return (local ? 2 : 0) + (link.recommended ? 1 : 0)
}

export function useUsefulLinks() {
  const activeTab = ref<'services' | 'favorites' | 'metro'>('services')
  const selectedCountryId = ref('global')
  const selectedCategory = ref<CategoryId | 'all'>('all')
  const searchQuery = ref('')
  const sortOrder = ref<'default' | 'alphabetical'>('default')
  const favorites = useStorage<string[]>('useful-links:favorites', [])
  const currentCountry = computed(() => COUNTRIES_DATA.find(country => country.id === selectedCountryId.value) ?? COUNTRIES_DATA[0]!)
  const savedLinks = computed(() => SERVICE_LINKS.filter(link => favorites.value.includes(link.id)))

  // Count each service once, even when it belongs to several categories.
  const matches = computed(() => {
    const id = currentCountry.value.id
    const query = normalize(searchQuery.value.trim())
    const source = activeTab.value === 'favorites' ? savedLinks.value : SERVICE_LINKS

    return source.filter(link => forCountry(link, id) && (!query || matchesSearch(link, id, query)))
  })

  const categories = computed(() => [
    { id: 'all' as const, title: 'Все категории', icon: 'mdi:apps', count: matches.value.length },
    ...LINK_CATEGORIES.map(category => ({
      ...category,
      count: matches.value.filter(link => link.categories.includes(category.id)).length,
    })),
  ])

  const results = computed(() => {
    const category = selectedCategory.value
    const country = currentCountry.value.id

    return matches.value
      .filter(link => category === 'all' || link.categories.includes(category))
      .sort((a, b) => sortOrder.value === 'alphabetical'
        ? (a.shortName ?? a.name).localeCompare(b.shortName ?? b.name, 'ru', { numeric: true })
        : relevance(b, country) - relevance(a, country))
  })

  function toggleFavorite(id: string) {
    favorites.value = favorites.value.includes(id)
      ? favorites.value.filter(item => item !== id)
      : [...favorites.value, id]
  }
  function clearFilters() {
    searchQuery.value = ''
    selectedCategory.value = 'all'
    selectedCountryId.value = 'global'
  }

  return {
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
  }
}

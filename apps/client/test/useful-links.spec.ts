import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { SERVICE_LINKS } from '../src/components/05.modules/useful-links/lib/data'
import UsefulLinks from '../src/components/05.modules/useful-links/ui/useful-links.vue'

const listSystems = vi.hoisted(() => vi.fn(async () => [{ id: 'singapore', city: 'Сингапур' }]))
vi.mock('~/shared/services/database/metro.service', () => ({ metroService: { listSystems } }))
vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))

enableAutoUnmount(afterEach)
afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

function renderCatalog() {
  const wrapper = mount(UsefulLinks)
  const urls = () => wrapper.findAll('a[target="_blank"]').map(link => link.attributes('href'))
  const tab = (label: string) => wrapper.findAll('button').find(button => button.text().startsWith(label))!

  return { wrapper, urls, tab }
}

it('lists each service once across countries and categories and restores results on Escape', async () => {
  const { wrapper, urls } = renderCatalog()
  const all = SERVICE_LINKS.map(link => link.url).sort()
  expect(urls().sort()).toEqual(all)
  const search = wrapper.get('input[aria-label="Поиск сервисов"]')
  await search.setValue('  12306  ')
  expect(urls()).toEqual(['https://www.12306.cn/'])
  await search.setValue('несуществующий сервис')
  expect(urls()).toEqual([])
  await search.trigger('keydown', { key: 'Escape' })
  expect(urls().sort()).toEqual(all)
})

it('filters by country, shows restrictions and ignores notes for other countries', async () => {
  const { wrapper, tab, urls } = renderCatalog()
  const country = wrapper.findAllComponents({ name: 'KitDropdown' }).find(menu => menu.props('modelValue') === 'global')!
  country.vm.$emit('update:modelValue', 'china')
  await flushPromises()
  expect(urls()).toContain('https://www.amap.com/')
  expect(urls()).not.toContain('https://map.naver.com/')
  await tab('Карты и навигация').trigger('click')
  expect(urls().at(-1)).toBe('https://maps.google.com/')
  expect(wrapper.get('.warning').text()).toContain('Есть ограничения')
  await tab('Все категории').trigger('click')
  const search = wrapper.get('input[aria-label="Поиск сервисов"]')
  await search.setValue('такси')
  expect(urls()).toContain('https://www.didiglobal.com/')
  expect(urls()).not.toContain('https://yandex.ru/maps/')
  await search.setValue('Фудзи')
  expect(urls()).toEqual([])
  await tab('Сбросить фильтры').trigger('click')
  expect(urls()).toHaveLength(SERVICE_LINKS.length)
  await search.setValue('Фудзи')
  expect(urls()).toContain('https://www.kkday.com/')
})

it('keeps bookmarks after reopening and removes them from the favorites tab', async () => {
  const first = renderCatalog()
  await first.wrapper.get('[aria-label="Добавить в избранное: Google Maps"]').trigger('click')
  first.wrapper.unmount()

  const { wrapper, tab, urls } = renderCatalog()
  await tab('Избранное').trigger('click')
  expect(urls()).toEqual(['https://maps.google.com/'])
  await wrapper.get('[aria-label="Удалить из избранного: Google Maps"]').trigger('click')
  expect(urls()).toEqual([])
  await tab('Сервисы').trigger('click')
  expect(wrapper.find('[aria-label="Добавить в избранное: Google Maps"]').exists()).toBe(true)
})

it('only loads the cities when metro is opened and reuses them on return', async () => {
  const { wrapper, tab } = renderCatalog()
  expect(listSystems).not.toHaveBeenCalled()
  await tab('Схемы метро').trigger('click')
  await vi.dynamicImportSettled()
  await flushPromises()
  expect(wrapper.get('[aria-label="Сингапур: открыть карту метро"]').isVisible()).toBe(true)
  await tab('Сервисы').trigger('click')
  await tab('Схемы метро').trigger('click')
  await flushPromises()
  expect(listSystems).toHaveBeenCalledOnce()
})

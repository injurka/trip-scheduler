import assert from 'node:assert/strict'
import { describe, expect, it } from 'bun:test'
import { enrichActivityWithMediaAndLocation, makeMapSection } from '../lib/enricher'
import { parseActivitiesFromMarkdown } from '../parsers/activity'
import { extractLabeledRouteMode, extractRouteTransportMode } from '../parsers/location'

describe('Google directions transport modes', () => {
  it.each([
    ['!3e0', 'car'],
    ['!3e1', 'bike'],
    ['!3e2', 'foot'],
    ['!3e3!5i2', 'transit'],
    ['?travelmode=driving', 'car'],
    ['?travelmode=walking', 'foot'],
    ['?travelmode=bicycling', 'bike'],
    ['?travelmode=transit', 'transit'],
  ])('imports %s as %s without leaving an empty path label', async (suffix, mode) => {
    const url = `https://www.google.com/maps/dir/25.151367,121.545997/25.0842798,121.5249762/data=${suffix}`
    const activity = parseActivitiesFromMarkdown(`* **14:25 - 15:15** — Возвращение автобусом:
    * Ожидание и поездка.
    * _Путь до Jiantan_: [Google Maps: Yangmingshan Bus Terminal → Jiantan Station](${url})`)[0]
    const result = await enrichActivityWithMediaAndLocation(activity, new Map(), null, null, new Map(), new Map(), { geocode: false, uploadImages: false })
    const geo = result.sections?.find(section => section.type === 'geolocation')
    assert(geo)
    expect(geo.routes).toHaveLength(1)
    expect(geo.routes[0].transportMode).toBe(mode as 'foot' | 'bike' | 'car' | 'transit')
    expect(geo.routes[0].points[0].externalUrl).toBe(url)
    const descriptions = result.sections?.filter(section => section.type === 'description') ?? []
    expect(descriptions.map(section => section.text).join('')).toBe('Ожидание и поездка.')
  })

  it('keeps cable stations in order instead of routing on roads', async () => {
    const activity = parseActivitiesFromMarkdown(`* **10:00 - 10:10** — Наклонный лифт вверх:
    * _Маршрут на карте (канатный транспорт)_: [Google Maps: A → B → C](https://www.google.com/maps/dir/5,100/5.1,100.1/5.2,100.2/?travelmode=walking)<iframe src="https://maps.google.com/maps?q=5.2,100.2&output=embed"></iframe>`)[0]
    const result = await enrichActivityWithMediaAndLocation(activity, new Map(), null, null, new Map(), new Map(), { geocode: false })
    expect(result.tag).toBe('transport')
    const geo = result.sections?.find(section => section.type === 'geolocation')
    assert(geo)
    expect(geo.points).toHaveLength(0)
    expect(geo.routes[0]).toMatchObject({ transportMode: 'cable', isDirect: true, geometry: [[100, 5], [100.1, 5.1], [100.2, 5.2]] })
  })

  it('gives the explicit query mode priority and ignores map-layer markers', () => {
    expect(extractRouteTransportMode('https://www.google.com/maps/dir/A/B/data=!3e2?travelmode=driving')).toBe('car')
    expect(extractRouteTransportMode('https://www.google.com/maps/dir/A/B/am=t/data=!1e3')).toBeUndefined()
  })
})

describe('train booking attachment', () => {
  it.each([
    ['09:59 - 11:22', 'Поезд №270 Taipei ➔ Jiaoxi', true],
    ['11:22 - 11:32', 'Пешком №270 до отеля', false],
    ['10:00 - 11:00', 'Прогулка [карта](https://maps.google.com/24.8270432)', false],
    ['10:00 - 11:00', 'Поезд №1270', false],
    ['09:59 - 11:22', 'Поезд TRA Taipei ➔ Jiaoxi', true],
  ])('%s %s attaches=%s', async (time, title, attached) => {
    const activity = parseActivitiesFromMarkdown(`* **${time}** — ${title}:\n    * Контекст поездки.`)[0]
    const result = await enrichActivityWithMediaAndLocation(activity, new Map(), null, null, new Map(), new Map(), {
      geocode: false,
      uploadImages: false,
      dayDate: '2026-11-10',
      bookings: [{ id: 'train', icon: 'mdi:train', title: 'Taipei → Jiaoxi', type: 'train', data: {
        trainNumber: '270',
        departureStation: 'Taipei',
        arrivalStation: 'Jiaoxi',
        departureDateTime: '2026-11-10T09:59',
        arrivalDateTime: '2026-11-10T11:22',
      } }],
    })
    expect(result.sections?.some(section => section.type === 'booking')).toBe(attached)
  })
})

it('не привязывает старое пешее бронирование к другим пешим переходам', async () => {
  const activity = parseActivitiesFromMarkdown('* **10:30 - 10:35** — Пеший переход от MRT к храму Луншань:\n    * От станции идите пешком к храму.')[0]
  const result = await enrichActivityWithMediaAndLocation(activity, new Map(), null, null, new Map(), new Map(), {
    geocode: false,
    uploadImages: false,
    dayDate: '2026-11-06',
    bookings: [{ id: 'walk', type: 'other', icon: 'mdi:walk', title: 'Xin Zuoying → THSR Zuoying', data: {
      name: 'Пеший переход',
      kind: 'pedestrian',
      startDateTime: '2026-11-21',
    } }],
  })
  expect(result.sections?.some(section => section.type === 'booking')).toBe(false)
})

it('prioritizes explicit route labels and scopes them to each link', () => {
  const text = '_Маршрут на карте (автобус)_: [BRT](https://example.com/bus)\n_Маршрут на карте (пешком)_: [Walk](https://example.com/walk)'
  expect(extractLabeledRouteMode(text, 'https://example.com/bus')).toBe('transit')
  expect(extractLabeledRouteMode(text, 'https://example.com/walk')).toBe('foot')
  expect(extractLabeledRouteMode(text, 'https://example.com/other')).toBeUndefined()
})

it('removes only the transit route duplicated by a metro block', async () => {
  const activity = parseActivitiesFromMarkdown([
    '* **11:00 - 11:30** — MRT Bugis → Downtown:',
    '    * _Маршрут на карте (пешком)_: [Google Maps: Hotel → Bugis](https://www.google.com/maps/dir/1.30,103.84/1.31,103.85/data=!3e2)',
    '    * _Маршрут на карте (общественный транспорт)_: [Google Maps: Bugis → Downtown](https://www.google.com/maps/dir/1.31,103.85/1.32,103.86/data=!3e3)',
    '    * _Маршрут на карте (автобус)_: [Google Maps: Downtown → Hotel](https://www.google.com/maps/dir/1.32,103.86/1.30,103.84/data=!3e3)',
    '',
    '```transport',
    'type: metro',
    'routes:',
    '  - from: "Bugis (DT14)"',
    '    to: "Downtown (DT17)"',
    '    line: "Downtown Line"',
    '    code: "DT"',
    '```',
  ].join('\n'))[0]
  const result = await enrichActivityWithMediaAndLocation(activity, new Map(), null, null, new Map(), new Map(), { geocode: false, uploadImages: false })
  const geo = result.sections?.find(section => section.type === 'geolocation')
  assert(geo)
  expect(geo.points).toHaveLength(0)
  expect(geo.routes.map(route => route.title)).toEqual(['Hotel → Bugis', 'Downtown → Hotel'])
  expect(geo.routes.map(route => route.transportMode)).toEqual(['foot', 'transit'])
  expect(result.sections?.some(section => section.type === 'metro')).toBe(true)
})

it('drops only the unresolved walk’s lone metro station marker', () => {
  const activity = parseActivitiesFromMarkdown([
    '* **11:00 - 11:30** — MRT Bugis → Downtown:',
    '    * Вход E.',
    '',
    '```transport',
    'type: metro',
    'routes:',
    '  - from: "Bugis (DT14)"',
    '    to: "Downtown (DT17)"',
    '    line: "Downtown Line"',
    '    code: "DT"',
    '```',
  ].join('\n'))[0]!
  const station = {
    id: 'exit',
    type: 'poi' as const,
    address: 'Bugis MRT Station Exit E, Singapore',
    coordinates: [103.85, 1.3] as [number, number],
    externalUrl: 'https://www.google.com/maps/dir/Hotel/Bugis/data=!3e2',
  }
  expect(makeMapSection(activity, [station], [])).toBeNull()
  const explicit = { ...station, externalUrl: 'https://maps.google.com/?q=Bugis' }
  expect(makeMapSection(activity, [station, explicit], [])?.points).toEqual([explicit])
})

import type { Booking } from '../types'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'bun:test'
import { parseFlightsMarkdown } from '../parsers/booking'
import { resolveValidationScopeContext, validateObsidianVault } from '../validator'

const flightFile = `# ✈️ Авиаперелёты

## 🛫 1. Перелет туда: Москва ➔ Сингапур

| Маршрут | Перевозчик | Отправление | Прибытие | В пути |
| --- | --- | --- | --- | ---: |
| **Москва (SVO C) ➔ Чэнду ➔ Сингапур (SIN T2)** | Sichuan Airlines | 31 дек 2026, 21:55 МСК | 2 янв 2027, 00:10 SGT (+2 дня) | 21 ч 15 мин |

## 🛫 2. Перелет: Сингапур ➔ Куала-Лумпур

| Сегмент | Рейс | Отправление | Прибытие | В пути |
| --- | --- | --- | --- | ---: |
| **Сингапур (SIN) ➔ Куала-Лумпур (KUL)** | Batik Air Malaysia | 5 янв 10:20 | 5 янв 11:20 | 1 ч |
`

const temporaryDirectories: string[] = []

function temporaryDirectory(prefix: string): string {
  const directory = mkdtempSync(join(tmpdir(), prefix))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0))
    rmSync(directory, { recursive: true, force: true })
})

function flightSegments(flights: Booking[]) {
  return flights
    .filter(flight => flight.type === 'flight')
    .map(flight => flight.data.segments.map(segment => ({
      departureCity: segment.departureCity,
      arrivalCity: segment.arrivalCity,
      departureDateTime: segment.departureDateTime,
      arrivalDateTime: segment.arrivalDateTime,
    })))
}

it('сохраняет местные часы и определяет пояс каждого конца перелёта через SIN, PEN и KUL', () => {
  const flights = parseFlightsMarkdown(`
## Перелет: Чэнду ➔ Сингапур ➔ Пенанг
| Маршрут | Рейс | Отправление | Прибытие | В пути |
| --- | --- | --- | --- | --- |
| Чэнду (TFU T1) ➔ Сингапур (SIN T2) | 3U3919 | 1 янв 19:05 | 2 янв 00:10 | 5 ч 05 мин |
| Сингапур (SIN T4) ➔ Bayan Lepas (PEN I) | AK1720 | 5 янв 11:45 | 5 янв 13:00 | 1 ч 15 мин |
| Куала-Лумпур (KUL T1) ➔ Доха (DOH) | QR853 | 23 янв 19:55 | 23 янв 22:40 | 7 ч 45 мин |
`, '2026-12-30', '2027-01-25')
  expect(flights[0]).toMatchObject({
    type: 'flight',
    data: {
      segments: [
        { departureTimeZone: '+08:00', arrivalTimeZone: '+08:00', arrivalDateTime: '2027-01-02T00:10:00' },
        { departureTimeZone: '+08:00', arrivalTimeZone: '+08:00' },
        { departureTimeZone: '+08:00', arrivalTimeZone: '+03:00', departureDateTime: '2027-01-23T19:55:00' },
      ],
    },
  })
})

it('использует название города при отсутствии IATA и не ищет SIN внутри слова', () => {
  const flights = parseFlightsMarkdown(`
## Перелет: Сингапур ➔ Доха
| Маршрут | Рейс | Отправление | Прибытие |
| --- | --- | --- | --- |
| Сингапур ➔ Доха | Тест | 5 янв 02:00 | 5 янв 05:00 |
| Тестовый пункт (SINX) ➔ Куала-Лумпур | Тест | 6 янв 08:00 | 7 янв 05:00 |
`, '2027-01-01')
  expect(flights[0]).toMatchObject({
    data: {
      segments: [
        { departureTimeZone: '+08:00', arrivalTimeZone: '+03:00' },
        { departureTimeZone: '+03:00', arrivalTimeZone: '+08:00' },
      ],
    },
  })
})

it('сохраняет местные часы перелётов между Москвой и Владивостоком', () => {
  const flights = parseFlightsMarkdown(`
## Перелет туда: Москва ➔ Владивосток
| Маршрут | Рейс | Отправление | Прибытие |
| --- | --- | --- | --- |
| Москва (SVO) ➔ Владивосток (VVO) | SU1702 | 4 сен 20:30 | 5 сен 11:50 |

## Перелет обратно: Владивосток ➔ Москва
| Маршрут | Рейс | Отправление | Прибытие |
| --- | --- | --- | --- |
| Владивосток (VVO) ➔ Москва (SVO) | SU1703 | 11 сен 13:50 | 11 сен 15:45 |
`, '2027-09-05', '2027-09-11')

  expect(flights).toHaveLength(2)
  expect(flights[0]).toMatchObject({ data: { segments: [{
    departureDateTime: '2027-09-04T20:30:00',
    departureTimeZone: '+03:00',
    arrivalDateTime: '2027-09-05T11:50:00',
    arrivalTimeZone: '+10:00',
  }] } })
  expect(flights[1]).toMatchObject({ data: { segments: [{
    departureDateTime: '2027-09-11T13:50:00',
    departureTimeZone: '+10:00',
    arrivalDateTime: '2027-09-11T15:45:00',
    arrivalTimeZone: '+03:00',
  }] } })
})

describe('Flight parser · даты через Новый год', () => {
  it('ставит следующий год на даты после 31 декабря', () => {
    const flights = parseFlightsMarkdown(flightFile, '2026-12-31', '2027-01-23')

    expect(flights).toHaveLength(2)
    expect(flightSegments(flights)).toEqual([
      [{
        departureCity: 'Москва',
        arrivalCity: 'Сингапур',
        departureDateTime: '2026-12-31T21:55:00',
        arrivalDateTime: '2027-01-02T00:10:00',
      }],
      [{
        departureCity: 'Сингапур',
        arrivalCity: 'Куала-Лумпур',
        departureDateTime: '2027-01-05T10:20:00',
        arrivalDateTime: '2027-01-05T11:20:00',
      }],
    ])
  })

  it('разрешает год от старта поездки, если конец маршрута не передан', () => {
    const flights = parseFlightsMarkdown(flightFile, '2026-12-31')

    expect(flightSegments(flights)[1]).toEqual([{
      departureCity: 'Сингапур',
      arrivalCity: 'Куала-Лумпур',
      departureDateTime: '2027-01-05T10:20:00',
      arrivalDateTime: '2027-01-05T11:20:00',
    }])
  })

  it('не теряет перелёт с пересадкой, записанный одной строкой', () => {
    const [flight] = parseFlightsMarkdown(flightFile, '2026-12-31', '2027-01-23')

    expect(flight.title).toBe('Москва - Сингапур')
    expect(flight.data.notes).toContain('Москва ➔ Чэнду ➔ Сингапур')
  })

  it('не считает даты бронирований вне маршрута, когда поездка пересекает Новый год', () => {
    const directory = temporaryDirectory('-- New-year-trip-')
    mkdirSync(join(directory, '02 - Маршрутный план'))
    mkdirSync(join(directory, '03 - Бронирования'))
    writeFileSync(join(directory, 'New year trip.md'), '---\nstartDate: 2026-12-31\nendDate: 2027-01-23\n---\n# New year trip\n\n## 📝 Краткое описание\n\nОписание тестовой поездки.\n')
    writeFileSync(join(directory, '02 - Маршрутный план', '01 City.md'), '* **09:00 - 10:00** — **Walk**:\n  * Description')
    writeFileSync(join(directory, '03 - Бронирования', 'Авиаперелеты.md'), flightFile)

    const report = validateObsidianVault(resolveValidationScopeContext(directory), '2026-12-31')
    const bookingErrors = report.issues.filter(issue => issue.severity === 'error' && issue.category === 'bookings')

    expect(bookingErrors).toEqual([])
  })
})

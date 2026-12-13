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

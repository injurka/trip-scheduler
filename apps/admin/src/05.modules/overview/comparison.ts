import { ms, num } from '~/01.shared/lib/format'

export function duration(value: number | null) {
  if (value === null || value < 60_000)
    return ms(value)
  const seconds = Math.round(value / 1000)
  return `${Math.floor(seconds / 60)} мин ${seconds % 60} с`
}

export function comparison(current: number | null, base: number | null, format = (n: number) => num(n), smallerIsBetter = false) {
  if (base === null)
    return { label: 'Без замеров ранее', change: '—' }

  const label = `Было ${format(base)}`
  if (current === null)
    return { label, change: '—' }
  if (current === base)
    return { label, change: '0%' }
  const tone = (current > base) !== smallerIsBetter ? 'positive' as const : 'negative' as const
  const difference = current - base
  const sign = difference > 0 ? '+' : '−'
  const change = base ? `${sign}${num(Math.abs(difference / base) * 100)}%` : `+${format(current)}`
  return { label, change, tone }
}

export function periodCaption(from: string, to: string) {
  const format = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`
  const days = from.slice(0, 10) === to.slice(0, 10) ? format(from) : `${format(from)} – ${format(to)}`
  return to.slice(11, 16) === '23:59' ? days : `${days} до ${to.slice(11, 16)}`
}

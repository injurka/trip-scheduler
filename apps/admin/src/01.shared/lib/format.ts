const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
export const num = (value: number) => number.format(value)
export const pct = (value: number, total: number) => total ? `${num(value / total * 100)}%` : '—'
export const ms = (value: number | null) => value === null ? '—' : value < 1000 ? `${num(value)} мс` : `${num(value / 1000)} с`
export function size(bytes: number | null) {
  if (bytes === null)
    return '—'
  const units = ['Б', 'КиБ', 'МиБ', 'ГиБ', 'ТиБ']
  let order = 0
  while (bytes >= 1024 && order < units.length - 1) {
    bytes /= 1024
    order++
  }
  return `${num(bytes)} ${units[order]}`
}

export function date(value: string) {
  const d = new Date(value).toISOString()
  return `${d.slice(8, 10)}.${d.slice(5, 7)} ${d.slice(11, 19)}`
}

const dollars = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6 })

export function usd(value: number | null) {
  if (value === null)
    return '—'
  return value > 0 && value < 0.000001 ? `< ${dollars.format(0.000001)}` : dollars.format(value)
}

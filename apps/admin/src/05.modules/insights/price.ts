const dollars = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6 })

export function usd(value: number | null) {
  if (value === null)
    return '—'
  return value > 0 && value < 0.000001 ? `< ${dollars.format(0.000001)}` : dollars.format(value)
}

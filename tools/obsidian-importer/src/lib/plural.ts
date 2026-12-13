/**
 * Русская форма существительного для числительного.
 * `plural(32, 'статья', 'статьи', 'статей')` → `'статьи'`.
 */
export function plural(count: number, one: string, few: string, many: string): string {
  const rule = new Intl.PluralRules('ru-RU').select(Math.abs(count))
  if (rule === 'one')
    return one
  if (rule === 'few')
    return few
  return many
}

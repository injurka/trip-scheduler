export const META_KIND_LIMIT = 64

// Also used when opening trips imported before day.meta had semantic types.
export function inferMetaKind(title: string): string | undefined {
  if (/фокус дня|\bHUD\b/i.test(title))
    return 'focus'
  if (/^финансовые затраты|^расходы на день/i.test(title))
    return 'finance'
  if (/^документы(?:\s|$)/i.test(title))
    return 'documents'
  if (/^безопасность/i.test(title))
    return 'safety'
  return undefined
}

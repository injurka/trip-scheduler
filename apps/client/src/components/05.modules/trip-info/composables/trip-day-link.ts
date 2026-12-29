// The importer stores the frontmatter title, which may differ from the note filename.
export function tripDayQuery(title: string, days: readonly { id: string }[]) {
  const explicit = title.match(/^(?:день|day|[дd])\s*(\d{1,3})(?=$|[\s:–—-])/i)
  const numbered = title.match(/^(\d{1,3})(?:$|\s+(?:\S.*)?\((?:пн|вт|ср|чт|пт|сб|вс)\))/i)
  const number = explicit?.[1] ?? numbered?.[1]
  const day = number && days[Number(number) - 1]

  return day ? { day: day.id, view: 'plan' } : undefined
}

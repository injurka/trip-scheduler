function escapeText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

// Only handle plain timelines. Leave directives, sections and markup to Mermaid.
function parseTimeline(code: string) {
  const lines = code.split('\n').map(line => line.trim()).filter(Boolean)

  if (lines.shift() !== 'timeline' || /%%|[<>;]|^\s*section\b/im.test(code))
    return

  const title = lines[0]?.startsWith('title ') ? lines.shift()!.slice(6).trim() : ''
  const entries = lines.map(line => line.split(/\s*:\s*/))

  if (!entries.length || entries.some(parts => parts.length < 2 || parts.some(part => !part)))
    return

  return { title, entries }
}

export function renderTimeline(code: string): string | undefined {
  const parsed = parseTimeline(code)

  if (!parsed)
    return

  const { title, entries } = parsed
  const ctx = document.createElement('canvas').getContext('2d')

  if (!ctx)
    return

  ctx.font = '600 15px Rubik, sans-serif'
  const measure = (text: string) => Math.ceil(ctx.measureText(text).width)
  let x = 12
  const top = title ? 64 : 24
  let height = 0

  const cards = entries.map(([date, ...events]) => {
    const width = Math.max(164, measure(date) + 40, ...events.map(event => Math.min(290, measure(event) + 40)))
    let y = 30
    let body = ''

    for (const event of events) {
      y += 8
      let line = ''

      for (const word of event.split(/\s+/)) {
        if (measure(word) > width - 32)
          return undefined

        if (line && measure(`${line} ${word}`) > width - 32) {
          body += `<text x="16" y="${y += 21}">${escapeText(line)}</text>`
          line = ''
        }

        line = line ? `${line} ${word}` : word
      }

      body += `<text x="16" y="${y += 21}">${escapeText(line)}</text>`
    }

    const card = `<g transform="translate(${x} ${top})">
      <circle cx="18" cy="-12" r="5" fill="var(--fg-accent-color)"/>
      <rect width="${width}" height="${y + 18}" rx="12" fill="var(--bg-secondary-color)" stroke="var(--border-primary-color)"/>
      <text x="16" y="27" font-weight="600" fill="var(--fg-accent-color)">${escapeText(date)}</text>
      ${body}</g>`
    x += width + 14
    height = Math.max(height, top + y + 30)

    return card
  })

  if (cards.includes(undefined))
    return

  const width = Math.max(x, measure(title) + 40)

  return `<svg xmlns="http://www.w3.org/2000/svg" class="trip-timeline" role="img" aria-label="${escapeText(title || 'Timeline')}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Rubik, sans-serif" font-size="15" fill="var(--fg-primary-color)">
    ${title ? `<text x="12" y="28" font-weight="600">${escapeText(title)}</text>` : ''}
    <path d="M12 ${top - 12} H${x - 14}" stroke="var(--border-primary-color)" stroke-width="2"/>
    ${cards.join('')}</svg>`
}

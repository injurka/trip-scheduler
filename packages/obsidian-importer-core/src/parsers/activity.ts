import type { ActivityPayload } from '../types'
import { stableId } from '../lib/stable-id'
import { extractTransportBlocks } from './transport'

// Keep URLs, gallery data and map labels out of the lexical classifier.
function narrativeText(content: string): string {
  return content
    .replace(/^\s*\x60{3}gallery\s*$[\s\S]*?^\s*\x60{3}\s*$/gm, '')
    .replace(/^.*(?:_Маршрут на карте|_Ссылка на локацию_|_Хайкинг-трек_).*$/gim, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>|https?:\/\/\S+/gi, '')
}

export function explicitActivityTag(title: string): ActivityPayload['tag'] | undefined {
  const action = title.replace(/^[^\p{L}\d]+/u, '')
  if (/^(?:пешком|прогулка|пеший переход|хайкинг)(?:\s|$)/i.test(action))
    return 'walk'
  if (/^(?:поезд|метро|автобус|трамвай|синкансэн|фуникул[её]р|наклонный лифт|канатный транспорт|подъ[её]мник|круиз|канатная дорога|перел[её]т|прил[её]т|трансфер)(?:\s|$)/i.test(action))
    return 'transport'
  if (/^(?:завтрак|обед|ужин|кофе)(?:\s|$)/i.test(action) && !/\sи\s/i.test(action))
    return 'food'
}

export function inferActivityTag(title: string, content: string): ActivityPayload['tag'] {
  const action = explicitActivityTag(title)
  if (action)
    return action
  const heading = classifyText(title.toLowerCase())
  if (heading !== 'activity')
    return heading
  if (/_Маршрут на карте \(пешком\)_|_Хайкинг-трек_/.test(content) && !/travelmode=(?:transit|driving|bicycling)/i.test(content))
    return 'walk'
  return classifyText(narrativeText(content).toLowerCase())
}

function classifyText(text: string): ActivityPayload['tag'] {
  if (/перел[её]т|аэропорт|авиа|вылет|прил[её]т|klia|рейс|поезд|метро|mrt|thsr|\btra\b|трансфер|экспресс|такси|grab|uber|автобус|паром|шаттл|канатная дорога|фуникул[её]р|наклонный лифт|gondola|поездка|дорог/.test(text)) {
    return 'transport'
  }
  if (/завтрак|обед|ужин|стритфуд|еда|кулинар|лапша|(?:^|\s)рис(?:\s|$)|наси лемак|дамплинг|сяолонгбао|кофе|чай|дегустация|ресторан|кафе|бистро|рынок|на ночном рынке|ночной рынок|(?:^|\s)бар(?:\s|$)|коктейль|пиво|мороженое/.test(text)) {
    return 'food'
  }
  if (/прогулка|хайкинг|пешком|подъем|треккинг|набережная|аллея|переход|тропа|велопрогулка|велосипед/.test(text)) {
    return 'walk'
  }
  if (/храм|пещеры|башни|небоскреб|мемориал|площадь|музей|дворец|смотровая|парк|заповедник|водопад|ущелье|пагода|достопримечательность|форт|панора/i.test(text)) {
    return 'attraction'
  }
  if (/отель|заселение|бассейн|пляж|отдых|душ|переодевание|акклиматизация|релакс|купание|источники|спа/.test(text)) {
    return 'relax'
  }

  return 'activity'
}

export function normalizeIframeLineBreaks(markdown: string): string {
  if (!markdown)
    return ''

  return markdown.replace(/^([ \t]*)(?:([*+-]\s+))?(.*?)(\s*<iframe\b[^>]*>.*?<\/iframe>)/gmi, (_match, baseIndent, listBullet, linePrefix, iframe) => {
    const trimmedPrefix = linePrefix ? linePrefix.trim() : ''
    const trimmedIframe = iframe ? iframe.trim() : ''
    if (!trimmedPrefix) {
      return `${baseIndent || ''}${listBullet || ''}${trimmedIframe}`
    }
    if (listBullet) {
      const continuationIndent = `${baseIndent || ''}    `
      return `${baseIndent || ''}${listBullet}${trimmedPrefix}\n${continuationIndent}${trimmedIframe}`
    }
    return `${baseIndent || ''}${trimmedPrefix}\n\n${trimmedIframe}`
  })
}

export function normalizeMarkdownIndentation(text: string): string {
  if (!text)
    return ''

  const formattedText = normalizeIframeLineBreaks(text)
  const lines = formattedText.split('\n')
  const resultLines: string[] = []
  let currentBlock: string[] = []

  function flushBlock() {
    if (currentBlock.length === 0)
      return

    const nonEmpty = currentBlock.filter(l => l.trim().length > 0)
    if (nonEmpty.length > 0) {
      let minIndent = Number.POSITIVE_INFINITY
      for (const line of nonEmpty) {
        const m = line.match(/^[ \t]*/)
        const len = m ? m[0].length : 0
        if (len < minIndent)
          minIndent = len
      }
      if (minIndent > 0 && minIndent !== Number.POSITIVE_INFINITY) {
        for (const line of currentBlock) {
          resultLines.push(line.length >= minIndent ? line.slice(minIndent) : line.trimStart())
        }
        currentBlock = []
        return
      }
    }

    for (const line of currentBlock) {
      resultLines.push(line)
    }
    currentBlock = []
  }

  let fenceMarker: string | null = null
  for (const line of lines) {
    const fenceMatch = line.match(/^(`{3,}|~{3,})(.*)$/)
    if (fenceMarker) {
      resultLines.push(line)
      if (fenceMatch
        && fenceMatch[1][0] === fenceMarker[0]
        && fenceMatch[1].length >= fenceMarker.length
        && !fenceMatch[2].trim()) {
        fenceMarker = null
      }
      continue
    }
    if (fenceMatch) {
      flushBlock()
      resultLines.push(line)
      fenceMarker = fenceMatch[1]
      continue
    }

    if (line.trim().startsWith('>')) {
      flushBlock()
      resultLines.push(line.trim())
    }
    else if (line.trim() === '') {
      flushBlock()
      resultLines.push('')
    }
    else {
      currentBlock.push(line)
    }
  }
  flushBlock()

  return resultLines.join('\n').trim()
}

export function dedentText(text: string): string {
  return normalizeMarkdownIndentation(text)
}

export function stripFrontmatter(markdown: string): string {
  if (!markdown)
    return ''
  return markdown.replace(/^---\s*\r?\n[\s\S]*?\r?\n---(?:\s*\r?\n|$)/, '')
}

export function parseActivitiesFromMarkdown(dayContent: string): ActivityPayload[] {
  const activities: ActivityPayload[] = []
  const cleanContent = stripFrontmatter(dayContent)
  const lines = cleanContent.split('\n')

  const timeRegex = /^[*-]\s*\*\*(\d{1,2}:\d{2})\+?\s*(?:[-–—]\s*(\d{1,2}:\d{2}))?\+?\*\*\s*(?:[-–—:]\s*)?(.*)$/

  let currentActivity: {
    startTime: string
    endTime: string
    title: string
    lines: string[]
  } | null = null

  function finishCurrentActivity() {
    if (!currentActivity)
      return

    const normalizedActivityText = normalizeMarkdownIndentation(currentActivity.lines.join('\n'))
    const activityKey = currentActivity.startTime
    const transport = extractTransportBlocks(normalizedActivityText)
    const sectionText = normalizeMarkdownIndentation(transport.text)
    const cleanTitle = currentActivity.title
      .replace(/^[—–-]\s*/, '')
      .replace(/\s*[—–-]$/, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/:\s*$/, '')
      .trim() || 'Активность'

    const hasTransportBlocks = transport.blocks.length > 0
    const tag = hasTransportBlocks ? 'transport' : inferActivityTag(cleanTitle, sectionText)

    const sections: ActivityPayload['sections'] = []
    if (sectionText) {
      sections.push({
        id: stableId('activity-section', activityKey, 'description', 0),
        type: 'description',
        text: sectionText,
      })
    }
    transport.blocks
      .filter(block => block.type === 'metro')
      .forEach((block, sectionIndex) => {
        sections.push({
          id: stableId('activity-section', activityKey, 'metro', sectionIndex),
          type: 'metro',
          title: block.title,
          mode: 'free',
          systemId: null,
          showMap: block.showMap,
          rides: block.routes.map((route, rideIndex) => ({
            id: stableId('metro-ride', activityKey, 'transport', sectionIndex, rideIndex, route.from, route.to, route.route),
            startStation: route.from,
            endStation: route.to,
            lineName: route.route,
            lineNumber: route.code,
            lineColor: route.color,
            direction: route.direction,
            stops: route.stops,
            startStationId: null,
            endStationId: null,
            lineId: null,
          })),
        })
      })

    transport.blocks
      .filter(block => block.type === 'bus')
      .forEach((block, sectionIndex) => {
        sections.push({
          id: stableId('activity-section', activityKey, 'bus', sectionIndex),
          type: 'bus',
          title: block.title,
          rides: block.routes.map((route, rideIndex) => ({
            id: stableId('bus-ride', activityKey, 'transport', sectionIndex, rideIndex, route.from, route.to, route.route),
            from: route.from,
            to: route.to,
            route: route.route,
            code: route.code,
            color: route.color,
            operator: route.operator,
            direction: route.direction,
            stops: route.stops,
            walk: route.walk,
            links: route.links,
          })),
        })
      })

    activities.push({
      startTime: currentActivity.startTime,
      endTime: currentActivity.endTime,
      title: cleanTitle,
      tag,
      sections,
    })

    currentActivity = null
  }

  // Find where financial section starts so we don't parse beyond it
  let finIndex = lines.length
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s*(?:💰\s*)?Финансовые затраты/i.test(lines[i])) {
      finIndex = i
      break
    }
  }

  for (let i = 0; i < finIndex; i++) {
    const line = lines[i]
    const match = line.match(timeRegex)

    if (match) {
      finishCurrentActivity()

      const startTime = match[1].padStart(5, '0')
      let endTime = match[2] ? match[2].padStart(5, '0') : ''

      if (!endTime) {
        const [h, m] = startTime.split(':').map(Number)
        const nextHour = (h + 1) % 24
        endTime = `${String(nextHour).padStart(2, '0')}:${String(m).padStart(2, '0')}`
      }

      const title = match[3]?.trim() || ''

      currentActivity = {
        startTime,
        endTime,
        title,
        lines: [],
      }
    }
    else if (currentActivity) {
      if (line.startsWith('## ') || line.startsWith('# ')) {
        finishCurrentActivity()
      }
      else if (line.trim() === '---') {
        finishCurrentActivity()
      }
      else if (line.startsWith('### ') && !line.includes('Важная подготовка')) {
        finishCurrentActivity()
      }
      else {
        currentActivity.lines.push(line)
      }
    }
  }

  finishCurrentActivity()

  // Fallback: If no time-based activities found, check for ### Part sections
  if (activities.length === 0) {
    let partIndex = 0
    for (let i = 0; i < finIndex; i++) {
      const line = lines[i]
      if (line.startsWith('### ') && !line.includes('Важная подготовка')) {
        const title = line.replace(/^###\s*/, '').replace(/^[^\wА-Яа-яёЁ]+/, '').trim()
        const startH = 9 + partIndex * 3
        const endH = startH + 2
        const startTime = `${String(startH).padStart(2, '0')}:00`
        const endTime = `${String(endH).padStart(2, '0')}:00`
        partIndex++

        activities.push({
          startTime,
          endTime,
          title: title || `Часть ${partIndex}`,
          tag: inferActivityTag(title, ''),
          sections: [],
        })
      }
    }
  }

  return activities
}

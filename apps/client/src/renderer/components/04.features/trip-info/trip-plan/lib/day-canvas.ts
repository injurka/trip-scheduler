import type { Token } from 'marked'
import type { ActivitySectionGallery, ActivitySectionMetro } from '~/shared/types/models/activity'
import { parseTransportBlock } from '@injurka/obsidian-importer-core/parsers/transport'
import { marked } from 'marked'

type CanvasBlock = { type: 'markdown', text: string } | ActivitySectionGallery | ActivitySectionMetro

function metroBlock(source: string, id: string, sections: ActivitySectionMetro[]): ActivitySectionMetro | undefined {
  const block = parseTransportBlock(source)

  if (block?.type !== 'metro')
    return

  // Imported city sections carry station IDs and map geometry references.
  const normalize = (station: string) => station.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase()
  const city = sections.find(section => section.mode === 'city'
    && section.rides.length === block.routes.length
    && block.routes.every((route, index) => {
      const ride = section.rides[index]!

      return normalize(ride.startStation) === normalize(route.from) && normalize(ride.endStation) === normalize(route.to)
    }))

  if (city)
    return { ...city, title: block.title, showMap: block.showMap }

  return {
    id,
    type: 'metro',
    title: block.title,
    mode: 'free',
    systemId: null,
    showMap: block.showMap,
    rides: block.routes.map((route, index) => ({
      id: `${id}-${index}`,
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
  }
}

function imageUrls(token: Token): string[] {
  const urls: string[] = []

  if (token.type !== 'paragraph')
    return urls

  for (const item of token.tokens ?? []) {
    if (!item.raw.trim())
      continue

    if (item.type !== 'image' || !/^(?:trips\/|https?:\/\/)/i.test(item.href))
      return []

    urls.push(item.href)
  }

  return urls
}

export function dayCanvasBlocks(markdown: string, metro: ActivitySectionMetro[]): CanvasBlock[] {
  const blocks: CanvasBlock[] = []
  let text = ''

  function flush() {
    if (text.trim())
      blocks.push({ type: 'markdown', text })

    text = ''
  }

  for (const token of marked.lexer(markdown)) {
    if (token.type === 'code' && token.lang?.toLowerCase() === 'transport') {
      const section = metroBlock(token.text, `metro-${blocks.length}`, metro)

      if (section) {
        flush()
        blocks.push(section)
        continue
      }
    }

    const urls = imageUrls(token)

    if (urls.length) {
      flush()
      const previous = blocks.at(-1)

      if (previous?.type === 'gallery')
        previous.imageUrls.push(...urls)
      else
        blocks.push({ id: `gallery-${blocks.length}`, type: 'gallery', imageUrls: urls })

      continue
    }

    text += token.raw
  }

  flush()

  return blocks
}

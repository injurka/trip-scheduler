import type { InjectionKey } from 'vue'

export type NoteLinkResolver = (title: string) => { href: string, navigate: () => void } | undefined
export const noteLinkResolverKey: InjectionKey<NoteLinkResolver> = Symbol('noteLinkResolver')

export const obsidianLinkPattern = /(?<!!)\[\[([^[\]|\r\n]+)(?:\|([^[\]\r\n]*))?\]\]/g

// Keep the original Markdown for editing and only change visible prose.
export function displayObsidianLabels(body: HTMLElement, resolve?: NoteLinkResolver) {
  const doc = body.ownerDocument
  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeValue?.includes('[[') && !node.parentElement?.closest('pre, code, a, kbd, samp'))
      nodes.push(node as Text)
  }

  for (const node of nodes) {
    const fragment = doc.createDocumentFragment()
    let offset = 0

    for (const match of node.data.matchAll(obsidianLinkPattern)) {
      fragment.append(node.data.slice(offset, match.index), renderNote(doc, match, resolve))
      offset = match.index + match[0].length
    }

    if (offset) {
      fragment.append(node.data.slice(offset))
      node.replaceWith(fragment)
    }
  }
}

export function renderNote(doc: Document, match: RegExpMatchArray, resolve?: NoteLinkResolver) {
  const target = match[1]!.trim()
  const title = target.split('#')[0]!.split('/').pop()!.trim().replace(/\.md$/i, '')
  const label = match[2]?.trim() || title || target.replace(/^#/, '') || match[0]
  const link = title && resolve?.(title)

  if (!link)
    return label

  const anchor = doc.createElement('a')
  anchor.href = link.href
  anchor.dataset.noteTitle = title
  anchor.textContent = label

  return anchor
}

function isPlainClick(event: MouseEvent) {
  return !event.defaultPrevented && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
}

export function followNoteLink(event: MouseEvent, resolve?: NoteLinkResolver) {
  if (!resolve || !isPlainClick(event))
    return

  const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-note-title]') : null
  const link = anchor?.dataset.noteTitle && resolve(anchor.dataset.noteTitle)

  if (!link || link.href !== anchor?.getAttribute('href'))
    return

  event.preventDefault()
  event.stopPropagation()
  link.navigate()
}

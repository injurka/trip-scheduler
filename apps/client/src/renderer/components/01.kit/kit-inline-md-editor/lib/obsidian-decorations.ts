import type { Node } from '@milkdown/kit/prose/model'
import type { NoteLinkResolver } from '../../kit-markdown-viewer/ui/obsidian-links'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import { obsidianLinkPattern, renderNote } from '../../kit-markdown-viewer/ui/obsidian-links'

// Keep the Markdown in the document so switching to edit mode is lossless.
export function noteDecorations(doc: Node, resolve: NoteLinkResolver) {
  const decorations: Decoration[] = []
  doc.descendants((node, pos) => {
    if (node.type.spec.code)
      return false

    if (!node.isText || node.marks.some(mark => ['inlineCode', 'link'].includes(mark.type.name)))
      return

    for (const match of node.textContent.matchAll(obsidianLinkPattern)) {
      const start = pos + match.index
      decorations.push(Decoration.inline(start, start + match[0].length, { class: 'obsidian-source' }))
      decorations.push(Decoration.widget(start, () => {
        const label = renderNote(document, match, resolve)

        if (typeof label !== 'string')
          return label

        const span = document.createElement('span')
        span.textContent = label

        return span
      }))
    }
  })

  return DecorationSet.create(doc, decorations)
}

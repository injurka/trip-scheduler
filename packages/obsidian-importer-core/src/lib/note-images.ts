import { extractGalleryBlocks } from '../parsers/gallery'
import { resolveImageFromIndex } from './image-uploader'

export function indexNoteImages(notes: { content: string }[], index: Map<string, string>): Map<string, string> {
  const paths = new Map<string, string>()
  for (const note of notes) {
    for (const gallery of extractGalleryBlocks(note.content).galleries) {
      for (const name of gallery.images) {
        if (/^https?:\/\//i.test(name))
          continue
        const path = resolveImageFromIndex(name, index)
        if (path)
          paths.set(name, path)
      }
    }
  }
  return paths
}

// The notes editor uses CommonMark. Keep gallery syntax only in the source vault.
export function renderNoteImages(content: string, paths: Map<string, string>, uploads: Map<string, string>): string {
  if (!paths.size || !content.includes('```'))
    return content
  return extractGalleryBlocks(content, (gallery, original) => {
    const title = gallery.title.replace(/[\\[\]*_<>\x60]/g, '\\$&')
    const images = gallery.images.map((name) => {
      const url = /^https?:\/\//i.test(name) ? name : uploads.get(paths.get(name) ?? '')
      if (!url)
        return null
      const src = url.replace(/[\s()<>\\]/g, char => '%' + char.charCodeAt(0).toString(16))
      return `![${title}](${src})`
    })
    if (!images.some(Boolean))
      return original
    return [title && `**${title}**`, ...images.map((image, i) => image ?? `\x60${gallery.images[i]}\x60`)].filter(Boolean).join('\n\n')
  }).text
}

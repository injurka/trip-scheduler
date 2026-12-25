import { extractGalleryBlocks, renderGalleryMarkdown } from '../parsers/gallery'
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

export function renderNoteImages(content: string, paths: Map<string, string>, uploads: Map<string, string>): string {
  return renderGalleryMarkdown(content, name => uploads.get(paths.get(name) ?? ''))
}

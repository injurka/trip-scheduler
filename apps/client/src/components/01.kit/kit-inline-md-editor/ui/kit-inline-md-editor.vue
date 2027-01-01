<script setup lang="ts">
import type { CrepeFeature } from '@milkdown/crepe'
import type { Node as ProseMirrorNode } from '@milkdown/kit/prose/model'
import type { NodeView } from '@milkdown/kit/prose/view'
import { Crepe } from '@milkdown/crepe'
import { editorViewCtx, editorViewOptionsCtx, parserCtx } from '@milkdown/kit/core'
import { listener, listenerCtx } from '@milkdown/kit/plugin/listener'
import { codeBlockSchema, htmlSchema, imageSchema } from '@milkdown/preset-commonmark'
import { $view } from '@milkdown/utils'
import { Milkdown, useEditor } from '@milkdown/vue'
import { isAppOnline } from '~/shared/lib/connectivity'
import { getOfflineImageUrl } from '~/shared/lib/offline-cache'
import { resolveApiUrl } from '~/shared/lib/url'
import { followNoteLink, noteLinkResolverKey } from '../../kit-markdown-viewer/ui/obsidian-links'
import { calloutPlugin } from '../lib/callout-plugin'
import { addFullscreenButton, renderMermaidDiagram } from '../lib/mermaid-renderer'
import { noteDecorations } from '../lib/obsidian-decorations'
import { remarkHtmlMergePlugin } from '../lib/remark-html-merge'
import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/frame.css'

interface Props {
  disabled?: boolean
  readonly?: boolean
  placeholder?: string
  features?: Partial<Record<CrepeFeature, boolean>>
  codeBlockNodeView?: (node: ProseMirrorNode) => NodeView | undefined
  codeBlockRefreshKey?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'markdownUpdated', value: string): void
  (e: 'updated'): void
  (e: 'focus'): void
  (e: 'blur'): void
}>()
const markdown = defineModel<string | null>({ required: true })

const resolveNote = inject(noteLinkResolverKey, undefined)
const crepeInstance = shallowRef<Crepe | null>(null)
const isInternalUpdate = ref(false)
const isEditorMounted = ref(false)

// Milkdown debounces model updates. Forms can read the last keystroke before unmounting.
defineExpose({
  getMarkdown: () => isEditorMounted.value ? crepeInstance.value?.getMarkdown() : undefined,
})

// Read-only image views keep blob URLs outside the ProseMirror document.
const offlineImageView = $view(imageSchema.node, () => (initialNode) => {
  const dom = document.createElement('img')
  let blobUrl: string | null = null
  let generation = 0
  const updateImage = (node: ProseMirrorNode) => {
    const current = ++generation

    if (blobUrl)
      URL.revokeObjectURL(blobUrl)

    blobUrl = null
    const src = typeof node.attrs.src === 'string' ? node.attrs.src : ''
    dom.alt = node.attrs.alt || ''
    dom.dataset.kitTooltip = node.attrs.title || ''
    dom.src = resolveApiUrl(src)
    let attempted = false
    const restore = async () => {
      if (attempted)
        return

      attempted = true
      const cached = await getOfflineImageUrl(src)

      if (!cached)
        return

      if (current !== generation) {
        URL.revokeObjectURL(cached)

        return
      }

      blobUrl = cached
      dom.src = cached
    }
    dom.onerror = () => {
      void restore()
    }

    if (!isAppOnline())
      void restore()
  }
  updateImage(initialNode)

  return {
    dom,
    ignoreMutation: () => true,
    update(node) {
      if (node.type !== initialNode.type)
        return false

      updateImage(node)

      return true
    },
    destroy() {
      generation++

      if (blobUrl)
        URL.revokeObjectURL(blobUrl)
    },
  }
})
const htmlView = $view(htmlSchema.node, () => (node) => {
  const htmlContent = (node.attrs.value as string) || ''
  const isBlock = /<(?:iframe|div|table|p|blockquote)\b/i.test(htmlContent)
  const dom = document.createElement(isBlock ? 'div' : 'span')
  dom.className = isBlock ? 'milkdown-html-block' : 'milkdown-html-inline'
  dom.innerHTML = htmlContent

  return {
    dom,
    update: (updatedNode) => {
      if (updatedNode.type.name !== 'html')
        return false

      const val = (updatedNode.attrs.value as string) || ''
      const updatedIsBlock = /<(?:iframe|div|table|p|blockquote)\b/i.test(val)
      dom.className = updatedIsBlock ? 'milkdown-html-block' : 'milkdown-html-inline'
      dom.innerHTML = val

      return true
    },
  }
})
const mermaidView = $view(codeBlockSchema.node, () => (node) => {
  const language = (node.attrs.language as string) || ''

  if (language.toLowerCase() === 'dataviewjs') {
    const customNodeView = props.codeBlockNodeView?.(node)

    if (customNodeView)
      return customNodeView
  }

  if (language.toLowerCase() === 'mermaid') {
    const dom = document.createElement('div')
    dom.className = 'milkdown-mermaid-container'

    const diagramDiv = document.createElement('div')
    diagramDiv.className = 'mermaid-diagram'
    dom.appendChild(diagramDiv)

    const contentDOM = document.createElement('pre')
    contentDOM.className = 'mermaid-raw-code'
    contentDOM.style.display = 'none'
    dom.appendChild(contentDOM)

    let currentCode = node.textContent
    let currentRenderId = 0

    const render = async () => {
      const renderId = ++currentRenderId
      const uniqueId = `mermaid-${Math.random().toString(36).substring(2, 9)}`

      const svg = await renderMermaidDiagram(currentCode, uniqueId)

      if (renderId !== currentRenderId)
        return

      diagramDiv.innerHTML = svg
      diagramDiv.style.display = svg ? 'flex' : 'none'
      contentDOM.style.display = svg ? 'none' : 'block'

      const svgEl = diagramDiv.querySelector('svg')

      if (!svgEl)
        return

      const { width, height } = svgEl.viewBox.baseVal

      if (width <= 0 || height <= 0)
        return

      svgEl.style.maxWidth = `${width}px`
      svgEl.style.width = '100%'
      svgEl.style.minWidth = svgEl.classList.contains('trip-timeline') ? `${width}px` : '0'
      svgEl.style.height = 'auto'
    }

    void render()

    // Add fullscreen button after render
    const getSvg = () => diagramDiv.querySelector('svg')
    addFullscreenButton(dom, getSvg)

    // Listen for theme change → re-render
    dom.addEventListener('mermaid-theme-change', render)

    return {
      dom,
      contentDOM,
      update: (updatedNode) => {
        if (updatedNode.type.name !== 'code_block' || String(updatedNode.attrs.language || '').toLowerCase() !== 'mermaid')
          return false

        if (updatedNode.textContent !== currentCode) {
          currentCode = updatedNode.textContent
          void render()
        }

        return true
      },
      ignoreMutation: (mutation) => {
        return mutation.target !== contentDOM && !contentDOM.contains(mutation.target)
      },
      destroy: () => {
        currentRenderId++
        dom.removeEventListener('mermaid-theme-change', render)
      },
    }
  }

  // Standard code block
  const dom = document.createElement('pre')
  dom.className = 'milkdown-code-block'

  if (language)
    dom.dataset.language = language

  const contentDOM = document.createElement('code')
  dom.appendChild(contentDOM)

  return {
    dom,
    contentDOM,
    update: (updatedNode) => {
      if (updatedNode.type.name !== 'code_block')
        return false

      return true
    },
  }
})

watch(() => [props.readonly, props.disabled], ([isReadonly, isDisabled]) => {
  const editor = crepeInstance.value?.editor

  if (!editor || !isEditorMounted.value)
    return

  try {
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx)

      view.setProps({
        editable: () => !isDisabled && !isReadonly,
      })
    })
  }
  catch (e) {
    console.error('Failed to update editor props:', e)
  }
})
watch(() => props.codeBlockRefreshKey, () => {
  queueMicrotask(() => {
    if (!isEditorMounted.value)
      return

    crepeInstance.value?.editor.action((ctx) => {
      ctx.get(editorViewCtx).dom.querySelectorAll('.milkdown-dataviewjs-block').forEach(node => node.dispatchEvent(new Event('dataviewjs-refresh')))
    })
  })
})
watch(markdown, (newValue) => {
  if (isInternalUpdate.value || !isEditorMounted.value)
    return

  const editor = crepeInstance.value?.editor

  if (!editor)
    return

  try {
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx)
      const parser = ctx.get(parserCtx)
      const doc = parser(newValue || '')

      if (!doc)
        return

      const state = view.state
      const tr = state.tr.replaceWith(0, state.doc.content.size, doc)
      view.dispatch(tr)
    })
  }
  catch (e) {
    console.error('Ошибка обновления контента в редакторе:', e)
  }
})

function getEditorAttributes(prevAttributes: Record<string, unknown> | undefined) {
  let existingClasses = ''

  if (prevAttributes && typeof prevAttributes.class === 'string') {
    existingClasses = prevAttributes.class
  }

  const newClasses = existingClasses

  return {
    ...prevAttributes,
    translate: 'yes',
    class: newClasses,
  }
}

if (markdown.value === undefined) {
  markdown.value = ``
}

useEditor((root) => {
  const decorations = new WeakMap<ProseMirrorNode, ReturnType<typeof noteDecorations>>()
  const crepe = new Crepe({
    root,
    defaultValue: markdown.value || '',
    featureConfigs: {
      [Crepe.Feature.ListItem]: props.readonly
        ? {
            checkBoxCheckedIcon: '<span role="img" aria-label="Выполнено">✓</span>',
            checkBoxUncheckedIcon: '<span role="img" aria-label="Не выполнено">×</span>',
          }
        : {},
      [Crepe.Feature.Placeholder]: {
        text: props.placeholder || 'Начните вводить текст...',
      },
    },
    features: {
      ...props.features,
      [Crepe.Feature.Latex]: false,
    },
  })

  crepe.editor
    .use(htmlView)
    .use(mermaidView)
    .use(remarkHtmlMergePlugin)
    .use(calloutPlugin)
    .config((ctx) => {
      ctx.update(editorViewOptionsCtx, prev => ({
        ...prev,
        editable: () => !props.disabled && !props.readonly,
        decorations: ({ doc }) => {
          if (!props.readonly || !resolveNote)
            return null

          if (!decorations.has(doc))
            decorations.set(doc, noteDecorations(doc, resolveNote))

          return decorations.get(doc) ?? null
        },
        attributes: (state) => {
          const prevAttrs = typeof prev.attributes === 'function'
            ? prev.attributes(state)
            : (prev.attributes || {})

          return getEditorAttributes(prevAttrs)
        },
      }))

      const listenerValue = ctx.get(listenerCtx)

      listenerValue.markdownUpdated((_, md) => {
        isInternalUpdate.value = true
        markdown.value = md
        emit('markdownUpdated', md)
        setTimeout(() => {
          isInternalUpdate.value = false
        }, 0)
      })

      listenerValue.mounted(() => {
        isEditorMounted.value = true
      })

      listenerValue.updated(() => {
        emit('updated')
      })
      listenerValue.focus(() => {
        emit('focus')
      })
      listenerValue.blur(() => {
        emit('blur')
      })
    })
    .use(props.readonly ? offlineImageView : [])
    .use(listener)

  crepeInstance.value = crepe

  return crepe
})

onBeforeUnmount(() => {
  isEditorMounted.value = false
})
</script>

<template>
  <div
    :class="{
      'milkdown-disabled': disabled,
      'has-content': !!markdown,
    }"
    translate="yes"
    class="kit-inline-md-editor-minimal"
    @click.capture="followNoteLink($event, resolveNote)"
  >
    <Milkdown />
  </div>
</template>

<style lang="scss" scoped>
.kit-inline-md-editor-minimal {
  :deep(.obsidian-source) {
    display: none;
  }

  --crepe-color-background: transparent !important;
  --crepe-color-surface: var(--bg-secondary-color) !important;
  --crepe-color-surface-low: var(--bg-tertiary-color) !important;
  --crepe-color-on-background: var(--fg-primary-color) !important;
  background-color: transparent !important;
  background: transparent !important;
}

.milkdown-disabled {
  opacity: 0.7;
  pointer-events: none;
}

.has-content :deep(.crepe-placeholder) {
  &::before {
    opacity: 0;
  }
}

.kit-inline-md-editor-minimal :deep(.table-container) {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-x pan-y;
  margin: 0.75rem 0;
  border-radius: var(--r-s, 6px);
  border: 1px solid var(--border-secondary-color);
  scrollbar-width: thin;

  table {
    width: max-content;
    min-width: 100%;
    border-collapse: collapse;
    margin: 0;
  }
}

.kit-inline-md-editor-minimal :deep(.milkdown-dataviewjs-block) {
  margin: 0.85rem 0;
  overflow: hidden;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m, 8px);
  background: var(--bg-secondary-color);

  .dataviewjs-source {
    border-top: 1px solid var(--border-secondary-color);

    summary {
      padding: 8px 14px;
      color: var(--fg-secondary-color);
      font-size: 0.78rem;
      cursor: pointer;
      user-select: none;

      &:hover {
        color: var(--fg-accent-color);
        background: var(--bg-tertiary-color);
      }

      &:focus-visible {
        outline: 1px solid var(--fg-accent-color);
        outline-offset: -2px;
      }
    }

    pre {
      overflow: auto;
      max-height: 300px;
      margin: 0 12px 12px;
      padding: 10px;
      border-radius: var(--r-xs, 4px);
      background: var(--bg-tertiary-color);
      white-space: pre-wrap;
    }

    code {
      white-space: pre-wrap;
    }
  }

  .dataviewjs-output {
    display: block;
    width: 100%;
    border: 0;
    background: transparent;
  }
}

.kit-inline-md-editor-minimal :deep() {
  .milkdown {
    background-color: transparent !important;
    background: transparent !important;
    color: var(--fg-primary-color) !important;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }

  .milkdown .ProseMirror {
    padding: 0;
  }

  .milkdown-menu-wrapper,
  .milkdown-slash-wrapper,
  .milkdown-block-handle,
  .milkdown-image-tooltip,
  .milkdown-link-tooltip,
  .crepe-dropdown,
  .crepe-table-control-bar {
    display: none !important;
  }

  .ProseMirror {
    background-color: transparent !important;
    background: transparent !important;
    font-family: var(--font-base) !important;
    color: var(--fg-primary-color);
    font-size: 0.9375rem;
    line-height: 1.6;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
    overflow-wrap: break-word;
    word-break: break-word;

    &[contenteditable='false'] {
      // Hide trailing empty paragraph(s) at the very end of the content in read-only mode
      > p:is(:empty, :has(> .ProseMirror-trailingBreak:only-child)):not(
          :has(~ :not(p:is(:empty, :has(> .ProseMirror-trailingBreak:only-child))))
        ) {
        display: none !important;
      }
    }

    // Headings - Compact, balanced, elegant typography
    h1,
    h2,
    h3,
    h4,
    h5,
    h6 {
      font-family: var(--font-accent) !important;
      color: var(--fg-primary-color);
      letter-spacing: -0.015em;
    }

    h1 {
      font-size: 1.35rem !important;
      font-weight: 700 !important;
      line-height: 1.3 !important;
      margin-top: 1.4rem !important;
      margin-bottom: 0.5rem !important;
      padding-bottom: 0.35rem;
      border-bottom: 1px solid var(--border-secondary-color);
    }

    h2 {
      font-size: 1.15rem !important;
      font-weight: 600 !important;
      line-height: 1.35 !important;
      margin-top: 1.2rem !important;
      margin-bottom: 0.4rem !important;
    }

    h3 {
      font-size: 1.02rem !important;
      font-weight: 600 !important;
      line-height: 1.4 !important;
      margin-top: 1rem !important;
      margin-bottom: 0.35rem !important;
    }

    h4 {
      font-size: 0.95rem !important;
      font-weight: 600 !important;
      line-height: 1.4 !important;
      margin-top: 0.8rem !important;
      margin-bottom: 0.3rem !important;
    }

    h5,
    h6 {
      font-size: 0.88rem !important;
      font-weight: 600 !important;
      line-height: 1.4 !important;
      margin-top: 0.75rem !important;
      margin-bottom: 0.25rem !important;
      color: var(--fg-secondary-color);
    }

    p {
      margin: 0.35rem 0 !important;
      line-height: 1.6;
    }

    hr {
      display: block !important;
      border: none !important;
      border-top: 1px solid var(--border-secondary-color) !important;
      margin: 1.25rem 0 !important;
      height: 1px !important;
      opacity: 0.7;
    }

    ul,
    ol {
      margin: 0.4rem 0 !important;
      list-style: none !important;

      .list-item,
      li {
        display: flex !important;
        align-items: baseline !important;
        gap: 6px !important;
        margin: 0.25rem 0 !important;
        line-height: 1.6 !important;
        list-style: none !important;

        .label-wrapper {
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          flex-shrink: 0 !important;
          width: 0.75rem !important;
          height: 1em !important;
          white-space: nowrap !important;
          user-select: none !important;

          .bullet,
          .milkdown-icon {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 1rem !important;
            height: 1rem !important;
            color: var(--fg-accent-color) !important;

            svg {
              width: 12px !important;
              height: 12px !important;
              fill: currentColor !important;

              circle {
                fill: currentColor !important;
              }
            }
          }

          .label {
            font-size: 0.85em;
            font-weight: 600;
            color: var(--fg-accent-color);
          }
        }

        &:has(> .label-wrapper > :is(.checked, .unchecked)) {
          align-items: flex-start !important;
          gap: 10px !important;

          > .label-wrapper {
            width: 20px !important;
            height: 32px !important;

            > :is(.checked, .unchecked) {
              position: relative;
              box-sizing: border-box;
              width: 18px !important;
              height: 18px !important;
              padding: 0;
              border: 1.5px solid var(--fg-secondary-color);
              border-radius: 5px;
              background: var(--bg-primary-color);
              transition:
                background-color 0.15s,
                border-color 0.15s;

              svg {
                display: none;
              }

              &.readonly {
                pointer-events: none;
                border: none;
                background: transparent;
                color: var(--fg-secondary-color) !important;
                font-size: 1.15em;

                &.checked {
                  color: var(--fg-success-color) !important;

                  &::after {
                    content: none;
                  }
                }
              }

              &:not(.readonly):hover {
                border-color: var(--fg-accent-color);
              }

              &.checked:not(.readonly) {
                border-color: var(--fg-accent-color);
                background: var(--fg-accent-color);

                &::after {
                  content: '';
                  position: absolute;
                  width: 4px;
                  height: 8px;
                  top: 2px;
                  left: 5px;
                  border: solid #fff;
                  border-width: 0 2px 2px 0;
                  transform: rotate(45deg);
                }
              }
            }
          }
        }

        .children {
          flex: 1 1 auto !important;
          min-width: 0 !important;

          .content-dom,
          p {
            margin: 0 !important;
            line-height: 1.6 !important;
          }
        }
      }
    }

    strong {
      font-weight: 600 !important;
      color: var(--fg-primary-color);
    }

    em {
      color: var(--fg-highlight-color);
      font-style: italic;
    }

    code {
      font-family: var(--font-mono, monospace) !important;
      font-size: 0.85em;
      color: var(--fg-accent-color);
      background: var(--bg-tertiary-color);
      padding: 2px 5px;
      border-radius: var(--r-xs, 4px);
      border: 1px solid var(--border-secondary-color);
    }

    a {
      color: var(--fg-accent-color);
      text-decoration: underline;
      text-underline-offset: 3px;
      transition: opacity 0.15s ease;

      &:hover {
        opacity: 0.8;
      }
    }

    blockquote {
      margin: 0.9rem 0 !important;
      padding: 0.75rem 1.1rem !important;
      border-left: 3px solid var(--fg-accent-color) !important;
      background: var(--bg-secondary-color);
      border-radius: 0 var(--r-s, 8px) var(--r-s, 8px) 0;
      color: var(--fg-primary-color);
      font-style: normal;
      font-size: 0.92rem;
      line-height: 1.6;

      &::before {
        display: none !important;
        background: transparent !important;
      }

      p {
        margin: 0.3rem 0 !important;
        font-style: normal;
      }

      strong {
        color: var(--fg-accent-color);
        font-weight: 600;
        font-style: normal;
      }
    }

    // Callout / Alert Cards (GitHub & Obsidian style: [!TIP], [!NOTE], [!WARNING], [!CAUTION], [!IMPORTANT], etc.)
    .milkdown-callout {
      margin: 1.1rem 0 !important;
      padding: 0.85rem 1.15rem 0.95rem !important;
      border-radius: var(--r-s, 8px) !important;
      border-left: 4px solid var(--callout-accent, var(--fg-accent-color)) !important;
      border-top: 1px solid var(--callout-border, var(--border-secondary-color)) !important;
      border-right: 1px solid var(--callout-border, var(--border-secondary-color)) !important;
      border-bottom: 1px solid var(--callout-border, var(--border-secondary-color)) !important;
      background: var(--callout-bg, var(--bg-secondary-color)) !important;
      box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
      position: relative;
      font-style: normal;
      font-size: 0.92rem;
      line-height: 1.6;
      transition:
        border-color 0.2s ease,
        background-color 0.2s ease,
        box-shadow 0.2s ease;

      p {
        margin: 0.35rem 0 !important;
        font-style: normal;
        line-height: 1.6 !important;
      }

      p:first-of-type {
        margin-top: 0 !important;
      }

      p:last-of-type {
        margin-bottom: 0 !important;
      }

      strong {
        color: var(--fg-primary-color) !important;
        font-weight: 600;
      }

      ul,
      ol {
        margin: 0.35rem 0 !important;
      }

      .milkdown-callout-header {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 0.55rem;
        user-select: none;

        .milkdown-callout-icon-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 24px;
          height: 24px;
          border-radius: 6px;
          background: var(--callout-badge-bg, rgba(255, 255, 255, 0.08));
          color: var(--callout-accent, var(--fg-accent-color));
          flex-shrink: 0;

          svg {
            width: 15px;
            height: 15px;
            stroke: currentColor;
            fill: none;
          }
        }

        .milkdown-callout-title {
          font-size: 0.8rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: var(--callout-title-color, var(--callout-accent));
          font-family: var(--font-accent) !important;
        }
      }

      .milkdown-callout-tag {
        display: none !important;
      }

      .milkdown-callout-lead-empty {
        display: none !important;
        margin: 0 !important;
        padding: 0 !important;
        height: 0 !important;
      }

      // Tip / Hint / Success
      &.milkdown-callout-tip {
        --callout-accent: var(--fg-success-color, #67d174);
        --callout-border: rgba(103, 209, 116, 0.25);
        --callout-bg: rgba(44, 73, 47, 0.2);
        --callout-badge-bg: rgba(103, 209, 116, 0.18);
        --callout-title-color: var(--fg-success-color, #67d174);
      }

      // Note / Info
      &.milkdown-callout-note {
        --callout-accent: var(--fg-info-color, #79b3f7);
        --callout-border: rgba(121, 179, 247, 0.25);
        --callout-bg: rgba(42, 74, 110, 0.2);
        --callout-badge-bg: rgba(121, 179, 247, 0.18);
        --callout-title-color: var(--fg-info-color, #79b3f7);
      }

      // Important
      &.milkdown-callout-important {
        --callout-accent: #a855f7;
        --callout-border: rgba(168, 85, 247, 0.28);
        --callout-bg: rgba(88, 28, 135, 0.2);
        --callout-badge-bg: rgba(168, 85, 247, 0.2);
        --callout-title-color: #c084fc;
      }

      // Warning / Warn
      &.milkdown-callout-warning {
        --callout-accent: var(--fg-warning-color, #f5b971);
        --callout-border: rgba(245, 185, 113, 0.28);
        --callout-bg: rgba(90, 72, 44, 0.24);
        --callout-badge-bg: rgba(245, 185, 113, 0.2);
        --callout-title-color: var(--fg-warning-color, #f5b971);
      }

      // Caution / Danger / Error
      &.milkdown-callout-caution {
        --callout-accent: var(--fg-error-color, #ff879d);
        --callout-border: rgba(255, 135, 157, 0.3);
        --callout-bg: rgba(109, 59, 70, 0.24);
        --callout-badge-bg: rgba(255, 135, 157, 0.2);
        --callout-title-color: var(--fg-error-color, #ff879d);
      }

      // Question / Help
      &.milkdown-callout-question {
        --callout-accent: #2dd4bf;
        --callout-border: rgba(45, 212, 191, 0.25);
        --callout-bg: rgba(19, 78, 74, 0.2);
        --callout-badge-bg: rgba(45, 212, 191, 0.18);
        --callout-title-color: #2dd4bf;
      }

      // Todo
      &.milkdown-callout-todo {
        --callout-accent: #818cf8;
        --callout-border: rgba(129, 140, 248, 0.25);
        --callout-bg: rgba(49, 46, 129, 0.2);
        --callout-badge-bg: rgba(129, 140, 248, 0.18);
        --callout-title-color: #818cf8;
      }

      // Example
      &.milkdown-callout-example {
        --callout-accent: #c084fc;
        --callout-border: rgba(192, 132, 252, 0.25);
        --callout-bg: rgba(88, 28, 135, 0.18);
        --callout-badge-bg: rgba(192, 132, 252, 0.18);
        --callout-title-color: #c084fc;
      }
    }

    [data-type='hardbreak'] {
      display: block;
      content: '';
      height: 0;
      margin: 0.25rem 0 0;
    }

    pre {
      background: var(--bg-tertiary-color) !important;
      border: 1px solid var(--border-secondary-color);
      border-radius: var(--r-s, 6px);
      padding: 12px 16px;
      overflow-x: auto;
      font-family: var(--font-mono, monospace) !important;
      font-size: 0.85rem;
      line-height: 1.5;
      margin: 0.6rem 0;
    }

    .table-container {
      width: 100%;
      max-width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-x pan-y;
      margin: 0.75rem 0 !important;
      border-radius: var(--r-s, 6px);
      border: 1px solid var(--border-secondary-color);
      scrollbar-width: thin;
    }

    table {
      border-collapse: collapse;
      width: max-content;
      min-width: 100%;
      margin: 0 !important;
      font-size: 0.875rem;
    }

    th,
    td {
      border: 1px solid var(--border-secondary-color);
      padding: 8px 12px;
      text-align: left;
    }

    th {
      background: var(--bg-tertiary-color);
      font-weight: 600;
    }

    // Image styling
    img {
      max-width: 100%;
      height: auto;
      border-radius: var(--r-s, 6px);
      margin: 0.8rem auto;
      display: block;
    }

    // Tag styling
    [data-tag] {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 12px;
      font-size: 0.75rem;
      font-weight: 600;
      margin: 0 2px;

      &.tp-tag-default {
        background: var(--bg-accent-color);
        color: var(--fg-accent-color);
      }

      &.tp-tag-must-do {
        background: #06310e;
        color: #6fcf97;
      }

      &.tp-tag-warning {
        background: #441717;
        color: #f43f5e;
      }
    }

    // Block HTML (iframes, maps, embed widgets)
    .milkdown-html-block {
      display: block;
      width: 100%;
      margin: 10px 0;
      clear: both;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-x pan-y;

      iframe {
        width: 100%;
        min-width: 100%;
        display: block;
        border: 0;
        border-radius: var(--r-m, 8px);
      }

      table {
        border-collapse: collapse;
        width: max-content;
        min-width: 100%;
        margin: 0 !important;
        font-size: 0.875rem;
      }
    }

    // Inline HTML / Rating badges
    .milkdown-html-inline {
      display: inline-flex;
      vertical-align: middle;
      align-items: center;
      line-height: normal;
      white-space: nowrap;
      flex-shrink: 0;

      &:has(iframe),
      &:has(div) {
        display: block;
        width: 100%;
        margin: 10px 0;
        clear: both;
      }

      .tp-rate {
        margin-right: 6px;
      }
    }
  }

  .milkdown-mermaid-container {
    margin: 1.25rem 0;
    display: flex;
    justify-content: safe center;
    align-items: center;
    background: var(--bg-secondary-color);
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-m, 8px);
    padding: 16px;
    overflow-x: auto;
    overflow-y: hidden;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
    position: relative;

    .mermaid-diagram {
      overflow-x: auto;
      display: flex;
      justify-content: safe center;
      align-items: center;
      min-height: 80px;
      width: 100%;
      max-width: 100%;
      min-width: 0;
      margin: 0 auto;

      svg {
        display: block;
        max-width: 100%;
        min-width: 0;
        width: 100%;
        height: auto;
        flex-shrink: 1;
        margin: 0 auto;

        // Keep editor paragraph spacing out of Mermaid HTML labels.
        foreignObject p {
          margin: 0 !important;
          padding: 2px 0 !important;
          line-height: inherit;
        }
      }
    }

    .mermaid-raw-code {
      font-family: var(--font-mono, monospace);
      font-size: 0.85rem;
      color: var(--fg-secondary-color);
      padding: 8px;
      white-space: pre-wrap;
    }
  }

  .table-wrapper {
    width: 100%;
    max-width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-x pan-y;
    margin: 0.75rem 0;
    border-radius: var(--r-s, 6px);
    border: 1px solid var(--border-secondary-color, #e0e0e0);
    scrollbar-width: thin;

    table {
      width: max-content;
      min-width: 100%;
      border-collapse: collapse;
      margin: 0;
      font-size: 0.875rem;

      th {
        background: var(--bg-tertiary-color);
        font-weight: 600;
        text-align: left;
      }

      th,
      td {
        border: 1px solid var(--border-secondary-color, #e0e0e0);
        padding: 8px 12px;
      }
    }
  }
}
</style>

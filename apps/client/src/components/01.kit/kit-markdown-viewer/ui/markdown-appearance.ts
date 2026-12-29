import type { MarkdownAppearance } from '@injurka/trip-contract/markdown'
import type { Token, Tokens } from 'marked'
import { Marked, Parser, Renderer } from 'marked'

export function appearanceVariables(style: MarkdownAppearance, badge?: string) {
  const color = style.accent === 'badge' ? badge : style.accent

  return {
    '--md-accent': color && /^#[\da-f]{6}$/i.test(color) ? color : 'var(--fg-accent-color)',
    '--md-gap': `${style.gap}px`,
    '--md-pad': `${style.padding}px`,
    '--md-radius': `${style.radius}px`,
    '--md-tint': `${style.tint}%`,
  }
}

const markdown = new Marked({ gfm: true })
const time = /(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?:[–—-](?:[01]?\d|2[0-3]):[0-5]\d)?(?![\d:])/g
const money = /\d+(?:[ \u00A0\u202F]\d{3})*(?:[.,]\d+)?[ \u00A0]?(?:[₽€$]|(?:RUB|USD|SGD|MYR|EUR|TWD)\b)/gi
const leadingAmount = new RegExp(`^${money.source}`, 'i')
const inlineAmount = new RegExp(`(?<!\\d)${money.source}`, 'gi')
const total = /^(?:итого|всего|total)(?=\s|:|$)/i

// Only split a complete leading label/value pair. Leave arbitrary Markdown intact.
function splitAmount(tokens: Token[]) {
  const [first, ...rest] = tokens

  if (first?.type !== 'text' && first?.type !== 'strong')
    return

  const colon = first.text.indexOf(':')

  if (colon < 1 || (first.type === 'strong' && first.tokens?.length !== 1))
    return

  const label = first.text.slice(0, colon)
  const plain = first.text.slice(colon + 1).trimStart()

  if (plain)
    rest.unshift({ type: 'text', raw: plain, text: plain })

  return readValue(label, rest)
}

function readValue(label: string, tokens: Token[]) {
  const index = tokens.findIndex(t => t.type !== 'text' || t.text.trim())
  const value = tokens[index]

  if (!value || (value.type !== 'codespan' && value.type !== 'text'))
    return

  const rest = tokens.slice(index + 1)
  const source = value.text.trimStart()
  const amount = source.match(leadingAmount)?.[0]

  if (!amount || (value.type === 'codespan' && amount !== source))
    return

  const tail = source.slice(amount.length)

  if (tail)
    rest.unshift({ type: 'text', raw: tail, text: tail })

  return { label, amount, rest }
}

function trimSeparator(tokens: Token[]) {
  const [first, ...rest] = tokens

  if (first?.type !== 'text')
    return tokens

  const text = first.text.replace(/^\s*(?:[·—–.]\s+|\.$)?/, '')

  return [{ ...first, text }, ...rest]
}

function listContent(block?: Token) {
  if (block?.type === 'text' || block?.type === 'paragraph')
    return block.tokens
}

function startsWithTotal(tokens: Token[]) {
  const first = tokens[0]

  return (first?.type === 'text' || first?.type === 'strong') && total.test(first.text)
}

class AppearanceRenderer extends Renderer {
  constructor(private readonly style: MarkdownAppearance, private readonly rows: Set<Tokens.ListItem>) {
    super()
  }

  override text(token: Tokens.Text | Tokens.Escape) {
    const html = super.text(token)

    if (token.type !== 'text' || token.tokens || html.includes('[['))
      return html

    const timed = this.style.times ? html.replace(time, '<span class="md-time">$&</span>') : html

    return this.style.amounts ? timed.replace(inlineAmount, '<span class="md-value">$&</span>') : timed
  }

  override link(token: Tokens.Link) {
    return Parser.parseInline([token])
  }

  override paragraph(token: Tokens.Paragraph) {
    if (this.style.totals && startsWithTotal(token.tokens))
      return `<p class="md-total">${this.parser.parseInline(token.tokens)}</p>`

    return super.paragraph(token)
  }

  override tablecell(cell: Tokens.TableCell) {
    if (cell.header || !this.style.totals || !startsWithTotal(cell.tokens))
      return super.tablecell(cell)

    const align = cell.align ? ` align="${cell.align}"` : ''

    return `<td class="md-total"${align}>${this.parser.parseInline(cell.tokens)}</td>\n`
  }

  override listitem(item: Tokens.ListItem) {
    if (!this.rows.has(item) || item.task)
      return super.listitem(item)

    const [block, ...extra] = item.tokens
    const inline = listContent(block)

    if (!inline)
      return super.listitem(item)

    const isTotal = this.style.totals && startsWithTotal(inline)
    const body = this.renderRow(inline)

    if (!body && !isTotal)
      return super.listitem(item)

    return `<li${isTotal ? ' class="md-total"' : ''}>${body ?? this.parser.parseInline(inline)}${this.parser.parse(extra)}</li>\n`
  }

  private renderRow(inline: Token[]) {
    const [first, ...rest] = inline

    if (this.style.layout === 'ledger')
      return this.ledgerRow(inline)

    if (first?.type !== 'strong' || !first.tokens || !rest.length)
      return

    if (this.style.layout !== 'outline' && this.style.labels !== 'heading')
      return

    const label = this.parser.parseInline(first.tokens)
    const outline = this.style.layout === 'outline'
    const content = this.parser.parseInline(outline ? trimSeparator(rest) : rest)

    if (outline)
      return `<div class="md-pair"><strong>${label.replace(/:$/, '')}</strong><div>${content}</div></div>`

    return `<strong class="md-label">${label}</strong>${content}`
  }

  private ledgerRow(inline: Token[]) {
    const row = splitAmount(inline)

    if (!row)
      return `<div class="md-note">${this.parser.parseInline(inline)}</div>`

    const label = this.parser.parseInline([{ type: 'text', raw: row.label, text: row.label }])
    const detail = this.parser.parseInline(trimSeparator(row.rest)).trim()

    return `<div class="md-pair"><span>${label}</span><span class="md-amount">${row.amount}</span></div>${
      detail ? `<div class="md-detail">${detail}</div>` : ''}`
  }
}

// The viewer sanitizes the entire result, including custom rows, in one pass.
export function renderMarkdown(value: string, style?: MarkdownAppearance) {
  if (!style)
    return markdown.parse(value, { async: false })

  const tokens = markdown.lexer(value)
  const rows = new Set<Tokens.ListItem>()

  for (const token of tokens) {
    if (token.type === 'list' && !token.ordered) {
      for (const item of token.items)
        rows.add(item)
    }
  }

  return markdown.parser(tokens, { renderer: new AppearanceRenderer(style, rows) })
}

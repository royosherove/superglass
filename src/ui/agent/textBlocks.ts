/**
 * Reads what an agent wrote into the few shapes of text the chat shows: paragraphs, simple lists, and code in
 * monospace. Agents write a light Markdown; anything beyond these few forms stays as the plain text it is.
 * The result is data, drawn as React elements by `RichText.tsx`: nothing the agent sends is ever markup.
 */

/** A run of text within a line. */
export interface Span {
  text: string
  code?: true
  strong?: true
}

export type Block =
  | { type: 'paragraph'; spans: Span[] }
  /** A line that stands as a small title (a Markdown heading). */
  | { type: 'heading'; spans: Span[] }
  | { type: 'list'; ordered: boolean; start: number; items: Span[][] }
  | { type: 'code'; text: string }

const BULLET = /^\s{0,8}[-*•]\s+(.*)$/
const NUMBERED = /^\s{0,8}(\d{1,3})[.)]\s+(.*)$/
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/
const FENCE = /^\s{0,3}(```+|~~~+)/

/** Splits a line into plain, `code` and **strong** runs. Marks without a partner stay as typed. */
export function parseSpans(line: string): Span[] {
  const spans: Span[] = []
  let plain = ''
  const flush = () => {
    if (plain) spans.push({ text: plain })
    plain = ''
  }
  let i = 0
  while (i < line.length) {
    if (line[i] === '`') {
      const end = line.indexOf('`', i + 1)
      if (end > i + 1) {
        flush()
        spans.push({ text: line.slice(i + 1, end), code: true })
        i = end + 1
        continue
      }
    } else if (line.startsWith('**', i)) {
      const end = line.indexOf('**', i + 2)
      // Bold wraps words, not gaps: "2 ** 3 ** 4" is arithmetic.
      if (end > i + 2 && line[i + 2] !== ' ' && line[end - 1] !== ' ') {
        flush()
        spans.push({ text: line.slice(i + 2, end), strong: true })
        i = end + 2
        continue
      }
    }
    plain += line[i]
    i += 1
  }
  flush()
  return spans
}

/** Reads a whole answer (or as much of it as has arrived) into blocks. */
export function parseRichText(source: string): Block[] {
  const blocks: Block[] = []
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  let paragraph: string[] = []
  const endParagraph = () => {
    if (paragraph.length > 0) blocks.push({ type: 'paragraph', spans: parseSpans(paragraph.join(' ')) })
    paragraph = []
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const fence = FENCE.exec(line)
    if (fence) {
      endParagraph()
      const mark = fence[1][0]
      const body: string[] = []
      i += 1
      // Up to the closing fence, or to the end while the rest is still on its way.
      while (i < lines.length && !(FENCE.exec(lines[i])?.[1].startsWith(mark) ?? false)) {
        body.push(lines[i])
        i += 1
      }
      blocks.push({ type: 'code', text: body.join('\n') })
      continue
    }
    if (!line.trim()) {
      endParagraph()
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      endParagraph()
      blocks.push({ type: 'heading', spans: parseSpans(heading[1]) })
      continue
    }
    const bullet = BULLET.exec(line)
    const numbered = bullet ? null : NUMBERED.exec(line)
    if (bullet || numbered) {
      endParagraph()
      const ordered = numbered !== null
      const last = blocks[blocks.length - 1]
      const text = bullet ? bullet[1] : (numbered?.[2] ?? '')
      if (last?.type === 'list' && last.ordered === ordered) last.items.push(parseSpans(text))
      else blocks.push({ type: 'list', ordered, start: numbered ? Number(numbered[1]) : 1, items: [parseSpans(text)] })
      continue
    }
    const last = blocks[blocks.length - 1]
    // An indented line right under a list item carries that item on.
    if (paragraph.length === 0 && last?.type === 'list' && /^\s{2,}\S/.test(line)) {
      const item = last.items[last.items.length - 1]
      item.push(...parseSpans(` ${line.trim()}`))
      continue
    }
    paragraph.push(line.trim())
  }
  endParagraph()
  return blocks
}

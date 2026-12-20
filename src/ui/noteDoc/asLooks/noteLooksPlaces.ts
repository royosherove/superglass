/**
 * Where the caret of the page stands among the lines of a sticky note that is typed as it looks, and back. The
 * look is drawn by the one renderer of blocks (../../explain/Explanation.tsx): a paragraph and a heading are a
 * `p`, an item of a list a `li`, a picture an `img` or a plate, each a child of an element of the class `explain`.
 *
 * WORDS ARE READ FROM TEXT NODES OF KNOWN ELEMENTS ALONE: the line itself and, inside it, what the renderer draws
 * a marked run and a link with. A text inside any other element is no word of the note, whoever laid it there.
 */

/** The attribute of the element of a line that has no words yet. */
export const OPEN_LINE = 'data-note-looks-open'

/** A place of the page as the lines see it: the line, counted as the renderer drew them, and the characters before it. */
export interface Stand {
  line: number
  offset: number
}

const MARKED = new Set(['STRONG', 'EM', 'CODE'])
const isKnown = (el: Element): boolean => MARKED.has(el.tagName) || (el.tagName === 'SPAN' && el.className === 'explain__link')
const isPicture = (line: Element): boolean => line.tagName === 'IMG' || line.classList.contains('explain__missing')

/** The element of every line in the order they are drawn, a picture among them; never the line with no words yet. */
function lineElements(surface: Element): Element[] {
  const lines: Element[] = []
  for (const part of surface.children) {
    if (!part.classList.contains('explain')) continue
    for (const block of part.children) {
      if (block.tagName === 'UL' || block.tagName === 'OL') lines.push(...Array.from(block.children).filter((item) => item.tagName === 'LI'))
      else if (block.tagName === 'P' || block.tagName === 'IMG') lines.push(block)
    }
  }
  return lines.filter((line) => !line.hasAttribute(OPEN_LINE))
}

/** The text nodes that hold the words of a line, in their order. */
function wordNodes(line: Element): Text[] {
  const nodes: Text[] = []
  const gather = (el: Element): void => {
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) nodes.push(child as Text)
      else if (child.nodeType === Node.ELEMENT_NODE && isKnown(child as Element)) gather(child as Element)
    }
  }
  if (!isPicture(line)) gather(line)
  return nodes
}

const wordsOf = (line: Element): string =>
  wordNodes(line)
    .map((text) => text.data)
    .join('')

/** The words of every line as the page holds them now; null for a picture. */
export const wordsRead = (surface: Element): Array<string | null> => lineElements(surface).map((line) => (isPicture(line) ? null : wordsOf(line)))

/** The element of the line that has no words yet; null where none stands open. */
export const openLineOf = (surface: Element): Element | null => surface.querySelector(`[${OPEN_LINE}]`)

/** What the page holds in the line that has no words yet: words only after something wrote into the page itself. */
export function openWordsRead(surface: Element): string {
  const open = openLineOf(surface)
  return open ? wordsOf(open) : ''
}

/**
 * Where a point of the page stands: in the line with no words yet ('open'), at a place of a line, or nowhere
 * (null: outside the surface, or in a note that has no words). A point between two lines is the end of the first.
 */
export function standOf(surface: Element, node: Node, offset: number): Stand | 'open' | null {
  if (!surface.contains(node)) return null
  const open = openLineOf(surface)
  if (open?.contains(node)) return 'open'
  const lines = lineElements(surface)
  const point = document.createRange()
  point.setStart(node, offset)
  point.collapse(true)
  let last: Stand | null = null
  for (let line = 0; line < lines.length; line += 1) {
    let passed = 0
    for (const text of wordNodes(lines[line])) {
      if (text === node) return { line, offset: passed + Math.min(offset, text.length) }
      if (point.comparePoint(text, 0) >= 0) return last && !lines[line].contains(node) ? last : { line, offset: passed }
      passed += text.length
      last = { line, offset: passed }
    }
  }
  return last
}

/** The node and the offset in it of a place of a line, for the caret of the page; null where no such line is drawn. */
export function pointOf(surface: Element, stand: Stand): [Node, number] | null {
  const line = lineElements(surface)[stand.line]
  if (!line) return null
  const nodes = wordNodes(line)
  let left = stand.offset
  for (const text of nodes) {
    if (left <= text.length) return [text, left]
    left -= text.length
  }
  const end = nodes[nodes.length - 1]
  return end ? [end, end.length] : [line, 0]
}

/**
 * Where the caret of the page stands among the lines of a sticky note that is typed as it looks, and back. The
 * look is drawn by the one renderer of blocks (../../explain/Explanation.tsx): a paragraph and a heading are a
 * `p`, an item of a list a `li`, a picture an `img` or a plate, a block of code a `pre`, each a child of an
 * element of the class `explain`.
 *
 * WORDS ARE READ FROM TEXT NODES OF KNOWN ELEMENTS ALONE: the line itself and, inside it, what the renderer draws
 * a marked run and a link with. A text inside any other element is no word of the note, whoever laid it there.
 *
 * A PICTURE IS A LINE WITH TWO PLACES, before it (0) and after it (1). On the page they are the two points
 * beside the picture in the element that holds it, where a browser puts its caret by a click and by the keys:
 * the picture itself is as the renderer drew it.
 *
 * A BLOCK OF CODE IS SUCH A LINE TOO, and its text is no words of the note: before it is the start of its text
 * and after it the end, where a click puts the caret; any point between them is among its lines, where no key
 * changes a letter.
 */

/** The attribute of the element of a line that has no words yet. */
export const OPEN_LINE = 'data-note-looks-open'

/** A place of the page as the lines see it: the line, counted as the renderer drew them, and the characters before it; beside a picture or a block of code 0 or 1. */
export interface Stand {
  line: number
  offset: number
}

/** The class of the plate that stands for a picture that is not there. */
const PLATE = 'explain__missing'
const MARKED = new Set(['STRONG', 'EM', 'CODE'])
const isKnown = (el: Element): boolean => MARKED.has(el.tagName) || (el.tagName === 'SPAN' && el.className === 'explain__link')
/** True of the element of a picture: the picture itself, or the plate of one that is not there. */
export const isPicture = (line: Element): boolean => line.tagName === 'IMG' || line.classList.contains(PLATE)
/** True of the element of a block of code, as the renderer draws one. */
const isCode = (line: Element): boolean => line.tagName === 'PRE' && line.classList.contains('explain__code')
/** True of the element of a line that stands whole and has no words: a picture or a block of code. */
const standsWhole = (line: Element): boolean => isPicture(line) || isCode(line)

/** True where a point of the page stands in the plate of a picture that is not there, among its words. */
export function inAPlate(surface: Element, node: Node): boolean {
  const plate = (node instanceof Element ? node : node.parentElement)?.closest(`.${PLATE}`)
  return plate !== null && plate !== undefined && surface.contains(plate)
}

/** The element of every line in the order they are drawn, a picture and a block of code among them; never the line with no words yet. */
function lineElements(surface: Element): Element[] {
  const lines: Element[] = []
  for (const part of surface.children) {
    if (!part.classList.contains('explain')) continue
    for (const block of part.children) {
      if (block.tagName === 'UL' || block.tagName === 'OL') lines.push(...Array.from(block.children).filter((item) => item.tagName === 'LI'))
      else if (block.tagName === 'P' || block.tagName === 'IMG' || isCode(block)) lines.push(block)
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
  if (!standsWhole(line)) gather(line)
  return nodes
}

const wordsOf = (line: Element): string =>
  wordNodes(line)
    .map((text) => text.data)
    .join('')

/** The words of every line as the page holds them now; null for a picture and for a block of code. */
export const wordsRead = (surface: Element): Array<string | null> => lineElements(surface).map((line) => (standsWhole(line) ? null : wordsOf(line)))

/** The element of the line that has no words yet; null where none stands open. */
export const openLineOf = (surface: Element): Element | null => surface.querySelector(`[${OPEN_LINE}]`)

/** What the page holds in the line that has no words yet: words only after something wrote into the page itself. */
export function openWordsRead(surface: Element): string {
  const open = openLineOf(surface)
  return open ? wordsOf(open) : ''
}

/** The text of a line from its start to a point inside it. */
function passedIn(line: Element, node: Node, offset: number): string {
  const passed = document.createRange()
  passed.setStart(line, 0)
  passed.setEnd(node, offset)
  return passed.toString()
}

/**
 * The place beside a picture or a block of code that a point of the page is; null where the point touches
 * neither. Such a point is said in what holds the line, between two of its children, or in what holds that;
 * between two such lines it is after the first. A point inside the plate of a picture or inside a block of code
 * is after it, but where no letter of it stands before the point.
 */
function besideWhole(lines: readonly Element[], node: Node, offset: number): Stand | null {
  const inside = lines.findIndex((line) => line.contains(node))
  if (inside >= 0) {
    if (!standsWhole(lines[inside])) return null
    return { line: inside, offset: passedIn(lines[inside], node, offset) === '' ? 0 : 1 }
  }
  const [before, after] = [node.childNodes[offset - 1], node.childNodes[offset]]
  const ends = before ? lines.findLastIndex((line) => before.contains(line)) : -1
  if (ends >= 0 && standsWhole(lines[ends])) return { line: ends, offset: 1 }
  const begins = after ? lines.findIndex((line) => after.contains(line)) : -1
  return begins >= 0 && standsWhole(lines[begins]) ? { line: begins, offset: 0 } : null
}

/**
 * True where a point of the page stands among the lines of a block of code: a letter of the block stands before
 * the point and one after it.
 */
export function amongCodeLines(surface: Element, node: Node, offset: number): boolean {
  const block = (node instanceof Element ? node : node.parentElement)?.closest('pre')
  if (!block || !isCode(block) || !surface.contains(block)) return false
  const before = passedIn(block, node, offset).length
  return before > 0 && before < (block.textContent ?? '').length
}

/**
 * Where a point of the page stands: in the line with no words yet ('open'), at a place of a line, or nowhere
 * (null: outside the surface, or in a note that has no words). A point between two lines of words is the end of
 * the first; a point that touches a picture or a block of code is the place before or after it.
 */
export function standOf(surface: Element, node: Node, offset: number): Stand | 'open' | null {
  if (!surface.contains(node)) return null
  const open = openLineOf(surface)
  if (open?.contains(node)) return 'open'
  const lines = lineElements(surface)
  const beside = besideWhole(lines, node, offset)
  if (beside) return beside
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
  const holds = isPicture(line) ? line.parentNode : null
  if (holds) return [holds, Array.prototype.indexOf.call(holds.childNodes, line) + Math.min(stand.offset, 1)]
  if (isCode(line)) {
    // The start or the end of its text: where a click before its first letter or after its last puts the caret.
    const text = stand.offset === 0 ? line.firstChild : line.lastChild
    return text instanceof Text ? [text, stand.offset === 0 ? 0 : text.length] : [line, stand.offset === 0 ? 0 : line.childNodes.length]
  }
  const nodes = wordNodes(line)
  let left = stand.offset
  for (const text of nodes) {
    if (left <= text.length) return [text, left]
    left -= text.length
  }
  const end = nodes[nodes.length - 1]
  return end ? [end, end.length] : [line, 0]
}

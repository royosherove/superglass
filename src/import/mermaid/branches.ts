import type { ShapeKind } from '../../model/types'
import type { Drawn } from '../laid'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Importer, Refused } from '../result'
import { MERMAID_LIMITS } from './limits'
import { endsLine, isBlank, lineEndFrom, pastBlanks, wordsUpTo } from './signs'
import type { Place } from './signs'
import { eachStatement, tooMany } from './walk'
import type { Walked } from './walk'
import { labelOfWords } from './words'

/**
 * What the Mermaid reader says of a mind map: the kind of what is left out of its nodes, and the middle of the
 * sentence that says what a file with no node needs.
 */
export const BRANCHES_SAY = {
  leftOut: {
    nodeIcons: { one: 'the icon of 1 node', several: (n: string) => `the icons of ${n} nodes` },
  },
  refusals: {
    mindmapNoNode: { why: 'is a Mermaid mind map that holds no node under its first line' },
  },
} as const satisfies Pick<Importer, 'leftOut' | 'refusals'>

/** Why a text under the header of a mind map is not opened where no line of it is a node. */
const NO_NODE: Refused = { kind: 'own', key: 'mindmapNoNode' satisfies keyof typeof BRANCHES_SAY.refusals }

/**
 * The six bracket forms of a node, the longer opening before the shorter that begins it. The table is closed: a
 * line that has none of them whole is words alone. `other`: a shape that a diagram has not, drawn as a plain box
 * and counted.
 */
const FORMS: ReadonlyArray<{ open: string; close: string; kind: ShapeKind; other?: true }> = [
  { open: '((', close: '))', kind: 'ellipse' },
  { open: '(', close: ')', kind: 'roundedBox' },
  { open: '))', close: '((', kind: 'box', other: true },
  { open: ')', close: '(', kind: 'cloud' },
  { open: '{{', close: '}}', kind: 'hexagon' },
  { open: '[', close: ']', kind: 'box' },
]

/** The shape of a line of words alone. */
const PLAIN: ShapeKind = 'roundedBox'

/** The signs that end an id: a blank and each sign that begins a form. */
const ENDS_ID: ReadonlySet<string> = new Set([' ', '\t', '[', '(', ')', '{'])

/** What begins a line that sets classes on the node above, and what begins one that sets its icon: the three colons are looked for first. */
const CLASSES = ':::'
const ICON = '::icon'

/** A node that is open: the shape that it is, and how far its line is set in. */
type Open = { shape: number; setIn: number }

/**
 * Reads the text of a Mermaid mind map from the place where its lines begin into what it draws: one walk from the
 * left, a line at a time, that never starts again. A line is a node, and the nearest node above it that is set in
 * less is its parent: a connector with no head runs from the parent to it. A node with no such node above it is a
 * root. The id of a node names nothing later, so none is kept. A line that is not read is counted and nothing of
 * it is kept.
 */
export function walkBranches(text: string, body: number): Walked {
  const tally: Tally = new Map()
  const shapes: Array<Drawn['shapes'][number]> = []
  const connectors: Array<Drawn['connectors'][number]> = []
  /** The nodes that are open, the outermost first: a list, so that no function calls itself, and never longer than the shapes. */
  const open: Open[] = []
  const place: Place = { text, at: body, stop: body }

  /** How far the statement at the place is set in: the blanks from it back to the start of its line, a tab one sign as a space is; -1 where other signs stand before it on its line. */
  function setInAt(): number {
    let from = place.at
    while (from > 0 && isBlank(text[from - 1])) from--
    return from === 0 || endsLine(text[from - 1]) ? place.at - from : -1
  }

  /** How many signs the id at a place has; 0 where none stands there or it is longer than an id may be. */
  function idLength(from: number): number {
    const bound = Math.min(place.stop, from + MERMAID_LIMITS.id + 1)
    let at = from
    while (at < bound && !ENDS_ID.has(text[at])) at++
    return at - from > MERMAID_LIMITS.id ? 0 : at - from
  }

  /**
   * The words of a form whose opening was read, where the form closes at the end of its line: words in quotes
   * end at their quote, over lines too, and plain words where the line ends with the closing mark. Undefined
   * where the form does not close so.
   */
  function wordsBefore(close: string): string | undefined {
    if (text[pastBlanks(text, place.at)] === '"') {
      const read = wordsUpTo(place, [close])
      const end = lineEndFrom(text, place.at)
      if (!read || pastBlanks(text, place.at) < end) return undefined
      place.stop = end
      return read.words
    }
    let end = place.stop
    while (end > place.at && isBlank(text[end - 1])) end--
    const closes = end - close.length
    return closes >= place.at && text.startsWith(close, closes) ? text.slice(place.at, closes).trim() : undefined
  }

  /** The shape and the words of the line at the place: an id with one form that closes at the end of the line, or else the whole line as words alone. */
  function nodeAt(): { kind: ShapeKind; words: string } {
    const { at: from, stop } = place
    const id = idLength(from)
    const form = id > 0 ? FORMS.find(({ open }) => text.startsWith(open, from + id)) : undefined
    if (form) {
      place.at = from + id + form.open.length
      const words = wordsBefore(form.close)
      if (words !== undefined) {
        if (form.other) leaveOut(tally, 'otherShapes')
        return { kind: form.kind, words }
      }
      place.stop = stop
    }
    return { kind: PLAIN, words: text.slice(from, stop).trim() }
  }

  /** A line that decorates the node above it: counted under its kind, and no word of it is kept. False where no node stands above. */
  function decorates(kind: string): boolean {
    if (shapes.length === 0) return false
    leaveOut(tally, kind)
    return true
  }

  /** Whether an icon line begins at the place: its word before a bracket, a blank or the end of the line. */
  function iconAt(): boolean {
    const after = place.at + ICON.length
    return text.startsWith(ICON, place.at) && (after >= place.stop || text[after] === '(' || isBlank(text[after]))
  }

  /** Reads the line at the place; false where it is not read: a statement that does not begin its line is none. */
  function statement(): boolean {
    const setIn = setInAt()
    if (setIn < 0) return false
    if (text.startsWith(CLASSES, place.at)) return decorates('styles')
    if (iconAt()) return decorates('nodeIcons')
    const { kind, words } = nodeAt()
    while (open.length > 0 && open[open.length - 1].setIn >= setIn) open.pop()
    const parent = open.at(-1)
    const shape = shapes.push({ kind, label: labelOfWords(words, tally) }) - 1
    // A new connector of a diagram has an arrow at its end: a branch has a head at neither.
    if (parent) connectors.push({ from: { shape: parent.shape }, to: { shape }, style: { arrowStart: 'none', arrowEnd: 'none' } })
    open.push({ shape, setIn })
    return true
  }

  eachStatement(place, tally, lineEndFrom, () => {
    const read = statement()
    // The nodes are bounded before more are kept: past the bound the file is refused, so the walk ends here.
    if (shapes.length > IMPORT_LIMITS.laidOfEach) place.stop = text.length
    return read
  })

  const past = tooMany(shapes.length, connectors.length)
  if (past) return past
  if (shapes.length === 0) return { refused: NO_NODE }
  return { drawn: { shapes, zones: [], connectors, direction: 'right' }, tally }
}

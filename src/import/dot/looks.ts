import type { ArrowHead, DashStyle, ShapeKind } from '../../model/types'
import { DOT_LIMITS } from './limits'
import type { Id } from './scan'

/**
 * What is kept of the attributes of a node, an edge and a graph: the few that are read. Of an attribute that
 * names a file or an address only THAT it is there is kept, by its key: its value is never kept.
 */
interface Look {
  /** The label as it is written, escapes and all. */
  label?: string
  /** The label stands between angle brackets: it is read for its words alone. */
  angled?: boolean
  /** A key names an address or a hint. */
  link?: boolean
  /** How many further labels stand beside it that are not read. */
  asides?: number
}
interface Styled {
  invisible?: boolean
  bold?: boolean
}
export interface NodeLook extends Look, Styled {
  shape?: string
  rounded?: boolean
  /** A key names a picture on a disk. */
  picture?: boolean
  /** Where the file says that the node stands, as it is written: no more of it than a place is read from. */
  pos?: string
  /** The two sides that the file says, as they are written: no more of each than a number is read from. */
  width?: string
  height?: string
  /** A key is none of Graphviz's for a node: a detail of the file's own. */
  detail?: boolean
}
export interface EdgeLook extends Look, Styled {
  dir?: string
  head?: string
  tail?: string
  dash?: DashStyle
}
export interface GraphLook extends Look {
  rankdir?: string
  /** The box that the file gives these braces, as it is written: no more of it than a box is read from. It is of these braces alone. */
  bb?: string
}

/** The most signs of a value that is one word of a fixed list: a longer one is none of them. */
const WORD = 32
/** The most signs of a `style` that are read: it is a short list of words. */
const STYLE = 200
/** The most signs of a number that are kept: one more than are read, so that a longer number is seen to be longer. */
const NUMBER = DOT_LIMITS.numberSigns + 1
/** The most signs of a place that are kept: two numbers, the comma after the first, the sign that ends the second, and one sign more, for a blank among them. */
const PLACE = 2 * NUMBER + 1
/** The most signs of a box that are kept: four numbers and the sign after each, so that a fifth number is seen by its comma. */
const BOX = 4 * NUMBER

const LINKS: ReadonlySet<string> = new Set(
  ['', 'head', 'tail', 'edge', 'label'].flatMap((end) => ['URL', 'href', 'target', 'tooltip'].map((key) => end + key)),
)
const PICTURES: ReadonlySet<string> = new Set(['image', 'shapefile'])
const ASIDES: ReadonlySet<string> = new Set(['xlabel', 'headlabel', 'taillabel'])
/** The keys of Graphviz for a node that are not read and are no detail of the file's own: how it is drawn and laid out, which a diagram says in its own way. */
const DRAWN_BY_GRAPHVIZ: ReadonlySet<string> = new Set(
  'area class color colorscheme comment distortion fillcolor fixedsize fontcolor fontname fontsize gradientangle group id imagepos imagescale labelloc layer margin nojustify ordering orientation penwidth peripheries pin rects regular root samplepoints showboxes sides skew sortv vertices xlp z _draw_ _ldraw_'.split(' '),
)

/**
 * What is kept of a value that numbers are read from: the whole of a value of no more signs than `most`. Of a
 * longer one its first `most` signs as far as the last comma or mark of exclamation among them, the signs that
 * end a number: a number that runs up to the cut may go on behind it, so nothing of it is kept.
 */
function numbersKept(value: Id, most: number): string {
  if (value.text.length <= most) return value.text
  const cut = value.text.slice(0, most)
  return cut.slice(0, Math.max(cut.lastIndexOf(','), cut.lastIndexOf('!')) + 1)
}

/** The words of a `style`, which are written with commas between them. */
const stylesOf = (value: Id): Set<string> => new Set(value.text.slice(0, STYLE).split(',').map((word) => word.trim()))

/** What every kind of thing reads of one attribute; false where the key is not one of them. */
function shared(look: Look & Styled, key: string, value: Id): boolean {
  if (key === 'label') {
    look.label = value.text
    look.angled = value.how === 'angled'
  } else if (LINKS.has(key)) look.link = true
  else if (ASIDES.has(key)) look.asides = (look.asides ?? 0) + 1
  else return false
  return true
}

export function nodeSays(look: NodeLook, key: string, value: Id): void {
  if (shared(look, key, value)) return
  if (key === 'shape') look.shape = value.text.slice(0, WORD)
  else if (key === 'style') {
    const styles = stylesOf(value)
    look.rounded = styles.has('rounded')
    look.invisible = styles.has('invis')
    look.bold = styles.has('bold')
  } else if (PICTURES.has(key)) look.picture = true
  else if (key === 'pos') look.pos = numbersKept(value, PLACE)
  else if (key === 'width') look.width = numbersKept(value, NUMBER)
  else if (key === 'height') look.height = numbersKept(value, NUMBER)
  else if (!DRAWN_BY_GRAPHVIZ.has(key)) look.detail = true
}

export function edgeSays(look: EdgeLook, key: string, value: Id): void {
  if (shared(look, key, value)) return
  if (key === 'dir') look.dir = value.text.slice(0, WORD)
  else if (key === 'arrowhead') look.head = value.text.slice(0, WORD)
  else if (key === 'arrowtail') look.tail = value.text.slice(0, WORD)
  else if (key === 'style') {
    const styles = stylesOf(value)
    look.dash = styles.has('dashed') ? 'dashed' : styles.has('dotted') ? 'dotted' : undefined
    look.invisible = styles.has('invis')
    look.bold = styles.has('bold')
  }
}

export function graphSays(look: GraphLook, key: string, value: Id): void {
  if (shared(look, key, value)) return
  if (key === 'rankdir') look.rankdir = value.text.slice(0, WORD)
  else if (key === 'bb') look.bb = numbersKept(value, BOX)
}

/** What braces take over of the braces around them: everything that those say of themselves but their box. */
export function handedDown(around: GraphLook = {}): GraphLook {
  const look = { ...around }
  delete look.bb
  return look
}

const KINDS: ReadonlyMap<string, ShapeKind> = new Map<string, ShapeKind>([
  ...['box', 'rect', 'rectangle', 'square', 'record'].map((shape): [string, ShapeKind] => [shape, 'box']),
  ['Mrecord', 'roundedBox'],
  ...['ellipse', 'oval', 'circle', 'doublecircle', 'egg', 'point', 'Mcircle'].map((shape): [string, ShapeKind] => [shape, 'ellipse']),
  ['diamond', 'diamond'],
  ['Mdiamond', 'diamond'],
  ['hexagon', 'hexagon'],
  ['parallelogram', 'parallelogram'],
  ['cylinder', 'cylinder'],
  ['note', 'note'],
  ...['plaintext', 'none', 'plain'].map((shape): [string, ShapeKind] => [shape, 'text']),
])
const RECORDS: ReadonlySet<string> = new Set(['record', 'Mrecord'])

/**
 * The kind of shape that a node becomes, and the kind under which it is counted as left out where the diagram
 * does not carry it whole: a shape that the app has not is a plain box, and a record, or a label between angle
 * brackets, is a box with its words. `fields`: the label is a record's, whose fields are its lines.
 */
export function kindOf(look: NodeLook): { kind: ShapeKind; fields: boolean; leftOut?: 'otherShapes' | 'tables' } {
  const known = look.shape === undefined ? 'ellipse' : KINDS.get(look.shape)
  if (!known) return { kind: 'box', fields: false, leftOut: look.angled ? 'tables' : 'otherShapes' }
  const fields = !look.angled && RECORDS.has(look.shape ?? '')
  const table = !!look.angled || fields
  const kind = known === 'box' && look.rounded ? 'roundedBox' : known === 'text' && table ? 'box' : known
  return table ? { kind, fields, leftOut: 'tables' } : { kind, fields }
}

/** The heads that the app draws, by the first shape that an arrow's word names; `plain`: an arrow stands for a head that the app has not. */
const HEADS: ReadonlyArray<readonly [word: string, head: ArrowHead, plain: boolean]> = [
  ['normal', 'arrow', false],
  ['none', 'none', false],
  ['inv', 'arrow', false],
  ['vee', 'arrow', false],
  ['dot', 'dot', false],
  ['tee', 'bar', false],
  ['box', 'arrow', true],
  ['diamond', 'arrow', true],
  ['crow', 'arrow', true],
  ['curve', 'arrow', true],
  ['icurve', 'arrow', true],
]

/** The head for one word of `arrowhead` or `arrowtail`: `o` (open) and `l` or `r` (half) before a shape change nothing; a second shape is not drawn. */
function headOf(word: string | undefined): { head: ArrowHead; plain: boolean } {
  if (word === undefined) return { head: 'arrow', plain: false }
  let shape = word.startsWith('o') ? word.slice(1) : word
  if (shape.startsWith('l') || shape.startsWith('r')) shape = shape.slice(1)
  const found = HEADS.find(([name]) => shape.startsWith(name))
  return found ? { head: found[1], plain: found[2] || shape.length > found[0].length } : { head: 'arrow', plain: true }
}

const NO_HEAD = { head: 'none', plain: false } as const

/** The two heads of an edge. `headed`: it is written `->`, which wears a head at its end unless `dir` says another. */
export function headsOf(look: EdgeLook, headed: boolean): { arrowStart: ArrowHead; arrowEnd: ArrowHead; plain: boolean } {
  const dir = look.dir ?? (headed ? 'forward' : 'none')
  const end = dir === 'forward' || dir === 'both' ? headOf(look.head) : NO_HEAD
  const start = dir === 'back' || dir === 'both' ? headOf(look.tail) : NO_HEAD
  return { arrowStart: start.head, arrowEnd: end.head, plain: start.plain || end.plain }
}

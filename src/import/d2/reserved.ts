import type { ArrowHead, ShapeKind } from '../../model/types'

/** The shape words that are drawn as a kind of their own. No word and `rectangle` are a box; every other word is a plain box, and counted. */
export const KIND_OF: ReadonlyMap<string, ShapeKind> = new Map<string, ShapeKind>([
  ['square', 'box'],
  ['circle', 'ellipse'],
  ['oval', 'ellipse'],
  ['diamond', 'diamond'],
  ['hexagon', 'hexagon'],
  ['parallelogram', 'parallelogram'],
  ['cloud', 'cloud'],
  ['cylinder', 'cylinder'],
  ['queue', 'pipe'],
  ['person', 'person'],
  ['c4-person', 'person'],
  ['text', 'text'],
  ['code', 'text'],
])

/** The shape words of a table and a class: one box, and the keys inside are its rows. Both spellings of a word. */
export const WITH_ROWS: ReadonlySet<string> = new Set(['sql_table', 'sql-table', 'class'])

/** The shape words of a sequence diagram: drawn as what it holds, and said. */
export const SEQUENCES: ReadonlySet<string> = new Set(['sequence_diagram', 'sequence-diagram'])

/** The shape word of a picture: a plain box. Its address is never kept, and no key inside it is a shape. */
export const PICTURE = 'image'

/** The shape word of a shape that is its words alone: what a key with a block string is where it says no shape. */
export const TEXT = 'text'

/** The arrowhead words that are drawn as they are. Every other word is an arrow. */
export const HEAD_OF: ReadonlyMap<string, ArrowHead> = new Map<string, ArrowHead>([
  ['triangle', 'arrow'],
  ['arrow', 'arrow'],
  ['circle', 'dot'],
])

/** The keys that hold the other boards of a file: each key inside one is a board. */
export const BOARDS: ReadonlySet<string> = new Set(['layers', 'scenarios', 'steps'])

/** The keys of a size, a place or a look that is the app's own: counted once for the shape or the connector. */
export const LOOKS: ReadonlySet<string> = new Set(['width', 'height', 'top', 'left', 'class'])

/** The two keys of the ends of a connector. */
export const HEADS = { 'source-arrowhead': 'source', 'target-arrowhead': 'target' } as const
export type HeadKey = keyof typeof HEADS
export const isHead = (word: string): word is HeadKey => word === 'source-arrowhead' || word === 'target-arrowhead'

/** Every key that D2 keeps for itself: a step of a key that is one of these, and not quoted, never becomes a shape. */
export const RESERVED: ReadonlySet<string> = new Set([
  'label',
  'shape',
  'direction',
  'style',
  'icon',
  'link',
  'tooltip',
  'near',
  'classes',
  'vars',
  'layout',
  'grid-rows',
  'grid-columns',
  'grid-gap',
  'vertical-gap',
  'horizontal-gap',
  'constraint',
  'annotation',
  'd2-config',
  'd2-legend',
  ...LOOKS,
  ...BOARDS,
  ...Object.keys(HEADS),
])

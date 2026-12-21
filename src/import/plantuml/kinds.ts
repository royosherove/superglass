import type { ShapeKind } from '../../model/types'
import type { Refused } from '../result'

const BOXES = [
  'rectangle', 'component', 'agent', 'artifact', 'card', 'file', 'folder', 'frame', 'node', 'package', 'process', 'action', 'stack', 'storage',
  'collections', 'class', 'abstract', 'annotation', 'enum', 'exception', 'protocol', 'struct', 'record', 'dataclass', 'metaclass', 'stereotype',
  'entity', 'object', 'map',
] as const

/** The word that declares a shape, and the kind of shape that it becomes. */
export const SHAPE_WORDS: ReadonlyMap<string, ShapeKind> = new Map<string, ShapeKind>([
  ...BOXES.map((word): [string, ShapeKind] => [word, 'box']),
  ['database', 'cylinder'],
  ['queue', 'pipe'],
  ['cloud', 'cloud'],
  ['hexagon', 'hexagon'],
  ['diamond', 'diamond'],
  ['usecase', 'ellipse'],
  ['interface', 'ellipse'],
  ['circle', 'ellipse'],
  ['boundary', 'ellipse'],
  ['control', 'ellipse'],
  ['actor', 'person'],
  ['person', 'person'],
  ['label', 'text'],
])

/** The words whose shape is of another kind where it is declared with a body: the lines of a body are read in a box. */
export const KIND_WITH_BODY: ReadonlyMap<string, ShapeKind> = new Map<string, ShapeKind>([['interface', 'box']])

/** The words that, with `{` at the end of their line, open a group: a zone with its label as the title. */
export const GROUP_WORDS: ReadonlySet<string> = new Set([
  'package', 'node', 'folder', 'frame', 'cloud', 'database', 'rectangle', 'component', 'card', 'artifact', 'file', 'hexagon', 'process', 'queue',
  'stack', 'storage', 'action', 'namespace',
])

/** The keys of the refusals that are this reader's own. Each has its sentence in the reader's words. */
export type OwnKey = 'sequence' | 'mixed' | 'activity' | 'mindmap' | 'gantt' | 'otherKind' | 'macros' | 'lines'

/** A refusal of this reader's own, by its key. */
export const own = (key: OwnKey): Refused => ({ kind: 'own', key })

/**
 * The first word of a line that only a sequence diagram holds: a block with such a line is one, unless it declares
 * what a sequence diagram has no word for. Which words these are is a guess: no page of the format says how its
 * own tool tells the kind.
 */
export const SEQUENCE_WORDS: ReadonlySet<string> = new Set(['participant', 'activate', 'deactivate', 'autonumber', 'alt', 'loop'])

/**
 * What a word that declares a participant of a sequence diagram draws: a box, a person, or a plain box that is
 * counted as another shape. A database is such a box: a store takes no part in a run, so Play could not walk a
 * message to it.
 */
export type Declares = 'box' | 'person' | 'other'

/** The words that declare a participant of a sequence diagram. A block that declares its shapes by these alone, each on one line, may be one. */
export const PARTICIPANT_WORDS: ReadonlyMap<string, Declares> = new Map<string, Declares>([
  ['participant', 'box'],
  ['actor', 'person'],
  ['boundary', 'other'],
  ['control', 'other'],
  ['entity', 'other'],
  ['database', 'other'],
  ['collections', 'other'],
  ['queue', 'other'],
])

/** The marks after the receiver of a message, which only a sequence diagram writes. */
export const MESSAGE_MARKS = { activates: '++', deactivates: '--', creates: '**', destroys: '!!' } as const

/** The key of the refusal of a block that begins with another word than `@startuml`, by that word. */
export const blockRefusal = (word: string): OwnKey => (word === 'mindmap' || word === 'gantt' ? word : 'otherKind')

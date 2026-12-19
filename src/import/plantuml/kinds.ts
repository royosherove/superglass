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
export type OwnKey = 'sequence' | 'activity' | 'state' | 'mindmap' | 'gantt' | 'otherKind' | 'macros' | 'lines'

/** A refusal of this reader's own, by its key. */
export const own = (key: OwnKey): Refused => ({ kind: 'own', key })

/** A kind of diagram that is not opened, as the key of its refusal. */
type OtherKind = Extract<OwnKey, 'sequence' | 'state'>

/** The first word of a line that only a diagram of another kind holds. Which words these are is a guess: no page of the format says how its own tool tells the kind. */
export const KIND_WORDS: ReadonlyMap<string, OtherKind> = new Map<string, OtherKind>([
  ['participant', 'sequence'],
  ['activate', 'sequence'],
  ['deactivate', 'sequence'],
  ['autonumber', 'sequence'],
  ['alt', 'sequence'],
  ['loop', 'sequence'],
  ['state', 'state'],
])

/** The key of the refusal of a block that begins with another word than `@startuml`, by that word. */
export const blockRefusal = (word: string): OwnKey => (word === 'mindmap' || word === 'gantt' ? word : 'otherKind')

/** The lines of the preprocessor that read another file or an address. None is followed. */
export const INCLUDES: ReadonlySet<string> = new Set(['include', 'includeurl', 'include_many', 'include_once', 'includesub', 'import'])

/** The words of the preprocessor whose lines run to an end word, with that word. */
export const RUNS_TO: ReadonlyMap<string, string> = new Map([
  ['procedure', 'endprocedure'],
  ['function', 'endfunction'],
  ['definelong', 'enddefinelong'],
  ['while', 'endwhile'],
  ['foreach', 'endfor'],
  ['if', 'endif'],
  ['ifdef', 'endif'],
  ['ifndef', 'endif'],
])

import type { Finding, FindingKind } from '../../../api/check'
import type { ArchDocument, ID } from '../../../model/types'
import { nameInRoom } from '../../phases/words'

/**
 * What the check finds, said to a person who looks at the drawing. The sentence of a finding itself
 * (../../../api/check.ts) names operations and ids for an agent; here it is one short sentence that names the
 * shapes and the connector as they are written on the stage.
 */

export const CHECK_TITLE = 'Check the picture'
export const CHECK_HINT = 'Lists what is hard to read here. A row takes you to it.'
export const FIX_TITLE = 'Fix lines and layers'
export const FIX_HINT = 'Turns lines, moves their labels, removes an empty layer. No shape moves.'
export const NO_SHAPES = 'The diagram has no shapes yet'
export const NOTHING_TO_FIX = 'Nothing to fix in this diagram.'

const things = (count: number): string => `${count} ${count === 1 ? 'thing' : 'things'}`

/** The first line of the window. */
export const foundCounted = (count: number): string => `${things(count)} to look at`

/** Under the rows, where there are more than the window lists. */
export const moreFound = (count: number): string => `And ${count} more. They are listed once some of these are gone.`

/** What going to a row says. */
export const foundAt = (at: number, count: number, sentence: string): string => `${at + 1} of ${count}: ${sentence}`

const NO_NAME: Record<'shape' | 'zone' | 'connector', string> = { shape: 'a shape with no name', zone: 'a zone with no name', connector: 'a connector with no label' }

/** The most letters of a name where a sentence says two or three of them. */
const ROOM = 20

const oneLine = (words: string | undefined): string => (words ?? '').replace(/\s+/g, ' ').trim()

const named = (words: string | undefined, what: keyof typeof NO_NAME): string => {
  const line = oneLine(words)
  return line === '' ? NO_NAME[what] : nameInRoom(line, ROOM)
}

const capital = (sentence: string): string => `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`

/** "“A”", "“A” and “B”", "“A” and 3 more shapes". */
function shapesNamed(doc: ArchDocument, ids: readonly ID[]): string {
  const [first, second] = ids.map((id) => named(doc.nodes[id]?.label, doc.nodes[id]?.kind === 'zone' ? 'zone' : 'shape'))
  if (ids.length > 2) return `${first} and ${ids.length - 1} more shapes`
  return second === undefined ? first : `${first} and ${second}`
}

/** The connector by its label, else by its two ends. */
function connectorNamed(doc: ArchDocument, id: ID): string {
  const edge = doc.edges[id]
  if (!edge || oneLine(edge.label) !== '') return named(edge?.label, 'connector')
  return `the line from ${shapesNamed(doc, [edge.source.nodeId])} to ${shapesNamed(doc, [edge.target.nodeId])}`
}

const SAYS: Record<FindingKind, (doc: ArchDocument, finding: Finding) => string> = {
  overlap: (doc, { shapes }) =>
    shapes.length === 2 && doc.nodes[shapes[1]]?.kind === 'zone' ? `${shapesNamed(doc, [shapes[0]])} stands across the edge of ${shapesNamed(doc, [shapes[1]])}.` : `${shapesNamed(doc, shapes)} overlap.`,
  stacked: (doc, { shapes }) => `${shapesNamed(doc, shapes)} hide each other in the flat view: they are on two layers.`,
  through: (doc, { shapes, connectors }) => `${connectorNamed(doc, connectors[0])} runs through ${shapesNamed(doc, shapes)}.`,
  shared: (doc, { connectors }) => `${connectorNamed(doc, connectors[0])} and ${connectorNamed(doc, connectors[1])} run on top of each other.`,
  label: (doc, { shapes, connectors }) => `the label ${connectorNamed(doc, connectors[0])} lies on ${shapesNamed(doc, shapes)}.`,
  'words-over': (doc, { connectors }) => `the labels ${connectors.map((id) => connectorNamed(doc, id)).join(' and ')} lie on each other.`,
  'empty-zone': (doc, { shapes }) => `${shapesNamed(doc, shapes)} has nothing in it.`,
  'tight-label': (doc, { shapes }) => `the name ${shapesNamed(doc, shapes)} does not fit its shape.`,
  'name-covered': (doc, { shapes: [named, by] }) => `${shapesNamed(doc, [by])} covers the name under ${shapesNamed(doc, [named])}.`,
  loop: (doc, { connectors }) => `${connectorNamed(doc, connectors[0])} turns back over itself.`,
  'crowded-loop': (doc, { shapes }) => `a loop at ${shapesNamed(doc, shapes)} has no room.`,
  'sankey-crowded': () => 'a Sankey has more bars in one column than its frame has room to name.',
  'empty-layer': (doc, { layers }) => {
    const name = oneLine(doc.layers.find((layer) => layer.id === layers?.[0])?.name)
    return `${name === '' ? 'a layer with no name' : `the layer ${nameInRoom(name, ROOM)}`} is empty.`
  },
  'name-unread': (doc, { shapes, connectors }) => `${connectors.length > 0 ? connectorNamed(doc, connectors[0]) : shapesNamed(doc, shapes)} cannot be read in its colour.`,
  'copy-behind': (doc, { shapes }) => `the diagram inside ${shapes.length === 0 ? 'a shape' : shapesNamed(doc, shapes)} is behind its original.`,
  'too-large': () => 'this diagram is too large to check whole. The rest of this list was found before the check stopped.',
}

/** One finding of the open diagram of `doc`, as a sentence for a person. */
export const foundSaid = (doc: ArchDocument, finding: Finding): string => capital(SAYS[finding.kind](doc, finding))

export interface FixedFacts {
  /** What the check found before, and what of that stays. */
  before: number
  left: number
  /** The fixing came to its bound before it had looked at everything. */
  ended: boolean
}

/** The first message of a fix: what was done and the way back, or that nothing was. */
export function fixedToast({ before, left, ended }: FixedFacts, undo: string | undefined): string {
  if (before > left) return `Fixed ${things(before - left)}. No shape moved. ${undo || 'Undo'} takes it back.`
  if (ended) return 'This diagram is too large to fix whole, and nothing was changed.'
  if (before === 0) return NOTHING_TO_FIX
  return before === 1 ? 'The one thing found cannot be fixed without you: nothing was changed.' : `None of the ${before} things found can be fixed without you: nothing was changed.`
}

/** The second message: what is left for a person, and where it is listed. Empty where nothing is, or nothing is known to be. */
export function leftToast({ before, left, ended }: FixedFacts): string {
  if (ended && before > left) return `The diagram is large and not all of it was looked at: “${FIX_TITLE}” goes on.`
  return left > 0 ? `${left} left: “${CHECK_TITLE}” shows ${left === 1 ? 'it' : 'them'}.` : ''
}

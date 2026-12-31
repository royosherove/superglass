import { count, inWords } from '../../api/insertDiagram'
import { nameInMarksWhole } from '../../api/labelSaid'
import { inMarks } from './copyNames'

/** What the window of "Put a copy of a diagram here…" says, and what is said after it. Pure. */

export const SEARCH_DIAGRAMS = 'Search the diagrams of your workspace'
export const ENTER_PUTS = 'Put it inside'
export const READING_LIST = 'Reading the workspace…'
export const NO_LIST = 'The local server does not answer. Nothing was changed.'
export const NO_OTHER_DIAGRAM = 'Your workspace has no other diagram yet.'
export const CANNOT_BE_READ = 'Its file cannot be read'
export const NOT_PUT = 'The copy could not be put in. Nothing was changed.'
export const SHAPE_IS_GONE = 'The shape is no longer on this diagram. Nothing was changed.'
export const KEEP_INSIDE = 'Keep it'
export const REPLACE_INSIDE = 'Replace it'

export const putTitle = (shape: string): string => `Put a copy of a diagram inside ${inMarks(shape)}`
export const replaceTitle = (shape: string): string => `Replace what is inside ${inMarks(shape)}?`
export const noneCalled = (typed: string): string => `No diagram of your workspace is called ${nameInMarksWhole(typed)}.`
export const readingOne = (name: string): string => `Reading ${inMarks(name)}…`
export const noLongerThere = (name: string): string => `Your workspace no longer has ${inMarks(name)}. Nothing was changed.`
export const unreadableNow = (name: string): string => `${inMarks(name)} could not be read. Nothing was changed.`

/** Before a diagram that a shape has gives way: what it is, and what happens to it. */
export function replaceQuestion(inside: string, shapes: number, others: number, original: string): string {
  const goes = others === 0 ? `The copy of ${inMarks(original)} takes its place.` : `Here the copy of ${inMarks(original)} takes its place. ${count(others, 'other shape')} still ${others === 1 ? 'opens' : 'open'} it.`
  return `${inMarks(inside)} is inside now, with ${count(shapes, 'shape')}. ${goes}`
}

/** What a row says under the name of a diagram: its id where that is another word, and how much it holds. */
export function rowDetail({ id, name, shapes, inside, unreadable }: { id: string; name: string; shapes: number; inside: number; unreadable: boolean }): string {
  const holds = unreadable ? CANNOT_BE_READ : [count(shapes, 'shape'), ...(inside > 0 ? [`${count(inside, 'diagram')} inside`] : [])].join(', ')
  return id === name ? holds : `${id} · ${holds}`
}

export interface PutTold {
  original: string
  shape: string
  shapes: number
  connectors: number
  /** Diagrams further in. */
  further: number
  /** What the operation says of what the original keeps (`leftOutSaid`). */
  leftOut?: string
  /** The phase that the copy shows, where it is the original as of one. */
  phase?: string
  filesLeft?: number
  picturesLeft?: number
  /** The key of Undo, as the registry prints it. */
  undo?: string
}

const noRoom = (amount: number | undefined, one: string): string[] => (amount ? [`${count(amount, one)} did not come along: the drawing has no room for more.`] : [])

/** After a copy was put in: what came, what stayed behind, and the way back. */
export function putSaid({ original, shape, shapes, connectors, further, leftOut, phase, filesLeft, picturesLeft, undo }: PutTold): string {
  const what = inWords([count(shapes, 'shape'), ...(connectors > 0 ? [count(connectors, 'connector')] : []), ...(further > 0 ? [`${count(further, 'diagram')} further in`] : [])])
  return [
    `Put a copy of ${inMarks(original)} inside ${inMarks(shape)}: ${what}.`,
    ...(phase === undefined ? [] : [`It shows ${inMarks(original)} as of its phase ${inMarks(phase)}.`]),
    ...(leftOut === undefined ? [] : [leftOut]),
    ...noRoom(filesLeft, 'file'),
    ...noRoom(picturesLeft, 'picture'),
    `${undo ?? 'Undo'} takes it out again.`,
  ].join(' ')
}

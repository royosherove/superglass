import { nameInMarksWhole } from '../../api/labelSaid'
import type { LinkRole } from '../../model/types'
import { OUTSIDE_THIS_DIAGRAM } from '../../workMark/words'

/**
 * The words of a way in and a way out of a diagram inside a shape, each written once. On screen these and no
 * other: "Goes in at {shape}", "Comes out of {shape}", "Where the app chooses", and for the end a connector
 * starts from, with nothing said, what a run does there by the connector's role.
 */

/** Which end of a connector: the one it starts from, or the one its arrow points at. */
export type EndName = 'source' | 'target'

/** The other end of a connector. */
export function otherEnd(end: EndName): EndName {
  return end === 'target' ? 'source' : 'target'
}

/** The field's name: the end the arrow points at goes in, the end it starts from comes out. */
export const FIELD_WORDS: Record<EndName, string> = { target: 'Goes in at', source: 'Comes out of' }

/** The row for nothing said at the end the arrow points at, and for a relation at either end. */
export const APP_CHOOSES = 'Where the app chooses'

/** Why a shape inside is greyed in AI factory for a connector that carries work or a unit. */
export const NO_PART = 'takes no part in a run'

/** Under the shapes of a hand-off's "Comes out of": a way out names one shape. */
export const ONE_SHAPE_NOTE = ['Only work that ends at this shape leaves here.', 'The rest needs a connector that says nothing, or one of its own.'] as const

/** The last row of the list by a selected connector. */
export const OPEN_AND_SHOW = 'Open it and show me'

/** The heading of the list in the outer shape's panel. */
export const WAYS_HEADING = 'Ways in and out'

/**
 * What a run does at the end a connector STARTS from when nothing is said there: a hand-off leaves when the
 * inside is done, a call is not made, a use is held by the outer shape. A relation carries nothing.
 */
export function startWords(role: LinkRole, shape: string): string {
  if (role === 'flow') return 'When the inside is done'
  if (role === 'call') return 'Not made: say which shape inside makes it'
  if (role === 'uses') return `Held by ${shape} for its whole visit`
  return APP_CHOOSES
}

/** The row for nothing said, for an end. */
export function nothingSaidWords(end: EndName, role: LinkRole, shape: string): string {
  return end === 'target' ? APP_CHOOSES : startWords(role, shape)
}

/**
 * A connector of a shape named for the shape at its other end: "from Source control", "to Coding agent",
 * "calls LLM gateway", "uses Cloud computers"; and, read from the other side, "called by …" and "used by …".
 */
export function wayWords(end: EndName, role: LinkRole, other: string): string {
  if (end === 'target') return role === 'call' ? `called by ${other}` : role === 'uses' ? `used by ${other}` : `from ${other}`
  return role === 'call' ? `calls ${other}` : role === 'uses' ? `uses ${other}` : `to ${other}`
}

/** A connector that carries nothing, named for the shape at its other end, the same from either end: "related to Rider's app". */
export const relatedWords = (other: string): string => `related to ${other}`

/** The first row of a rim arrow's list, and what the command's list says of each shape: the going, by the outside shape's name. */
export function goToWords(outside: string): string {
  return `Go to ${outside}`
}

/** What pointing at a rim arrow, and at the name on its plate, says first: a press goes there. */
export function goHintWords(outside: string): string {
  return `${goToWords(outside)}, ${OUTSIDE_THIS_DIAGRAM}.`
}

/** What a going says where the shape its rim arrow names is no longer in the diagram above. */
export const OUTSIDE_GONE = 'That shape is gone.'

/** What the screen reader hears once at arrival: what was left, where the person stands, and the way back by its command's own name (`returns`: whether a place of the inside was taken to come back to). */
export function leftWords(inside: string, outside: string, above: string, back: string, returns: boolean): string {
  return `Left ${nameInMarksWhole(inside)}. At ${outside}, in ${nameInMarksWhole(above)}. ${back} ${returns ? 'returns' : NO_RETURN}.`
}

/** What is said of the way back where no shape of the inside can be lit (every layer hidden, locked or dimmed): the message and the screen reader's sentence end with it. */
const NO_RETURN = 'will not return inside: nothing there can be lit'

/** The message of a going: where the person stands and the way back, by its command's name and chord (" (⌘[)", or nothing). */
export function arrivedWords(outside: string, back: string, chord: string): string {
  return `At ${outside}. ${back} returns inside${chord}.`
}

/** The message of a going out of an inside where no shape can be lit (every layer hidden, locked or dimmed). */
export function noReturnWords(outside: string, back: string): string {
  return `At ${outside}. ${back} ${NO_RETURN}.`
}

/**
 * The command that leaves the open diagram for a shape outside it: its name, what it says of itself, why it is
 * greyed inside a diagram no connector leads out of, or one whose connectors are tied to no shape in it (a
 * diagram that holds no shape yet has no link at its rim; at the top diagram it says what "Back to the diagram
 * above" says there), and the head of its list of several.
 */
export const GO_OUTSIDE_WORDS = {
  title: 'Go to a shape outside this diagram',
  hint: 'Leaves for a shape named at the edge. Go back returns',
  noWay: 'No connector leads out of this diagram',
  noneTied: 'No connector out of this diagram is tied to a shape in it',
  several: (count: number): string => `Go to a shape outside · ${count}`,
} as const

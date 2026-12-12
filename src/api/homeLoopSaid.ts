import { HOME_LOOP_COLORS } from '../model/homeLoop'
import type { NoHomeLoop } from '../model/homeLoop'
import type { ID } from '../model/types'
import { LIMITS } from '../model/validate'

/**
 * What the API says of a loop, the thing that runs from one shape out to another and back: the answers of the
 * three operations, why one lays no loop, and its line in the outline. Every door (the API, the command line,
 * the MCP tool) hands these sentences on, so each is worded once, here.
 */

/** The two shapes of a loop as a sentence names them. */
export interface LoopShapesSaid {
  home: string
  end: string
  /** Whether "connect" joins the home to itself: of a zone it does not, so the sentence does not advise it. */
  selfConnects: boolean
}

const OUT_AND_BACK = 'a loop goes from one shape out to another and back'

const counted = (limit: number): string => limit.toLocaleString('en-US')

const { loops: IN_A_DIAGRAM, loopsInAll: IN_A_DOCUMENT } = LIMITS

/** A diagram or a document holds as many loops as a file keeps: said of one loop more, and of a batch that would leave more. */
export const NO_MORE_LOOPS_FIT = `no more loops fit: a diagram keeps ${counted(IN_A_DIAGRAM)} and a document ${counted(IN_A_DOCUMENT)}.`

/**
 * Why an operation lays no loop: the reason of the model (`whyNoHomeLoop`) as the one sentence of every door.
 * Null is a loop that the model made none of without naming a rule: what it was given as a colour is none.
 */
export function homeLoopRefused(no: NoHomeLoop | { why: 'full' } | null, { home, end, selfConnects }: LoopShapesSaid): string {
  if (no === null) return `"color" must be a colour like "${HOME_LOOP_COLORS[0]}".`
  switch (no.why) {
    case 'noHome':
      return '"home" is not a shape of this diagram.'
    case 'noEnd':
      return '"end" is not a shape of this diagram.'
    case 'same':
      return selfConnects ? `${OUT_AND_BACK}. To connect ${home} to itself, use "connect" with "from" and "to" the same.` : `${OUT_AND_BACK}: "home" and "end" are both ${home}.`
    case 'taken':
      return `there is already a loop from ${home} to ${end} (${no.by}).`
    case 'full':
      return NO_MORE_LOOPS_FIT
  }
}

export const REVERSE_BESIDE_AN_END = '"reverse" cannot be said together with "home" or "end": it swaps the two.'

export const NOTHING_TO_CHANGE = 'nothing to change: give "home", "end", "color" or "reverse".'

/** What names no loop at all: `written` is what was sent in `field`, as a sentence shows it. */
export const noHomeLoopRef = (field: string, written: string): string => `"${field}" must be the id of a loop or { "home": …, "end": … }, not ${written}.`

/** A loop in a list of the loops that are there. */
export const homeLoopListed = (id: ID, home: string, end: string): string => `${id} (${home} to ${end})`

/** No loop has this id in the diagram (`where`); `there` lists the loops that it has, or is empty. */
export const noHomeLoopCalled = (written: string, where: string, there: string): string =>
  `there is no loop ${written} in ${where}. ${there === '' ? 'There are no loops there yet.' : `Loops there: ${there}.`}`

/** No loop runs from this home to this end; `back` is the loop that runs the other way, where there is one. */
export const noHomeLoopBetween = (home: string, end: string, back: ID | undefined): string =>
  `there is no loop from ${home} to ${end}.${back === undefined ? '' : ` There is one the other way round (${back}): swap "home" and "end", or use its id.`}`

/** A loop as the outline lists it under its home; `end` is its end as the outline names a shape. */
export const homeLoopLine = (end: string, id: ID): string => `loop to ${end} and back (${id})`

export const homeLoopAdded = (id: ID, home: string, end: string): string => `Added a loop from ${home} to ${end} (${id}).`

/** What stands after a change: the two shapes where the operation named a shape or swapped them, the colour where it gave one. */
export function homeLoopUpdated(id: ID, moved: { home: string; end: string } | undefined, color: string | undefined): string {
  const now = [...(moved ? [`now from ${moved.home} to ${moved.end}`] : []), ...(color === undefined ? [] : [`colour ${color}`])]
  return `Updated the loop (${id}): ${now.join(', ')}.`
}

export const homeLoopRemoved = (id: ID, home: string, end: string): string => `Removed the loop from ${home} to ${end} (${id}).`

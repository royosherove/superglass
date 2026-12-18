import { insideCurlyMarks, oneLine } from '../../model/line'
import type { ReachWay } from '../../threats/reach'
import { shortName } from '../../ui/phases/words'
import { shortcutLabel } from '../registry'

/** The words of the commands that show the reach of a shape and step through it: their ids, their titles, their keys and what they say. */

export const REACH: Record<ReachWay, string> = { from: 'view.reachFrom', to: 'view.reachTo' }

export const TITLE: Record<ReachWay, string> = { from: 'What can be reached from here', to: 'What can reach this' }

/** One step further, or one back, of the reach that is shown. */
export type StepWay = 'on' | 'back'

export const STEP: Record<StepWay, string> = { on: 'view.reachStepOn', back: 'view.reachStepBack' }

export const STEP_TITLE: Record<StepWay, string> = { on: 'Show one step more of the reach', back: 'Show one step less of the reach' }

/** The keys that type > and <: no other command has them, and no browser keeps them on a Mac or elsewhere. */
export const STEP_KEYS: Record<StepWay, string[]> = { on: ['Shift+.'], back: ['Shift+,'] }

/** Under the greyed rows of the two steps, while no reach is shown. */
export const REACH_FIRST = 'Ask what can be reached from a shape first'

/** Under the greyed rows of the two steps, while the reach that is shown has one step or none. */
export const TWO_STEPS_FIRST = 'For a reach of two steps or more'

/** Under the greyed rows, while the selection is not one shape alone. */
export const ONE_SHAPE_FIRST = 'Select one shape first'

/** Under the greyed rows, with one zone selected: a zone is asked by the flows that cross it, and the reach of what stands in it is not the reach of the zone. */
export const NOT_A_ZONE = 'Select one shape that is no zone first'

/** Under the greyed rows, with one such shape selected in a drawing that holds no trust boundary. */
export const BOUNDARY_FIRST = 'For a drawing with a trust boundary'

/** The most letters of a shape's name and of a layer's name in the sentence: both at their longest, it has 120 letters at the most. */
const ROOM = { shape: 22, layer: 16 } as const

/** A name of the drawing inside the sentence: on one line, without marks that are not seen, cut, and in quotes that it cannot close. */
function named(name: string, room: number, nameless: string): string {
  const shown = shortName(insideCurlyMarks(oneLine(name)), room)
  return shown ? `“${shown}”` : nameless
}

const counted = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`

/** What the sentence is told of a reach. */
export interface ReachTold {
  way: ReachWay
  /** The name of the shape asked about. */
  name: string
  /** How many shapes are reached; the checks that were met are not among them. */
  shapes: number
  /** The most flows between the shape asked about and a shape that is reached. */
  steps: number
  /** How many checks the reach met and did not pass. */
  checks: number
  /** The layer of most trust that the reach gets to, and whether it lies deeper than the layer it began on. Left out where the drawing says no levels. */
  depth?: { layer: string; deeper: boolean }
}

function depthSays(depth: ReachTold['depth']): string {
  if (depth === undefined) return ''
  return `, ${depth.deeper ? 'down to' : 'not below'} ${named(depth.layer, ROOM.layer, 'a layer without a name')}`
}

/** The shape asked about, as a sentence of its reach begins. */
const about = (way: ReachWay, name: string): string => `${way === 'from' ? 'From' : 'To'} ${named(name, ROOM.shape, 'this shape')}`

const stoppedBy = (checks: number): string => (checks > 0 ? ` Stopped by ${counted(checks, 'check')}.` : '')

/**
 * One sentence of a reach: how many shapes in how many steps, how deep, and what stopped it. It says what can
 * be reached along the lines of the drawing, never what a process lets through.
 */
export function reachSays({ way, name, shapes, steps, checks, depth }: ReachTold): string {
  const head = `${about(way, name)}: `
  const stopped = stoppedBy(checks)
  if (shapes === 0) return `${head}${way === 'from' ? 'nothing can be reached' : 'nothing can reach it'} along the lines.${stopped}`
  return `${head}${counted(shapes, 'shape')} in ${counted(steps, 'step')}${depthSays(depth)}.${stopped || ' Nothing on the drawing stops it.'}`
}

/** What the sentence is told of a reach that is shown up to one of its steps. */
export interface StepTold {
  way: ReachWay
  /** The name of the shape asked about. */
  name: string
  /** The step that the reach is shown up to, and how many it has. */
  step: number
  steps: number
  /** How many shapes are reached in those steps, and how many checks were met in them. */
  shapes: number
  checks: number
}

/** One sentence of a reach shown up to a step: which step of how many, and what is reached and what stopped it so far. It names no layer: the reading knows how deep the whole reach gets. */
export function reachStepSays({ way, name, step, steps, shapes, checks }: StepTold): string {
  return `${about(way, name)}, step ${step} of ${steps}: ${counted(shapes, 'shape')} so far.${stoppedBy(checks)}`
}

/**
 * What follows the sentence of a reach of two steps or more: the keys that step through it, as the registry
 * has them, each between brackets: a key that ends in a full stop or a comma would read as the sentence's own.
 * After the whole reach, the key that shows it a step at a time; at a step, both keys. Nothing where a person
 * has switched the keys off: the two commands are in the list.
 */
export function stepsBy(whole: boolean): string {
  const [on, back] = [shortcutLabel(STEP.on), shortcutLabel(STEP.back)]
  if (!on || !back) return ''
  return whole ? ` See it step by step (${on}).` : ` One step on (${on}) or back (${back}).`
}

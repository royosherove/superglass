import { insideCurlyMarks, oneLine } from '../../model/line'
import type { ReachWay } from '../../threats/reach'
import { shortName } from '../../ui/phases/words'

/** The words of the two commands that show the reach of a shape: their ids, their titles and what they say. */

export const REACH: Record<ReachWay, string> = { from: 'view.reachFrom', to: 'view.reachTo' }

export const TITLE: Record<ReachWay, string> = { from: 'What can be reached from here', to: 'What can reach this' }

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

/**
 * One sentence of a reach: how many shapes in how many steps, how deep, and what stopped it. It says what can
 * be reached along the lines of the drawing, never what a process lets through.
 */
export function reachSays({ way, name, shapes, steps, checks, depth }: ReachTold): string {
  const head = `${way === 'from' ? 'From' : 'To'} ${named(name, ROOM.shape, 'this shape')}: `
  const stopped = checks > 0 ? ` Stopped by ${counted(checks, 'check')}.` : ''
  if (shapes === 0) return `${head}${way === 'from' ? 'nothing can be reached' : 'nothing can reach it'} along the lines.${stopped}`
  return `${head}${counted(shapes, 'shape')} in ${counted(steps, 'step')}${depthSays(depth)}.${stopped || ' Nothing on the drawing stops it.'}`
}

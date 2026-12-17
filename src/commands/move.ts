import type { NodeItem, Vec2 } from '../model/types'
import type { Positions } from './arrange'

/** Moving shapes from the keyboard (nudge, align, distribute): the maths is the model's (model/lineUp.ts), said on from here. */

export { applyMoves, planMoves, zoneContents } from '../model/lineUp'

/** The positions that result from shifting each of the given shapes by the same amount. */
export function shiftedPositions(nodes: readonly NodeItem[], delta: Vec2): Positions {
  const out: Positions = {}
  for (const node of nodes) out[node.id] = { x: node.position.x + delta.x, z: node.position.z + delta.z }
  return out
}

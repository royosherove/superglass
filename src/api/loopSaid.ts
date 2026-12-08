import { loopLogicOf } from '../model/loopLogic'
import type { EdgeItem } from '../model/types'

type Ends = Pick<EdgeItem, 'source' | 'target'>

/** True for a connector that starts and ends on one shape: a loop. */
export function isLoop(edge: Ends): boolean {
  return edge.source.nodeId === edge.target.nodeId
}

/**
 * The logic a loop says, as a line about its connector notes it: by the field and the word an operation writes,
 * `logic while`. Nothing for a connector that says none.
 */
export function logicNoted(edge: Pick<EdgeItem, 'source' | 'target' | 'logic'> | undefined): string[] {
  const logic = edge && loopLogicOf(edge)
  return logic === undefined ? [] : [`logic ${logic}`]
}

/** The far end of a connector as a sentence names it: `named`, and of a loop the one word that says it comes back to its own shape. */
export function farEndSaid(edge: Ends, named: string): string {
  return isLoop(edge) ? 'itself' : named
}

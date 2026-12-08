import { neighboursOf } from '../../model/neighbours'
import type { ArchDocument, ID } from '../../model/types'
import { fromOutsideNow } from './doorway'

/**
 * True for a shape that has a map of its neighbours: a connector joins it to another shape of the open diagram,
 * or the doorway of the open diagram leads to it. The ONE answer to "has it a map": for the map itself, which
 * draws nothing for any other shape, and for the card, which comes under a wait's card for a shape that has one
 * (a card shows everything there is to say of a shape together, never one thing in place of another).
 */
export function hasMap(doc: ArchDocument, nodeId: ID): boolean {
  return neighboursOf(doc, nodeId).length > 0 || fromOutsideNow(doc, nodeId).length > 0
}

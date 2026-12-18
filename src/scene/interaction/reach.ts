import { homeLoopResponds } from '../../model/homeLoop'
import type { ArchDocument, EdgeItem, HomeLoop, NodeItem } from '../../model/types'
import { isLayerInert, isLineAtHand, isNodeShown, isShapeAtHand, loopHeldBack } from '../../store/selectors'
import { edgeResponds, nodeResponds } from './rules'

/**
 * What is within the pointer's reach right now: the editor's own answer to the rules in rules.ts.
 *
 * A shape, a connector or a loop reacts when its layers let it (shown, not locked, not out of focus, not a ghost of the
 * dive) AND "show only" has not taken it off the stage (ARCHITECTURE.md 4.17) AND it is not held back while other
 * things stand out for a while: what is not shown, and what is faint, is not hovered, pressed, caught by the
 * marquee, lined up with, connected to or dropped onto. Everything in this module that
 * asks "is this thing there for the pointer?" asks here, so that all of it agrees.
 */

export function nodeReacts(doc: ArchDocument, node: NodeItem): boolean {
  return isShapeAtHand(node.id) && nodeResponds(doc, isLayerInert, node)
}

export function edgeReacts(doc: ArchDocument, edge: EdgeItem): boolean {
  return isLineAtHand(edge) && edgeResponds(doc, isLayerInert, edge)
}

export function homeLoopReacts(doc: ArchDocument, loop: HomeLoop): boolean {
  return !loopHeldBack() && homeLoopResponds(doc, loop, isLayerInert, isNodeShown)
}

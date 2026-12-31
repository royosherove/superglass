import { reachableNodes } from '../../commands/context'
import { isLayerVisible, layerById } from '../../model/layers'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { isLayerUnrevealed } from '../../scene/layerDive'
import { nodeUnderFloor } from '../../scene/stage/sheets/floorView'
import { isLayerOutOfFocus, isNodeShown } from '../../store/selectors'
import { shapeName } from '../wrap/words'
import { outOfReach } from './outOfReach'
import type { Barred, Obstacle } from './words'

/**
 * The shapes of the open diagram that the keyboard cannot reach now, each with why. The dialog lists them
 * greyed: a shape that exists is found by its name, and where it cannot be chosen its row says what is in the way.
 *
 * WHICH shapes can be reached is not decided here: `reachableNodes` (src/commands/context.ts) says it, for Tab,
 * the pointer, this list and the small map on a shape's card (src/ui/neighbours) alike. This names what stands
 * in the way of the others, from the same facts.
 */

/**
 * True for a shape that is ON THE STAGE: its layer's eye is open and the layer is drawn (no cut has taken it
 * away, the zoom has revealed it), "show only" has not left the shape out and no solid layer hides it. A shape
 * on a locked, a dimmed or a faded layer is on the stage.
 */
function onTheStage(doc: ArchDocument, node: NodeItem): boolean {
  return isLayerVisible(doc, node.layerId) && !isLayerUnrevealed(node.layerId) && isNodeShown(node.id) && !nodeUnderFloor(doc, node)
}

/**
 * What keeps the keyboard from a shape that it cannot reach. THAT IT IS NOT ON THE STAGE is said before a lock,
 * a dim or a fade: a shape that "show only" left out of a locked layer is not showing, and to unlock the layer
 * would not bring it. What is on the stage and still out of reach stands on a locked layer, on a dimmed one, or
 * on one the zoom has faded (a ghost that is still drawn).
 */
function obstacle(doc: ArchDocument, node: NodeItem): Obstacle {
  const layer = layerById(doc, node.layerId)
  if (layer && !layer.visible) return 'hidden'
  if (!onTheStage(doc, node)) return 'away'
  if (layer?.locked) return 'locked'
  return isLayerOutOfFocus(node.layerId) ? 'dimmed' : 'faded'
}

/** What keeps the keyboard from each shape of the open diagram now: null for a shape within reach. */
export function keptFromHand(doc: ArchDocument): (node: NodeItem) => Obstacle | null {
  const reached = new Set(reachableNodes().map((node) => node.id))
  return (node) => (reached.has(node.id) ? null : obstacle(doc, node))
}

/**
 * Every shape of the diagram that the keyboard cannot reach, with why it cannot be chosen.
 * @param drawn the document as the phase in hand draws it: the sentence calls a shape by its name there
 */
export function shapesOutOfReach(doc: ArchDocument, drawn: ArchDocument = doc): Map<ID, Barred> {
  const kept = keptFromHand(doc)
  const barred = new Map<ID, Barred>()
  for (const node of Object.values(doc.nodes)) {
    const why = kept(node)
    if (why !== null) barred.set(node.id, outOfReach(why, shapeName(drawn.nodes[node.id]), layerById(doc, node.layerId)?.name.trim() ?? ''))
  }
  return barred
}

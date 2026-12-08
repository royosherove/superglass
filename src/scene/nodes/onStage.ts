import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, Color, NodeItem } from '../../model/types'

/**
 * The shape objects that are on the stage, so that a shape which is removed is drawn fading out only if it
 * was there to be seen: not one that "show only" had taken off the stage, and not one on a hidden layer.
 * Shapes never change in place, so the object a shape was drawn from is the one its last document holds.
 */
const onStage = new WeakSet<NodeItem>()

/** A shape's view says whether it draws this shape object. */
export function noteOnStage(node: NodeItem, shown: boolean): void {
  if (shown) onStage.add(node)
  else onStage.delete(node)
}

/** True when this shape (the very object, as it was in `doc`, its last document) was drawn on the stage. */
export function wasOnStage(node: NodeItem, doc: ArchDocument): boolean {
  return onStage.has(node) && isLayerVisible(doc, node.layerId)
}

/**
 * The ring each shape object on the stage wears (the lens of the AI factory interface), so that a shape which
 * is removed fades out with the ring it had: once it is out of the document it is in no group of any lens.
 */
const rings = new WeakMap<NodeItem, Color | null>()

/** A shape's view says which ring this shape object wears: a colour, or null for none. */
export function noteRing(node: NodeItem, tint: Color | null): void {
  if (rings.get(node) !== tint) rings.set(node, tint)
}

/**
 * The ring this shape (the very object) wore when it was last drawn: a colour, or null for none. Undefined for
 * an object no view ever drew: the picture of a shape that a step of a story takes off the stage
 * (scene/liveChanges.ts), which is still in the diagram and in its group of the lens.
 */
export function ringLeftWith(node: NodeItem): Color | null | undefined {
  return rings.get(node)
}

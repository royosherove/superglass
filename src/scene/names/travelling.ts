import { nodeBaseY } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import { nodeRise } from '../layerMotion/motion'

/**
 * How high the foot of a shape is DRAWN at `now` (the moment of a frame on the wall's clock, in milliseconds, as
 * `scene/layerMotion` is told it): where the document has it, and for a shape on its way to another layer as
 * far from there as its body still is. The document names the end place from the act on; the readable name is
 * laid out and pinned by this height, so it goes with the body in every drawing.
 */
export function drawnBaseY(doc: ArchDocument, node: NodeItem, now: number): number {
  return nodeBaseY(doc, node) + nodeRise(node.id, now)
}

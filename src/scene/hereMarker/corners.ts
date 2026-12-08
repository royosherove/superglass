import { footprintCorners, nodeBaseY, nodeStandingTopY } from '../../model/geometry'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'
import { nodeRise } from '../layerMotion/motion'

/**
 * The corners of the box a shape stands in, in the diagram, AS IT IS DRAWN: its footprint at the top of
 * whatever stands tallest on it and, where it has any height, at its base, each raised by as much as a shape
 * on its way to another layer is drawn over its place (`nodeRise`). The marker stands over the box these make
 * on the screen. With no rise they are the corners the bar over a selection measures a shape by
 * (src/ui/inspector/anchor.ts; ./corners.test.ts holds the two equal).
 */
export function shapeCorners(doc: ArchDocument, node: NodeItem, rise: number = nodeRise(node.id)): Vec3[] {
  const base = nodeBaseY(doc, node) + rise
  const top = nodeStandingTopY(doc, node) + rise
  const heights = top > base ? [top, base] : [top]
  return footprintCorners(node).flatMap((corner) => heights.map((y) => ({ x: corner.x, y, z: corner.z })))
}

import { bindingsOf } from '../../aws'
import { nodeStandingTopY, rotateLocal } from '../../model/geometry'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, NodeItem } from '../../model/types'
import { drawnBounds } from '../factory/waitRules'
import { CORNER_SIZE } from '../handles/metrics'

/**
 * The sign of a bound shape (docs/live-aws.md, "The binding"): which shapes wear it and where it stands. A small
 * cloud beside the shape's SOUTH-EAST corner, level with its top: the corner no other mark begins at (a warning
 * mark and the chip of a diagram inside stand at the north-east, a start or end flag and a breakpoint at the
 * north-west first), and beside it, because a selected shape wears a handle ON it.
 */

/** The sign's side on the page, in pixels, at a zoom of 100% and closer: as small as a mark may be and still be pressed. */
const SIGN_SIDE = 18
/** Its side however far the view is zoomed out: the least at which the cloud is still told for a cloud (at 9 it was a dot). */
const SMALLEST_SIDE = 14
/** The room between the sign and the handle of its corner, in pixels. */
const CLEAR_OF_HANDLE = 2

/** The sign's side at a zoom, in pixels: it grows smaller with the shapes as the view zooms out, and never larger than at 100%. */
export function signSide(zoomPercent: number): number {
  return Math.max(SMALLEST_SIDE, Math.min(SIGN_SIDE, Math.round((SIGN_SIDE * zoomPercent) / 100)))
}

/**
 * How far to the right of its corner the sign's middle stands, in pixels on the page, wherever the camera looks
 * from: the corner's handle shows whole beside it, and is pressed as on a shape that wears no sign.
 */
export function signShift(side: number): number {
  return Math.ceil((side + CORNER_SIZE) / 2) + CLEAR_OF_HANDLE
}

/** The shapes of the open diagram that wear the sign: each that stands for something, on a layer that shows. */
export function boundShapes(doc: ArchDocument): NodeItem[] {
  return Object.values(doc.nodes).filter((node) => bindingsOf(node).length > 0 && isLayerVisible(doc, node.layerId))
}

/** The corner a shape's sign stands beside (`signShift`), in the frame of the stage's content: its south-east corner as it is drawn, on its top. */
export function signPlace(doc: ArchDocument, node: NodeItem): [x: number, y: number, z: number] {
  const { east, south } = drawnBounds(node)
  const corner = rotateLocal(node, east, south)
  return [node.position.x + corner.x, nodeStandingTopY(doc, node), node.position.z + corner.z]
}

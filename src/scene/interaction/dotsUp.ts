import { distanceToPolygon } from '../../geometry/distanceToPolygon'
import { isNodeEditable } from '../../model/layers'
import type { ArchDocument, NodeItem } from '../../model/types'
import { readableNameBox } from '../names'
import { DOT_REACH_PX } from './dots'
import type { ScreenPoint } from './marquee'
import { nameHull, screenHull } from './pointer'
import { nodeReacts } from './reach'
import { stageOrigin } from './stage'

/**
 * Which shape shows connection dots, and for how long: one answer for the dots of the shape under the pointer
 * (controller.ts) and for those of the shape a carried end has found (carry.ts).
 */

/**
 * True for a shape that offers its dots: it can be edited and it reacts. A locked shape shows none. A name being
 * typed holds none back, on its own shape either: the name of a shape opens the moment the shape is dropped, and a
 * line is pulled from that shape, or from the next, without a key or a press first to end the typing.
 */
export function offersDots(doc: ArchDocument, node: NodeItem): boolean {
  return isNodeEditable(doc, node) && nodeReacts(doc, node)
}

/**
 * How far `at` (client pixels) is from the readable name that stands under a shape: 0 on it, null where the
 * shape has none there. The name's box is in pixels of the stage.
 */
export function readableNameAway(node: NodeItem, at: ScreenPoint): number | null {
  const named = readableNameBox(node.id)
  if (!named) return null
  const { left, top } = stageOrigin()
  const x = left + named.x
  const y = top + named.y
  return distanceToPolygon(at, [{ x, y }, { x: x + named.width, y }, { x: x + named.width, y: y + named.height }, { x, y: y + named.height }])
}

/** True while `at` (client pixels) is close enough to a shape for its dots to stay up: the pointer may be going to one. */
export function nearDots(doc: ArchDocument, node: NodeItem, at: ScreenPoint): boolean {
  const hull = screenHull(doc, node)
  if (hull && distanceToPolygon(at, hull) <= DOT_REACH_PX) return true
  // The south dot of a shape with its name underneath stands below the name: the way to it leads over the name.
  const name = nameHull(doc, node)
  if (name && distanceToPolygon(at, name) <= DOT_REACH_PX) return true
  // And over its readable name where that stands under the shape, since the south dot then stands under that
  // name's box (`dotUnderName`).
  const away = readableNameAway(node, at)
  return away !== null && away <= DOT_REACH_PX
}

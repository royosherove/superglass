import type { RoutedEdge } from '../../geometry/routeTypes'
import { footprintCorners, nodeBaseY, nodeStandingTopY, rotateLocal } from '../../model/geometry'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'
import { nameRoom } from '../../scene/nodes/labelLayout'

/**
 * Where the selection is, for the floating toolbar: a handful of world points whose projection
 * bounds the selected shapes and connectors on screen. No three.js in here: the caller passes the projector.
 */

/** Enough points of a connector's drawn path for a tight bounding box without projecting every sample of a long curve. */
const MAX_EDGE_SAMPLES = 24

/**
 * Most points worth projecting one by one. A bigger selection (select all on a large diagram) is stood in for
 * by the eight corners of its box in space: a slightly looser fit, but the cost per frame no longer grows with it.
 */
const MAX_POINTS = 256

export interface ScreenRect {
  left: number
  top: number
  right: number
  bottom: number
}

/** Projects a world point to pixels; `behind` marks points the camera cannot see (behind it). */
export type Projector = (point: Vec3) => { x: number; y: number; behind: boolean } | null

/**
 * The corners of every selected shape's box (top face and base), of the name lying under it when it has one
 * there (a picture's caption is part of what is selected: a bar that has to go below goes below the name too,
 * not across it), and sampled points of every selected connector's route. Items that are not drawn (hidden
 * layer, missing route) contribute nothing.
 */
export function selectionWorldPoints(
  doc: ArchDocument,
  nodeIds: readonly ID[],
  edgeIds: readonly ID[],
  routes: ReadonlyMap<ID, RoutedEdge>,
): Vec3[] {
  const out: Vec3[] = []
  for (const id of nodeIds) {
    const node = doc.nodes[id]
    if (!node || !isLayerVisible(doc, node.layerId)) continue
    for (const corner of shapeBoxCorners(doc, node)) out.push(corner)
    const caption = captionCorners(doc, node)
    if (caption) for (const corner of caption) out.push(corner)
  }
  for (const id of edgeIds) {
    const edge = doc.edges[id]
    const route = routes.get(id)
    if (!edge || !route) continue
    const from = doc.nodes[edge.source.nodeId]
    const to = doc.nodes[edge.target.nodeId]
    if (!from || !to || !isLayerVisible(doc, from.layerId) || !isLayerVisible(doc, to.layerId)) continue
    const path = route.samples.length >= 2 ? route.samples : route.points
    if (path.length === 0) continue
    const last = path.length - 1
    const step = Math.max(1, Math.ceil(last / (MAX_EDGE_SAMPLES - 1)))
    for (let i = 0; i < last; i += step) out.push(path[i])
    out.push(path[last])
    // Corner points are the extremes of an elbow route; sampling could step over them.
    for (const corner of route.points) out.push(corner)
  }
  return out.length > MAX_POINTS ? boxCorners(out) : out
}

/**
 * The corners of the box a shape stands in: its footprint at the top of whatever stands tallest on it
 * (artwork stands taller than its base) and, when it has any height, at its base.
 */
function shapeBoxCorners(doc: ArchDocument, node: NodeItem): Vec3[] {
  const out: Vec3[] = []
  const base = nodeBaseY(doc, node)
  const top = nodeStandingTopY(doc, node)
  for (const corner of footprintCorners(node)) {
    out.push({ x: corner.x, y: top, z: corner.z })
    // The base matters in 3D: seen from the side it is the lower edge of the shape on screen.
    if (top > base) out.push({ x: corner.x, y: base, z: corner.z })
  }
  return out
}

/**
 * The corners of the name lying under a shape (the caption of a picture, a person, an image), on the sheet the
 * shape stands on; null when its name is not under it or it has none. This is the room the scene draws the name
 * in (`nameRoom`): centred under the shape, turning with the shape. A name that cannot be measured has no room,
 * and the bar then keeps off the shape alone.
 */
function captionCorners(doc: ArchDocument, node: NodeItem): Vec3[] | null {
  const room = nameRoom(node)
  if (!room) return null
  const y = nodeBaseY(doc, node)
  const corners: Vec3[] = []
  for (const [x, z] of [
    [-room.halfWidth, room.top],
    [room.halfWidth, room.top],
    [room.halfWidth, room.bottom],
    [-room.halfWidth, room.bottom],
  ]) {
    const turned = rotateLocal(node, x, z)
    corners.push({ x: node.position.x + turned.x, y, z: node.position.z + turned.z })
  }
  return corners
}

/** Past this many connectors the bar no longer looks for a free spot between their shapes: it goes above the lot. */
const MAX_AVOIDING_EDGES = 12

/**
 * What the bar of selected connectors must not cover, when nothing but connectors is selected: the shapes they
 * run between, each as the corners of its box, and the name under such a shape as a box of its own (a name is
 * often wider than its picture, and the room beside either stays free this way). A connector's own bounds end
 * on the edges of those shapes, so a bar placed just outside them would land on a shape or on its name: the bar
 * keeps clear of these (see `placeToolbar`).
 */
export function endShapeBoxes(doc: ArchDocument, nodeIds: readonly ID[], edgeIds: readonly ID[]): Vec3[][] {
  if (nodeIds.length > 0 || edgeIds.length === 0 || edgeIds.length > MAX_AVOIDING_EDGES) return []
  const seen = new Set<ID>()
  const boxes: Vec3[][] = []
  for (const id of edgeIds) {
    const edge = doc.edges[id]
    if (!edge) continue
    for (const nodeId of [edge.source.nodeId, edge.target.nodeId]) {
      const node = doc.nodes[nodeId]
      if (!node || seen.has(nodeId) || !isLayerVisible(doc, node.layerId)) continue
      seen.add(nodeId)
      boxes.push(shapeBoxCorners(doc, node))
      const caption = captionCorners(doc, node)
      if (caption) boxes.push(caption)
    }
  }
  return boxes
}

/** The eight corners of the axis-aligned box around some points. */
function boxCorners(points: readonly Vec3[]): Vec3[] {
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (const p of points) {
    if (p.x < min.x) min.x = p.x
    if (p.y < min.y) min.y = p.y
    if (p.z < min.z) min.z = p.z
    if (p.x > max.x) max.x = p.x
    if (p.y > max.y) max.y = p.y
    if (p.z > max.z) max.z = p.z
  }
  const corners: Vec3[] = []
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) corners.push({ x, y, z })
  return corners
}

/** Screen-space bounds of the points the camera can see, or null when it sees none of them. */
export function screenBounds(points: readonly Vec3[], project: Projector): ScreenRect | null {
  let rect: ScreenRect | null = null
  for (const point of points) {
    const s = project(point)
    if (!s || s.behind || !Number.isFinite(s.x) || !Number.isFinite(s.y)) continue
    if (!rect) {
      rect = { left: s.x, top: s.y, right: s.x, bottom: s.y }
    } else {
      if (s.x < rect.left) rect.left = s.x
      if (s.x > rect.right) rect.right = s.x
      if (s.y < rect.top) rect.top = s.y
      if (s.y > rect.bottom) rect.bottom = s.y
    }
  }
  return rect
}

/**
 * Where on screen something ends that starts at `anchor`, stands along world up and keeps a constant size on
 * screen: `pixels` long when seen side-on, shorter the more the camera looks down on it. The 3D handles'
 * lift arrow is such a thing. `cameraRight` is the camera's right-hand direction in world space (unit length);
 * it is used to find out how many pixels a world unit covers at that depth. `outset` moves the foot along
 * world X and Z by that many screen pixels first (the handles stand a fixed distance outside a shape's corner).
 * Null when the point cannot be seen.
 */
export function raisedOnScreen(
  anchor: Vec3,
  pixels: number,
  cameraRight: Vec3,
  project: Projector,
  outset: { x: number; z: number } = { x: 0, z: 0 },
): { x: number; y: number } | null {
  const foot = project(anchor)
  const beside = project({ x: anchor.x + cameraRight.x, y: anchor.y + cameraRight.y, z: anchor.z + cameraRight.z })
  if (!foot || !beside || foot.behind || beside.behind) return null
  const pixelsPerUnit = Math.hypot(beside.x - foot.x, beside.y - foot.y)
  if (!(pixelsPerUnit > 1e-6)) return null
  const tip = project({
    x: anchor.x + outset.x / pixelsPerUnit,
    y: anchor.y + pixels / pixelsPerUnit,
    z: anchor.z + outset.z / pixelsPerUnit,
  })
  return tip && !tip.behind && Number.isFinite(tip.x) && Number.isFinite(tip.y) ? { x: tip.x, y: tip.y } : null
}

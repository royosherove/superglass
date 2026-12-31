import { layerHeights } from './layerRoom'
import { visibleNodes } from './layers'
import { nodeStandingHeight } from './nodeStanding'
import type { ArchDocument, EdgeEnd, ID, NodeItem, Vec2, Vec3 } from './types'

// Asked here by every reader that has a shape's place in hand; its own file is why (./nodeStanding).
export { nodeStandingHeight }

/** Pure maths helpers shared by the scene, the router and the exporters. No three.js in here. */

export const DEG2RAD = Math.PI / 180

/** Height above a node's base at which connectors attach (clamped to half the node's height). */
export const EDGE_ATTACH_HEIGHT = 12

export function snap(value: number, grid: number): number {
  return grid > 0 ? Math.round(value / grid) * grid : value
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** World Y of a node's base among the heights of its drawing's layers (`layerHeights`); a layer that is not there stands at 0. */
function baseAmong(heights: ReadonlyMap<ID, number>, node: NodeItem): number {
  return (heights.get(node.layerId) ?? 0) + node.lift
}

/** World Y of the node's base (bottom face). */
export function nodeBaseY(doc: ArchDocument, node: NodeItem): number {
  return baseAmong(layerHeights(doc, doc.settings.layerSpacing), node)
}

/**
 * `nodeBaseY` for a walk over many shapes of `doc`: the layers' heights are asked once, here, and not once a
 * shape, since one asking may walk the drawing's whole list of shapes (./layerRoom). For that walk alone: a
 * drawing that is written afterwards is asked again.
 */
export function basesOf(doc: ArchDocument): (node: NodeItem) => number {
  const heights = layerHeights(doc, doc.settings.layerSpacing)
  return (node) => baseAmong(heights, node)
}

/** World Y of the top face of a shape whose base stands at `base`. */
export function topOver(base: number, node: NodeItem): number {
  return base + node.size.height
}

/** World Y of the node's top face. */
export function nodeTopY(doc: ArchDocument, node: NodeItem): number {
  return topOver(nodeBaseY(doc, node), node)
}

/** World Y of the highest point of the shape (see `nodeStandingHeight`). */
export function nodeStandingTopY(doc: ArchDocument, node: NodeItem): number {
  return nodeBaseY(doc, node) + nodeStandingHeight(node)
}

/** World Y at which connectors attach to this node. */
export function edgeAttachY(doc: ArchDocument, node: NodeItem): number {
  return endAttachOver(nodeBaseY(doc, node), node)
}

/** What an end of a connector may say as its rise (`EdgeEnd.rise`): a number over the least, up to the most. */
export const END_RISE_BOUNDS = { least: 0, most: 1 } as const

/**
 * World Y at which this end of a connector meets its shape: the base of the shape plus the share of its height
 * that the end says as its rise, and never lower than a connector without one meets it (`edgeAttachY`). It is
 * that height itself where no end is given, where the end says no rise or one that is no number over 0 up to
 * 1, and on the sides up and down. Whoever draws, sets or drops an end at a height asks here.
 */
export function endAttachY(doc: ArchDocument, node: NodeItem, end?: Pick<EdgeEnd, 'side' | 'rise'>): number {
  return endAttachOver(nodeBaseY(doc, node), node, end)
}

/** `endAttachY` for a shape whose base stands at `base`, and with no end `edgeAttachY`: for whoever has the bases of many shapes (`basesOf`). */
export function endAttachOver(base: number, node: NodeItem, end?: Pick<EdgeEnd, 'side' | 'rise'>): number {
  const foot = base + Math.min(EDGE_ATTACH_HEIGHT, node.size.height / 2)
  if (!end || end.side === 'up' || end.side === 'down') return foot
  const { rise } = end
  if (typeof rise !== 'number' || !(rise > END_RISE_BOUNDS.least && rise <= END_RISE_BOUNDS.most)) return foot
  return Math.max(foot, base + rise * node.size.height)
}

/** Centre of the node's volume in world space. */
export function nodeCenter(doc: ArchDocument, node: NodeItem): Vec3 {
  return { x: node.position.x, y: nodeBaseY(doc, node) + node.size.height / 2, z: node.position.z }
}

/** The value to assign to `Object3D.rotation.y` for this node. */
export function nodeRotationY(node: NodeItem): number {
  return -node.rotation * DEG2RAD
}

/**
 * Rotates a footprint-local offset (dx, dz) by the node's rotation and returns the offset in layer-plane space.
 * Rotation is clockwise seen from above: a point at local +x (east) moves toward +z (south) for small positive angles.
 */
export function rotateLocal(node: NodeItem, dx: number, dz: number): Vec2 {
  const a = node.rotation * DEG2RAD
  const c = Math.cos(a)
  const s = Math.sin(a)
  return { x: dx * c - dz * s, z: dx * s + dz * c }
}

/** Inverse of `rotateLocal`: layer-plane offset → footprint-local offset. */
export function unrotateLocal(node: NodeItem, dx: number, dz: number): Vec2 {
  const a = -node.rotation * DEG2RAD
  const c = Math.cos(a)
  const s = Math.sin(a)
  return { x: dx * c - dz * s, z: dx * s + dz * c }
}

/** Corners of the node's (rotated) footprint rectangle on its layer plane: nw, ne, se, sw. */
export function footprintCorners(node: NodeItem): [Vec2, Vec2, Vec2, Vec2] {
  const hw = node.size.width / 2
  const hd = node.size.depth / 2
  const at = (dx: number, dz: number): Vec2 => {
    const o = rotateLocal(node, dx, dz)
    return { x: node.position.x + o.x, z: node.position.z + o.z }
  }
  return [at(-hw, -hd), at(hw, -hd), at(hw, hd), at(-hw, hd)]
}

/** The least and the most of some numbers, read one by one so that the list may be of any length: Infinity and -Infinity for none. */
export function leastAndMost(numbers: Iterable<number>): { least: number; most: number } {
  let least = Infinity
  let most = -Infinity
  for (const number of numbers) {
    least = Math.min(least, number)
    most = Math.max(most, number)
  }
  return { least, most }
}

export interface Rect2 {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Axis-aligned bounds of the node's rotated footprint on its layer plane. */
export function footprintBounds(node: NodeItem): Rect2 {
  const cs = footprintCorners(node)
  return {
    minX: Math.min(...cs.map((c) => c.x)),
    maxX: Math.max(...cs.map((c) => c.x)),
    minZ: Math.min(...cs.map((c) => c.z)),
    maxZ: Math.max(...cs.map((c) => c.z)),
  }
}

export function rectCenter(r: Rect2): Vec2 {
  return { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 }
}

export function rectUnion(a: Rect2 | null, b: Rect2): Rect2 {
  if (!a) return { ...b }
  return {
    minX: Math.min(a.minX, b.minX),
    maxX: Math.max(a.maxX, b.maxX),
    minZ: Math.min(a.minZ, b.minZ),
    maxZ: Math.max(a.maxZ, b.maxZ),
  }
}

/** Whether two rectangles meet; two that only touch at an edge do (`rectsOverlap`: those do not). */
export function rectsIntersect(a: Rect2, b: Rect2): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ
}

/** Whether two rectangles lie on one another, or come nearer than `room` on both axes; two that only touch at an edge do not (`rectsIntersect`: those meet). */
export function rectsOverlap(a: Rect2, b: Rect2, room = 0): boolean {
  return a.minX < b.maxX + room && a.maxX > b.minX - room && a.minZ < b.maxZ + room && a.maxZ > b.minZ - room
}

/** True when the layer-plane point lies inside the node's (rotated) footprint rectangle. */
export function pointInFootprint(node: NodeItem, p: Vec2): boolean {
  const local = unrotateLocal(node, p.x - node.position.x, p.z - node.position.z)
  return Math.abs(local.x) <= node.size.width / 2 && Math.abs(local.z) <= node.size.depth / 2
}

/** Union of the footprints of the given nodes (ignores elevation), or null when there are none. */
export function footprintUnion(nodes: Iterable<NodeItem>): Rect2 | null {
  let out: Rect2 | null = null
  for (const n of nodes) out = rectUnion(out, footprintBounds(n))
  return out
}

/** The margin a layer sheet keeps around the shapes it holds. */
export const SHEET_MARGIN = 120

/** The least width of the one sheet around all the shapes of a drawing; its least depth is 0.6 of it. */
export const LEAST_SHEET = 640

/**
 * The sheet around a footprint: padded, never smaller than `minSize` wide and 0.6 of it deep about its middle,
 * snapped outward to the grid. Around nothing: `minSize` square about the origin.
 */
export function sheetAround(u: Rect2 | null, gridSize: number, padding = SHEET_MARGIN, minSize = LEAST_SHEET): Rect2 {
  const grid = Math.max(1, gridSize)
  let r: Rect2 = u
    ? { minX: u.minX - padding, maxX: u.maxX + padding, minZ: u.minZ - padding, maxZ: u.maxZ + padding }
    : { minX: -minSize / 2, maxX: minSize / 2, minZ: -minSize / 2, maxZ: minSize / 2 }
  const cx = (r.minX + r.maxX) / 2
  const cz = (r.minZ + r.maxZ) / 2
  const w = Math.max(minSize, r.maxX - r.minX)
  const d = Math.max(minSize * 0.6, r.maxZ - r.minZ)
  r = { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 }
  return {
    minX: Math.floor(r.minX / grid) * grid,
    maxX: Math.ceil(r.maxX / grid) * grid,
    minZ: Math.floor(r.minZ / grid) * grid,
    maxZ: Math.ceil(r.maxZ / grid) * grid,
  }
}

/**
 * The rectangle every layer sheet should cover so the sheets line up into a tidy stack:
 * the union of all nodes on all layers, padded, never smaller than `minSize`, snapped outward to the grid.
 */
export function sheetRect(doc: ArchDocument, padding = SHEET_MARGIN, minSize = LEAST_SHEET): Rect2 {
  return sheetAround(footprintUnion(Object.values(doc.nodes)), doc.settings.gridSize, padding, minSize)
}

export interface Box3 {
  min: Vec3
  max: Vec3
}

/**
 * World-space box of each of those shapes of `doc`, in their order, from its base to its highest point. The
 * layers' heights are asked once for them all (`basesOf`).
 */
export function shapeBoxes(doc: ArchDocument, nodes: readonly NodeItem[]): Box3[] {
  const base = basesOf(doc)
  return nodes.map((n) => {
    const r = footprintBounds(n)
    const y0 = base(n)
    return { min: { x: r.minX, y: y0, z: r.minZ }, max: { x: r.maxX, y: y0 + Math.max(nodeStandingHeight(n), 1), z: r.maxZ } }
  })
}

/** The box around several boxes. */
export function boxAround(boxes: readonly Box3[]): Box3 {
  const out: Box3 = {
    min: { x: Infinity, y: Infinity, z: Infinity },
    max: { x: -Infinity, y: -Infinity, z: -Infinity },
  }
  for (const box of boxes) {
    out.min.x = Math.min(out.min.x, box.min.x)
    out.max.x = Math.max(out.max.x, box.max.x)
    out.min.z = Math.min(out.min.z, box.min.z)
    out.max.z = Math.max(out.max.z, box.max.z)
    out.min.y = Math.min(out.min.y, box.min.y)
    out.max.y = Math.max(out.max.y, box.max.y)
  }
  return out
}

/** World-space bounds of everything on visible layers (falls back to the sheet of the ground layer when empty). */
export function contentBounds(doc: ArchDocument, nodeIds?: readonly string[]): Box3 {
  const nodes = nodeIds ? nodeIds.map((id) => doc.nodes[id]).filter(Boolean) : visibleNodes(doc)
  if (nodes.length === 0) {
    const r = sheetRect(doc)
    return { min: { x: r.minX, y: 0, z: r.minZ }, max: { x: r.maxX, y: 40, z: r.maxZ } }
  }
  return boxAround(shapeBoxes(doc, nodes))
}

export function distance3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

import { pointInOutline } from '../../geometry/outline'
import { nodeBaseY, unrotateLocal } from '../../model/geometry'
import { visibleNodes } from '../../model/layers'
import type { ArchDocument, ID, NodeItem, Vec2, Vec3 } from '../../model/types'
import { innerOfZones, shapeBeforeZone } from '../handles/underPointer'
import { intoName, nameOnStage } from '../nodes/labelLayout'
import { floorAlong } from '../stage/sheets/solid'
import { outlineOf, standingHeight } from './footprint'
import { edgeResponds, nodeResponds } from './rules'
import type { InertTest } from './rules'
import { apartOnStage } from '../../store/apartOnStage'

/**
 * Ray picking against the document itself (no meshes): which shape is under a pointer ray, and which of the
 * things under the pointer is in front. Shapes are treated as their footprint outline extruded to the height
 * they stand, the same silhouette every other module draws. For a shape made of artwork that is the outline
 * around the whole picture, as tall as its tallest part: the gaps and dents of a picture are part of the shape
 * as far as the pointer goes. Pure maths, usable in both views.
 */

export interface Ray3 {
  origin: Vec3
  /** Unit length. */
  direction: Vec3
}

/** Flat shapes (free text has no height at all) still need some thickness to be hit. */
const MIN_THICKNESS = 2
const TINY = 1e-9

/** Narrows the range [t0, t1] of a ray to where one coordinate lies within [lo, hi]. Null when it never does. */
function clip(o: number, d: number, lo: number, hi: number, t0: number, t1: number): [number, number] | null {
  if (Math.abs(d) < TINY) return o < lo || o > hi ? null : [t0, t1]
  const a = (lo - o) / d
  const b = (hi - o) / d
  const near = Math.max(t0, Math.min(a, b))
  const far = Math.min(t1, Math.max(a, b))
  return far < near ? null : [near, far]
}

/**
 * Distance along the ray at which it first enters the shape (0 when it starts inside), or null when it misses.
 * `baseY` is the world Y of the shape's base (`nodeBaseY`).
 */
export function rayHitsNode(ray: Ray3, node: NodeItem, baseY: number): number | null {
  // Work in the footprint's own frame: centred, unrotated, y measured up from the base.
  const o = unrotateLocal(node, ray.origin.x - node.position.x, ray.origin.z - node.position.z)
  const d = unrotateLocal(node, ray.direction.x, ray.direction.z)
  const hw = node.size.width / 2
  const hd = node.size.depth / 2

  let range = clip(ray.origin.y - baseY, ray.direction.y, 0, Math.max(standingHeight(node), MIN_THICKNESS), 0, Infinity)
  range = range && clip(o.x, d.x, -hw, hw, range[0], range[1])
  range = range && clip(o.z, d.z, -hd, hd, range[0], range[1])
  if (!range || range[1] === Infinity) return null
  const [t0, t1] = range

  // Between t0 and t1 the ray is level with the shape and over its bounding rectangle.
  // Seen from above that stretch is a segment: the shape is hit where the segment first meets the outline.
  const outline = outlineOf(node)
  const start: Vec2 = { x: o.x + d.x * t0, z: o.z + d.z * t0 }
  if (pointInOutline(outline, start)) return t0
  const sx = d.x * (t1 - t0)
  const sz = d.z * (t1 - t0)
  if (Math.abs(sx) < TINY && Math.abs(sz) < TINY) return null
  let first: number | null = null
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const denom = sx * ez - sz * ex
    if (Math.abs(denom) < 1e-12) continue
    const u = ((a.x - start.x) * ez - (a.z - start.z) * ex) / denom
    const v = ((a.x - start.x) * sz - (a.z - start.z) * sx) / denom
    if (u < -TINY || u > 1 + TINY || v < -TINY || v > 1 + TINY) continue
    if (first === null || u < first) first = u
  }
  return first === null ? null : t0 + Math.max(0, first) * (t1 - t0)
}

/** Closest approach of a ray to a polyline. */
export interface Approach {
  /** How far along the ray it happens. */
  t: number
  /** How far apart the ray and the polyline are there. */
  distance: number
  /** The point of the polyline that is nearest to the ray. */
  point: Vec3
  /** True when that point is the very start or end of the polyline: the ray passes beyond the line, not beside it. */
  atEnd: boolean
}

/** Closest approach of a ray to a polyline: where along the ray and on the line it happens, and how far apart they are there. */
export function rayToPolyline(ray: Ray3, points: readonly Vec3[]): Approach | null {
  let best: Approach | null = null
  const u = ray.direction
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]
    const b = points[i + 1]
    const vx = b.x - a.x
    const vy = b.y - a.y
    const vz = b.z - a.z
    const wx = ray.origin.x - a.x
    const wy = ray.origin.y - a.y
    const wz = ray.origin.z - a.z
    const uv = u.x * vx + u.y * vy + u.z * vz
    const vv = vx * vx + vy * vy + vz * vz
    const uw = u.x * wx + u.y * wy + u.z * wz
    const vw = vx * wx + vy * wy + vz * wz
    // Closest points of the two infinite lines, then pulled back onto the segment and the forward half of the ray.
    const denom = vv - uv * uv
    let s = denom > TINY ? (vw - uv * uw) / denom : 0
    s = Math.max(0, Math.min(1, s))
    const t = Math.max(0, uv * s - uw)
    if (vv > TINY) s = Math.max(0, Math.min(1, (uv * t + vw) / vv))
    const dx = wx + u.x * t - vx * s
    const dy = wy + u.y * t - vy * s
    const dz = wz + u.z * t - vz * s
    const distance = Math.hypot(dx, dy, dz)
    if (best && distance >= best.distance) continue
    best = {
      t,
      distance,
      point: { x: a.x + vx * s, y: a.y + vy * s, z: a.z + vz * s },
      atEnd: (i === 0 && s <= 0) || (i + 2 === points.length && s >= 1),
    }
  }
  return best
}

/**
 * The shape a connection would land on: the nearest one along the ray among those `accept` lets through.
 * A zone only counts when no ordinary shape is under the pointer, and of zones that lie in each other the
 * innermost: zones are see-through backdrops, and the shape visible through one is what is being aimed at
 * (handles/underPointer.ts says the rule, and the connector end handles follow it too).
 */
export function pickNode(asked: ArchDocument, ray: Ray3, accept: (node: NodeItem) => boolean): NodeItem | null {
  const doc = apartOnStage(asked)
  // What lies behind a layer's solid sheet cannot be seen, so it is not aimed at (null with no such sheet).
  const floor = floorAlong(doc, ray)
  return shapeBeforeZone((among) => {
    let best: NodeItem | null = null
    let bestT = Infinity
    for (const node of visibleNodes(doc)) {
      if (!among(node) || !accept(node)) continue
      const t = rayHitsNode(ray, node, nodeBaseY(doc, node))
      if (t === null || (floor !== null && t > floor)) continue
      // Among equals the nearer wins, and on a tie the later one (drawn on top).
      if (best === null || (innerOfZones(doc, node, best) ?? t <= bestT)) {
        best = node
        bestT = t
      }
    }
    return best
  })
}

/**
 * True when a shape lies in front of a connector where the pointer ray passes: the ray meets the shape before
 * it comes nearest to the connector's line. A connector's pick area is generous (it has to be, for a thin line),
 * so at a low zoom it sticks out over the face of the shape the connector ends on, and over any shape the line
 * runs under; a press there is a press on the shape, which is what is seen under the pointer.
 */
export function shapeInFrontOf(
  doc: ArchDocument,
  ray: Ray3,
  route: readonly Vec3[],
  accept: (node: NodeItem) => boolean,
): boolean {
  return shapeKeepsPointer(doc, ray, route, accept, () => true)
}

/**
 * Distance along the ray at which it meets the name written under a shape, on the sheet the name lies on, or
 * null when it misses the room the name takes (`nameOnStage`) or the shape has no name there.
 */
export function rayHitsName(ray: Ray3, node: NodeItem, baseY: number): number | null {
  const room = nameOnStage(node)
  if (!room || Math.abs(ray.direction.y) < TINY) return null
  const t = (baseY - ray.origin.y) / ray.direction.y
  if (!(t > 0)) return null
  const at = intoName(room, { x: ray.origin.x + ray.direction.x * t, z: ray.origin.z + ray.direction.z * t })
  return Math.abs(at.x) <= room.halfWidth && at.z >= room.top && at.z <= room.bottom ? t : null
}

/**
 * The shape whose name, written on the layer, the ray meets first, among those `accept` lets through: a shape that
 * is no zone. A name behind a layer's solid sheet is not seen, and not met.
 */
export function pickName(asked: ArchDocument, ray: Ray3, accept: (node: NodeItem) => boolean): NodeItem | null {
  const doc = apartOnStage(asked)
  const floor = floorAlong(doc, ray) ?? Infinity
  let best: { node: NodeItem; t: number } | null = null
  for (const node of visibleNodes(doc)) {
    if (node.kind === 'zone' || !accept(node)) continue
    const t = rayHitsName(ray, node, nodeBaseY(doc, node))
    // On a tie the later one: it is drawn on top.
    if (t !== null && t <= floor && (best === null || t <= best.t)) best = { node, t }
  }
  return best?.node ?? null
}

/**
 * True when the pointer is the shape's and not the connector's, although the scene reports it within reach of
 * the connector. Over a shape a connector is only as big as it looks: the shape under the pointer keeps the
 * pointer when it lies in front of the connector's line there, and also when the line is in front but the
 * pointer is not on what is drawn of the connector (`onDrawn` says whether it is, given where the ray comes
 * nearest to the line). So the slack that makes a thin line easy to catch is all outside the shapes: the body of
 * a shape always moves it, also right beside the spot where a connector attaches to a wall that faces the camera.
 * Zones are backdrops and never count.
 *
 * The name written under a shape is part of it in the same way, for the shapes `named` lets through (the ones
 * the scene reports the pointer to be on: only the scene knows how much of the name's room its text fills).
 */
export function shapeKeepsPointer(
  doc: ArchDocument,
  ray: Ray3,
  route: readonly Vec3[],
  accept: (node: NodeItem) => boolean,
  onDrawn: (approach: Approach) => boolean,
  named?: (node: NodeItem) => boolean,
): boolean {
  const approach = rayToPolyline(ray, route)
  if (!approach) return false
  let hit: number | null = null
  const shape = pickNode(doc, ray, (n) => n.kind !== 'zone' && accept(n))
  if (shape) hit = rayHitsNode(ray, shape, nodeBaseY(doc, shape))
  else if (named) {
    for (const node of visibleNodes(doc)) {
      if (node.kind === 'zone' || !accept(node) || !named(node)) continue
      const t = rayHitsName(ray, node, nodeBaseY(doc, node))
      if (t !== null && (hit === null || t < hit)) hit = t
    }
  }
  if (hit === null) return false
  return hit < approach.t - EDGE_BIAS || !onDrawn(approach)
}

export interface HoverInput {
  doc: ArchDocument
  /** Which layers are inert (out of focus, or ghosted by the dive): nothing on them can be hovered. */
  inert: InertTest
  /** The pointer ray, or null when it is not known (then the most recently entered thing wins). */
  ray: Ray3 | null
  /** Shapes the scene reports the pointer to be over, in the order it entered them. */
  nodeIds: readonly ID[]
  /** Connectors the pointer is over, in the order it entered them. */
  edgeIds: readonly ID[]
  /** The drawn path of a connector in world space. */
  routeOf: (edgeId: ID) => readonly Vec3[] | undefined
}

/** A thin connector lying on a face it crosses should win over that face. */
const EDGE_BIAS = 0.5
/**
 * The scene may report a shape whose body the ray misses: the pointer is on its caption, which lies on the
 * layer sheet. It is ranked as if hit at its base plane, nudged forward so it beats a zone it sits in.
 */
const CAPTION_BIAS = 4

/**
 * Of the shapes and connectors the pointer is over, the one in front: what a click would land on.
 * The scene tells us what is under the pointer but not in which order, so that is worked out from the ray.
 */
export function frontmostHover(input: HoverInput): { nodeId: ID | null; edgeId: ID | null } {
  const { doc, inert, ray } = input
  const candidates: Array<{ nodeId: ID | null; edgeId: ID | null; t: number; zone: boolean }> = []

  for (const id of input.nodeIds) {
    const node = doc.nodes[id]
    if (!node || !nodeResponds(doc, inert, node)) continue
    let t = Infinity
    if (ray) {
      const baseY = nodeBaseY(doc, node)
      const hit = rayHitsNode(ray, node, baseY)
      if (hit !== null) t = hit
      else if (Math.abs(ray.direction.y) > TINY) {
        const onSheet = (baseY - ray.origin.y) / ray.direction.y
        if (onSheet > 0) t = onSheet - CAPTION_BIAS
      }
    }
    candidates.push({ nodeId: id, edgeId: null, t, zone: node.kind === 'zone' })
  }

  for (const id of input.edgeIds) {
    const edge = doc.edges[id]
    if (!edge || !edgeResponds(doc, inert, edge)) continue
    const route = ray ? input.routeOf(id) : undefined
    const approach = ray && route ? rayToPolyline(ray, route) : null
    candidates.push({ nodeId: null, edgeId: id, t: approach ? approach.t - EDGE_BIAS : Infinity, zone: false })
  }

  let best = candidates[0]
  for (const c of candidates.slice(1)) {
    // Later candidates win ties: they were entered more recently. A zone never wins a tie against a shape.
    const tie = c.t === best.t || Math.abs(c.t - best.t) <= 1e-6
    if (c.t < best.t - 1e-6 || (tie && (!c.zone || best.zone))) best = c
  }
  return best ? { nodeId: best.nodeId, edgeId: best.edgeId } : { nodeId: null, edgeId: null }
}

import { artworkFor, buildRelief, officialArtVersion, shapeThemesVersion } from '../art'
import type { Artwork, Relief } from '../art'
import { linesPass } from '../model/crossed'
import { basesOf, endAttachOver, footprintBounds, topOver, unrotateLocal } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { keptByType, measuredAs } from '../look/brandType'
import { layerElevation } from '../model/layers'
import { isOnePage } from '../model/layersApart'
import { SANKEY_PICTURE } from '../model/sankeyStyle'
import { connectorTextSize } from '../model/textSize'
import type { AnchorSide, ArchDocument, EdgeEnd, EdgeItem, ID, NodeItem, Vec2, Vec3 } from '../model/types'
import { intoName, nameBox, nameOnStage, outOfName } from '../scene/nodes/labelLayout'
import type { StageName } from '../scene/nodes/labelLayout'
import { keptBesideMoved, movedEndLoopPlaces } from './loops'
import type { BentLine } from './loops'
import { cableWhy, noCableCause, withCables } from './bundles'
import { labelBox } from './connectorText'
import type { CableHands, NoCable } from './bundles'
import { clampOffset, outlineExit, pointInOutline, sideAnchor, standingOutline } from './outline'
import {
  add,
  countSearchSteps,
  densify,
  distance,
  finite,
  longestLegMiddle,
  measurePath,
  offsetPlanPath,
  orthogonalPath,
  orthogonalPathWithin,
  orthogonalThrough,
  planClearance,
  planPathCrosses,
  planPathNear,
  pointAtDistance,
  roundCorners,
  sampleCubic,
  sampleSpline,
  scale,
  searchSteps,
  simplify,
  sub,
  sweepCorners,
  tangentAtDistance,
  vec,
} from './path'
import type { Obstacles, OrthogonalOptions, PlanEnd } from './path'
import { Lanes, runOf } from './lanes'
import type { RoutedEdge } from './routeTypes'
import { bandBetween, bandCuts, thinBandBow } from './sankeyBand'
import { bandHeightAt, sankeyLaid } from './sankeyLaid'
import { textsApart } from './textsApart'
import { wayOverSides } from './wayRound'
import type { AskedOfLanes, SideAsked, WayOverSides } from './wayRound'

/**
 * The connector router: how every connector runs through space.
 *
 * A route is built in three steps:
 *  1. Sides. `'auto'` ends are decided first (facing sides for the fewest bends, straight up / down between
 *     shapes stacked on different layers, floating anchors for straight connectors).
 *  2. Plan. The path is laid out on the layer plane: one segment, axis-aligned legs or a smooth curve,
 *     through any manual bend points.
 *  3. Elevation. Ends at different heights are joined by one vertical riser (orthogonal), a direct line
 *     (straight) or a smooth S (curved).
 *
 * A connector meets a shape on its outline (`nodeFootprint`): the tip of a diamond, the edge of a cloud, and
 * for a shape made of artwork the outline of its picture, which need not fill the shape's frame. One that
 * comes down on a shape from above lands on its top face; on artwork, on whatever part of the relief stands
 * under it.
 *
 * An end that was put somewhere along its side (`EdgeEnd.offset`, docs/ARCHITECTURE.md §4.14) attaches at
 * `sideAnchor` and stays there: it takes no part in the lanes, but for connectors that join the same two shapes
 * at the very same places, which get a lane each beside that place. A shape whose name is written under it keeps
 * that name readable: a connector on its south side starts below the name, and an automatic end takes the
 * south side only when it is clearly the best.
 *
 * Orthogonal and curved routes look at the other shapes of their layer too: a route that would pass through
 * one goes round it instead, automatic ends choosing the sides that make that easiest. A route between two
 * layers looks at the shapes of both, which lie over one another on the plan. A route that passes
 * through nothing is exactly what it would be if the two shapes stood alone. A route asks which shapes stand
 * in the way of a path it has in mind (`Field`) rather than looking at every shape of the layer, so a route
 * costs what its own surroundings make it cost, not what the size of the drawing does. And where the middle
 * of an orthogonal route would lie on the line of a connector it has nothing to do with, it is moved a lane
 * aside (`offLines`), so two connectors never read as one. Nor do one that arrives on a side of a shape and
 * one that leaves by it: orthogonal routes whose ends would share the middle of a side that way stand a lane
 * apart on it (`apartOnSides`), off the lanes that connectors between the same two shapes have there.
 *
 * The band of a Sankey is none of this (`bandRoute`): its route is the middle line of the band, from its slot
 * on one bar to its slot on the other, as its Sankey is laid out. It has no sides to choose, goes round
 * nothing, has no straight piece at an end and no lane, and reads no bend points.
 *
 * Pure and deterministic: no three.js, and the same document always gives the same routes. Nothing in a
 * route is ever NaN, whatever the document holds.
 */

/** The numbers that shape a route, in world units. */
export const ROUTE_METRICS = {
  /** Radius of the rounded corners of orthogonal routes. Smaller where a leg is too short for it. */
  cornerRadius: 12,
  /** Straight run between a shape and the first bend. */
  stub: 28,
  /** A bend never sits closer to a shape than this (or half the gap, between shapes closer than twice this). */
  minStub: 14,
  /** Straight length kept at both ends of a rounded route, so arrowheads sit on a straight run. */
  endReserve: 16,
  /** Sideways distance between connectors that join the same two shapes. */
  laneSpacing: 14,
  /** Radius of the bends of a curved route that has to go round its shapes. Smaller where there is no room. */
  sweepRadius: 32,
  /** Room between the name under a shape and a connector that starts or ends below it. */
  captionClear: 4,
} as const

/**
 * What an automatic end pays, in bends, for a side it should take only when that is clearly best: the south
 * side of a shape whose name is written under it, or a side on which a connector already runs the other way.
 */
const RELUCTANCE = 1.5

/** What an automatic end pays, in bends, for the side under a shape's name when the other shape leaves no room below it: any other way is better. */
const NO_ROOM = 100

const ORTHOGONAL: OrthogonalOptions = { stub: ROUTE_METRICS.stub, minStub: ROUTE_METRICS.minStub }

/**
 * A curved route that goes round its shapes follows the corners of an orthogonal one that stands further
 * off: far enough for a full-size bend after the straight run an arrowhead needs.
 */
const AROUND: OrthogonalOptions = {
  stub: ROUTE_METRICS.endReserve + ROUTE_METRICS.sweepRadius,
  minStub: ROUTE_METRICS.minStub,
}

type Side = Exclude<AnchorSide, 'auto'>
type PlanSide = 'n' | 's' | 'e' | 'w'

/** Order in which sides are tried, so ties always fall the same way. */
const PLAN_SIDES: readonly PlanSide[] = ['e', 's', 'w', 'n']

/** Outward direction of each side. The sides of an end are sides of the stage, however its shape is rotated. */
const SIDE_NORMAL: Record<PlanSide, Vec2> = {
  e: { x: 1, z: 0 },
  s: { x: 0, z: 1 },
  w: { x: -1, z: 0 },
  n: { x: 0, z: -1 },
}

const UP: Vec3 = { x: 0, y: 1, z: 0 }
const DOWN: Vec3 = { x: 0, y: -1, z: 0 }

function isPlanSide(side: AnchorSide): side is PlanSide {
  return side === 'n' || side === 's' || side === 'e' || side === 'w'
}

/* -------------------------------------------------------------------------- plan helpers */

function rightOf(d: Vec2): Vec2 {
  return { x: -d.z, z: d.x }
}

function raise(p: Vec2, y: number): Vec3 {
  return { x: p.x, y, z: p.z }
}

function flatten(p: Vec3): Vec2 {
  return { x: p.x, z: p.z }
}

function planDistance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

function planDirection(from: Vec2, to: Vec2, fallback: Vec2): Vec2 {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const len = Math.hypot(dx, dz)
  return len > 1e-6 ? { x: dx / len, z: dz / len } : fallback
}

function shifted(p: Vec2, dir: Vec2, by: number): Vec2 {
  return { x: p.x + dir.x * by, z: p.z + dir.z * by }
}

/* -------------------------------------------------------------------------------- shapes */

/** A node as the router sees it: its outline, its bounds, and numbers that are safe to compute with. */
interface Shape {
  node: NodeItem
  /** The outline as the shape stands (`standingOutline`), about its centre. For artwork: the outline of the picture. */
  outline: readonly Vec2[]
  /** Bounds of the rotated footprint on the layer plane. */
  rect: Rect2
  centre: Vec2
  /** Width and depth of the shape as it stands, about its centre: how much side there is to slide along. */
  span: { width: number; depth: number }
  /** The artwork a shape of kind 'art' is made of. Null for every other shape. */
  art: Artwork | null
  /** The count of the pictures (`picturesCount`) at which `art` was last seen to be the picture of the node. */
  pictures: number
  /** The relief the artwork stands up as in 3D. Built when a connector first lands on top of the shape. */
  relief: Relief | null
  /** The name written under the shape, when there is one (see `Caption`). */
  caption: Caption | null
}

/**
 * The name under a shape as the router sees it: where it lies on the stage with a little air round it
 * (`nameOnStage` with `ROUTE_METRICS.captionClear`), and what that room covers on the layer plane.
 */
interface Caption extends StageName {
  /** Bounds of the shape and its name together, on the layer plane. */
  rect: Rect2
  /** Bounds of the name alone, on the layer plane. */
  block: Rect2
}

/** One end of a connector: the shape plus the heights a connector can attach at. */
interface End {
  shape: Shape
  base: number
  top: number
  /** Height at which connectors meet the shape's sides. */
  attach: number
}

/** A node whose numbers can all be computed with. A broken document must still give finite routes. */
function usable(node: NodeItem): NodeItem {
  const numbers = [
    node.position.x,
    node.position.z,
    node.size.width,
    node.size.depth,
    node.size.height,
    node.rotation,
    node.lift,
  ]
  if (numbers.every(Number.isFinite)) return node
  return {
    ...node,
    position: { x: finite(node.position.x), z: finite(node.position.z) },
    size: { width: finite(node.size.width, 1), depth: finite(node.size.depth, 1), height: finite(node.size.height) },
    rotation: finite(node.rotation),
    lift: finite(node.lift),
  }
}

/**
 * Bounds and span of an artwork shape. A picture need not fill its frame (the shape's width and depth), and
 * connectors keep their distance from the picture, not from the empty corners of the frame around it.
 */
function pictureExtent(node: NodeItem, outline: readonly Vec2[]): Pick<Shape, 'rect' | 'span'> {
  const rect: Rect2 = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  const local: Rect2 = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (const p of outline) {
    local.minX = Math.min(local.minX, p.x)
    local.maxX = Math.max(local.maxX, p.x)
    local.minZ = Math.min(local.minZ, p.z)
    local.maxZ = Math.max(local.maxZ, p.z)
    rect.minX = Math.min(rect.minX, node.position.x + p.x)
    rect.maxX = Math.max(rect.maxX, node.position.x + p.x)
    rect.minZ = Math.min(rect.minZ, node.position.z + p.z)
    rect.maxZ = Math.max(rect.maxZ, node.position.z + p.z)
  }
  // Connectors slide either way from the middle of a side, so the nearer end of the picture is the limit.
  return {
    rect,
    span: {
      width: 2 * Math.max(0, Math.min(local.maxX, -local.minX)),
      depth: 2 * Math.max(0, Math.min(local.maxZ, -local.minZ)),
    },
  }
}

/**
 * Outlines are the costly part of a shape (a cloud has 120 points, artwork is flattened from its curves) and
 * only change when the node does, or when the picture that its artwork names is another: every edit that
 * changes a shape's kind, size or artwork makes a new node, and a set of pictures may come, gain pictures or
 * go under a node that stays (`picturesCount`).
 */
const shapes = keptByType<NodeItem, Shape>()

/**
 * Another number whenever a picture may be another: a set came, gained pictures or went, or official pictures
 * arrived. Whoever keeps something of the routes of a document keeps it for one such number.
 */
export function picturesCount(): number {
  return officialArtVersion() + shapeThemesVersion()
}

/** The artwork that a shape of kind 'art' is made of now. Null for every other shape. */
function pictureOf(node: NodeItem): Artwork | null {
  return node.kind === 'art' ? artworkFor(node) : null
}

/** True while a kept shape is made from the picture that its node has now: looked up once for each count of the pictures. */
function pictureStands(shape: Shape): boolean {
  const now = picturesCount()
  if (shape.pictures === now) return true
  if (shape.art !== pictureOf(shape.node)) return false
  shape.pictures = now
  return true
}

/** The name under a shape as the router needs it, or null when the shape has none (or its numbers are no use). */
function captionOf(node: NodeItem, rect: Rect2): Caption | null {
  const name = nameOnStage(node, ROUTE_METRICS.captionClear)
  if (!name) return null
  const block = nameBox(name)
  const union = {
    minX: Math.min(rect.minX, block.minX),
    maxX: Math.max(rect.maxX, block.maxX),
    minZ: Math.min(rect.minZ, block.minZ),
    maxZ: Math.max(rect.maxZ, block.maxZ),
  }
  return { ...name, rect: union, block }
}

/** The room a shape takes on the stage: after a quarter turn its width and its depth have changed places. */
function standingExtent(node: NodeItem): Pick<Shape, 'rect' | 'span'> {
  const rect = footprintBounds(node)
  return { rect, span: node.rotation === 0 ? node.size : { width: rect.maxX - rect.minX, depth: rect.maxZ - rect.minZ } }
}

function shapeOf(node: NodeItem): Shape {
  let shape = shapes().get(node)
  if (!shape || !pictureStands(shape)) {
    const n = usable(node)
    const pictures = picturesCount()
    const outline = standingOutline(n)
    const art = pictureOf(n)
    const extent = art && outline.length >= 3 ? pictureExtent(n, outline) : standingExtent(n)
    shape = {
      node: n,
      outline,
      centre: { x: n.position.x, z: n.position.z },
      art,
      pictures,
      relief: null,
      caption: captionOf(n, extent.rect),
      ...extent,
    }
    shapes().set(node, shape)
  }
  return shape
}

/** Where the base of a shape of one drawing stands, the layers' heights asked once for every end of a walk (`basesOf`). */
type BaseOf = (node: NodeItem) => number

/** The shape of one end with its heights; `end` is the end of the connector there, and none for an end in the air. */
function endOf(baseOf: BaseOf, node: NodeItem, end?: EdgeEnd): End {
  const shape = shapeOf(node)
  const stands = baseOf(shape.node)
  const base = finite(stands)
  return {
    shape,
    base,
    top: finite(topOver(stands, shape.node), base),
    attach: finite(endAttachOver(stands, shape.node, end), base),
  }
}

function contains(shape: Shape, p: Vec2): boolean {
  return pointInOutline(shape.outline, { x: p.x - shape.centre.x, z: p.z - shape.centre.z })
}

/**
 * Height of the shape's upper surface over a point of the plan: where a connector that comes down on the
 * shape lands. Every shape has a flat top face except artwork, which is a relief: each part of the picture is
 * a slab of its own height, and a connector that stopped at the height of the lowest would be buried in the
 * taller ones.
 */
function topAt(end: End, at: Vec2): number {
  const { shape } = end
  if (!shape.art) return end.top
  shape.relief ??= buildRelief(shape.art, shape.node.size)
  const local = unrotateLocal(shape.node, at.x - shape.centre.x, at.z - shape.centre.z)
  let height = -Infinity
  for (const slab of shape.relief.layers) {
    if (slab.top <= height) continue
    const under = slab.regions.some((r) => pointInOutline(r.outer, local) && !r.holes.some((hole) => pointInOutline(hole, local)))
    if (under) height = slab.top
  }
  // Over a gap in the picture there is nothing to land on: the height of the shape itself will do.
  return Number.isFinite(height) ? end.base + height : end.top
}

/** The point of the outline that lies furthest along a direction (the middle of the edge, when a whole edge does). */
function furthestAlong(shape: Shape, d: Vec2): Vec2 {
  let reach = -Infinity
  for (const p of shape.outline) reach = Math.max(reach, p.x * d.x + p.z * d.z)
  let x = 0
  let z = 0
  let count = 0
  for (const p of shape.outline) {
    if (p.x * d.x + p.z * d.z < reach - 1e-6) continue
    x += p.x
    z += p.z
    count++
  }
  if (count === 0) return shape.centre
  return onStage(shape, { x: x / count, z: z / count })
}

/**
 * Where the line through `origin` along `dir` (world plan coordinates) leaves the shape for the last time,
 * or null when the line misses the shape. With the shape's centre as origin this is `outlineExit`.
 */
function lineExit(shape: Shape, origin: Vec2, d: Vec2): Vec2 | null {
  const o = { x: origin.x - shape.centre.x, z: origin.z - shape.centre.z }
  const outline = shape.outline
  let best = -Infinity
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const denom = d.x * ez - d.z * ex
    if (Math.abs(denom) < 1e-12) continue
    // Solve o + t·d = a + s·e
    const t = ((a.x - o.x) * ez - (a.z - o.z) * ex) / denom
    const s = ((a.x - o.x) * d.z - (a.z - o.z) * d.x) / denom
    if (s >= -1e-9 && s <= 1 + 1e-9 && t > best) best = t
  }
  if (best === -Infinity) return null
  return onStage(shape, { x: o.x + d.x * best, z: o.z + d.z * best })
}

/** A point of the shape's standing outline, which is laid about its centre, on the layer plane. */
function onStage(shape: Shape, p: Vec2): Vec2 {
  return { x: shape.centre.x + p.x, z: shape.centre.z + p.z }
}

/**
 * The middle of a side, on the outline (so a diamond is met at its tip, a cloud on its edge and artwork on
 * the edge of its picture): where the outline is crossed going straight out of the centre.
 */
function sideMiddle(shape: Shape, side: PlanSide): Vec2 {
  const out = SIDE_NORMAL[side]
  const exit = outlineExit(shape.outline, out.x, out.z)
  // A picture drawn in one corner of its frame is not crossed that way at all: its far end on that side is.
  return exit.x === 0 && exit.z === 0 ? furthestAlong(shape, out) : onStage(shape, exit)
}

/** The side that faces a direction most squarely. */
function sideNearest(dir: Vec2): PlanSide {
  let best: PlanSide = 'e'
  let bestDot = -Infinity
  for (const side of PLAN_SIDES) {
    const n = SIDE_NORMAL[side]
    const d = n.x * dir.x + n.z * dir.z
    if (d > bestDot + 1e-9) {
      best = side
      bestDot = d
    }
  }
  return best
}

/** How far a connector may slide along a side away from its middle. */
function sideRoom(shape: Shape, side: PlanSide): number {
  const { width, depth } = shape.span
  return 0.3 * Math.max(1, side === 'e' || side === 'w' ? depth : width)
}

/**
 * Where an end attaches along its side: null for the middle (or a lane of its own, when connectors share the
 * side), a number (-1 … 1) for an end that was put at that place and stays there.
 */
type Along = number | null

/** The place an end was put along its side, when its side is a compass side and it was put anywhere. */
function alongOf(end: EdgeEnd): Along {
  return isPlanSide(end.side) && typeof end.offset === 'number' ? clampOffset(end.offset) : null
}

/**
 * A point on the way out of a shape, moved clear of the name written under the shape: when the ray from
 * `from` along `dir` (both in the world) runs through the name, the point where it comes out of it again.
 * A connector that leaves the south side straight down therefore starts just below the name, however the
 * shape is rotated: its name lies level under the south of the stage. The ray is read in the frame of the name.
 */
function clearOfCaption(shape: Shape, from: Vec2, dir: Vec2): Vec2 {
  const caption = shape.caption
  if (!caption) return from
  const o = intoName(caption, from)
  // The ray against the block, one axis at a time: it is inside between `enter` and `leave`.
  let enter = 0
  let leave = Infinity
  const slabs: Array<[number, number, number, number]> = [
    [o.x, dir.x, -caption.halfWidth, caption.halfWidth],
    // From the footprint down: a connector must not start in the gap between the shape and its name either.
    [o.z, dir.z, Math.min(o.z, caption.top), caption.bottom],
  ]
  for (const [at, step, min, max] of slabs) {
    if (Math.abs(step) < 1e-9) {
      if (at < min || at > max) return from
      continue
    }
    const t0 = (min - at) / step
    const t1 = (max - at) / step
    enter = Math.max(enter, Math.min(t0, t1))
    leave = Math.min(leave, Math.max(t0, t1))
  }
  if (!(leave > enter) || !Number.isFinite(leave)) return from
  // Only a ray that actually reaches the text counts, not one that leaves through the gap above it.
  const reach = o.z + dir.z * leave
  if (reach < caption.top - 1e-6) return from
  return outOfName(caption, o.x + dir.x * leave, o.z + dir.z * leave)
}

/** How far along the ray from `origin` the bounds begin: 0 from inside them, Infinity when the ray misses them. */
function rayInto(rect: Rect2, origin: Vec2, dir: Vec2): number {
  let enter = 0
  let leave = Infinity
  const slabs: Array<[number, number, number, number]> = [
    [origin.x, dir.x, rect.minX, rect.maxX],
    [origin.z, dir.z, rect.minZ, rect.maxZ],
  ]
  for (const [at, step, min, max] of slabs) {
    if (Math.abs(step) < 1e-9) {
      if (at <= min || at >= max) return Infinity
      continue
    }
    const t0 = (min - at) / step
    const t1 = (max - at) / step
    enter = Math.max(enter, Math.min(t0, t1))
    leave = Math.min(leave, Math.max(t0, t1))
  }
  return leave > enter ? enter : Infinity
}

/**
 * `clearOfCaption`, for the end of a connector that goes to `other`: below the name, but never further than
 * where that shape begins. A shape that stands so close under the name leaves no room below it, and a
 * connector must not start inside the shape it is going to.
 */
function belowName(shape: Shape, from: Vec2, dir: Vec2, other: Shape | null): Vec2 {
  const clear = clearOfCaption(shape, from, dir)
  if (clear === from || !other || other === shape) return clear
  const reach = rayInto(other.rect, from, dir)
  return reach < planDistance(from, clear) ? shifted(from, dir, reach) : clear
}

/**
 * True when a connector on the side under the name of `shape` would have no room below that name: `other`,
 * the shape it goes to, stands under the name, or under any part of it, and begins less than a stub beyond
 * it. An automatic end then takes another side. (Measured on the name's bounds on the layer plane, along
 * the axis the connector leaves by: under a turned shape they reach further than the point it starts at.)
 */
function cramped(shape: Shape, other: Shape): boolean {
  const caption = shape.caption
  if (!caption || shape === other) return false
  const axis = SIDE_NORMAL[caption.side]
  const N = caption.block
  const R = other.rect
  const room = ROUTE_METRICS.stub
  if (axis.x === 0) {
    if (R.minX >= N.maxX || R.maxX <= N.minX) return false
    return axis.z > 0 ? R.maxZ > N.maxZ && R.minZ - N.maxZ < room : R.minZ < N.minZ && N.minZ - R.maxZ < room
  }
  if (R.minZ >= N.maxZ || R.maxZ <= N.minZ) return false
  return axis.x > 0 ? R.maxX > N.maxX && R.minX - N.maxX < room : R.minX < N.minX && N.minX - R.maxX < room
}

/**
 * Where a connector attaches on a side: the middle of it, or the place the end was put (`sideAnchor`, the one
 * source of truth for that), and on the south side of a shape with its name under it, below the name (see
 * `belowName`; `other` is the shape the connector goes to).
 */
function attachPoint(shape: Shape, side: PlanSide, along: Along = null, other: Shape | null = null): Vec2 {
  let at: Vec2 | null = null
  if (along !== null) {
    const local = sideAnchor(shape.outline, side, along)
    // An outline with nothing to meet answers with the centre: the middle of the side will have to do.
    if ((local.x !== 0 || local.z !== 0) && Number.isFinite(local.x) && Number.isFinite(local.z)) at = onStage(shape, local)
  }
  at ??= sideMiddle(shape, side)
  return side === shape.caption?.side ? belowName(shape, at, SIDE_NORMAL[side], other) : at
}

/** True when a connector on that side of the shape starts below the shape's name instead of on its outline. */
function underCaption(shape: Shape, side: PlanSide): boolean {
  return shape.caption?.side === side
}

function orthogonalEnd(shape: Shape, side: PlanSide, along: Along = null, other: Shape | null = null): PlanEnd {
  return {
    point: attachPoint(shape, side, along, other),
    dir: SIDE_NORMAL[side],
    // Below its name, the route keeps clear of the name as it does of the shape.
    rect: underCaption(shape, side) ? shape.caption!.rect : shape.rect,
  }
}

/* -------------------------------------------------------------------------- surroundings */

/** What a connector's route depends on besides its own two shapes. */
interface Surroundings {
  /** The lists that `layer` and `between` hand out: the surroundings are made anew where the lists are (`layerShapes`). */
  lists: LayerShapes
  /**
   * The shapes of a layer that a connector should not run through. The shapes that lines pass are not among
   * them (`linesPass`): a connector has to cross a zone's border to reach what is inside. The list is the same object for as long as the
   * document's shapes are (an edit to a connector changes none of them), and is made when a connector of
   * that layer first asks for it: a layer no connector runs on costs nothing.
   */
  layer(id: ID): readonly Shape[]
  /**
   * The shapes of two layers in one list, those of the layer that the document lists first before the other's:
   * what a connector from one layer to the other should not run through. Where the layers lie apart on one page
   * it is the shapes of every layer that shows, for the line runs past those between the two. The same object for
   * as long as the layers' own lists are.
   */
  between(one: ID, other: ID): readonly Shape[]
  /**
   * For each shape, the sides that connectors were put on by hand and which way they run there: `e>` for
   * one that leaves by the east side, `e<` for one that arrives on it.
   */
  taken: Map<ID, Set<string>>
  /** Whether the layers lie apart on one page (`isOnePage`). */
  onePage: boolean
}

const surroundings = new WeakMap<ArchDocument, Surroundings>()

/**
 * The shapes of each layer of a set of nodes: the nodes by layer, and the lists made from them so far, of one
 * layer and of two together. `pictures`: the count of the pictures at which every shape of the lists was last
 * seen to be the shape of its node (`shapeOf`).
 */
interface LayerShapes {
  nodes: Map<ID, NodeItem[]>
  shapes: Map<ID, readonly Shape[]>
  pairs: Map<string, readonly Shape[]>
  pictures: number
}

/** True while every list holds the shape that its node has now: a shape is made anew where its picture is another, and a list that holds the one before is of no use. */
function listsStand(lists: LayerShapes): boolean {
  const now = picturesCount()
  if (lists.pictures === now) return true
  for (const [layer, list] of lists.shapes) {
    const nodes = lists.nodes.get(layer) ?? []
    if (!list.every((shape, at) => shapeOf(nodes[at]) === shape)) return false
  }
  lists.pictures = now
  return true
}

const layersOfNodes = keptByType<ArchDocument['nodes'], LayerShapes>()

function layerShapes(nodes: ArchDocument['nodes']): LayerShapes {
  let known = layersOfNodes().get(nodes)
  if (!known || !listsStand(known)) {
    const byLayer = new Map<ID, NodeItem[]>()
    for (const node of Object.values(nodes)) {
      if (linesPass(node)) continue
      const list = byLayer.get(node.layerId)
      if (list) list.push(node)
      else byLayer.set(node.layerId, [node])
    }
    known = { nodes: byLayer, shapes: new Map(), pairs: new Map(), pictures: picturesCount() }
    layersOfNodes().set(nodes, known)
  }
  return known
}

function surroundingsOf(doc: ArchDocument): Surroundings {
  let known = surroundings.get(doc)
  const layers = layerShapes(doc.nodes)
  if (known?.lists !== layers) {
    const layer = (id: ID): readonly Shape[] => {
      let shapes = layers.shapes.get(id)
      if (!shapes) {
        shapes = (layers.nodes.get(id) ?? []).map(shapeOf)
        layers.shapes.set(id, shapes)
      }
      return shapes
    }
    const place = new Map(doc.layers.map((one, i) => [one.id, i]))
    const onePage = isOnePage(doc)
    const between = (one: ID, other: ID): readonly Shape[] => {
      const pair = (place.get(one) ?? -1) <= (place.get(other) ?? -1) ? [one, other] : [other, one]
      const among = onePage ? doc.layers.filter(({ id, visible }) => visible || pair.includes(id)).map(({ id }) => id) : pair
      const key = among.join('\u0000')
      let shapes = layers.pairs.get(key)
      if (!shapes) {
        shapes = among.flatMap(layer)
        layers.pairs.set(key, shapes)
      }
      return shapes
    }
    const taken = new Map<ID, Set<string>>()
    const note = (end: EdgeEnd, mark: string) => {
      if (!isPlanSide(end.side)) return
      const set = taken.get(end.nodeId)
      if (set) set.add(end.side + mark)
      else taken.set(end.nodeId, new Set([end.side + mark]))
    }
    for (const edge of Object.values(doc.edges)) {
      if (edge.source.nodeId === edge.target.nodeId) continue
      note(edge.source, '>')
      note(edge.target, '<')
    }
    known = { lists: layers, layer, between, taken, onePage }
    surroundings.set(doc, known)
  }
  return known
}

/** The shapes that a connector between two shapes goes round: those of its layer, or of its two layers. */
function inTheWayOf(around: Surroundings, a: NodeItem, b: NodeItem): readonly Shape[] {
  return a.layerId === b.layerId ? around.layer(a.layerId) : around.between(a.layerId, b.layerId)
}

const NOTHING_TAKEN: ReadonlySet<string> = new Set()

function overlap(a: Rect2, b: Rect2): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
}

/** The room a shape takes on its layer: its footprint, and its name when that is written under it. */
function keepOut(shape: Shape): Rect2 {
  return shape.caption?.rect ?? shape.rect
}

/** The side of a square of `Rooms`, in units: a few shapes wide. */
const ROOM_SQUARE = 512

/** Sorting the shapes that a box meets costs about this many looks at a mark for each of them. */
const SORT_COSTS = 8

const NO_NUMBERS: readonly number[] = []

/**
 * The shapes of a layer by the squares of a grid that their rooms reach into: which shapes may stand near a
 * box, without a look at every shape of the layer.
 */
class Rooms {
  private readonly shapes: readonly Shape[]
  private readonly squares = new Map<number, number[]>()
  /** The shapes that reach into too many squares to stand in each: they stand in none, and in every answer. */
  private readonly everywhere: number[] = []
  /** A mark for each shape of the layer: set only while one answer of `near` is gathered. */
  private readonly met: Uint8Array

  constructor(shapes: readonly Shape[]) {
    this.shapes = shapes
    this.met = new Uint8Array(shapes.length)
    shapes.forEach((shape, i) => {
      const room = keepOut(shape)
      const inSquares = this.eachSquare(room.minX, room.minZ, room.maxX, room.maxZ, (square) => {
        const here = this.squares.get(square)
        if (here) here.push(i)
        else this.squares.set(square, [i])
      })
      if (!inSquares) this.everywhere.push(i)
    })
  }

  /** Every shape whose room may reach into the box, in the order of the layer; some that do not may be among them. */
  near(minX: number, minZ: number, maxX: number, maxZ: number): readonly Shape[] {
    const met = this.met
    const found: number[] = []
    let first = Infinity
    let last = -1
    const meet = (shapes: readonly number[]) => {
      for (const i of shapes) {
        if (met[i] === 1) continue
        met[i] = 1
        found.push(i)
        if (i < first) first = i
        if (i > last) last = i
      }
    }
    const inSquares = this.eachSquare(minX, minZ, maxX, maxZ, (square) => meet(this.squares.get(square) ?? NO_NUMBERS))
    if (!inSquares) return this.shapes
    meet(this.everywhere)
    // A far connector's box meets most of the layer: the marks are then read in the layer's order, and only a
    // few shapes that lie far apart in that order are sorted.
    if (found.length * SORT_COSTS > last - first) {
      found.length = 0
      for (let i = first; i <= last; i++) if (met[i] === 1) found.push(i)
    } else {
      found.sort((i, j) => i - j)
    }
    return found.map((i) => {
      met[i] = 0
      return this.shapes[i]
    })
  }

  /**
   * Hands every square that a box reaches into to `each`: two squares may come as one number, which only adds
   * shapes to an answer. False, with nothing handed, for a box that reaches into more squares than the layer
   * has shapes: for a question every shape is then looked at, as if there were no squares.
   */
  private eachSquare(minX: number, minZ: number, maxX: number, maxZ: number, each: (square: number) => void): boolean {
    const [x0, x1, z0, z1] = [minX, maxX, minZ, maxZ].map((at) => Math.floor(at / ROOM_SQUARE))
    if (!((x1 - x0 + 1) * (z1 - z0 + 1) <= Math.max(4, this.shapes.length))) return false
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) each((x * 73856093) ^ (z * 19349663))
    return true
  }
}

/** The squares of each list of shapes that connectors go round (`inTheWayOf`): made when a connector first asks, gone with the list. */
const roomsOfLayers = new WeakMap<readonly Shape[], Rooms>()

function roomsOf(layer: readonly Shape[]): Rooms {
  let rooms = roomsOfLayers.get(layer)
  if (!rooms) {
    rooms = new Rooms(layer)
    roomsOfLayers.set(layer, rooms)
  }
  return rooms
}

/** How near to a shape a way round may pass where the distance of a first bend leaves it no way. */
const TIGHT_BERTH = 2

/**
 * The lanes of each list of shapes that connectors go round, for the walk (`wayRound.ts`): at the distance of a
 * first bend and at the tight one, in the order that a way is asked of them. Made when a connector first asks,
 * gone with the list.
 */
const lanesOfLayers = new WeakMap<readonly Shape[], readonly Lanes[]>()

/** The list whose lanes were made last: the list of the next document differs from it by a shape or two in a drag. */
let lanesMadeLast: readonly Shape[] | null = null

/** Made from the lanes of the list before, where that list is known and few shapes differ (`Lanes.after`). */
function lanesOf(layer: readonly Shape[]): readonly Lanes[] {
  let lanes = lanesOfLayers.get(layer)
  if (!lanes) {
    const rooms = layer.map(keepOut)
    const before = lanesMadeLast && lanesOfLayers.get(lanesMadeLast)
    lanes = [ORTHOGONAL.minStub, TIGHT_BERTH].map((berth, distance) => (before && before[distance].after(rooms)) ?? new Lanes(rooms, { stub: ORTHOGONAL.stub, berth }))
    lanesOfLayers.set(layer, lanes)
    lanesMadeLast = layer
  }
  return lanes
}

/** The most steps of its own that the walk of one connector may take, over both distances. Past it the walk says nothing. */
const MOST_OF_A_WALK = 1_650_000

/**
 * What a connector asked the walk (the sides that each end may take, the pair that a tie falls to) and the answer:
 * the sides and the way taken, or null. With it, what the walk asked of the lanes: a shape that changes none
 * of that leaves the answer what it is (`walkUntouched`).
 */
interface WalkAsked {
  from: readonly SideAsked[]
  to: readonly SideAsked[]
  facing: readonly [number, number]
  way: WayOverSides | null
  asked: AskedOfLanes
  /**
   * True where the search had run before the walk was asked: the way is then taken only where its rounded corners
   * lie in no shape (`Field.roundsClear`), and with none the sides of the search stand, with no search more.
   */
  afterSearch: boolean
  /** True where a shape touched what the walk asked in a step of a drag, and the walk was not asked: it is asked when the drag is over. */
  owed: boolean
}

/** True where the walk answered the same twice: the same sides and the same corner points to the number, or no way both times. */
const sameWay = (p: WayOverSides | null, q: WayOverSides | null): boolean => JSON.stringify(p) === JSON.stringify(q)

/**
 * What a route asked about the shapes around it: the bounds of every piece of path it wanted to know about
 * (minX, minZ, maxX, maxZ, four numbers apiece), and the bounds of all of them together. The route depends
 * on the other shapes of its layer through the answers alone, so it stays good for as long as no shape
 * comes, goes or changes on any of these pieces.
 */
interface Trace {
  probes: number[]
  reach: Rect2
}

function newTrace(): Trace {
  return { probes: [], reach: { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity } }
}

function noteBox(trace: Trace, minX: number, minZ: number, maxX: number, maxZ: number): void {
  trace.probes.push(minX, minZ, maxX, maxZ)
  const reach = trace.reach
  if (minX < reach.minX) reach.minX = minX
  if (maxX > reach.maxX) reach.maxX = maxX
  if (minZ < reach.minZ) reach.minZ = minZ
  if (maxZ > reach.maxZ) reach.maxZ = maxZ
}

/**
 * The other shapes of a connector's layer, or of its two layers, as the route between `a` and `b` sees them:
 * those it could go round. Shapes that overlap one of the two ends are not among them: there is no going
 * round those, and a shape that stands over one on another layer is such a shape. Zones and the shapes of
 * any other layer never are.
 *
 * A route does not look at all of them. It asks which stand in the way of a path it has in mind, and every
 * question is written down in the trace (see `Trace`), which is what lets a route be kept from one document
 * to the next while shapes it never came near are moved about.
 *
 * The names written under the connector's own two shapes stand in its way as well, whichever side it uses:
 * a route that would cross one goes round it. A path may run right along such a name (it starts on its
 * lower edge, on the south side), so it is in the way only of a path that passes through it.
 */
class Field implements Obstacles {
  /**
   * Routes between sides of the two shapes that were worked out already (see `pathBetween`): the one that wins is
   * wanted again when the connector is built, and again when it is laid into another lane (see `Entry.paths`).
   */
  readonly paths: Map<string, Vec2[]>
  private readonly layer: readonly Shape[]
  /** The squares of the list's rooms. Null for a list made for one question: every shape of it is then looked at. */
  private readonly rooms: Rooms | null
  private readonly a: Shape
  private readonly b: Shape
  private round: readonly Shape[] | null = null
  private readonly named: Shape[]
  private readonly trace: Trace
  /** What the walk was asked for the connector and what it answered (`walked`): null while it was not asked. */
  walk: WalkAsked | null = null
  /** The ways of an earlier asking for the same connector (`routeEdge`): null where every search is made anew. */
  kept: KeptWays | null = null
  /**
   * True for a connector that is laid where a connector took the way of the walk (`routesOf`): a step that such
   * a line is laid by (into the lane of its group, along a side, off another's line) is taken only where the
   * line stays clear of every shape as it is drawn, when it is clear without the step.
   */
  holds = false

  constructor(layer: readonly Shape[], a: Shape, b: Shape, trace: Trace, rooms: Rooms | null = null, paths = new Map<string, Vec2[]>()) {
    this.paths = paths
    this.layer = layer
    this.rooms = rooms
    this.a = a
    this.b = b
    this.named = (a === b ? [a] : [a, b]).filter((shape) => shape.caption !== null)
    this.trace = trace
  }

  /**
   * True for the field of a list that is kept from one document to the next. A list made for one question (an
   * end carried to the pointer: another list at every place of the pointer) is not walked: the walk would be
   * taken anew at every place. Such a line is routed by the search until its end is put down.
   */
  get mayWalk(): boolean {
    return this.rooms !== null
  }

  /** The shapes the route could go round, in the order of the list: listed when first asked for. */
  get shapes(): readonly Shape[] {
    return (this.round ??= this.layer.filter((shape) => this.goesRound(shape)))
  }

  private goesRound(shape: Shape): boolean {
    return shape !== this.a && shape !== this.b && !overlap(shape.rect, this.a.rect) && !overlap(shape.rect, this.b.rect)
  }

  tight(rect: Rect2): boolean {
    return this.named.some((shape) => shape.caption!.block === rect)
  }

  /** Bounds of the shapes the path passes through, or nearer to than `berth`. */
  inWay(points: readonly Vec2[], berth: number): Rect2[] {
    this.note(points)
    return this.find(points, berth, false)
  }

  /** True when the path passes through a shape. */
  crosses(points: readonly Vec2[]): boolean {
    this.note(points)
    return this.find(points, 0, true).length > 0
  }

  /** The same question, not written down: for an answer that is worked out anew for every document anyway. */
  blocks(points: readonly Vec2[]): boolean {
    return this.find(points, 0, true).length > 0
  }

  /** Writes down a part of the plan that the route depends on nothing standing in. */
  noteBox(minX: number, minZ: number, maxX: number, maxZ: number): void {
    noteBox(this.trace, minX, minZ, maxX, maxZ)
  }

  /**
   * The sides that the walk takes for the two shapes of those that each may take, with its way between them
   * (`wayOverSides`): null where it finds no way that is clear of every shape, and where it stops at its bound.
   *
   * The walk goes over the lanes of the whole list, and a line of a far shape can give it a way of fewer bends:
   * the boxes of the trace do not say what it asked. The question and the answer are kept (`walk`) with what
   * the walk asked of the lanes, for holding the shapes that change against it and for asking again.
   */
  walked(from: readonly SideAsked[], to: readonly SideAsked[], facing: readonly [number, number], afterSearch: boolean): WayOverSides | null {
    const apart = new Set(this.layer.filter((shape) => !this.goesRound(shape)).map(keepOut))
    const names = this.named.map((shape) => shape.caption!.block)
    const asked: AskedOfLanes = { lanes: [], narrowed: 0, spare: 0 }
    const { way } = wayOverSides(lanesOf(this.layer), { from, to, facing, apart, names }, ORTHOGONAL, MOST_OF_A_WALK, asked)
    const clear = way !== null && !this.crosses(way.way) && (!afterSearch || this.roundsClear(way.way))
    this.walk = { from, to, facing, way: clear ? way : null, asked, afterSearch, owed: false }
    return this.walk.way
  }

  /**
   * True where the right-angled line through these corner points passes through no shape as it is drawn, with its
   * corners rounded: a corner point on the corner of a box is in no shape, and its rounding is. `noted`: written
   * down like `crosses`, for an answer that is kept; not for one that is worked out anew for every document.
   */
  clearAsDrawn(corners: readonly Vec2[], noted: boolean): boolean {
    return !(noted ? this.crosses(corners) : this.blocks(corners)) && this.roundsClear(corners)
  }

  /**
   * True where no rounded corner of the line through these corner points lies in a shape: for a line whose
   * straight pieces pass through none. A rounding lies between its corner point and the two places a radius
   * back and on along the line, so the line is drawn only where a shape reaches in there, and every piece of a
   * rounding that is held against such a shape counts as work (`searchSteps`).
   */
  roundsClear(corners: readonly Vec2[]): boolean {
    const reach = ROUTE_METRICS.cornerRadius
    let line: Vec3[] | null = null
    let held = 0
    try {
      for (let i = 1; i + 1 < corners.length; i++) {
        const at = corners[i]
        let minX = at.x
        let maxX = at.x
        let minZ = at.z
        let maxZ = at.z
        for (const next of [corners[i - 1], corners[i + 1]]) {
          const x = at.x + Math.max(-reach, Math.min(reach, next.x - at.x))
          const z = at.z + Math.max(-reach, Math.min(reach, next.z - at.z))
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (z < minZ) minZ = z
          if (z > maxZ) maxZ = z
        }
        // A straight run and a line that doubles back have no rounding.
        if (maxX - minX < 1e-9 || maxZ - minZ < 1e-9) continue
        const near = this.reachingInto(minX, minZ, maxX, maxZ)
        if (near.length === 0) continue
        line ??= rounded(corners.map((corner) => raise(corner, 0)))
        const inBox = (p: Vec3): boolean => p.x >= minX - 1e-6 && p.x <= maxX + 1e-6 && p.z >= minZ - 1e-6 && p.z <= maxZ + 1e-6
        for (let piece = 0; piece + 1 < line.length; piece++) {
          const ends = [line[piece], line[piece + 1]]
          if (!inBox(ends[0]) || !inBox(ends[1])) continue
          held += near.length
          if (near.some((rect) => planPathNear(ends, rect))) return false
        }
      }
      return true
    } finally {
      countSearchSteps(held)
    }
  }

  /** The rooms of the shapes the route could go round that reach into the box. */
  private reachingInto(minX: number, minZ: number, maxX: number, maxZ: number): Rect2[] {
    const found: Rect2[] = []
    for (const shape of this.rooms ? this.rooms.near(minX, minZ, maxX, maxZ) : this.shapes) {
      const rect = keepOut(shape)
      if (rect.minX >= maxX || rect.maxX <= minX || rect.minZ >= maxZ || rect.maxZ <= minZ) continue
      if (this.rooms && !this.goesRound(shape)) continue
      found.push(rect)
    }
    return found
  }

  private note(points: readonly Vec2[]): void {
    for (let i = 0; i + 1 < points.length; i++) {
      const p = points[i]
      const q = points[i + 1]
      noteBox(this.trace, Math.min(p.x, q.x), Math.min(p.z, q.z), Math.max(p.x, q.x), Math.max(p.z, q.z))
    }
  }

  private find(points: readonly Vec2[], berth: number, firstOnly: boolean): Rect2[] {
    const found: Rect2[] = []
    if (points.length < 2) return found
    for (const shape of this.named) {
      if (throughName(shape, points)) found.push(shape.caption!.block)
    }
    if (firstOnly && found.length > 0) return found
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const p of points) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.z < minZ) minZ = p.z
      if (p.z > maxZ) maxZ = p.z
    }
    minX -= berth
    maxX += berth
    minZ -= berth
    maxZ += berth
    for (const shape of this.rooms ? this.rooms.near(minX, minZ, maxX, maxZ) : this.shapes) {
      const rect = keepOut(shape)
      if (rect.minX >= maxX || rect.maxX <= minX || rect.minZ >= maxZ || rect.maxZ <= minZ) continue
      if (this.rooms && !this.goesRound(shape)) continue
      if (!planPathNear(points, rect, berth)) continue
      found.push(rect)
      if (firstOnly) break
    }
    return found
  }
}

/**
 * True when the path passes through a shape of the layer, whichever it is. The squares are asked along the
 * line, piece by piece and in steps no longer than a square, and a shape is held against the piece that
 * comes near it alone: a shape that lies inside the box of the path and far from the line is never looked at.
 */
function passesThrough(rooms: Rooms, points: readonly Vec2[]): boolean {
  for (let i = 0; i + 1 < points.length; i++) {
    const piece = [points[i], points[i + 1]]
    const [p, q] = piece
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z)) / ROOM_SQUARE))
    let from = p
    for (let step = 1; step <= steps; step++) {
      const to = step === steps ? q : { x: p.x + ((q.x - p.x) * step) / steps, z: p.z + ((q.z - p.z) * step) / steps }
      const minX = Math.min(from.x, to.x)
      const maxX = Math.max(from.x, to.x)
      const minZ = Math.min(from.z, to.z)
      const maxZ = Math.max(from.z, to.z)
      for (const shape of rooms.near(minX, minZ, maxX, maxZ)) {
        const rect = keepOut(shape)
        if (rect.minX >= maxX || rect.maxX <= minX || rect.minZ >= maxZ || rect.maxZ <= minZ) continue
        if (planPathNear(piece, rect)) return true
      }
      from = to
    }
  }
  return false
}

/** A path is through a name when it passes more than this far inside it: the edge itself is where a connector below the name starts. */
const NAME_SLACK = 1e-3

/** True when the path passes through the name written under the shape. */
function throughName(shape: Shape, points: readonly Vec2[]): boolean {
  const caption = shape.caption
  if (!caption) return false
  const B = caption.block
  let outside = true
  for (const p of points) {
    if (p.x > B.minX && p.x < B.maxX && p.z > B.minZ && p.z < B.maxZ) {
      outside = false
      break
    }
  }
  // A path with no point in the name's bounds can still pass through them: only one that stays to one side cannot.
  if (outside) {
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const p of points) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.z < minZ) minZ = p.z
      if (p.z > maxZ) maxZ = p.z
    }
    if (minX >= B.maxX || maxX <= B.minX || minZ >= B.maxZ || maxZ <= B.minZ) return false
  }
  const zone: Rect2 = {
    minX: -caption.halfWidth + NAME_SLACK,
    maxX: caption.halfWidth - NAME_SLACK,
    minZ: caption.top + NAME_SLACK,
    maxZ: caption.bottom - NAME_SLACK,
  }
  const local = points.map((p) => intoName(caption, p))
  return planPathNear(local, zone)
}

/** What a search between two sides found: null where there is no way of so few bends. */
interface KeptWay {
  way: Vec2[] | null
  /** The search steps it took. */
  steps: number
  /** It answers every asking that allows so many bends, from the fewest to the most. */
  from: number
  to: number
}

/**
 * The ways that the searches for one connector found, by its two sides. They hold for as long as no shape of the
 * drawing changes, whichever sides the connector is given. The way that the walk takes is never among them: it is
 * an answer to all the sides at once, and a search between its two sides may find another.
 */
export type KeptWays = Map<string, KeptWay[]>

/**
 * The finished routes of one connector that was routed on its own, each with the search steps that it told: by its two
 * sides and their places, the place of its text and the sides taken at its free end, for all else of the connector and
 * every shape stand while they are kept. Never among them: the route of a connector with bend points, and one for
 * which the walk was asked, since the first walk of a drawing lays its lanes and counts that for all.
 */
export type KeptRoutes = Map<string, { route: RoutedEdge; steps: number }>

/** The field of a connector between two shapes, of one layer or of two. With `paths`, the routes between their sides that were worked out among these shapes before. */
function fieldOf(around: Surroundings, a: Shape, b: Shape, trace: Trace, paths?: Map<string, Vec2[]>): Field {
  const layer = inTheWayOf(around, a.node, b.node)
  return new Field(layer, a, b, trace, roomsOf(layer), paths)
}

/**
 * The orthogonal route between a side of `a` and a side of `b`, going round what stands in the way. Worked
 * out once for each pair of sides: choosing the sides and building the connector both want it. With
 * `within`, a route cost (see `routeCost`), null when going round what is in the way would cost more.
 */
function pathBetween(
  field: Field,
  a: Shape,
  sourceSide: PlanSide,
  sourceAlong: Along,
  b: Shape,
  targetSide: PlanSide,
  targetAlong: Along,
  options: OrthogonalOptions = ORTHOGONAL,
  within = Infinity,
): Vec2[] | null {
  const key = pathKey(sourceSide, sourceAlong, targetSide, targetAlong, options)
  let path = field.paths.get(key) ?? null
  if (!path) {
    const from = orthogonalEnd(a, sourceSide, sourceAlong, b)
    const to = orthogonalEnd(b, targetSide, targetAlong, a)
    path = searchedWay(field, key, from, to, options, bendsWithin(within, from, to))
    if (path) field.paths.set(key, path)
  }
  return path
}

/**
 * `orthogonalPathWithin` for the two sides that `key` names, searched once where the field holds the ways of an
 * earlier asking: a way that is known is not searched again where more bends are allowed. A way that was kept tells the steps of its search again: a bound of work ends where it would
 * end if every way were searched.
 */
function searchedWay(field: Field, key: string, from: PlanEnd, to: PlanEnd, options: OrthogonalOptions, bends: number): Vec2[] | null {
  if (!field.kept) return orthogonalPathWithin(from, to, options, field, bends)
  let ways = field.kept.get(key)
  if (!ways) field.kept.set(key, (ways = []))
  const known = ways.find((one) => one.from <= bends && bends <= one.to)
  if (known) {
    countSearchSteps(known.steps)
    return known.way
  }
  const before = searchSteps()
  let enough = -Infinity
  const way = orthogonalPathWithin(from, to, options, field, bends, (looked) => (enough = Math.max(enough, looked)))
  const steps = searchSteps() - before
  ways.push(way && enough < Infinity ? { way, steps, from: enough, to: Infinity } : { way, steps, from: bends, to: bends })
  return way
}

function pathKey(sourceSide: PlanSide, sourceAlong: Along, targetSide: PlanSide, targetAlong: Along, options: OrthogonalOptions): string {
  return `${sourceSide}${sourceAlong ?? ''}>${targetSide}${targetAlong ?? ''}/${options.stub}`
}

/**
 * The most bends a route between two ends may have and still cost no more than `cost`. Every bend is a
 * quarter turn, so between ends that look along one line the bends come in twos, and between ends at right
 * angles there is an odd number of them: a limit of the wrong kind is one more than can be used.
 */
function bendsWithin(cost: number, from: PlanEnd, to: PlanEnd): number {
  if (cost === Infinity) return Infinity
  let bends = Math.floor((cost + 1e-6) / 1e6)
  const odd = from.dir.x * to.dir.x + from.dir.z * to.dir.z === 0
  if ((Math.abs(bends) % 2 === 1) !== odd) bends--
  return bends
}

/** What passing through a shape adds to the cost of a route: no route that is clear costs as much. */
const THROUGH_A_SHAPE = 1e9

/** What a route costs: every bend more than any detour is long, and passing through a shape more than any number of bends. */
function routeCost(corners: readonly Vec2[], field: Field | null): number {
  let length = 0
  for (let i = 0; i + 1 < corners.length; i++) length += planDistance(corners[i], corners[i + 1])
  return (corners.length - 2) * 1e6 + length + (field?.crosses(corners) ? THROUGH_A_SHAPE : 0)
}

/* --------------------------------------------------------------------------------- sides */

/** How a route is built once its sides are known. */
type RouteKind =
  /** One vertical line between shapes stacked on different levels. */
  | 'stack'
  /** A route between sides of the two footprints, or their top / bottom faces. */
  | 'sides'

interface Resolved {
  sourceSide: Side
  targetSide: Side
  kind: RouteKind
  /** stack: where the vertical line stands on the plan. */
  stackAt: Vec2 | null
  /** Ends that float: a straight connector meets the outline where the line itself crosses it. */
  floatSource: boolean
  floatTarget: boolean
  /** Where along its side each end was put; null for the middle or a lane (always, for an automatic side). */
  sourceAlong: Along
  targetAlong: Along
}

/** A plan point inside both footprints, when one shape stands (at least partly) over the other. */
function commonPoint(a: Shape, b: Shape): Vec2 | null {
  const candidates: Vec2[] = [{ x: (a.centre.x + b.centre.x) / 2, z: (a.centre.z + b.centre.z) / 2 }]
  const minX = Math.max(a.rect.minX, b.rect.minX)
  const maxX = Math.min(a.rect.maxX, b.rect.maxX)
  const minZ = Math.max(a.rect.minZ, b.rect.minZ)
  const maxZ = Math.min(a.rect.maxZ, b.rect.maxZ)
  if (minX <= maxX && minZ <= maxZ) candidates.push({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 })
  candidates.push(b.centre, a.centre)
  return candidates.find((p) => contains(a, p) && contains(b, p)) ?? null
}

/** Shapes on different levels with one over the other: where a straight vertical connector fits between them. */
function stackOf(a: End, b: End): { at: Vec2; sourceBelow: boolean } | null {
  if (Math.abs(a.base - b.base) < 1e-6) return null
  const sourceBelow = a.base < b.base
  const lower = sourceBelow ? a : b
  const upper = sourceBelow ? b : a
  if (upper.base - lower.top < 0.5) return null
  const at = commonPoint(a.shape, b.shape)
  // The line needs room above whatever stands at that very spot (artwork is taller where its picture is raised).
  return at && upper.base - topAt(lower, at) >= 0.5 ? { at, sourceBelow } : null
}

/**
 * Sides for two free ends on the plan: the pair of facing sides that needs the fewest bends. Left / right
 * when the shapes stand side by side, top / bottom when one is above the other on the page; when both
 * would do, the wider gap wins. Facing sides keep the route in the free space between the two shapes.
 */
function facingSides(a: Shape, b: Shape): [PlanSide, PlanSide] {
  const A = a.rect
  const B = b.rect
  const gapX = Math.max(B.minX - A.maxX, A.minX - B.maxX)
  const gapZ = Math.max(B.minZ - A.maxZ, A.minZ - B.maxZ)
  const dirX = b.centre.x >= a.centre.x ? 1 : -1
  const dirZ = b.centre.z >= a.centre.z ? 1 : -1
  const across: [PlanSide, PlanSide] = dirX > 0 ? ['e', 'w'] : ['w', 'e']
  const down: [PlanSide, PlanSide] = dirZ > 0 ? ['s', 'n'] : ['n', 's']
  const bends = (pair: [PlanSide, PlanSide], gap: number, lateral: (p: Vec2) => number): number => {
    // The side under a shape's name is taken only when it saves two bends: straight down, or nothing else fits.
    const reluctance = (underCaption(a, pair[0]) ? RELUCTANCE : 0) + (underCaption(b, pair[1]) ? RELUCTANCE : 0)
    // No room below the name is no gap at all.
    if (gap < 0 || (underCaption(a, pair[0]) && cramped(a, b)) || (underCaption(b, pair[1]) && cramped(b, a))) return 4 + reluctance
    return (Math.abs(lateral(sideMiddle(a, pair[0])) - lateral(sideMiddle(b, pair[1]))) <= 0.5 ? 0 : 2) + reluctance
  }
  const bendsAcross = bends(across, gapX, (p) => p.z)
  const bendsDown = bends(down, gapZ, (p) => p.x)
  if (bendsAcross !== bendsDown) return bendsAcross < bendsDown ? across : down
  if (Math.abs(gapX - gapZ) > 1e-6) return gapX > gapZ ? across : down
  return Math.abs(b.centre.x - a.centre.x) >= Math.abs(b.centre.z - a.centre.z) ? across : down
}

/** The side by which an end meets the bend next to it: the one that the bend lies squarely before, else the one that faces it. */
function sideTowardsBend(shape: Shape, bend: Vec2): PlanSide {
  const { minX, maxX, minZ, maxZ } = shape.rect
  const over = bend.x >= minX && bend.x <= maxX
  const beside = bend.z >= minZ && bend.z <= maxZ
  if (over !== beside) return beside ? (bend.x > shape.centre.x ? 'e' : 'w') : bend.z > shape.centre.z ? 's' : 'n'
  return sideNearest(planDirection(shape.centre, bend, { x: 1, z: 0 }))
}

/**
 * The side for one free end when the other end is fixed: the one that gives the fewest bends, then the
 * shortest route, going round the shapes in the way. A side on which a connector was put that runs the other
 * way is taken only when it is clearly the best: an arrowhead arriving on the line another connector leaves
 * by reads as one connector with a branch.
 */
function bestSideFor(
  free: Shape,
  fixed: Shape,
  fixedSide: PlanSide,
  fixedAlong: Along,
  freeIsSource: boolean,
  field: Field | null,
  taken: ReadonlySet<string>,
): PlanSide {
  const fixedEnd = orthogonalEnd(fixed, fixedSide, fixedAlong, free)
  const toward = planDirection(free.centre, fixedEnd.point, { x: 1, z: 0 })
  const noRoom = cramped(free, fixed)
  const facing = (side: PlanSide) => {
    const n = SIDE_NORMAL[side]
    return n.x * toward.x + n.z * toward.z
  }
  // Squarest-facing first, so a tie goes to the side that looks at the other shape.
  const order = [...PLAN_SIDES].sort((p, q) => facing(q) - facing(p))
  let best = order[0]
  let bestCost = Infinity
  for (const side of order) {
    const reluctance =
      (underCaption(free, side) ? RELUCTANCE : 0) +
      (taken.has(side + (freeIsSource ? '<' : '>')) ? RELUCTANCE : 0) +
      (underCaption(free, side) && noRoom ? NO_ROOM : 0)
    let corners: Vec2[] | null
    if (field) {
      // A side is looked into only as far as it could still beat the best one so far.
      const within = bestCost - reluctance * 1e6
      corners = freeIsSource
        ? pathBetween(field, free, side, null, fixed, fixedSide, fixedAlong, ORTHOGONAL, within)
        : pathBetween(field, fixed, fixedSide, fixedAlong, free, side, null, ORTHOGONAL, within)
      if (!corners) continue
    } else {
      const freeEnd = orthogonalEnd(free, side, null, fixed)
      corners = freeIsSource ? orthogonalPath(freeEnd, fixedEnd, ORTHOGONAL) : orthogonalPath(fixedEnd, freeEnd, ORTHOGONAL)
    }
    const cost = routeCost(corners, field) + reluctance * 1e6
    if (cost < bestCost - 1e-6) {
      best = side
      bestCost = cost
    }
  }
  return best
}

/** One pair of sides that two free ends could take, as `sidesRound` weighs it. */
interface SidePair {
  sides: [PlanSide, PlanSide]
  /** Its place in the order ties fall in: the facing sides first. */
  order: number
  from: PlanEnd
  to: PlanEnd
  /** The route with nothing in the way, and the least the pair can cost: that route's cost, or with it blocked, a little more. */
  path: Vec2[]
  least: number
  /** What the pair pays on top of its route, for a side under a name. */
  extra: number
  /** The most bends a way round has been looked for with so far. */
  tried: number
  settled: boolean
}

/** How many times the allowance for going round is raised, a bend at a time, before the pairs are looked into without one. */
const ALLOWANCES = 8

/**
 * A kind of connector that asks the walk (`wayRound.ts`) which way round.
 * `through`: right-angled, both ends automatic, and the sides that the search ends with leave it through a shape.
 * `pastTheGate`: right-angled, both ends automatic, and no pair of sides is the cheapest with nothing in its way:
 * the walk is asked before the search, and the search only where the walk has no clear way.
 */
type AsksTheWalk = 'through' | 'pastTheGate'

/** The kinds of connector that ask the walk. A kind whose word is taken out is routed by the search alone. */
export const ASKS_THE_WALK = new Set<AsksTheWalk>(['through'])

/**
 * Sides for two free ends whose facing sides are no good: the route between them would pass through another
 * shape. The pair of sides that goes round with the fewest bends wins (a loop under a row of shapes rather
 * than a bracket over the one in the middle). Null when the facing sides are fine.
 *
 * Going round shapes never saves a bend, so what a pair of sides costs with nothing in the way is the least
 * it can cost. The cheapest pair that has nothing in its way is found first. The pairs that could be cheaper
 * if they found a way round are then looked into with an allowance of bends that rises one at a time, all
 * of them at each allowance: the first way round that is found is then the cheapest, or nearly, and no pair
 * is searched deeper than the one that wins.
 *
 * Where the search ends with sides that leave the connector through a shape, a right-angled one asks the walk
 * once, over all the sides of both shapes: a way of the walk that is clear is taken with its sides, and is the
 * way that the connector is built from. With no such way the sides of the search stand. An end carried to the
 * pointer does not ask (`Field.mayWalk`).
 */
function sidesRound(a: Shape, b: Shape, facing: [PlanSide, PlanSide], field: Field, rightAngled: boolean): [PlanSide, PlanSide] | null {
  // A shape close under a name leaves the side below it no room: the other sides are looked at then too.
  const noRoomA = cramped(a, b)
  const noRoomB = cramped(b, a)
  /** What an end pays, in bends, for a side under the name of its shape. */
  const pays = (shape: Shape, side: PlanSide, noRoom: boolean): number => (underCaption(shape, side) ? RELUCTANCE + (noRoom ? NO_ROOM : 0) : 0)
  const pairs: SidePair[] = []
  const add = (source: PlanSide, target: PlanSide): SidePair => {
    const from = orthogonalEnd(a, source, null, b)
    const to = orthogonalEnd(b, target, null, a)
    const path = orthogonalPath(from, to, ORTHOGONAL)
    const extra = (pays(a, source, noRoomA) + pays(b, target, noRoomB)) * 1e6
    const pair: SidePair = {
      sides: [source, target],
      order: pairs.length,
      from,
      to,
      path,
      least: routeCost(path, null) + extra,
      extra,
      tried: -Infinity,
      settled: false,
    }
    pairs.push(pair)
    return pair
  }
  const front = add(facing[0], facing[1])
  if (!noRoomA && !noRoomB && !field.crosses(front.path)) return null
  for (const source of PLAN_SIDES) {
    for (const target of PLAN_SIDES) {
      if (source !== facing[0] || target !== facing[1]) add(source, target)
    }
  }
  pairs.sort((p, q) => p.least - q.least || p.order - q.order)
  let best: SidePair | null = null
  let bestCost = Infinity
  const take = (pair: SidePair, cost: number) => {
    if (!best || cost < bestCost - 1e-6 || (cost <= bestCost + 1e-6 && pair.order < best.order)) {
      best = pair
      bestCost = cost
    }
  }
  const blocked: SidePair[] = []
  for (const pair of pairs) {
    if (field.crosses(pair.path)) {
      // A straight line or a single corner is the only one there is: blocked, the pair takes two bends more.
      if (pair.path.length <= 3) pair.least += 2e6
      blocked.push(pair)
      continue
    }
    take(pair, pair.least)
    break
  }
  if (blocked.length === 0) return (best ?? pairs[0]).sides
  blocked.sort((p, q) => p.least - q.least || p.order - q.order)

  /** Looks for a way round for the pair that costs no more than `within`, unless that was done already. */
  const lookInto = (pair: SidePair, within: number) => {
    const bends = bendsWithin(within - pair.extra, pair.from, pair.to)
    if (bends <= pair.tried) return
    pair.tried = bends
    const key = pathKey(pair.sides[0], null, pair.sides[1], null, ORTHOGONAL)
    const corners = searchedWay(field, key, pair.from, pair.to, ORTHOGONAL, bends)
    if (!corners) return
    pair.settled = true
    field.paths.set(key, corners)
    take(pair, routeCost(corners, field) + pair.extra)
  }
  /** The sides of the walk's way over all the sides of both shapes, the way kept as theirs: null where the walk has no clear way. */
  const sidesOfTheWalk = (afterSearch: boolean): [PlanSide, PlanSide] | null => {
    const walked = field.walked(
      PLAN_SIDES.map((side) => ({ end: orthogonalEnd(a, side, null, b), pays: pays(a, side, noRoomA) })),
      PLAN_SIDES.map((side) => ({ end: orthogonalEnd(b, side, null, a), pays: pays(b, side, noRoomB) })),
      [PLAN_SIDES.indexOf(facing[0]), PLAN_SIDES.indexOf(facing[1])],
      afterSearch,
    )
    if (!walked) return null
    const sides: [PlanSide, PlanSide] = [PLAN_SIDES[walked.from], PLAN_SIDES[walked.to]]
    field.paths.set(pathKey(sides[0], null, sides[1], null, ORTHOGONAL), walked.way)
    return sides
  }
  const mayWalk = rightAngled && field.mayWalk
  const walkFirst = mayWalk && ASKS_THE_WALK.has('pastTheGate')
  const walked = walkFirst ? sidesOfTheWalk(false) : null
  if (walked) return walked
  // An allowance of n bends is a cost of just under n + 1 million: any length goes.
  let allowance = (Math.floor(blocked[0].least / 1e6) + 1) * 1e6 - 1
  for (let raised = 0; ; raised++) {
    const within = raised < ALLOWANCES ? Math.min(bestCost, allowance) : bestCost
    for (const pair of blocked) {
      const most = Math.min(bestCost, within)
      if (pair.least > most + 1e-6) break
      if (!pair.settled) lookInto(pair, most)
    }
    if (within >= bestCost) break
    allowance += 1e6
  }
  const chosen = (best as SidePair | null) ?? pairs[0]
  if (walkFirst || !mayWalk || !ASKS_THE_WALK.has('through') || (best && bestCost < THROUGH_A_SHAPE)) return chosen.sides
  return sidesOfTheWalk(true) ?? chosen.sides
}

/** The side for a free end whose other end attaches to a top or bottom face. */
function sideOpposite(free: End, fixed: End, fixedSide: 'up' | 'down'): Side {
  const stack = stackOf(free, fixed)
  if (stack) {
    const fixedBelow = fixed.base < free.base
    if (fixedSide === 'up' && fixedBelow) return 'down'
    if (fixedSide === 'down' && !fixedBelow) return 'up'
  }
  return sideNearest(planDirection(free.shape.centre, fixed.shape.centre, { x: 1, z: 0 }))
}

function waypointsOf(edge: EdgeItem): Vec2[] {
  return (edge.waypoints ?? []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.z))
}

/** Two places on one side of a shape whose offsets differ by less than this are one place: a loop between them would run out and back on itself. */
const ONE_PLACE = 1e-3

/**
 * The side at which a loop that leaves `near` comes back when its far end is left to choose: the east side for one
 * that leaves the north side, the north side for any other. One that leaves the south side with no bend point takes
 * the east side too, round one corner and not half way round its shape; with bend points it keeps the north side,
 * so that the line that was laid through them stays.
 */
function farSideOfLoop(near: Side, unbent: boolean): Side {
  return near === 'n' || (near === 's' && unbent) ? 'e' : 'n'
}

function resolveSides(edge: EdgeItem, a: End, b: End, field: Field, around: Surroundings): Resolved {
  const source = edge.source.side
  const target = edge.target.side
  // An end keeps the place it was put only on the side it was put on: an automatic side has no such place.
  const sourceAlong = alongOf(edge.source)
  const targetAlong = alongOf(edge.target)
  const fixed = (sourceSide: Side, targetSide: Side): Resolved => ({
    sourceSide,
    targetSide,
    kind: 'sides',
    stackAt: null,
    floatSource: false,
    floatTarget: false,
    sourceAlong: sourceSide === source ? sourceAlong : null,
    targetAlong: targetSide === target ? targetAlong : null,
  })

  // A connector from a shape to itself: a loop from one side round a corner to the next. Two ends put on one side
  // at one place, with no bend point between them, would leave no line to draw: there the far end is drawn on the
  // next side, as one that was left to choose. Bend points give such a loop its line: out, through them and back.
  if (a.shape === b.shape) {
    const sourceSide: Side = source === 'auto' ? (target === 'e' ? 'n' : 'e') : source
    const unbent = waypointsOf(edge).length === 0
    const onOnePoint = unbent && target === sourceSide && Math.abs((targetAlong ?? 0) - (sourceAlong ?? 0)) < ONE_PLACE
    const targetSide: Side = target === 'auto' || onOnePoint ? farSideOfLoop(sourceSide, unbent) : target
    return fixed(sourceSide, targetSide)
  }

  const straight = edge.routing === 'straight'
  const via = waypointsOf(edge)
  // Where the layers lie apart, the lines between them run beside the columns of shapes: one that is bent there keeps the sides it had.
  const bentOnPage = around.onePage && via.length > 0 && a.shape.node.layerId !== b.shape.node.layerId

  if (source === 'auto' && target === 'auto') {
    const stack = via.length === 0 ? stackOf(a, b) : null
    if (stack) {
      return {
        sourceSide: stack.sourceBelow ? 'up' : 'down',
        targetSide: stack.sourceBelow ? 'down' : 'up',
        kind: 'stack',
        stackAt: stack.at,
        floatSource: false,
        floatTarget: false,
        sourceAlong: null,
        targetAlong: null,
      }
    }
    if (straight) {
      const fromSource = planDirection(a.shape.centre, via[0] ?? b.shape.centre, { x: 1, z: 0 })
      const fromTarget = planDirection(b.shape.centre, via[via.length - 1] ?? a.shape.centre, { x: -1, z: 0 })
      return {
        ...fixed(sideNearest(fromSource), sideNearest(fromTarget)),
        floatSource: true,
        floatTarget: true,
      }
    }
    if (bentOnPage) return fixed(sideTowardsBend(a.shape, via[0]), sideTowardsBend(b.shape, via[via.length - 1]))
    const facing = facingSides(a.shape, b.shape)
    const [sourceSide, targetSide] = (via.length === 0 ? sidesRound(a.shape, b.shape, facing, field, edge.routing === 'orthogonal') : null) ?? facing
    return fixed(sourceSide, targetSide)
  }

  if (source !== 'auto' && target !== 'auto') return fixed(source, target)

  // One end fixed, the other free.
  const freeIsSource = source === 'auto'
  const free = freeIsSource ? a : b
  const held = freeIsSource ? b : a
  const heldSide = (freeIsSource ? target : source) as Side
  let freeSide: Side
  let floats = false
  if (!isPlanSide(heldSide)) {
    freeSide = sideOpposite(free, held, heldSide)
  } else if (straight) {
    const heldAt = attachPoint(held.shape, heldSide, freeIsSource ? targetAlong : sourceAlong, free.shape)
    const aim = (freeIsSource ? via[0] : via[via.length - 1]) ?? heldAt
    freeSide = sideNearest(planDirection(free.shape.centre, aim, { x: 1, z: 0 }))
    floats = true
  } else if (bentOnPage) {
    freeSide = sideTowardsBend(free.shape, freeIsSource ? via[0] : via[via.length - 1])
  } else {
    freeSide = bestSideFor(
      free.shape,
      held.shape,
      heldSide,
      freeIsSource ? targetAlong : sourceAlong,
      freeIsSource,
      via.length === 0 ? field : null,
      around.taken.get(free.shape.node.id) ?? NOTHING_TAKEN,
    )
  }
  return {
    ...(freeIsSource ? fixed(freeSide, heldSide) : fixed(heldSide, freeSide)),
    floatSource: floats && freeIsSource,
    floatTarget: floats && !freeIsSource,
  }
}

/* --------------------------------------------------------------------------------- lanes */

/**
 * Connectors that join the same two shapes on the same sides, at the same places of them (the middle, for an
 * end that was put nowhere), would lie on top of each other, so each gets a lane: a small sideways offset. `sign` makes the offset the same for both directions of travel, so a
 * request and its reply never share a lane.
 */
interface Lane {
  index: number
  count: number
  sign: 1 | -1
}

const SOLO: Lane = { index: 0, count: 1, sign: 1 }
/** The lane of a connector that has its two sides to itself, as an entry remembers it. */
const SOLO_KEY = '0/1'
/** What the key of a lane ends with where the connector is laid held (`Field.holds`). */
const HELD_LANE = ' held'

/** How far the lanes of a group lie from one another, fitted into `room`. */
function laneSpacing(lane: Lane, room: number): number {
  return lane.count < 2 ? 0 : Math.min(ROUTE_METRICS.laneSpacing, Math.max(0, room) / ((lane.count - 1) / 2))
}

/** Sideways offset of a lane (positive = to the right of the direction of travel), fitted into `room`. */
function laneOffset(lane: Lane, room: number): number {
  if (lane.count < 2) return 0
  const half = (lane.count - 1) / 2
  return (lane.index - half) * laneSpacing(lane, room) * lane.sign
}

/** The lesser shares of its lane that a held line may take in place of the whole, the widest first. */
const LESSER_SHARES = [0.5, 0.25]
/** Two lines are told apart, and each can be picked, where they lie at least this far from one another: a little over the width of a line. */
const LINES_APART = 3

/** The places of other connectors that `sharesApart` has looked at since this module was loaded: a count of its work that reads no clock. */
let placesLookedAt = 0

/** How many places the askings of the shares of a lane have looked at so far. */
export const placesOfSharesLookedAt = (): number => placesLookedAt

/**
 * The lesser shares of its lane that lie apart from every place where another connector of the group may lie:
 * the whole lane of that one, the lesser shares found apart for it, and its lane at this same share. Two of a pair lie
 * apart where a person tells them apart (`LINES_APART`). In a group of three or more they lie half a lane apart:
 * nearer, one counts as lying on the line of the other (`onAnothersLine`) and is stepped a lane aside, where a
 * third of the group may run. So a pair takes half from a spacing of six and a quarter from twelve, and a group
 * of three or more takes half only at the whole spacing, which it has where the footprints of its two shapes
 * overlap: there the lanes whose half would fall on the whole lane of another get none. Half is asked before a
 * quarter, and the answer follows from the count, the spacing and the lane alone.
 *
 * Only lanes close by are looked at, so an asking costs the same in a group of any size. At the same share the
 * two lanes beside this one lie nearest. Where those lie apart, the wider places of the others (their whole
 * lanes, their halves) lie at least as far from one another, and only the four lanes about this place can lie
 * nearer than asked.
 */
export function sharesApart(lane: { index: number; count: number }, spacing: number): number[] {
  const half = (lane.count - 1) / 2
  const least = (lane.count === 2 ? LINES_APART : ROUTE_METRICS.laneSpacing / 2) - 1e-6
  const place = (index: number, share: number): number => (index - half) * spacing * share
  /** Whether the lane `other` at `share`, if the group has such a lane, lies nearer to the place `mine` than asked. */
  const near = (mine: number, other: number, share: number): boolean => {
    if (other < 0 || other >= lane.count) return false
    placesLookedAt++
    return !(Math.abs(place(other, share) - mine) >= least)
  }
  /** Whether the lane `index` at the share `nth` lies apart from every place of the others. */
  const apart = (index: number, nth: number): boolean => {
    const share = LESSER_SHARES[nth]
    const mine = place(index, share)
    if (near(mine, index - 1, share) || near(mine, index + 1, share)) return false
    for (let wider = -1; wider < nth; wider++) {
      const theirs = wider < 0 ? 1 : LESSER_SHARES[wider]
      const about = Math.floor(half + ((index - half) * share) / theirs)
      for (let other = about - 1; other <= about + 2; other++) {
        if (other !== index && near(mine, other, theirs) && (wider < 0 || apart(other, wider))) return false
      }
    }
    return true
  }
  return LESSER_SHARES.filter((_, nth) => apart(lane.index, nth))
}

/* ------------------------------------------------------------------------------ building */

interface Built {
  /** Corner points, source to target. */
  points: Vec3[]
  /** The drawn path. */
  samples: Vec3[]
  labelAt: Vec3 | null
  sourceSide: Side
  targetSide: Side
  /** Direction reported for a route with no length. */
  heading: Vec3
}

/** Fraction of the plan length travelled at each point (by index when the path has no plan length). */
function planFractions(points: readonly Vec2[]): number[] {
  const walked: number[] = [0]
  for (let i = 1; i < points.length; i++) walked.push(walked[i - 1] + planDistance(points[i - 1], points[i]))
  const total = walked[walked.length - 1]
  if (!(total > 1e-9)) return points.map((_, i) => (points.length > 1 ? i / (points.length - 1) : 0))
  return walked.map((w) => w / total)
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t)
}

/** Plan points lifted into the world, climbing evenly from `from` to `to` along the way. */
function sloped(points: readonly Vec2[], from: number, to: number, ease = false): Vec3[] {
  const fractions = planFractions(points)
  return points.map((p, i) => raise(p, from + (to - from) * (ease ? smoothstep(fractions[i]) : fractions[i])))
}

/**
 * Plan corners lifted into the world with ONE vertical riser, in the middle of the route: everything
 * before it runs at the source's height, everything after it at the target's. The riser keeps a little
 * distance from the corners next to it, so its own two bends have room to be round.
 */
function withRiser(corners: readonly Vec2[], from: number, to: number): Vec3[] {
  const walked: number[] = [0]
  for (let i = 1; i < corners.length; i++) walked.push(walked[i - 1] + planDistance(corners[i - 1], corners[i]))
  const total = walked[walked.length - 1]
  if (!(total > 1e-6)) return [raise(corners[0], from), raise(corners[corners.length - 1], to)]
  let leg = 0
  while (leg < corners.length - 2 && walked[leg + 1] < total / 2) leg++
  const length = walked[leg + 1] - walked[leg]
  const room = ROUTE_METRICS.cornerRadius * 2
  const along =
    length >= room * 2 ? Math.max(room, Math.min(length - room, total / 2 - walked[leg])) : length / 2
  const foot = shifted(corners[leg], planDirection(corners[leg], corners[leg + 1], { x: 1, z: 0 }), along)
  return [
    ...corners.slice(0, leg + 1).map((p) => raise(p, from)),
    raise(foot, from),
    raise(foot, to),
    ...corners.slice(leg + 1).map((p) => raise(p, to)),
  ]
}

/** Bends are drawn as many short pieces: fine enough that dashes and dots follow them without visible facets. */
const BEND_TOLERANCE = 0.01

function rounded(points: Vec3[]): Vec3[] {
  return roundCorners(points, ROUTE_METRICS.cornerRadius, {
    endReserve: ROUTE_METRICS.endReserve,
    tolerance: BEND_TOLERANCE,
  })
}

/** How far a curve's handle reaches from an end, so it leaves square to the side without overshooting. */
function handleLength(from: Vec2, normal: Vec2, to: Vec2): number {
  const reach = planDistance(from, to)
  const ahead = (to.x - from.x) * normal.x + (to.z - from.z) * normal.z
  return Math.max(ahead / 2, Math.min(32, reach * 0.35))
}

/** A bend keeps at least this far from a shape it swings round. */
const BEND_MARGIN = 2

/** Where a shape's bounds begin and end along an axis-aligned direction, measured from `origin`. */
function extentAlong(rect: Rect2, origin: Vec2, dir: Vec2): [number, number] {
  const p = Math.abs(dir.x) >= Math.abs(dir.z) ? (rect.minX - origin.x) * dir.x : (rect.minZ - origin.z) * dir.z
  const q = Math.abs(dir.x) >= Math.abs(dir.z) ? (rect.maxX - origin.x) * dir.x : (rect.maxZ - origin.z) * dir.z
  return p <= q ? [p, q] : [q, p]
}

/**
 * The widest bend the right-angle corner `before` → `corner` → `after` can take without touching a shape.
 * An arc cuts the corner off, so whatever stands inside the corner limits it: seen from the corner, a point
 * `s` back along the first leg and `t` out along the second lies on the arc of radius s + t + √(2st), and
 * every smaller arc passes it by. A shape the first leg comes out of limits the bend to the run outside it.
 */
function bendRoom(before: Vec2, corner: Vec2, after: Vec2, shapes: readonly Shape[], field: Field): number {
  const back = planDirection(corner, before, { x: -1, z: 0 })
  const on = planDirection(corner, after, { x: 0, z: 1 })
  let room: number = ROUTE_METRICS.sweepRadius
  // Whatever comes to stand inside the corner later changes the bend: the route depends on that square.
  const far = ROUTE_METRICS.sweepRadius + BEND_MARGIN
  const inside = { x: corner.x + (back.x + on.x) * far, z: corner.z + (back.z + on.z) * far }
  field.noteBox(Math.min(corner.x, inside.x), Math.min(corner.z, inside.z), Math.max(corner.x, inside.x), Math.max(corner.z, inside.z))
  for (const shape of shapes) {
    const [s0, s1] = extentAlong(shape.rect, corner, back)
    const [t0, t1] = extentAlong(shape.rect, corner, on)
    if (s1 <= 0 || t1 <= 0) continue
    const s = Math.max(s0, 0)
    const t = Math.max(t0, 0)
    room = Math.min(room, s + t + Math.sqrt(2 * s * t) - BEND_MARGIN)
  }
  // Shapes that stand in the path's way cannot be avoided: the corner is then rounded as any corner is.
  return Math.max(room, ROUTE_METRICS.cornerRadius)
}

/** The corners of a route that goes round its shapes, swept into bends as wide as the room allows. */
function sweptRound(corners: readonly Vec2[], a: Shape, b: Shape, field: Field): Vec2[] {
  const shapes = a === b ? [a, ...field.shapes] : [a, b, ...field.shapes]
  const radius = corners.slice(1, -1).map((corner, k) => bendRoom(corners[k], corner, corners[k + 2], shapes, field))
  return sweepCorners(
    corners.map((p) => raise(p, 0)),
    {
      radius,
      startReserve: ROUTE_METRICS.endReserve,
      endReserve: ROUTE_METRICS.endReserve,
      tolerance: BEND_TOLERANCE,
    },
  ).map(flatten)
}

/** A height eased from one end of a path to the other bends the path everywhere: pieces no longer than this follow it. */
const EASED_PIECE = 6

/** The vertical line between two stacked shapes. */
function buildStack(a: End, b: End, resolved: Resolved, lane: Lane): Built {
  let at = resolved.stackAt ?? a.shape.centre
  const sourceBelow = resolved.sourceSide === 'up'
  const lower = sourceBelow ? a : b
  const upper = sourceBelow ? b : a
  // A vertical line has no left or right: lanes spread along x, the same way whichever end is the source.
  const offset = laneOffset(lane, 0.3 * Math.min(a.shape.span.width, b.shape.span.width)) * lane.sign
  for (const share of [1, 0.5, 0.25]) {
    if (offset === 0) break
    const moved = { x: at.x + offset * share, z: at.z }
    if (contains(a.shape, moved) && contains(b.shape, moved) && upper.base - topAt(lower, moved) >= 0.5) {
      at = moved
      break
    }
  }
  // The lower end stands on whatever the lower shape has at that spot, the upper end on the flat underside.
  const landing = topAt(lower, at)
  const points = [raise(at, sourceBelow ? landing : a.base), raise(at, sourceBelow ? b.base : landing)]
  return {
    points,
    samples: points,
    labelAt: null,
    sourceSide: resolved.sourceSide,
    targetSide: resolved.targetSide,
    heading: sourceBelow ? UP : DOWN,
  }
}

/** A straight connector: one segment, or a polyline through its bend points. */
function buildStraight(edge: EdgeItem, a: End, b: End, resolved: Resolved, lane: Lane): Built {
  const via = waypointsOf(edge)
  const sourceSide = resolved.sourceSide as PlanSide
  const targetSide = resolved.targetSide as PlanSide
  const fixedStart = resolved.floatSource ? null : attachPoint(a.shape, sourceSide, resolved.sourceAlong, b.shape)
  const fixedEnd = resolved.floatTarget ? null : attachPoint(b.shape, targetSide, resolved.targetAlong, a.shape)
  const aimFromSource = via[0] ?? fixedEnd ?? b.shape.centre
  const aimFromTarget = via[via.length - 1] ?? fixedStart ?? a.shape.centre
  const floatAt = (shape: Shape, aim: Vec2, fallback: Vec2): Vec2 => {
    const toward = planDirection(shape.centre, aim, fallback)
    // A picture drawn to one side of its frame may not lie on the line at all: its nearest end then.
    return lineExit(shape, shape.centre, toward) ?? furthestAlong(shape, toward)
  }
  let start = fixedStart ?? floatAt(a.shape, aimFromSource, { x: 1, z: 0 })
  let end = fixedEnd ?? floatAt(b.shape, aimFromTarget, { x: -1, z: 0 })

  if (via.length === 0 && lane.count > 1) {
    // Slide the whole segment sideways, keeping it parallel, and meet both outlines again.
    const dir = planDirection(start, end, { x: 1, z: 0 })
    const room = 0.3 * Math.min(a.shape.span.width, a.shape.span.depth, b.shape.span.width, b.shape.span.depth)
    const offset = laneOffset(lane, room)
    const across = rightOf(dir)
    const movedStart = lineExit(a.shape, shifted(start, across, offset), dir)
    const movedEnd = lineExit(b.shape, shifted(end, across, offset), { x: -dir.x, z: -dir.z })
    if (movedStart && movedEnd) {
      start = movedStart
      end = movedEnd
    }
  }

  // A line that would strike through the name under one of its shapes begins where it comes out of the name.
  // (Two ends that meet already, one shape standing right under the other's name, have no line between them.)
  if (a.shape !== b.shape && (via.length > 0 || planDistance(start, end) > 1e-6)) {
    const from = start
    start = belowName(a.shape, start, planDirection(start, via[0] ?? end, { x: 1, z: 0 }), b.shape)
    end = belowName(b.shape, end, planDirection(end, via[via.length - 1] ?? from, { x: -1, z: 0 }), a.shape)
  }

  const plan = [start, ...via, end]
  const points = sloped(plan, a.attach, b.attach)
  const outward = SIDE_NORMAL[sourceSide]
  return {
    points,
    samples: points,
    labelAt: null,
    sourceSide,
    targetSide,
    heading: vec(outward.x, 0, outward.z),
  }
}

/** Moves an orthogonal route into its lane and makes both ends meet their outlines again. */
function intoLane(corners: Vec2[], offset: number, a: Shape, sourceSide: PlanSide, b: Shape, targetSide: PlanSide): Vec2[] | null {
  const moved = offsetPlanPath(corners, offset)
  if (!moved) return null
  const last = moved.length - 1
  const leave = planDirection(moved[0], moved[1], { x: 1, z: 0 })
  const arrive = planDirection(moved[last - 1], moved[last], { x: 1, z: 0 })
  const back = { x: -arrive.x, z: -arrive.z }
  let start = lineExit(a, moved[0], leave)
  let end = lineExit(b, moved[last], back)
  if (!start || !end) return null
  // Below a shape's name the lanes run side by side below the name too.
  if (underCaption(a, sourceSide)) start = belowName(a, start, leave, b)
  if (underCaption(b, targetSide)) end = belowName(b, end, back, a)
  moved[0] = start
  moved[last] = end
  // A shape with a bulging outline can swallow a short first or last leg: then this lane does not fit.
  const firstRun = (moved[1].x - start.x) * leave.x + (moved[1].z - start.z) * leave.z
  const lastRun = (end.x - moved[last - 1].x) * arrive.x + (end.z - moved[last - 1].z) * arrive.z
  return firstRun > 1e-6 && lastRun > 1e-6 ? moved : null
}

/** An orthogonal route on the plan: its corner points, and the direction it leaves its source in. */
interface Plan {
  corners: Vec2[]
  leave: Vec2
}

/**
 * Corner points, on the plan, of the orthogonal route between two sides: through any bend points, moved into
 * its lane when other connectors join the same two shapes.
 */
function orthogonalCorners(
  edge: EdgeItem,
  a: End,
  b: End,
  resolved: Resolved,
  lane: Lane,
  field: Field,
  options: OrthogonalOptions = ORTHOGONAL,
): Plan {
  const sourceSide = resolved.sourceSide as PlanSide
  const targetSide = resolved.targetSide as PlanSide
  const from = orthogonalEnd(a.shape, sourceSide, resolved.sourceAlong, b.shape)
  const via = waypointsOf(edge)
  const to = () => orthogonalEnd(b.shape, targetSide, resolved.targetAlong, a.shape)
  let corners =
    (via.length === 0
      ? pathBetween(field, a.shape, sourceSide, resolved.sourceAlong, b.shape, targetSide, resolved.targetAlong, options)
      : null) ?? orthogonalThrough(from, via, to(), options, field)

  if (via.length === 0 && lane.count > 1 && a.shape !== b.shape) {
    const clearance = planClearance(a.shape.rect, b.shape.rect, options.minStub)
    const room = Math.min(
      sideRoom(a.shape, sourceSide),
      sideRoom(b.shape, targetSide),
      clearance > 0 ? clearance * 0.8 : Infinity,
    )
    const offset = laneOffset(lane, room)
    // A held line takes the widest share of its lane that keeps it clear as drawn, a lesser one only where that lies apart from the others of its group. With none it is laid like a line that is not held: unstepped it would lie on the line beside it.
    const held = offset !== 0 && field.holds && options === ORTHOGONAL && field.clearAsDrawn(corners, true)
    let apart: number[] | null = null
    let notHeld: Vec2[] | null = null
    for (const share of [1, ...LESSER_SHARES]) {
      if (offset === 0) break
      const moved = intoLane(corners, offset * share, a.shape, sourceSide, b.shape, targetSide)
      if (!moved) continue
      if (!held || ((share === 1 || (apart ??= sharesApart(lane, laneSpacing(lane, room))).includes(share)) && field.clearAsDrawn(moved, true))) {
        corners = moved
        notHeld = null
        break
      }
      notHeld ??= moved
    }
    if (notHeld) corners = notHeld
  }
  return { corners, leave: from.dir }
}

/** An orthogonal connector between two sides of the footprints. */
function buildOrthogonal(
  edge: EdgeItem,
  a: End,
  b: End,
  resolved: Resolved,
  lane: Lane,
  field: Field,
  round: boolean,
  plan: Plan | null = null,
): Built {
  const { corners, leave } = plan ?? orthogonalCorners(edge, a, b, resolved, lane, field)
  // Shapes resting on the same level differ only by where connectors meet them (a flat shape is met lower
  // than a tall one): climb evenly rather than step. Different levels get a proper riser.
  const sameLevel = Math.abs(a.base - b.base) < 1e-6
  const points = simplify(sameLevel ? sloped(corners, a.attach, b.attach) : withRiser(corners, a.attach, b.attach))
  return {
    points,
    samples: round ? rounded(points) : points,
    labelAt: longestLegMiddle(points),
    sourceSide: resolved.sourceSide,
    targetSide: resolved.targetSide,
    heading: vec(leave.x, 0, leave.z),
  }
}

/**
 * A curved connector between two sides: a smooth curve that leaves and arrives square to them.
 *
 * One sweep from side to side works when each end lies out in front of the other's side. When it does not
 * (a target behind the source side, a loop back to the same shape) a single curve would cut through the
 * shapes. The route then goes round them the way an orthogonal one does, standing a little further off, and
 * every corner of that route becomes a bend as wide as the room allows.
 */
function buildCurved(edge: EdgeItem, a: End, b: End, resolved: Resolved, lane: Lane, field: Field): Built {
  const sourceSide = resolved.sourceSide as PlanSide
  const targetSide = resolved.targetSide as PlanSide
  const leave = SIDE_NORMAL[sourceSide]
  const outward = SIDE_NORMAL[targetSide]
  let start = attachPoint(a.shape, sourceSide, resolved.sourceAlong, b.shape)
  let end = attachPoint(b.shape, targetSide, resolved.targetAlong, a.shape)
  const via = waypointsOf(edge)

  const ahead = (from: Vec2, normal: Vec2, to: Vec2) => (to.x - from.x) * normal.x + (to.z - from.z) * normal.z
  const sweep =
    a.shape !== b.shape &&
    ahead(start, leave, end) >= ROUTE_METRICS.minStub &&
    ahead(end, outward, start) >= ROUTE_METRICS.minStub

  let stops: Vec2[] = []
  let plan: Vec2[] = []
  let heading = vec(leave.x, 0, leave.z)
  const goRound = () => {
    const round = orthogonalCorners(edge, a, b, resolved, lane, field, AROUND)
    stops = round.corners
    plan = sweptRound(stops, a.shape, b.shape, field)
    heading = vec(round.leave.x, 0, round.leave.z)
  }
  if (via.length === 0 && !sweep) {
    goRound()
  } else {
    if (via.length === 0 && lane.count > 1) {
      const offset = laneOffset(lane, Math.min(sideRoom(a.shape, sourceSide), sideRoom(b.shape, targetSide)))
      // Travel runs along `leave` at the source and against `outward` at the target.
      const laneStart = lineExit(a.shape, shifted(start, rightOf(leave), offset), leave)
      const laneEnd = lineExit(b.shape, shifted(end, rightOf(outward), -offset), outward)
      if (laneStart) start = underCaption(a.shape, sourceSide) ? belowName(a.shape, laneStart, leave, b.shape) : laneStart
      if (laneEnd) end = underCaption(b.shape, targetSide) ? belowName(b.shape, laneEnd, outward, a.shape) : laneEnd
    }
    stops = [start, ...via, end]
    const arrive = vec(-outward.x, 0, -outward.z)
    const first = raise(start, 0)
    const last = raise(end, 0)
    const flat =
      stops.length === 2
        ? sampleCubic(
            first,
            add(first, scale(heading, handleLength(start, leave, end))),
            sub(last, scale(arrive, handleLength(end, outward, start))),
            last,
          )
        : sampleSpline(
            stops.map((p) => raise(p, 0)),
            heading,
            arrive,
          )
    plan = simplify(flat).map(flatten)
    // One sweep that would pass through another shape: round it, as an orthogonal route goes.
    if (via.length === 0 && a.shape !== b.shape && field.crosses(plan)) goRound()
  }

  // Same level: climb evenly. Different levels: a smooth S that leaves and arrives level.
  const sameLevel = Math.abs(a.base - b.base) < 1e-6
  const drawn = sameLevel ? plan : densify(plan.map((p) => raise(p, 0)), EASED_PIECE).map(flatten)
  return {
    points: sloped(stops, a.attach, b.attach, !sameLevel),
    samples: sloped(drawn, a.attach, b.attach, !sameLevel),
    labelAt: null,
    sourceSide,
    targetSide,
    heading,
  }
}

/* -------------------------------------------------------- routes that use a top or bottom face */

interface FaceEnd {
  point: Vec3
  /** Unit direction the route leaves this end in. */
  dir: Vec3
  vertical: boolean
}

function faceEnd(end: End, side: Side, along: Along): FaceEnd {
  const { centre } = end.shape
  if (side === 'up') return { point: raise(centre, topAt(end, centre)), dir: UP, vertical: true }
  if (side === 'down') return { point: raise(centre, end.base), dir: DOWN, vertical: true }
  const dir = SIDE_NORMAL[side]
  return { point: raise(attachPoint(end.shape, side, along), end.attach), dir: vec(dir.x, 0, dir.z), vertical: false }
}

/** Axis-aligned plan legs from point to point at one height, the longer way first. */
function levelRun(stops: readonly Vec2[], y: number, lastLegAlong: Vec2 | null): Vec3[] {
  const out: Vec3[] = [raise(stops[0], y)]
  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1]
    const to = stops[i]
    const dx = to.x - from.x
    const dz = to.z - from.z
    if (Math.abs(dx) > 1e-6 && Math.abs(dz) > 1e-6) {
      const finalHop = i === stops.length - 1 && lastLegAlong !== null
      const xFirst = finalHop ? lastLegAlong.x === 0 : Math.abs(dx) >= Math.abs(dz)
      out.push(raise(xFirst ? { x: to.x, z: from.z } : { x: from.x, z: to.z }, y))
    }
    out.push(raise(to, y))
  }
  return out
}

/**
 * An orthogonal route with a top or bottom face at one or both ends: straight up or down out of the face,
 * across at one height, and into the other end.
 */
function faceCorners(source: FaceEnd, target: FaceEnd, via: readonly Vec2[], targetShape: Shape): Vec3[] {
  const stub = ROUTE_METRICS.stub
  const s = source.point
  const t = target.point

  if (source.vertical && target.vertical) {
    const facing = source.dir.y === -target.dir.y && (t.y - s.y) * source.dir.y > 1e-6
    if (facing || source.dir.y === target.dir.y) {
      // Facing: cross half way between the two faces. Same way: over the top of (or under) both.
      const level = facing
        ? (s.y + t.y) / 2
        : source.dir.y > 0
          ? Math.max(s.y, t.y) + stub
          : Math.min(s.y, t.y) - stub
      return [s, ...levelRun([flatten(s), ...via, flatten(t)], level, null), t]
    }
    // Faces that look away from each other: out of the source, across to beside the target, round to its face.
    const rect = targetShape.rect
    const towardSource = planDirection(flatten(t), flatten(s), { x: 1, z: 0 })
    const beside: Vec2 =
      Math.abs(towardSource.x) >= Math.abs(towardSource.z)
        ? { x: towardSource.x >= 0 ? rect.maxX + stub : rect.minX - stub, z: t.z }
        : { x: t.x, z: towardSource.z >= 0 ? rect.maxZ + stub : rect.minZ - stub }
    const out = s.y + source.dir.y * stub
    const round = t.y + target.dir.y * stub
    return [s, ...levelRun([flatten(s), ...via, beside], out, null), raise(beside, round), raise(flatten(t), round), t]
  }

  // One face, one side. Work from the face; turn the result round when the face is the target.
  const fromFace = source.vertical
  const face = fromFace ? source : target
  const side = fromFace ? target : source
  const stops = fromFace ? via : [...via].reverse()
  const approach = add(side.point, scale(side.dir, stub))
  const sideAxis = flatten(side.dir)
  const ahead = (approach.y - face.point.y) * face.dir.y
  // The other end is far enough above (below) the face: run straight to its height. Otherwise rise a stub,
  // go across, and come down beside it.
  const level = ahead >= ROUTE_METRICS.minStub ? approach.y : face.point.y + face.dir.y * stub
  const inFront =
    (face.point.x - approach.x) * sideAxis.x + (face.point.z - approach.z) * sideAxis.z >= 0
  const run = levelRun([flatten(face.point), ...stops, flatten(approach)], level, inFront ? sideAxis : rightOf(sideAxis))
  const corners = [face.point, ...run, approach, side.point]
  return fromFace ? corners : corners.reverse()
}

/** A connector with an explicit top or bottom face at one or both ends. */
function buildWithFaces(edge: EdgeItem, a: End, b: End, resolved: Resolved): Built {
  const source = faceEnd(a, resolved.sourceSide, resolved.sourceAlong)
  const target = faceEnd(b, resolved.targetSide, resolved.targetAlong)
  const via = waypointsOf(edge)
  const sides = { sourceSide: resolved.sourceSide, targetSide: resolved.targetSide, heading: source.dir }
  const through = sloped([flatten(source.point), ...via, flatten(target.point)], source.point.y, target.point.y)
  // `sloped` works on plan points: put the two ends back exactly (they may share a plan position).
  through[0] = source.point
  through[through.length - 1] = target.point

  if (edge.routing === 'straight') {
    return { ...sides, points: through, samples: through, labelAt: null }
  }
  if (edge.routing === 'curved') {
    const arrive = scale(target.dir, -1)
    const reach = Math.max(16, Math.min(160, distance(source.point, target.point) * 0.4))
    const samples =
      via.length === 0
        ? sampleCubic(
            source.point,
            add(source.point, scale(source.dir, reach)),
            add(target.point, scale(target.dir, reach)),
            target.point,
          )
        : sampleSpline(through, source.dir, arrive)
    return { ...sides, points: through, samples: simplify(samples), labelAt: null }
  }
  const points = simplify(faceCorners(source, target, via, b.shape))
  return { ...sides, points, samples: rounded(points), labelAt: longestLegMiddle(points) }
}

/* ------------------------------------------------------------------------------ assembly */

function clean(p: Vec3): Vec3 {
  if (Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)) return p
  return { x: finite(p.x), y: finite(p.y), z: finite(p.z) }
}

function build(
  edge: EdgeItem,
  a: End,
  b: End,
  resolved: Resolved,
  lane: Lane,
  field: Field,
  plan: Plan | null = null,
): Built {
  if (resolved.kind === 'stack') return buildStack(a, b, resolved, lane)
  if (!isPlanSide(resolved.sourceSide) || !isPlanSide(resolved.targetSide)) return buildWithFaces(edge, a, b, resolved)
  // A loop from a shape back to itself has no straight form: draw it square, with sharp corners.
  if (edge.routing === 'straight' && a.shape === b.shape) return buildOrthogonal(edge, a, b, resolved, lane, field, false)
  // A straight connector is a straight line by the user's own choice, whatever stands on it.
  if (edge.routing === 'straight') return buildStraight(edge, a, b, resolved, lane)
  if (edge.routing === 'curved') return buildCurved(edge, a, b, resolved, lane, field)
  return buildOrthogonal(edge, a, b, resolved, lane, field, true, plan)
}

function toRoute(edge: EdgeItem, built: Built): RoutedEdge {
  const path = measurePath(built.samples.map(clean), built.heading)
  const corners = built.points.map(clean)
  const points = corners.length >= 2 ? corners : [path.samples[0], path.samples[path.samples.length - 1]]
  const total = path.length
  const said = labelShare(edge)
  return {
    id: edge.id,
    points,
    samples: path.samples as Vec3[],
    // Never exactly zero, so a consumer dividing by the length (a packet's travel time) stays finite.
    length: Math.max(total, 1e-6),
    pointAt: (t) => pointAtDistance(path, t * total),
    tangentAt: (t) => tangentAtDistance(path, t * total),
    // Where a person put the label along the line, else the place chosen here: the middle of the longest leg,
    // or the middle of the line.
    labelAt: clean(said === null ? (built.labelAt ?? pointAtDistance(path, total / 2)) : pointAtDistance(path, said * total)),
    sourceSide: built.sourceSide,
    targetSide: built.targetSide,
  }
}

/** Where a person put the label along the line (`EdgeItem.labelAlong`, a share of its way), and null where they put it nowhere. */
function labelShare(edge: EdgeItem): number | null {
  return typeof edge.labelAlong === 'number' && edge.labelAlong >= 0 && edge.labelAlong <= 1 ? edge.labelAlong : null
}

/* ----------------------------------------------------------------------- the band of a Sankey */

/** The route of a band as it was last worked out, and what it was worked out from. */
interface BandRouted {
  from: Vec3
  to: Vec3
  width: number
  route: RoutedEdge
}

const bandsRouted = new WeakMap<EdgeItem, BandRouted>()

function samePoint(p: Vec3, q: Vec3): boolean {
  return p.x === q.x && p.y === q.y && p.z === q.z
}

/**
 * The route of a connector that is the band of a Sankey, and null for every other connector. A connector is
 * one where it names a Sankey whose layout has a place for it, between the two shapes that the document's
 * connector of its id joins: so a copy that only tries other sides or another kind of line is the band too.
 *
 * The route is the middle line of the band (`./sankeyBand.ts`) between the middles of its two slots as the
 * Sankey is laid out (`./sankeyLaid.ts`), each end as far above the base of its bar as a band lies. Its length
 * and the shares of its way are the middle line's own, as seen from above, so a band that steps down is as
 * long as the same band on the flat. It stays the very route for as long as the connector, its two ends and
 * its width do. A drawing whose connectors name no Sankey is asked nothing here.
 *
 * A band whose connector says a bend has the bent line for its route where the band is drawn bent: where it
 * keeps its width with that bend, and a band that is drawn as a line where that line does (`thinBandBow`).
 * A band of a style whose bands run level, slant, level has that line for its route, and says the course.
 */
function bandRoute(doc: ArchDocument, edge: EdgeItem): RoutedEdge | null {
  if (typeof edge.sankey !== 'string') return null
  const laid = sankeyLaid(doc, edge.sankey)
  const place = laid?.layout.bands.get(edge.id)
  const own = doc.edges[edge.id]
  if (!laid || !place || own?.source.nodeId !== edge.source.nodeId || own.target.nodeId !== edge.target.nodeId) return null
  const { at } = laid.sankey
  const end = (slot: Vec2, bar: ID): Vec3 => clean({ x: at.x + slot.x, y: finite(bandHeightAt(doc, doc.nodes[bar])), z: at.z + slot.z })
  const from = end(place.from, edge.source.nodeId)
  const to = end(place.to, edge.target.nodeId)
  const known = bandsRouted.get(edge)
  if (known && known.width === place.width && (known.route.course ?? 'curve') === laid.course && samePoint(known.from, from) && samePoint(known.to, to)) return known.route
  const band = bandBetween(from, to, place.width, place.width < SANKEY_PICTURE.thinBand ? thinBandBow(from, to, edge.bow) : edge.bow, laid.course)
  const { middle, width, bow } = band
  const route: RoutedEdge = {
    id: edge.id,
    points: [middle.from, middle.to],
    samples: bandCuts(band).map((cut) => middle.pointAt(cut)),
    // Never exactly zero, as for every route.
    length: Math.max(middle.length, 1e-6),
    pointAt: middle.pointAt,
    tangentAt: middle.tangentAt,
    labelAt: middle.pointAt(labelShare(edge) ?? 0.5),
    sourceSide: 'e',
    targetSide: 'w',
    reach: width / 2,
  }
  if (bow !== 0) route.bow = bow
  if (laid.course !== 'curve') route.course = laid.course
  bandsRouted.set(edge, { from, to, width: place.width, route })
  return route
}

/* ------------------------------------------------------------------- off each other's lines */

/** One straight leg of a routed connector, as the line other connectors should keep off. */
interface Run {
  /** The coordinate that is constant along the leg (z for a leg that runs along x, x for one along z). */
  at: number
  from: number
  to: number
  /** Which way the connector runs along the leg: 1 towards larger coordinates, -1 towards smaller. */
  way: number
  /** The two shapes the connector joins: connectors that share a shape may share a line on their way to it. */
  a: ID
  b: ID
}

/** The legs laid so far, by height, direction and line, so a clash is found without looking at every connector. */
type Runs = Map<string, Run[]>

function runsKey(level: number, alongX: boolean, at: number): string {
  return `${Math.round(level)}|${alongX ? 'x' : 'z'}|${Math.round(at / ROUTE_METRICS.laneSpacing)}`
}

/**
 * The leg already laid that a leg on that line would lie on, or null: a leg of a connector that joins two
 * other shapes, or of one that shares a shape with it and runs the other way. Connectors that fan into a
 * shape or out of it may share a line, but one that comes from a shape on the line another goes to it by
 * reads as one connector.
 */
function onAnothersLine(
  runs: Runs,
  level: number,
  alongX: boolean,
  at: number,
  from: number,
  to: number,
  way: number,
  a: ID,
  b: ID,
): Run | null {
  const bucket = Math.round(at / ROUTE_METRICS.laneSpacing)
  for (const near of [bucket - 1, bucket, bucket + 1]) {
    const laid = runs.get(`${Math.round(level)}|${alongX ? 'x' : 'z'}|${near}`)
    if (!laid) continue
    for (const run of laid) {
      if ((run.a === a || run.a === b || run.b === a || run.b === b) && run.way === way) continue
      if (Math.abs(run.at - at) >= ROUTE_METRICS.laneSpacing / 2 - 1e-6) continue
      if (Math.min(to, run.to) - Math.max(from, run.from) > ROUTE_METRICS.endReserve) return run
    }
  }
  return null
}

/** How many lanes aside a leg may go to leave another connector's line. */
const LANES_ASIDE = 2
/** The same where the flat view lays the layers apart: the connectors of a column of layers run down the page side by side. */
const LANES_ASIDE_APART = 6

/**
 * The corners of an orthogonal route with every middle leg that would lie on another connector's line moved
 * a lane (or two) aside, and the route's legs added to `runs` for the connectors that come after it. The
 * first and last legs stay where they are: they belong to the route's own two shapes. A leg is moved only
 * to where its neighbours keep their direction and a stub's length, and it passes through no shape; with no
 * such place it stays. The same array comes back when nothing was moved. On `onePage` it may go further aside, and
 * goes away from its two shapes before it goes nearer: a line beside a column then crosses no arrow into it.
 */
function offLines(runs: Runs, plan: Plan, level: number, onePage: boolean, a: Shape, b: Shape, field: () => Field, movable: boolean): Vec2[] {
  let corners = plan.corners
  const idA = a.node.id
  const idB = b.node.id
  const step = ROUTE_METRICS.laneSpacing
  /** True where the line is held clear as drawn (`Field.holds`) and is clear before a leg moves: asked at the first leg that would move. */
  let held: boolean | null = null
  const span = (p: Vec2, q: Vec2) => {
    const alongX = Math.abs(q.x - p.x) >= Math.abs(q.z - p.z)
    const from = alongX ? Math.min(p.x, q.x) : Math.min(p.z, q.z)
    const to = alongX ? Math.max(p.x, q.x) : Math.max(p.z, q.z)
    return { alongX, at: alongX ? p.z : p.x, from, to, way: Math.sign(alongX ? q.x - p.x : q.z - p.z) }
  }
  for (let i = 1; movable && i + 2 < corners.length; i++) {
    const p = corners[i]
    const q = corners[i + 1]
    const leg = span(p, q)
    if (!(leg.to - leg.from > ROUTE_METRICS.endReserve)) continue
    const other = onAnothersLine(runs, level, leg.alongX, leg.at, leg.from, leg.to, leg.way, idA, idB)
    if (!other) continue
    // The legs either side run across this one: moving it makes one of them longer and the other shorter.
    const before = leg.alongX ? p.z - corners[i - 1].z : p.x - corners[i - 1].x
    const after = leg.alongX ? corners[i + 2].z - q.z : corners[i + 2].x - q.x
    const lengthAfter = (shift: number) => Math.abs(before + shift) + Math.abs(after - shift)
    // The one that gets longer then reaches across the line the leg is moved off: a crossing, where the other connector runs there.
    const beside = (c: Vec2) => {
      const along = leg.alongX ? c.x : c.z
      return along > other.from + 1e-6 && along < other.to - 1e-6
    }
    const crossings = (shift: number) => (before * shift > 0 && beside(p) ? 1 : 0) + (after * shift < 0 && beside(q) ? 1 : 0)
    const shifts = Array.from({ length: 2 * (onePage ? LANES_ASIDE_APART : LANES_ASIDE) }, (_, i) => (i % 2 === 0 ? 1 : -1) * (Math.floor(i / 2) + 1) * step).sort(
      (m, n) => Math.abs(m) - Math.abs(n) || (onePage ? lengthAfter(n) - lengthAfter(m) : 0) || crossings(m) - crossings(n) || lengthAfter(m) - lengthAfter(n) || n - m,
    )
    for (const shift of shifts) {
      const keeps = (was: number, now: number) => was * now > 0 && Math.abs(now) >= ROUTE_METRICS.minStub - 1e-6
      if (!keeps(before, before + shift) || !keeps(after, after - shift)) continue
      if (onAnothersLine(runs, level, leg.alongX, leg.at + shift, leg.from, leg.to, leg.way, idA, idB)) continue
      const moved = corners.slice()
      moved[i] = leg.alongX ? { x: p.x, z: p.z + shift } : { x: p.x + shift, z: p.z }
      moved[i + 1] = leg.alongX ? { x: q.x, z: q.z + shift } : { x: q.x + shift, z: q.z }
      if (planPathCrosses([moved[i], moved[i + 1]], [a.rect, b.rect])) continue
      if (field().blocks(moved.slice(i - 1, i + 3))) continue
      // A held line that is clear as drawn steps only to where it stays so: a step that keeps it clear stays clear for the legs after it.
      held ??= field().holds && field().clearAsDrawn(corners, false)
      if (held && !field().roundsClear(moved)) continue
      corners = moved
      break
    }
  }
  for (let i = 0; i + 1 < corners.length; i++) {
    const leg = span(corners[i], corners[i + 1])
    if (!(leg.to - leg.from > 1e-6)) continue
    const key = runsKey(level, leg.alongX, leg.at)
    const run: Run = { at: leg.at, from: leg.from, to: leg.to, way: leg.way, a: idA, b: idB }
    const laid = runs.get(key)
    if (laid) laid.push(run)
    else runs.set(key, [run])
  }
  return corners
}

/* ---------------------------------------------------------- arriving and leaving on one side */

/** One end of a laid-out orthogonal route, as it stands on a side of its shape. */
interface SideEnd {
  /** Which route (its place in the document's order) and which of its ends. */
  route: number
  arrives: boolean
  /** Which way the route bends off its first run, seen looking out of the side: -1 left, 1 right, 0 not at all. */
  turn: number
  /** How long that first run is. */
  run: number
  /** How long the leg is that it bends into: that leg gets shorter when the end moves towards the side it bends off to. */
  jog: number
  /** True once it is known that it cannot go where its lane is (see `lanesOnSide`): it stays in the middle. */
  stays: boolean
  /** Where it stands along the side, measured to the right looking out of it: the same scale for every end of one side. */
  at: number
  /** True for an end that stays where it is: a connector that shares both its shapes with another has its lane already. */
  fixed: boolean
}

/** Sideways moves of the two ends of a route (positive = to the right, looking out of the side). */
interface Aside {
  source: number
  target: number
}

/** The end of a route's corners on one of its shapes, described for `apartOnSides`. */
function sideEndOf(corners: readonly Vec2[], route: number, arrives: boolean, fixed: boolean): SideEnd {
  const last = corners.length - 1
  const end = arrives ? corners[last] : corners[0]
  const next = arrives ? corners[last - 1] : corners[1]
  const beyond = corners.length > 2 ? (arrives ? corners[last - 2] : corners[2]) : null
  const right = rightOf(planDirection(end, next, { x: 1, z: 0 }))
  const across = beyond ? (beyond.x - next.x) * right.x + (beyond.z - next.z) * right.z : 0
  return {
    route,
    arrives,
    turn: Math.abs(across) > 1e-6 ? Math.sign(across) : 0,
    run: planDistance(end, next),
    jog: Math.abs(across),
    stays: false,
    at: end.x * right.x + end.z * right.z,
    fixed,
  }
}

/**
 * The order, from left to right looking out of a side, that keeps the routes of its ends from crossing: those
 * that bend off to the left first, the one that bends soonest outermost, then those that run straight on,
 * then those that bend off to the right.
 */
function leftToRight(p: SideEnd, q: SideEnd): number {
  return p.turn - q.turn || (p.turn < 0 ? p.run - q.run : q.run - p.run) || p.route - q.route || Number(p.arrives) - Number(q.arrives)
}

/**
 * Where the ends that stand on one side of a shape go when some arrive there and others leave: an arrowhead
 * on the line another connector leaves by reads as one connector with a branch, so the two get a lane each.
 *
 * The ends are put in the order that keeps them from crossing (`leftToRight`). Neighbours that run the same
 * way stay on one line (connectors that fan in or out of a shape may share their run to it), and every
 * change of direction starts a new lane. An end that runs straight on stays in the middle, since moving it
 * would put two bends into a straight connector; with no such end the lanes stand either side of the middle.
 * The answer is how far each end moves, for the ends that move at all.
 *
 * Ends that have a lane already (`fixed`) stay in it, and the others keep off the line of every one of them
 * that runs the other way: a lane that would stand on such a line steps off it (see `clearOfFixed`). On a
 * side with no room for that, the lanes stand where they would without the fixed ends.
 *
 * An end that cannot go where its lane is, because the leg it bends into is too short to give that much (a
 * neighbour a few units off the shape's axis, say: `movedAside` keeps a stub's length of every leg), stays in
 * the middle, and the lanes are laid out again round it. With a bend shorter than half a lane it is as good
 * as one that runs straight on; with a longer one it keeps its place in the order, so that a connector that
 * bends off later does not run along the leg it bends into. `ends` are marked as that is found out.
 */
function lanesOnSide(ends: SideEnd[], room: number): Map<SideEnd, number> {
  for (;;) {
    const moves = lanesRound(ends, room)
    let stuck = false
    for (const [end, by] of moves) {
      if (by * end.turn <= Math.max(0, end.jog - ROUTE_METRICS.minStub) + 1e-6) continue
      if (end.jog < ROUTE_METRICS.laneSpacing / 2) end.turn = 0
      else end.stays = true
      stuck = true
    }
    if (!stuck) return moves
  }
}

/** `lanesOnSide` for the ends as they are marked: those that run straight on or are marked to stay do not move. */
function lanesRound(ends: readonly SideEnd[], room: number): Map<SideEnd, number> {
  const moves = new Map<SideEnd, number>()
  const fixed = ends.filter((end) => end.fixed)
  const order = ends.filter((end) => !end.fixed).sort(leftToRight)
  const lanes: SideEnd[][] = []
  for (const end of order) {
    const lane = lanes[lanes.length - 1]
    if (lane && lane[0].arrives === end.arrives) lane.push(end)
    else lanes.push([end])
  }
  if (lanes.length < (fixed.length > 0 ? 1 : 2)) return moves
  const straight = lanes.findIndex((lane) => lane.some((end) => end.turn === 0 || end.stays))
  const middle = straight >= 0 ? straight : (lanes.length - 1) / 2
  const furthest = Math.max(middle, lanes.length - 1 - middle)
  const spacing = furthest > 0 ? Math.min(ROUTE_METRICS.laneSpacing, Math.max(0, room) / furthest) : ROUTE_METRICS.laneSpacing
  let places = lanes.map((_, i) => (i - middle) * spacing)
  if (fixed.length > 0) {
    // A lane steps to the side of the fixed ends it belongs on in the order that keeps routes from crossing:
    // left when most of them bend off later than it does, right otherwise. Where the side has no room for
    // that, away from the middle: a crossing is better than an arrowhead on a line that leaves.
    const away = (i: number) => Math.sign(i - middle) || (lanes.length === 1 ? lanes[i][0].turn : 0)
    const outwards = lanes.map((_, i) => away(i))
    const ranked = lanes.map((lane, i) => {
      let before = 0
      for (const end of fixed) if (leftToRight(end, lane[0]) < 0) before++
      return Math.sign(2 * before - fixed.length) || outwards[i]
    })
    const origin = order[0].at
    places = clearOfFixed(lanes, places, ranked, spacing, fixed, origin, room) ?? clearOfFixed(lanes, places, outwards, spacing, fixed, origin, room) ?? places
  }
  lanes.forEach((lane, i) => {
    const by = places[i]
    for (const end of lane) {
      if (end.turn !== 0 && !end.stays && Math.abs(by) > 1e-6) moves.set(end, by)
    }
  })
  return moves
}

/**
 * The places of the lanes of one side (see `lanesOnSide`; measured from `origin`, the middle of the side)
 * with every lane that would stand on the line of a fixed end that runs the other way stepped off it, a whole
 * lane clear, or null when the side has no room for that. Two lines count as one when they are nearer than
 * half a lane, as everywhere in the router; the line of a fixed end that runs the same way may be shared, as
 * in a fan. `ways` says which way each lane steps (-1 left, 1 right). A lane that steps pushes the lanes
 * beyond it, so the lanes keep their own order, and one that holds a connector that does not move stays.
 */
function clearOfFixed(
  lanes: readonly SideEnd[][],
  places: readonly number[],
  ways: readonly number[],
  spacing: number,
  fixed: readonly SideEnd[],
  origin: number,
  room: number,
): number[] | null {
  const lane = ROUTE_METRICS.laneSpacing
  const opposed = (arrives: boolean, place: number, within: number) =>
    fixed.find((end) => end.arrives !== arrives && Math.abs(end.at - origin - place) < within - 1e-6)
  const stepped = places.slice()
  for (const way of [-1, 1]) {
    // Those that step this way, the one the others are pushed by first.
    let inner: number | null = null
    for (let k = 0; k < lanes.length; k++) {
      const i = way < 0 ? lanes.length - 1 - k : k
      if (ways[i] !== way || lanes[i].some((end) => end.turn === 0 || end.stays)) continue
      const arrives = lanes[i][0].arrives
      let place = stepped[i]
      if (inner !== null && (place - inner) * way < spacing - 1e-6) place = inner + way * spacing
      if (opposed(arrives, place, lane / 2)) {
        for (let other = opposed(arrives, place, lane); other; other = opposed(arrives, place, lane)) {
          place = other.at - origin + way * lane
        }
      }
      if (Math.abs(place) > room + 1e-6) {
        // As far as the side goes, when that is off the line it stepped off and clear of the lane before it.
        place = Math.sign(place) * room
        if (opposed(arrives, place, lane / 2) || (inner !== null && (place - inner) * way < lane / 2 - 1e-6)) return null
      }
      stepped[i] = place
      inner = place
    }
  }
  return stepped
}

/**
 * The corners of an orthogonal route with its first run, its last run or both moved sideways (see
 * `lanesOnSide`) and both ends on their outlines again. The run moves along the leg it bends into, so that leg
 * only gets shorter or longer. The move is made only where every leg keeps its direction and a stub's length
 * (or the length it had) and the route passes through nothing; where both ends cannot move, one does. The
 * same array comes back when nothing was moved. What is asked about the shapes around is written down (see
 * `Trace`), so the answer holds for as long as the route itself does.
 */
function movedAside(plan: Plan, aside: Aside, a: Shape, sourceSide: PlanSide, b: Shape, targetSide: PlanSide, field: () => Field): Vec2[] {
  const was = plan.corners
  const last = was.length - 1
  if (last < 2) return was
  const leave = planDirection(was[0], was[1], plan.leave)
  const back = planDirection(was[last], was[last - 1], { x: -plan.leave.x, z: -plan.leave.z })
  let held: boolean | null = null
  const attempts: Aside[] =
    aside.source !== 0 && aside.target !== 0 ? [aside, { source: aside.source, target: 0 }, { source: 0, target: aside.target }] : [aside]
  for (const { source, target } of attempts) {
    const moved = was.slice()
    if (source !== 0) {
      moved[0] = shifted(moved[0], rightOf(leave), source)
      moved[1] = shifted(moved[1], rightOf(leave), source)
    }
    if (target !== 0) {
      moved[last] = shifted(moved[last], rightOf(back), target)
      moved[last - 1] = shifted(moved[last - 1], rightOf(back), target)
    }
    let start = source !== 0 ? lineExit(a, moved[0], leave) : moved[0]
    let end = target !== 0 ? lineExit(b, moved[last], back) : moved[last]
    if (!start || !end) continue
    // Below a shape's name the lanes run side by side below the name too.
    if (source !== 0 && underCaption(a, sourceSide)) start = belowName(a, start, leave, b)
    if (target !== 0 && underCaption(b, targetSide)) end = belowName(b, end, back, a)
    moved[0] = start
    moved[last] = end
    let fits = true
    for (let i = 0; fits && i < last; i++) {
      const before = { x: was[i + 1].x - was[i].x, z: was[i + 1].z - was[i].z }
      const after = { x: moved[i + 1].x - moved[i].x, z: moved[i + 1].z - moved[i].z }
      const length = Math.hypot(after.x, after.z)
      fits =
        before.x * after.x + before.z * after.z > 1e-6 &&
        length >= Math.min(ROUTE_METRICS.minStub, Math.hypot(before.x, before.z)) - 1e-6
    }
    if (!fits || field().crosses(moved)) continue
    // A held line that is clear as drawn where it stands moves along its side only to where it stays so.
    held ??= field().holds && field().clearAsDrawn(was, true)
    if (!held || field().roundsClear(moved)) return moved
  }
  return was
}

/** On a side of a shape: connectors arrive there, leave there, or both, and some of them can move along it. */
const ARRIVES = 1
const LEAVES = 2
const MOVABLE = 4
/** A side whose ends need looking at: something arrives, something leaves, and something can move. */
const APART = ARRIVES | LEAVES | MOVABLE

/* --------------------------------------------------------------------------------- cache */

/** What was worked out for an edge, and what it was worked out from. */
interface Entry {
  a: NodeItem
  b: NodeItem
  elevationA: number
  elevationB: number
  source: End
  target: End
  /** The shapes of the connector's layer, or of its two layers, when the route was last found good, and what it asked about them (see `Trace`). */
  layer: readonly Shape[]
  trace: Trace
  /** The field the entry is being worked out in: kept only while one document is routed. */
  field: Field | null
  /**
   * The routes between sides of its two shapes that its fields worked out (`Field.paths`). Each asked the shapes
   * through the trace, so it is the route a search would find for as long as the entry stands: a plan that is
   * made again (another lane) and a route that is built again take it from here, with nothing searched.
   */
  paths: Map<string, Vec2[]>
  /** The sides of its shapes that are taken (see `Surroundings`). */
  taken: string
  /** What it asked the walk and was answered (`Field.walked`): null for a connector that did not ask. */
  walk: WalkAsked | null
  resolved: Resolved
  /** Edges with the same group share their sides and so need lanes. Null for an edge that never shares. */
  group: string | null
  /**
   * The side of its shape that each end stands in the middle of, as a key (see `apartOnSides`): null for an end
   * that was put somewhere along its side, and for a connector through bend points, which is the user's own.
   */
  sourceOn: string | null
  targetOn: string | null
  /** The plan with its ends moved along their sides (see `movedAside`), and the plan and the moves it was made from, held or not (`Field.holds`). */
  apart: { from: Plan; source: number; target: number; plan: Plan; held: boolean } | null
  /** The lane the stored route was built for. */
  lane: string
  /** An orthogonal route on one level, as laid out for `lane` before it is moved off other connectors' lines. */
  plan: Plan | null
  /** The corners the stored route was built from, when they were moved off other connectors' lines. */
  spread: readonly Vec2[] | null
  route: RoutedEdge | null
  /**
   * For a route that moves with its two shapes in a drag (`movedWith`): the shapes, the connector and the route
   * as they were when the route was last worked out. Null for a route worked out for the shapes as they stand.
   */
  moved: { a: NodeItem; b: NodeItem; edge: EdgeItem; route: RoutedEdge } | null
}

/** True for a route whose legs other connectors keep off, and which keeps off theirs: orthogonal, on one level, as every level is on `onePage`. */
function keepsOffLines(edge: EdgeItem, entry: Entry, onePage: boolean): boolean {
  const { resolved, source, target } = entry
  return (
    edge.routing === 'orthogonal' &&
    resolved.kind === 'sides' &&
    isPlanSide(resolved.sourceSide) &&
    isPlanSide(resolved.targetSide) &&
    source.shape !== target.shape &&
    (onePage || Math.abs(source.base - target.base) < 1e-6)
  )
}

/**
 * Documents are immutable snapshots in which unchanged nodes and edges keep their identity, so a route stays
 * valid for as long as its edge object, its two node objects and the heights of their layers do, no shape
 * comes, goes or changes on a path the route asked about (see `Trace`), and no connector is put on (or
 * taken off) a side one of its automatic ends might use. Dragging one shape therefore re-routes only the
 * connectors attached to it and those it is dragged into the way of, or out of it, however many there are.
 * In a step of a drag of shapes (`dragOfShapes`) a route also stays, moved, while its two shapes move together.
 * Where the heights of the layers change, a route on one layer is built again from all that was worked out
 * for it, with nothing searched (`endsAtNewHeight`). Where a second connector comes or goes between its two
 * shapes, a route is laid into its new lane from the way round it has (`Entry.paths`), with nothing searched.
 * A connector that changed is a new object: where its way is worked out from nothing that changed (`WAY_READS`),
 * it takes over what was worked out for the object it was (`entryOfWas`), with nothing searched.
 */
const entries = new WeakMap<EdgeItem, Entry>()

/**
 * Every key of a connector, and whether the way of its route is worked out from it. A key that says true must
 * say what it said for a changed connector to take over the entry of the object it was. The words of the text
 * and the looks say false. So does `labelAlong`, the place of the text along the line: the built route alone
 * reads it, for where its text stands, and is built again where it differs (`entryOfWas`). The keys of a band of a Sankey say
 * true, though a band has no entry and a plain route reads none of them.
 */
const WAY_READS: Record<keyof EdgeItem, boolean> = {
  id: true,
  source: true,
  target: true,
  routing: true,
  waypoints: true,
  waypointsApart: false,
  value: true,
  sankey: true,
  back: true,
  bow: true,
  labelAlong: false,
  label: false,
  logic: false,
  means: false,
  style: false,
  headsSaid: false,
  dashSaid: false,
  flow: false,
  factory: false,
  explainedBy: false,
  phase: false,
  until: false,
}

const READ_BY_THE_WAY = (Object.keys(WAY_READS) as Array<keyof EdgeItem>).filter((key) => WAY_READS[key])

/** True when two values of a drawing are the same: a number, a word or a truth by itself, a list or a record part by part. */
function sameValue(p: unknown, q: unknown): boolean {
  if (p === q) return true
  if (typeof p !== 'object' || typeof q !== 'object' || p === null || q === null || Array.isArray(p) !== Array.isArray(q)) return false
  const keys = Object.keys(p)
  const parts = p as Record<string, unknown>
  const others = q as Record<string, unknown>
  return keys.length === Object.keys(q).length && keys.every((key) => key in others && sameValue(parts[key], others[key]))
}

/**
 * The connector object that was routed last, by the shape object it leaves and by its id: how a connector
 * that changed finds the object it was. The documents of one drawing share the shapes that did not change,
 * and no other drawing has them. A connector is held weakly here: one that is gone is let go, with its entry.
 */
const routedLast = new WeakMap<NodeItem, Map<ID, WeakRef<EdgeItem>>>()

function routedNow(a: NodeItem, edge: EdgeItem): void {
  let byId = routedLast.get(a)
  if (!byId) {
    byId = new Map()
    routedLast.set(a, byId)
  }
  if (byId.get(edge.id)?.deref() !== edge) byId.set(edge.id, new WeakRef(edge))
}

/**
 * For a connector object with no entry: a copy of the entry of the object it was, where every key that its way
 * is worked out from says what it said (`WAY_READS`). The copy has a trace and ways round of its own: the two
 * objects may stand in two documents, and each entry goes on asking for itself. Its route is a route object of
 * its own, as for every connector that changed (whoever keeps something by a route keeps it for one connector
 * object): the same numbers where the text stands at the same place along the line, else built again. Null
 * where no such object was routed, where a key differs, and for an entry that a drag moved with its shapes.
 * Whoever takes the copy holds it to all that a kept entry is held to.
 */
function entryOfWas(edge: EdgeItem, a: NodeItem): Entry | null {
  const byId = routedLast.get(a)
  const was = byId?.get(edge.id)?.deref()
  if (!was) {
    byId?.delete(edge.id)
    return null
  }
  const known = entries.get(was)
  if (!known || known.moved || !READ_BY_THE_WAY.every((key) => sameValue(was[key], edge[key]))) return null
  const { probes, reach } = known.trace
  return {
    ...known,
    trace: { probes: probes.slice(), reach: { ...reach } },
    field: null,
    paths: new Map(known.paths),
    route: known.route && sameValue(was.labelAlong, edge.labelAlong) ? { ...known.route } : null,
  }
}

/** How far, in units, a route that moves with its two shapes in a drag may lie from the route worked out afresh. */
export const MOVED_ROUTE_NEARNESS = 1e-6

/** Two moves no further apart than this are one move: far inside the nearness, and far more than adding numbers loses. */
const ONE_MOVE = MOVED_ROUTE_NEARNESS / 1000

function oneMove(p: Vec2, q: Vec2): boolean {
  return Math.abs(p.x - q.x) <= ONE_MOVE && Math.abs(p.z - q.z) <= ONE_MOVE
}

function movedBy(p: Vec2, by: Vec2): Vec2 {
  return { x: p.x + by.x, z: p.z + by.z }
}

/**
 * The room every shape takes that is in one list of a layer's shapes and not, or not the same, in the other:
 * for the list it changed to, the last two answers (in a drag, one for the connectors that stayed and one for
 * those that moved).
 */
const changesTo = new WeakMap<readonly Shape[], Array<{ from: readonly Shape[]; by: Vec2 | null; rooms: Rect2[] }>>()

/** True when two rooms are the same; with `by`, when the second is the first moved by that much. */
function sameRect(p: Rect2, q: Rect2, by: Vec2 | null = null): boolean {
  if (!by) return p.minX === q.minX && p.maxX === q.maxX && p.minZ === q.minZ && p.maxZ === q.maxZ
  return oneMove({ x: p.minX + by.x, z: p.minZ + by.z }, { x: q.minX, z: q.minZ }) && oneMove({ x: p.maxX + by.x, z: p.maxZ + by.z }, { x: q.maxX, z: q.maxZ })
}

/**
 * What changed on a layer between two documents, as the rooms of the shapes that came, went, moved or grew:
 * the old room and the new one. A shape that only changed its colour, say, takes the room it took. Worked
 * out once for each pair of documents (a drag asks the same question for every connector).
 *
 * With `by`, what changed for a connector that moved by that much with its two shapes, seen from where it was:
 * a shape that made the same move changed nothing, and every other shape stands where it stood and, as well,
 * that much the other way.
 */
function changedRooms(from: readonly Shape[], to: readonly Shape[], by: Vec2 | null = null): Rect2[] {
  const known = changesTo.get(to) ?? []
  const asked = known.find((answer) => answer.from === from && (by && answer.by ? oneMove(by, answer.by) : by === answer.by))
  if (asked) return asked.rooms
  const before = new Set(from)
  const after = new Set(to)
  const gone = new Map<ID, Shape>()
  for (const shape of from) {
    if (by || !after.has(shape)) gone.set(shape.node.id, shape)
  }
  const rooms: Rect2[] = []
  for (const shape of to) {
    if (!by && before.has(shape)) continue
    const was = gone.get(shape.node.id)
    const room = keepOut(shape)
    if (was && sameRect(was.rect, shape.rect, by) && sameRect(keepOut(was), room, by)) gone.delete(shape.node.id)
    else rooms.push(by ? { minX: room.minX - by.x, maxX: room.maxX - by.x, minZ: room.minZ - by.z, maxZ: room.maxZ - by.z } : room)
  }
  for (const shape of gone.values()) rooms.push(keepOut(shape))
  changesTo.set(to, [{ from, by, rooms }, ...known].slice(0, 2))
  return rooms
}

/**
 * True when the route of an entry is as good for the shapes of `layer` as it was for the shapes it was
 * worked out among: none of the shapes that differ comes within a route's berth of anything it asked about.
 * With `by`, the same for the route moved by that much with its two shapes (see `changedRooms`).
 */
function undisturbed(entry: Entry, layer: readonly Shape[], by: Vec2 | null = null): boolean {
  if (entry.layer === layer) return true
  const { probes, reach } = entry.trace
  const berth = ROUTE_METRICS.minStub
  for (const room of changedRooms(entry.layer, layer, by)) {
    const minX = room.minX - berth
    const maxX = room.maxX + berth
    const minZ = room.minZ - berth
    const maxZ = room.maxZ + berth
    if (minX > reach.maxX || maxX < reach.minX || minZ > reach.maxZ || maxZ < reach.minZ) continue
    for (let i = 0; i < probes.length; i += 4) {
      if (minX <= probes[i + 2] && maxX >= probes[i] && minZ <= probes[i + 3] && maxZ >= probes[i + 1]) return false
    }
  }
  return true
}

/** The steps that a new line across a run written down narrowly, and a new line that the walk reckons for itself, can add to a walk: for each room that changed, by the count of such runs and once. */
const STEPS_A_NARROWED_RUN = 8
const STEPS_OF_OWN_LINES = 32

/** How many numbers of what a walk asked are held against a room for one search step. */
const HELD_A_STEP = 16

const ACROSS_AXIS = { x: 'z', z: 'x' } as const

/** The rooms of the shapes of a list that a connector between two shapes does not go round: those two, and the shapes that overlap one of them. */
function setApart(layer: readonly Shape[], ends: readonly [Shape, Shape]): Set<Rect2> {
  const rooms = roomsOf(layer)
  const apart = new Set(ends.map(keepOut))
  for (const { rect } of ends) {
    for (const shape of rooms.near(rect.minX, rect.minZ, rect.maxX, rect.maxZ)) {
      if (ends.some((end) => overlap(shape.rect, end.rect))) apart.add(keepOut(shape))
    }
  }
  return apart
}

/**
 * True where the walk would answer among the shapes of `layer` what it answered for the entry, with nothing
 * asked: no room that changed touches what it asked of the lanes. A room touches it where it overlaps one of
 * the two shapes (it is set apart then, or was); where a line of its own that comes or goes stands in a stretch
 * in which the walk asked for the lines; where a line of its own makes a line of the shapes set apart one that
 * the walk has, or no more; where a line that comes or goes stands across a
 * run one bend before the last ones and its own run there reaches the stretch of a goal; and where its wall
 * stands on a run that the walk was answered, or ends it. Lines that stand within a merge of another are not
 * told apart: the walk is asked. So it is where the lines that changed could take the same walk past its bound.
 */
function walkUntouched(walk: WalkAsked, entry: Entry, layer: readonly Shape[], rooms: readonly Rect2[]): boolean {
  const { asked } = walk
  asked.spare -= rooms.length * (STEPS_A_NARROWED_RUN * asked.narrowed + STEPS_OF_OWN_LINES)
  if (asked.spare < 0) return false
  const ends: [Shape, Shape] = [entry.source.shape, entry.target.shape]
  if (rooms.some((room) => ends.some((end) => overlap(room, end.rect)))) return false
  const [before, now] = [lanesOf(entry.layer), lanesOf(layer)]
  const apartOf = new Map<readonly Shape[], Set<Rect2>>()
  const apart = (among: readonly Shape[]): Set<Rect2> => apartOf.get(among) ?? apartOf.set(among, setApart(among, ends)).get(among)!
  const aloneOf = new Map<Lanes, Partial<Record<'x' | 'z', Set<number>>>>()
  /** True where the shapes set apart alone lay that line among the shapes of a list: the walk does not have such a line. */
  const notTheWalks = (lanes: Lanes, among: readonly Shape[], axis: 'x' | 'z', line: number): boolean => {
    const known = aloneOf.get(lanes) ?? aloneOf.set(lanes, {}).get(lanes)!
    return (known[axis] ??= lanes.linesOfAlone(axis, apart(among))).has(line)
  }
  let held = 0
  try {
    for (const [distance, onAxes] of asked.lanes.entries()) {
      const lanes = now[distance]
      for (const axis of ['x', 'z'] as const) {
        const { across, runs, reaching, goals } = onAxes[axis]
        for (const room of rooms) {
          for (const line of lanes.linesOf(room, axis)) {
            const [was, is] = [before[distance].lineAt(axis, line), lanes.lineAt(axis, line)]
            if (was === 'close' || is === 'close') return false
            if (was === is) {
              // A line that stood and stands: the walk has it anew, or no more, only where the shapes set apart lay it alone before or after.
              if (was === 'apart' && notTheWalks(before[distance], entry.layer, axis, line) !== notTheWalks(lanes, layer, axis, line)) return false
              continue
            }
            held += across.length + reaching.length
            for (let i = 0; i < across.length; i += 2) if (across[i] <= line && line <= across[i + 1]) return false
            for (let i = 0; i < reaching.length; i += 3) {
              if (line < reaching[i + 1] || line > reaching[i + 2]) continue
              // The run of the line as far as it can go for this connector, among the shapes that hold the line.
              const [holds, among] = is === 'apart' ? [lanes, layer] : [before[distance], entry.layer]
              const run = runOf(holds.runsWithout(axis, line, apart(among)), reaching[i])
              if (!run) continue
              for (let j = 0; j < goals.length; j += 2) if (run.from <= goals[j + 1] && run.to >= goals[j]) return false
              if (is !== 'apart') continue
              // A new run that leads nowhere is taken up all the same, and stays written down: a wall that leaves it may let it reach.
              asked.spare -= 1 + 2 * lanes.lines(ACROSS_AXIS[axis]).length
              if (asked.spare < 0) return false
              runs.push(line, run.from, run.to)
            }
          }
          const wall = lanes.wallOf(room, axis)
          held += runs.length
          for (let i = 0; i < runs.length; i += 3) {
            if (wall.lo < runs[i] && runs[i] < wall.hi && wall.from <= runs[i + 2] && wall.to >= runs[i + 1]) return false
          }
        }
      }
    }
    return true
  } finally {
    countSearchSteps(Math.ceil(held / HELD_A_STEP))
  }
}

/**
 * True where the walk answers among the shapes of `layer` what the entry was built from. The walk asked about
 * the lanes of the entry's whole list, which the boxes of the trace do not say. Where a shape came, went or
 * changed, what the walk asked is held against it (`walkUntouched`); where that is touched the walk is asked
 * again, and the search is not. With another answer the entry is made anew.
 *
 * `inDrag`: in a step of a drag of shapes the walk is not asked. An entry that a shape touched stands as it is,
 * its own trace standing, and owes the asking (`WalkAsked.owed`): it is asked when the drag is over.
 */
function walkStands(entry: Entry, around: Surroundings, layer: readonly Shape[], inDrag: boolean): boolean {
  const asked = entry.walk
  if (!asked) return true
  if (!asked.owed) {
    if (entry.layer === layer) return true
    const rooms = changedRooms(entry.layer, layer, null)
    if (rooms.length === 0 || walkUntouched(asked, entry, layer, rooms)) return true
  }
  asked.owed = inDrag
  if (inDrag) return true
  const field = fieldOf(around, entry.source.shape, entry.target.shape, newTrace())
  if (!sameWay(field.walked(asked.from, asked.to, asked.facing, asked.afterSearch), asked.way)) return false
  entry.walk = field.walk
  return true
}

function groupOf(edge: EdgeItem, resolved: Resolved): string | null {
  const a = edge.source.nodeId
  const b = edge.target.nodeId
  if (a === b || waypointsOf(edge).length > 0) return null
  // An end that was put somewhere stays there, and its connector shares its sides with those alone that were
  // put at the very same places: they would lie on one line from end to end, so each gets a lane beside it.
  const source = `${resolved.sourceSide}\u0000${resolved.sourceAlong ?? ''}`
  const target = `${resolved.targetSide}\u0000${resolved.targetAlong ?? ''}`
  return a < b ? `${a}\u0000${b}\u0000${source}\u0000${target}` : `${b}\u0000${a}\u0000${target}\u0000${source}`
}

function sideKey(edge: EdgeItem, node: NodeItem, side: Side, along: Along): string | null {
  return along === null && isPlanSide(side) && waypointsOf(edge).length === 0 ? `${node.id}\u0000${side}` : null
}

/**
 * The sides taken on the shape at an automatic end, as one string: what that end's choice of side depends
 * on besides the shapes. Empty for a connector whose ends are both automatic or both put on a side.
 */
function takenFor(edge: EdgeItem, around: Surroundings): string {
  const free = edge.source.side === 'auto' ? (edge.target.side === 'auto' ? null : edge.source) : edge.target.side === 'auto' ? edge.target : null
  const taken = free && around.taken.get(free.nodeId)
  return taken ? [...taken].sort().join(' ') : ''
}

/** True when two items have the same keys with the very same values, the key `but` aside. */
export function sameBut<T extends object>(p: T, q: T, but: keyof T): boolean {
  const keys = Object.keys(p) as Array<keyof T>
  return keys.length === Object.keys(q).length && keys.every((key) => key in q && (key === but || p[key] === q[key]))
}

/** How far `now` stands from `was` when it is that shape at another place; null where anything else of it differs. */
function moveOf(was: NodeItem, now: NodeItem): Vec2 | null {
  return sameBut(was, now, 'position') ? { x: now.position.x - was.position.x, z: now.position.z - was.position.z } : null
}

/** True when `now` is the connector `was` with every bend point moved by `by`, and nothing else of it differs. */
function bendsMoved(was: EdgeItem, now: EdgeItem, by: Vec2): boolean {
  const from = was.waypoints ?? []
  const to = now.waypoints ?? []
  return (
    (was === now || sameBut(was, now, 'waypoints')) &&
    from.length === to.length &&
    from.every((bend, i) => oneMove({ x: to[i].x - bend.x, z: to[i].z - bend.z }, by))
  )
}

function movedPlan(plan: Plan, by: Vec2): Plan {
  return { corners: plan.corners.map((p) => movedBy(p, by)), leave: plan.leave }
}

/** A route moved over the plan: the same line, the same length and the same sides, that much further on. */
function movedRoute(route: RoutedEdge, by: Vec2): RoutedEdge {
  const moved = (p: Vec3): Vec3 => ({ x: p.x + by.x, y: p.y, z: p.z + by.z })
  return {
    ...route,
    points: route.points.map(moved),
    samples: route.samples.map(moved),
    pointAt: (t) => moved(route.pointAt(t)),
    labelAt: moved(route.labelAt),
  }
}

/**
 * In a step of a drag of shapes that began at `from`: the entry of a connector whose two shapes and whose bend
 * points all made one and the same move since its route was last worked out, while nothing else of them
 * changed, the heights of their layers and the sides taken on them are what they were, and no shape that did
 * not make that move stands, or stood, near anything the route asked about. Everything worked out for it is
 * moved by the step; the route is moved from where it was worked out, so that nothing adds up over a drag.
 * Null where the route has to be worked out afresh.
 */
function movedWith(
  from: ArchDocument,
  baseOf: BaseOf,
  edge: EdgeItem,
  a: NodeItem,
  b: NodeItem,
  kept: Pick<Entry, 'elevationA' | 'elevationB' | 'taken' | 'layer'>,
): Entry | null {
  // A connector whose bend points travel is a new object at every step: it is known by the one it was in the document before.
  const knownEdge = entries.has(edge) ? edge : from.edges[edge.id]
  const known = knownEdge && entries.get(knownEdge)
  // What the walk answered among shapes that did not make the move is not moved with the two that did.
  if (!known?.route || known.walk || known.elevationA !== kept.elevationA || known.elevationB !== kept.elevationB || known.taken !== kept.taken || !endsStand(known)) return null
  const was = known.moved ?? { a: known.a, b: known.b, edge: knownEdge, route: known.route }
  const by = moveOf(was.a, a)
  const byOther = moveOf(was.b, b)
  if (!by || !byOther || !oneMove(by, byOther) || !bendsMoved(was.edge, edge, by)) return null
  const step = { x: a.position.x - known.a.position.x, z: a.position.z - known.a.position.z }
  if (!undisturbed(known, kept.layer, step)) return null
  const { trace, resolved, apart } = known
  const plan = known.plan && movedPlan(known.plan, step)
  const entry: Entry = {
    ...known,
    a,
    b,
    source: endOf(baseOf, a, edge.source),
    target: endOf(baseOf, b, edge.target),
    layer: kept.layer,
    trace: {
      probes: trace.probes.map((at, i) => at + (i % 2 === 0 ? step.x : step.z)),
      reach: { minX: trace.reach.minX + step.x, maxX: trace.reach.maxX + step.x, minZ: trace.reach.minZ + step.z, maxZ: trace.reach.maxZ + step.z },
    },
    field: null,
    // Its ways round are of the place it left: whatever is asked again is searched for where it stands now.
    paths: new Map(),
    resolved: resolved.stackAt ? { ...resolved, stackAt: movedBy(resolved.stackAt, step) } : resolved,
    plan,
    apart: apart && plan && apart.from === known.plan ? { ...apart, from: plan, plan: apart.plan === known.plan ? plan : movedPlan(apart.plan, step) } : null,
    spread: known.spread && known.spread.map((p) => movedBy(p, step)),
    route: movedRoute(was.route, by),
    moved: was,
  }
  entries.set(edge, entry)
  return entry
}

/** True while the two ends of a kept entry are the shapes of its two nodes as they are made now (`shapeOf`): a plan that ends on the outline of a picture that is no longer drawn is worked out afresh. */
function endsStand(known: Entry): boolean {
  return known.source.shape === shapeOf(known.a) && known.target.shape === shapeOf(known.b)
}

/**
 * The ends of a kept entry at the heights of this document, where the entry holds through a change of heights:
 * its two shapes stand on one layer at one height, before and after, and its route is built from its plan. Its
 * sides, its trace and its plan asked no height (two shapes at two heights are joined upright or by their sides
 * as the heights say: `stackOf`), so only its ends and its route are of the old height. Null for every other
 * entry: for a route with no plan, which its build would search for again and write into the trace a second
 * time, and for one that a drag moved with its shapes.
 */
function endsAtNewHeight(known: Entry, edge: EdgeItem, baseOf: BaseOf): Pick<Entry, 'source' | 'target'> | null {
  if (known.a.layerId !== known.b.layerId || !known.plan || known.moved || known.source.base !== known.target.base) return null
  const source = endOf(baseOf, known.a, edge.source)
  const target = endOf(baseOf, known.b, edge.target)
  return source.base === target.base ? { source, target } : null
}

/** The entry of a connector for this document: the one it has where that still holds, in a step of a drag (`from`) the one moved with its shapes, else a new one. */
function entryFor(
  doc: ArchDocument,
  edge: EdgeItem,
  elevations: Map<ID, number>,
  baseOf: BaseOf,
  around: Surroundings,
  from: ArchDocument | null,
): Entry | null {
  const a = doc.nodes[edge.source.nodeId]
  const b = doc.nodes[edge.target.nodeId]
  if (!a || !b) return null
  const elevationA = elevations.get(a.layerId) ?? 0
  const elevationB = elevations.get(b.layerId) ?? 0
  const layer = inTheWayOf(around, a, b)
  const taken = takenFor(edge, around)
  const kept = entries.get(edge)
  // A connector that changed is held to the entry of the object it was as a kept one is held to its own.
  const known = kept ?? entryOfWas(edge, a)
  if (known && known.a === a && known.b === b && known.taken === taken && endsStand(known)) {
    const atItsHeights = known.elevationA === elevationA && known.elevationB === elevationB
    const raised = atItsHeights ? null : endsAtNewHeight(known, edge, baseOf)
    // Outside the steps of a drag no route stands that was only moved.
    if ((atItsHeights ? !known.moved || from : raised) && undisturbed(known, layer) && walkStands(known, around, layer, from !== null)) {
      // The route alone is built again, from the kept plan, between the ends where they stand now.
      if (raised) Object.assign(known, raised, { elevationA, elevationB, route: null })
      // Whatever it asks from here on, it asks of this document's shapes.
      if (known.layer !== layer) known.field = null
      known.layer = layer
      if (!kept) entries.set(edge, known)
      return known
    }
  }
  const moved = from && movedWith(from, baseOf, edge, a, b, { elevationA, elevationB, taken, layer })
  if (moved) return moved
  const source = endOf(baseOf, a, edge.source)
  const target = endOf(baseOf, b, edge.target)
  const trace = newTrace()
  const field = fieldOf(around, source.shape, target.shape, trace)
  const resolved = resolveSides(edge, source, target, field, around)
  const entry: Entry = {
    a,
    b,
    elevationA,
    elevationB,
    source,
    target,
    layer,
    trace,
    field,
    paths: field.paths,
    taken,
    walk: field.walk,
    resolved,
    group: groupOf(edge, resolved),
    sourceOn: sideKey(edge, a, resolved.sourceSide, resolved.sourceAlong),
    targetOn: sideKey(edge, b, resolved.targetSide, resolved.targetAlong),
    apart: null,
    lane: '',
    plan: null,
    spread: null,
    route: null,
    moved: null,
  }
  entries.set(edge, entry)
  return entry
}

/**
 * How far the ends of the laid-out routes move along their sides, for every side of a shape on which
 * connectors both arrive and leave (see `lanesOnSide`), by the route's place in `routed`. Only an end in the
 * middle of its side moves: one that was put somewhere stays there and a route through bend points is the
 * user's own (neither takes part), and connectors that join the same two shapes have lanes already, which
 * the others keep off. Most drawings have no such side, and then this costs one look at each end.
 */
function apartOnSides(routed: ReadonlyArray<{ edge: EdgeItem; entry: Entry }>, lanes: readonly Lane[]): Map<number, Aside> {
  const asides = new Map<number, Aside>()
  const takesPart = (entry: Entry) => entry.plan !== null && entry.plan.corners.length >= 2
  const hasLane = (lane: Lane) => lane.count > 1

  const used = new Map<string, number>()
  let any = false
  const use = (key: string, how: number) => {
    const now = (used.get(key) ?? 0) | how
    used.set(key, now)
    if (now === APART) any = true
  }
  routed.forEach(({ entry }, i) => {
    if (!takesPart(entry)) return
    const movable = hasLane(lanes[i]) ? 0 : MOVABLE
    if (entry.sourceOn) use(entry.sourceOn, LEAVES | movable)
    if (entry.targetOn) use(entry.targetOn, ARRIVES | movable)
  })
  if (!any) return asides

  const sides = new Map<string, { shape: Shape; side: PlanSide; ends: SideEnd[] }>()
  const note = (key: string, shape: Shape, side: Side, corners: readonly Vec2[], route: number, arrives: boolean) => {
    if (used.get(key) !== APART) return
    const end = sideEndOf(corners, route, arrives, hasLane(lanes[route]))
    const known = sides.get(key)
    if (known) known.ends.push(end)
    else sides.set(key, { shape, side: side as PlanSide, ends: [end] })
  }
  routed.forEach(({ entry }, i) => {
    if (!takesPart(entry)) return
    const { resolved, source, target } = entry
    const corners = entry.plan!.corners
    if (entry.sourceOn) note(entry.sourceOn, source.shape, resolved.sourceSide, corners, i, false)
    if (entry.targetOn) note(entry.targetOn, target.shape, resolved.targetSide, corners, i, true)
  })
  for (const { shape, side, ends } of sides.values()) {
    for (const [end, by] of lanesOnSide(ends, sideRoom(shape, side))) {
      const aside = asides.get(end.route) ?? { source: 0, target: 0 }
      if (end.arrives) aside.target = by
      else aside.source = by
      asides.set(end.route, aside)
    }
  }
  return asides
}

function layerElevations(doc: ArchDocument): Map<ID, number> {
  const out = new Map<ID, number>()
  for (const layer of doc.layers) out.set(layer.id, finite(layerElevation(doc, layer.id)))
  return out
}

const routesByDocument = new WeakMap<ArchDocument, Map<ID, RoutedEdge>>()

/** The lists of shapes that a Map of routes was worked out among. */
const routedAmong = new WeakMap<Map<ID, RoutedEdge>, LayerShapes>()

/** The routes kept for a document, while its shapes are the ones they were worked out among: none where a picture of the drawing is another now. */
function keptRoutes(doc: ArchDocument): Map<ID, RoutedEdge> | undefined {
  const routes = routesByDocument.get(doc)
  return routes && routedAmong.get(routes) === layerShapes(doc.nodes) ? routes : undefined
}

/** The step of a drag of shapes that was said last: the document, and the document the step was made from. */
let stepOfDrag: { doc: ArchDocument; from: ArchDocument } | null = null

/**
 * How many times a drag of shapes ended or a part of its routes was worked out, and who is told when one does:
 * whoever keeps routes by their document.
 */
let dragsEnded = 0
const hearersOfEnd = new Set<() => void>()

function sayEnded(): void {
  dragsEnded++
  for (const hear of hearersOfEnd) hear()
}

/** A route that a drag of shapes moved with its two shapes: the route, the one it was last worked out as, and how far it stands from that one. */
export interface MovedRoute {
  route: RoutedEdge
  from: RoutedEdge
  by: Vec2
}

const NONE_MOVED: ReadonlyMap<ID, MovedRoute> = new Map()

/** The maps of routes that hold a route moved with its shapes, or one that owes the walk an asking: answered only while the drag holds their document. */
const withMovedRoutes = new WeakSet<Map<ID, RoutedEdge>>()

/**
 * The two numbers of the parts: after a drag that moved more routes than `over` with their shapes, the stage has
 * them worked out afresh `each` at a time (`dragOfShapes.part`).
 */
export const ROUTES_IN_PARTS = { over: 200, each: 50 }

/**
 * The last document of a drag that ended with its routes left to the parts, and its connectors whose routes
 * still stand moved, in the document's order: each keeps off the lines of those before it, so each is built once.
 */
let partsOfEnd: { doc: ArchDocument; left: EdgeItem[] } | null = null

/**
 * The one door by which a drag of shapes speaks to the router. `step` says that `doc` is `from` with the
 * dragged shapes moved: until the next word, a connector of `doc` whose two shapes moved together keeps its
 * route, moved with them, no further than `MOVED_ROUTE_NEARNESS` from the route worked out afresh (see
 * `movedWith`). `end` says that the drag is over: every document, that one too, is then routed as if no drag
 * had been, and whoever keeps routes by their document hears it (`onEnd`, with `ended` as what to compare).
 *
 * Where the drag moved more routes than `ROUTES_IN_PARTS.over`, what the stage draws is worked out in parts:
 * `drawn` and `moved` go on answering for the last document as while the drag was held, and each `part` works
 * the next routes out afresh. `getRoutes` and `exactRoutes` are not part of it: asked for that document before
 * the last part, they work every route out at once and the parts are over. A drag that begins before the last
 * part takes the routes that still stand moved on as they are.
 */
export const dragOfShapes = {
  step(doc: ArchDocument, from: ArchDocument): void {
    partsOfEnd = null
    stepOfDrag = { doc, from }
  },
  /** Returns how many routes are left to the parts: none where the drag moved few. */
  end(): number {
    if (!stepOfDrag) return 0
    const { doc } = stepOfDrag
    stepOfDrag = null
    const routes = routesByDocument.get(doc)
    const left = routes && withMovedRoutes.has(routes) ? Object.values(doc.edges).filter((edge) => entries.get(edge)?.moved) : []
    partsOfEnd = left.length > ROUTES_IN_PARTS.over ? { doc, left } : null
    sayEnded()
    return partsOfEnd ? left.length : 0
  },
  /**
   * Works the next part of the routes out afresh and tells whoever hears the end of a drag. Returns how many
   * are left: none after the last part, and none where the parts were over already.
   */
  part(): number {
    const parts = partsOfEnd
    if (parts) {
      for (const edge of parts.left.splice(0, ROUTES_IN_PARTS.each)) entries.delete(edge)
      // As a step that moves no shape: a route that still stands moved stays as it is.
      routesOf(parts.doc, parts.doc)
      if (parts.left.length === 0) partsOfEnd = null
    }
    sayEnded()
    return partsOfEnd?.left.length ?? 0
  },
  /** The parts are over with nothing more worked out: their document left the stage. */
  forget(): void {
    partsOfEnd = null
  },
  /** For what the stage draws: `getRoutes(doc)`, and while the parts of `doc` last, its routes as the last part left them. */
  drawn(doc: ArchDocument): Map<ID, RoutedEdge> {
    const left = partsOfEnd?.doc === doc && keptRoutes(doc)
    return left ? textsApart(doc, cabled(doc, left)) : getRoutes(doc)
  },
  /**
   * For the document that the drag holds as its step, once it is routed, and for the one whose parts last:
   * each connector whose route moved with its two shapes (`MovedRoute`). None for any other document, and none
   * for a route worked out in this step or in a part.
   */
  moved(doc: ArchDocument): ReadonlyMap<ID, MovedRoute> {
    const routes = stepOfDrag?.doc === doc || partsOfEnd?.doc === doc ? routesByDocument.get(doc) : undefined
    if (!routes) return NONE_MOVED
    const moved = new Map<ID, MovedRoute>()
    for (const edge of Object.values(doc.edges)) {
      const entry = entries.get(edge)
      const was = entry?.moved
      const by = was && moveOf(was.a, entry.a)
      if (was && by && entry.route && entry.route !== was.route && routes.get(edge.id) === entry.route) moved.set(edge.id, { route: entry.route, from: was.route, by })
    }
    return moved
  },
  ended: (): number => dragsEnded,
  onEnd(hear: () => void): () => void {
    hearersOfEnd.add(hear)
    return () => hearersOfEnd.delete(hear)
  },
}

/** True when two lists of corners are the same, each number within `within` of its like. */
function sameCorners(p: readonly Vec2[] | null, q: readonly Vec2[] | null, within: number): boolean {
  if (!p || !q) return p === q
  return p.length === q.length && p.every((corner, i) => Math.abs(corner.x - q[i].x) <= within && Math.abs(corner.z - q[i].z) <= within)
}

/**
 * Routes for every edge whose two end nodes exist, memoised per document object
 * (documents are immutable snapshots, so a new edit yields a new document and a fresh map).
 * Unchanged connectors keep the very same route object from one document to the next. The bands of Sankeys
 * come first in the map, then the other connectors in the document's order. For the document that
 * a drag of shapes holds as its step, see `dragOfShapes`; what leaves the page asks `exactRoutes`.
 *
 * `whileWorking`, where one is handed, is asked before each connector of each walk, and of the laying of the
 * cables: for an asker that must not work past a bound. What it throws ends the routing, and nothing that was
 * worked out on the way is kept.
 *
 * Where the drawing says `settings.bundles` and lays a cable, the answer is the router's Map with the strands
 * of the cables in the places of their connectors (`./bundles.ts`); for every other drawing it is the router's
 * own Map.
 */
export function getRoutes(doc: ArchDocument, whileWorking?: () => void): Map<ID, RoutedEdge> {
  return measuredAs(doc, () => textsApart(doc, cabled(doc, ownRoutes(doc, whileWorking), whileWorking)))
}

/** True where the drawing lays a cable: what it draws is then not the router's own routes. */
export function laysCable(doc: ArchDocument): boolean {
  return cabled(doc, ownRoutes(doc)) !== ownRoutes(doc)
}

/**
 * Why the drawing lays no cable although it says `settings.bundles`: the one cause that is said of it
 * (`noCableCause` of `./bundles.ts`). Nothing where the drawing does not say so, where nothing is asked, and
 * nothing where it lays a cable. The connectors are looked at anew with each asking, within the bounds of the
 * lay: it is for a command that a person or an agent runs, not for a frame. What is laid on the way is kept
 * for `getRoutes`, so a drawing that was not routed yet is routed and looked at once.
 */
export function whyNoCable(doc: ArchDocument, whileWorking?: () => void): NoCable | null {
  if (doc.settings.bundles !== true) return null
  const routes = ownRoutes(doc, whileWorking)
  const known = cabledRoutes.get(routes)
  if (known && known !== routes) return null
  const why = cableWhy()
  const laid = withCables(doc, routes, { ...cableHands(doc, whileWorking), why })
  cabledRoutes.set(routes, laid)
  return noCableCause(why)
}

/** The router's Map with the cables of the drawing laid: the same answer for the same Map, and the Map itself where no cable is laid. */
function cabled(doc: ArchDocument, routes: Map<ID, RoutedEdge>, whileWorking?: () => void): Map<ID, RoutedEdge> {
  if (doc.settings.bundles !== true) return routes
  let laid = cabledRoutes.get(routes)
  if (!laid) {
    laid = withCables(doc, routes, cableHands(doc, whileWorking))
    cabledRoutes.set(routes, laid)
  }
  return laid
}

const cabledRoutes = new WeakMap<Map<ID, RoutedEdge>, Map<ID, RoutedEdge>>()

/**
 * What a cable asks of the router: the route along a laid line, and whether a strand may not be laid. A strand
 * is held against what a plain connector is: the shapes of its layer that its new stretch would pass through
 * (the router's own question). And, since nothing would lead a strand round them, against what the flat view
 * shows on each other: every shape of every other layer under the new stretch, also one that lies on an end
 * shape of the connector, and the shapes of every layer under the text where the strand moves it. So a bundle
 * draws no line over a shape and no text on one that the connectors alone would not.
 */
function cableHands(doc: ArchDocument, whileWorking?: () => void): CableHands {
  const around = surroundingsOf(doc)
  return {
    around,
    whileWorking,
    blocks(edge, stretch, strand) {
      const entry = entries.get(edge)
      if (!entry) return true
      const a = entry.source.shape
      const b = entry.target.shape
      if (fieldOf(around, a, b, newTrace()).blocks(stretch)) return true
      const text = labelBox(edge.label, strand.labelAt, connectorTextSize(edge, doc.settings))
      for (const layer of doc.layers) {
        const shapes = around.layer(layer.id)
        if (shapes.length === 0) continue
        const rooms = roomsOf(shapes)
        if (layer.id !== a.node.layerId && passesThrough(rooms, stretch)) return true
        if (text && rooms.near(text.minX, text.minZ, text.maxX, text.maxZ).some((shape) => overlap(text, shape.rect))) return true
      }
      return false
    },
    along: (edge, was, samples, labelAt) => ({
      ...toRoute(edge, { points: was.points, samples, labelAt, sourceSide: was.sourceSide, targetSide: was.targetSide, heading: was.tangentAt(0) }),
      points: was.points,
    }),
  }
}

/** The routes as the router worked them out, kept by their document. */
function ownRoutes(doc: ArchDocument, whileWorking?: () => void): Map<ID, RoutedEdge> {
  const from = stepOfDrag?.doc === doc ? stepOfDrag.from : null
  const known = keptRoutes(doc)
  if (known && (from || !withMovedRoutes.has(known))) return known
  // Asked for before the last part: every route is worked out now, and the parts are over.
  if (partsOfEnd?.doc === doc) {
    partsOfEnd = null
    dragsEnded++
  }
  return routesOf(doc, from, whileWorking)
}

/** The routes of `doc`, worked out and kept by it. `from`: the document before, where `doc` is a step of a drag from it. */
function routesOf(doc: ArchDocument, from: ArchDocument | null, whileWorking?: () => void): Map<ID, RoutedEdge> {
  const elevations = layerElevations(doc)
  const baseOf = basesOf(doc)
  const around = surroundingsOf(doc)
  /** `step`: how far the connector moved with its shapes in this step of a drag, from its route in the document before. */
  const routed: Array<{ edge: EdgeItem; entry: Entry; step: Vec2 | null }> = []
  const routesBefore = from && routesByDocument.get(from)
  // A stop leaves these connectors as if they had never been routed: no entry half worked out, and none that holds its field.
  const ask =
    whileWorking &&
    ((): void => {
      try {
        whileWorking()
      } catch (stop) {
        for (const { edge } of routed) entries.delete(edge)
        throw stop
      }
    })
  const groupSizes = new Map<string, number>()
  /** The levels of the ends of every connector that took the way of the walk. */
  const walkedLevels = new Set<number>()
  /** The bands of Sankeys: each lies where its Sankey is laid out, so it asks about no shape, shares no side and lays no line for the others to keep off. */
  const bands = new Map<ID, RoutedEdge>()
  for (const edge of Object.values(doc.edges)) {
    ask?.()
    const band = bandRoute(doc, edge)
    if (band) {
      bands.set(edge.id, band)
      continue
    }
    const before = from && routesBefore ? (entries.get(edge) ?? entries.get(from.edges[edge.id] ?? edge)) : undefined
    const entry = entryFor(doc, edge, elevations, baseOf, around, from)
    if (!entry) continue
    const movedNow = before && entry !== before && entry.moved !== null && routesBefore?.get(edge.id) === before.route
    routed.push({ edge, entry, step: movedNow ? { x: entry.a.position.x - before.a.position.x, z: entry.a.position.z - before.a.position.z } : null })
    if (entry.group) groupSizes.set(entry.group, (groupSizes.get(entry.group) ?? 0) + 1)
    if (entry.walk?.way) walkedLevels.add(Math.round(entry.source.base)).add(Math.round(entry.target.base))
  }
  /** True for a connector with an end on a level where a connector took the way of the walk: it is laid held (`Field.holds`). */
  const holds = (entry: Entry): boolean => walkedLevels.has(Math.round(entry.source.base)) || walkedLevels.has(Math.round(entry.target.base))

  // The shapes of this document, for whatever is still to be worked out about a connector: asked for only then.
  const fieldFor = (entry: Entry) => (): Field => {
    const field = (entry.field ??= fieldOf(around, entry.source.shape, entry.target.shape, entry.trace, entry.paths))
    field.holds = holds(entry)
    return field
  }

  // Lanes first, and with them the plan of every orthogonal route on one level.
  const taken = new Map<string, number>()
  const lanes: Lane[] = []
  const laneKeys: string[] = []
  /**
   * In a step of a drag, for each level: the one step by which every connector laid out on it moved with its
   * shapes, or null. Where all of them moved together nothing between them changed, and what was decided
   * between them stands: how they stand apart on a side and which lines they keep off.
   */
  const together = new Map<number, Vec2 | null>()
  const onePage = isOnePage(doc)
  const levelOf = (entry: Entry): number => (onePage ? 0 : entry.source.base)
  for (const { edge, entry, step } of routed) {
    ask?.()
    let lane = SOLO
    if (entry.group) {
      const count = groupSizes.get(entry.group) ?? 1
      const index = taken.get(entry.group) ?? 0
      taken.set(entry.group, index + 1)
      if (count > 1) lane = { index, count, sign: edge.source.nodeId < edge.target.nodeId ? 1 : -1 }
    }
    lanes.push(lane)
    // A lane that is laid held is another laying of the same lane: the plan and the route are made for the one or the other.
    const laneKey = lane === SOLO ? SOLO_KEY : `${lane.index}/${lane.count}${holds(entry) ? HELD_LANE : ''}`
    laneKeys.push(laneKey)
    const laneKept = entry.lane === laneKey
    // An entry may have come from the page of the layers laid apart, where a connector between two levels has a plan too.
    const laid = keepsOffLines(edge, entry, onePage)
    if (!laneKept || !laid) entry.plan = null
    if (laid) {
      entry.plan ??= orthogonalCorners(edge, entry.source, entry.target, entry.resolved, lane, fieldFor(entry)())
      const level = Math.round(levelOf(entry))
      const others = together.get(level)
      const one = laneKept ? step : null
      together.set(level, others === undefined ? one : others && one && oneMove(others, one) ? others : null)
    }
  }
  const asides = apartOnSides(routed, lanes)

  const routes = new Map(bands)
  const runs: Runs = new Map()
  routed.forEach(({ edge, entry }, i) => {
    ask?.()
    const lane = lanes[i]
    const laneKey = laneKeys[i]
    const field = fieldFor(entry)
    // Connectors are laid in the document's order: each keeps off the lines of those before it.
    let plan: Plan | null = null
    let spread: readonly Vec2[] | null = null
    // A route that moved with its shapes is held to its moved numbers as closely as two moves are one.
    const within = entry.moved ? ONE_MOVE : 0
    const settled = entry.plan !== null && entry.route !== null && !!together.get(Math.round(levelOf(entry)))
    // In a part (a step from the document to itself) a route that still stands moved is not built again:
    // it lays its lines for those after it and stays the very route it is until its own part.
    const stands = from === doc && entry.moved !== null && entry.route !== null
    if (entry.plan && !settled) {
      const { shape: a } = entry.source
      const b = entry.target.shape
      const aside = asides.get(i)
      let apart = entry.plan
      if (aside) {
        const known = entry.apart
        const held = holds(entry)
        if (known && known.from === entry.plan && known.held === held && Math.abs(known.source - aside.source) <= within && Math.abs(known.target - aside.target) <= within) {
          apart = known.plan
        } else {
          const { sourceSide, targetSide } = entry.resolved
          const moved = movedAside(entry.plan, aside, a, sourceSide as PlanSide, b, targetSide as PlanSide, field)
          apart = moved === entry.plan.corners ? entry.plan : { corners: moved, leave: entry.plan.leave }
          entry.apart = { from: entry.plan, source: aside.source, target: aside.target, plan: apart, held }
        }
      }
      const corners = offLines(runs, apart, levelOf(entry), onePage, a, b, field, waypointsOf(edge).length === 0)
      plan = { corners, leave: entry.plan.leave }
      if (corners !== entry.plan.corners) spread = corners
    }
    if (!entry.route || (!settled && !stands && (entry.lane !== laneKey || !sameCorners(entry.spread, spread, within)))) {
      entry.route = toRoute(edge, build(edge, entry.source, entry.target, entry.resolved, lane, field(), plan))
      entry.lane = laneKey
      entry.spread = spread
      // Built from what was moved: the next step moves it from here.
      if (entry.moved) entry.moved = { a: entry.a, b: entry.b, edge, route: entry.route }
    }
    entry.field = null
    if (entry.moved || entry.walk?.owed) withMovedRoutes.add(routes)
    routes.set(edge.id, entry.route)
    routedNow(entry.a, edge)
  })
  routesByDocument.set(doc, routes)
  routedAmong.set(routes, around.lists)
  return routes
}

/**
 * `getRoutes` for what leaves the page (a picture, an export, an answer to an agent): the routes to the last
 * digit, also of the document that a drag of shapes holds.
 */
export function exactRoutes(doc: ArchDocument, whileWorking?: () => void): Map<ID, RoutedEdge> {
  const held = stepOfDrag
  stepOfDrag = null
  try {
    return getRoutes(doc, whileWorking)
  } finally {
    stepOfDrag = held
  }
}

/**
 * Computes the route for one edge, or null when either end node is missing.
 * For an edge that is in the document this is its entry in `getRoutes(doc)`, lane and all; any other edge
 * (a connector being previewed, say) is routed on its own, and as the band of a Sankey where it is one (`bandRoute`).
 *
 * `kept`: for whoever asks for one connector between many pairs of sides while no shape changes. The same map,
 * empty at first, goes with every asking, and what one asking searched the next one takes from it. `routes`, in the
 * same way: for whoever asks for the same pairs of sides many times. The route of one asking is then the very object
 * that the next one is given, and nobody writes into it.
 */
export function routeEdge(doc: ArchDocument, edge: EdgeItem, kept: KeptWays | null = null, routes: KeptRoutes | null = null): RoutedEdge | null {
  if (doc.edges[edge.id] === edge) return getRoutes(doc).get(edge.id) ?? null
  const band = bandRoute(doc, edge)
  if (band) return band
  const a = doc.nodes[edge.source.nodeId]
  const b = doc.nodes[edge.target.nodeId]
  if (!a || !b) return null
  const baseOf = basesOf(doc)
  const source = endOf(baseOf, a, edge.source)
  const target = endOf(baseOf, b, edge.target)
  const around = surroundingsOf(doc)
  const unbent = waypointsOf(edge).length === 0 ? routes : null
  const askedFor = [edge.source.side, edge.source.offset, edge.target.side, edge.target.offset, edge.labelAlong, takenFor(edge, around)].join('|')
  const known = unbent?.get(askedFor)
  if (known) {
    countSearchSteps(known.steps)
    return known.route
  }
  const before = searchSteps()
  // What a kept way asked of the shapes is not in this trace, and nobody reads it: the route is not kept.
  const field = fieldOf(around, source.shape, target.shape, newTrace())
  field.kept = kept
  const route = toRoute(edge, build(edge, source, target, resolveSides(edge, source, target, field, around), SOLO, field))
  if (!field.walk) unbent?.set(askedFor, { route, steps: searchSteps() - before })
  return route
}

/* ------------------------------------------------------------------------ an end in the air */

/** The id of the stand-in a carried end is routed to (`inTheAir`): no shape of a document has it, so no side of it is ever taken. */
const IN_THE_AIR: ID = '\u0000in the air'

/**
 * A carried end as the router sees it: a shape with no extent at `point`, on the layer of the shape the end
 * left, at the height the end was picked up at. It contains nothing and every side of it is that one point, so
 * a route ends exactly there; which way it arrives is the router's choice, as for any automatic end.
 */
function inTheAir(left: End, point: Vec3): End {
  const centre = { x: finite(point.x), z: finite(point.z) }
  const height = finite(point.y, left.attach)
  return {
    shape: {
      node: { ...left.shape.node, id: IN_THE_AIR, position: centre, size: { width: 0, depth: 0, height: 0 }, rotation: 0 },
      outline: [],
      rect: { minX: centre.x, maxX: centre.x, minZ: centre.z, maxZ: centre.z },
      centre,
      span: { width: 0, depth: 0 },
      art: null,
      pictures: picturesCount(),
      relief: null,
      caption: null,
    },
    base: left.base,
    top: height,
    attach: height,
  }
}

/**
 * The place along a side (-1 … 1) whose attachment point lies level with `local`, a point from the shape's centre
 * along the stage: `sideAnchor` read backwards for the ONE side that is asked about, by its own answer for the far
 * end of that side. (Which side a point of an outline belongs to is not asked of the point: the tip region of a
 * diamond and every point of a round outline are places of two sides at once.)
 */
function levelWith(outline: readonly Vec2[], side: PlanSide, local: Vec2): number {
  const across = (p: Vec2): number => (side === 'n' || side === 's' ? p.x : p.z)
  const at = across(local)
  const farEnd = Math.abs(across(sideAnchor(outline, side, Math.sign(at))))
  return farEnd > 1e-9 ? clampOffset(at / farEnd) : 0
}

/**
 * The end that stays while the other is carried, kept where the document has it. Routed alone a connector
 * takes no lane, so a right-angled one whose end has no place of its own would hop to the middle of its side
 * when the other end is picked up: where the document's routing gave it a lane (connectors between the same
 * two shapes; a side one connector leaves and another arrives on). For as long as the router keeps that end
 * on the side it has in the document's route, it is routed as an end put at the very point it has there: the
 * place of THAT side level with the point.
 */
function heldInLane(doc: ArchDocument, edge: EdgeItem, stays: 'source' | 'target', shape: Shape, resolved: Resolved): Resolved {
  const atSource = stays === 'source'
  const side = atSource ? resolved.sourceSide : resolved.targetSide
  const was = getRoutes(doc).get(edge.id)
  if (edge.routing !== 'orthogonal' || !was || !isPlanSide(side)) return resolved
  if ((atSource ? resolved.sourceAlong : resolved.targetAlong) !== null || side !== (atSource ? was.sourceSide : was.targetSide)) return resolved
  const at = atSource ? was.points[0] : was.points[was.points.length - 1]
  const along = levelWith(shape.outline, side, { x: at.x - shape.centre.x, z: at.z - shape.centre.z })
  return atSource ? { ...resolved, sourceAlong: along } : { ...resolved, targetAlong: along }
}

/**
 * How near a shape a line that goes round it may pass where there is room for no more: the last berth that
 * `roundObstacles` of ./path tries. A room that stands this far off a point leaves a line a way in to it.
 */
const WAY_IN = 2

/**
 * A room as a line to `point` keeps out of it: the room itself where the point is clear of it, else the
 * largest part of it that stands `WAY_IN` off the point; null where nothing of it is left.
 */
function clearOf(room: Rect2, point: Vec2): Rect2 | null {
  const hole: Rect2 = { minX: point.x - WAY_IN, maxX: point.x + WAY_IN, minZ: point.z - WAY_IN, maxZ: point.z + WAY_IN }
  if (!overlap(room, hole)) return room
  const area = (part: Rect2): number => Math.max(0, part.maxX - part.minX) * Math.max(0, part.maxZ - part.minZ)
  const parts: Rect2[] = [
    { ...room, maxX: hole.minX },
    { ...room, minX: hole.maxX },
    { ...room, maxZ: hole.minZ },
    { ...room, minZ: hole.maxZ },
  ]
  const most = parts.reduce((best, part) => (area(part) > area(best) ? part : best))
  return area(most) > 0 ? most : null
}

/**
 * The shape a carried end left, as the line to `point` goes round it. With the point clear of the shape's
 * room (`keepOut`: its bounds, with its name) it is the shape as every route sees it. With the point IN that
 * room but outside the outline (beside the tip of a diamond, in the corner of a round shape or of a picture,
 * beside a name) no way round a room leads to the point, and the line would run as if the shape were not
 * there: the bounds of the outline and those of the name are then two rooms, each as `clearOf` leaves it.
 * With the point inside the outline it is nothing: an end is not kept out of the shape it stands in.
 */
function leftBehind(left: Shape, point: Vec2): Shape[] {
  if (contains(left, point)) return []
  const room = keepOut(left)
  if (clearOf(room, point) === room) return [left]
  const rooms = left.caption ? [left.rect, left.caption.block] : [left.rect]
  return rooms.flatMap((part) => {
    const rect = clearOf(part, point)
    return rect ? [{ ...left, rect, caption: null }] : []
  })
}

/** True for a shape that lines go round: one of its layer's list (`Surroundings.layer`), which a zone is not. */
function goneRound(around: Surroundings, shape: Shape): boolean {
  return around.layer(shape.node.layerId).includes(shape)
}

/**
 * What a carried connector goes round: the shapes every route of its goes round (`inTheWayOf`), the shape
 * its end left among them. The line as it was ran into that shape: drawn through it to the pointer, it reads
 * as the old line with a piece added. So that shape is gone round right up to its outline (`leftBehind`); a
 * zone, which no line goes round, is not gone round here either.
 */
function fieldInTheAir(around: Surroundings, source: Shape, target: Shape, left: Shape, point: Vec2): Field {
  return new Field(
    inTheWayOf(around, source.node, target.node).flatMap((shape) => (shape === left ? leftBehind(left, point) : shape)),
    source,
    target,
    newTrace(),
  )
}

/** How finely a drawn line is asked whether it lies inside a shape, in world units. */
const INSIDE_STEP = 2

/** How much of a drawn line lies inside a shape's outline, on the plan (to `INSIDE_STEP`). */
function lengthInside(shape: Shape, line: readonly Vec3[]): number {
  let inside = 0
  for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i]
    const q = line[i + 1]
    if (!planPathCrosses([p, q], [shape.rect])) continue
    const run = planDistance(p, q)
    const pieces = Math.ceil(run / INSIDE_STEP)
    for (let k = 0; k < pieces; k++) {
      const t = (k + 0.5) / pieces
      if (contains(shape, { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })) inside += run / pieces
    }
  }
  return inside
}

/**
 * The carried connector, built. Its end in the air arrives by the side the router chose, unless the line then
 * runs through the shape that end left: the router chooses a side by the two ends alone where the line has
 * bend points, and a point right beside that shape is reached only from a side that looks away from it. Then
 * the other sides are tried as well, and the line that costs least has it: a unit of line inside that shape
 * costs what `routeCost` charges a route for passing through a shape, so the line that stays out of it wins,
 * and of several the one with the fewest bends. A straight connector is one line whichever side it arrives
 * by, and stays as it is.
 */
function builtClearOf(left: Shape, carried: EdgeItem, source: End, target: End, resolved: Resolved, air: 'source' | 'target', field: Field): Built {
  const chosen = air === 'source' ? resolved.sourceSide : resolved.targetSide
  let best = build(carried, source, target, resolved, SOLO, field)
  const inside = lengthInside(left, best.samples)
  if (inside === 0 || resolved.kind !== 'sides' || !isPlanSide(chosen) || carried.routing === 'straight') return best
  const cost = (built: Built, within: number): number => within * 1e9 + routeCost(built.points, null)
  let least = cost(best, inside)
  for (const side of PLAN_SIDES) {
    if (side === chosen) continue
    const turned = air === 'source' ? { ...resolved, sourceSide: side } : { ...resolved, targetSide: side }
    const built = build(carried, source, target, turned, SOLO, field)
    const costs = cost(built, lengthInside(left, built.samples))
    if (costs < least - 1e-6) {
      best = built
      least = costs
    }
  }
  return best
}

/**
 * The carried connector with the bend points it will have when it lands. The release of an end gives back
 * the bend points beside it that make the line turn back on itself where it did not before (rule D for a
 * moved end, `movedEndLoopPlaces` of ./loops), so a line drawn with them would show loops that are gone the
 * moment it is let go: they are not drawn while the end is carried either. `built` is the line to the pointer
 * with the bend points it is handed. A connector that is not right-angled, has no bend points or is not in the
 * document is as it is.
 */
function asItLands(doc: ArchDocument, carried: EdgeItem, air: 'source' | 'target', built: (line: EdgeItem) => Built): EdgeItem {
  const had = waypointsOf(carried)
  const was = getRoutes(doc).get(carried.id)
  if (carried.routing !== 'orthogonal' || had.length === 0 || !was) return carried
  const withBends = (bends: readonly Vec2[]): EdgeItem => ({ ...carried, waypoints: bends.map((w) => ({ x: w.x, z: w.z })) })
  const before: BentLine = { points: was.points, bends: had }
  const turnsAnew = (bends: readonly Vec2[]): Vec2[] => movedEndLoopPlaces({ points: built(withBends(bends)).points, bends }, before, ROUTE_METRICS.stub)
  const kept = keptBesideMoved(had, turnsAnew, 0, air)
  return kept.length < had.length ? withBends(kept) : carried
}

/**
 * The route of `edge` with one of its ends in the air at `point` (its height: the one the end was picked up
 * at): the line a person sees while carrying that end over nothing it can attach to. In every other respect
 * it is the connector's own route, found by the steps every route is found by: the end that stays is as the
 * document has it (a place of its own, a side, or automatic and then turned towards the point), it has the
 * bend points it will have when it lands (`asItLands`), and the line goes round the shapes on its way, the
 * shape its end left among them (`fieldInTheAir`).
 * The end in the air is an automatic end on a shape with no extent (`inTheAir`); it arrives by the side the
 * router chooses, or by another where that keeps the line out of the shape the end left (`builtClearOf`; a
 * zone is crossed, as every line crosses a zone).
 *
 * It is routed on its own, as `routeEdge` routes an edge that is not in the document: in no lane, and off no
 * other connector's line, but with the end that stays where the document has it (`heldInLane`). Nothing is
 * laid into the document, so no other connector swerves and `getRoutes(doc)` answers what it answered.
 *
 * Null when a shape is missing, and when the point stands in the shape at the other end: a connector does not
 * run from a shape to itself.
 */
export function routeToPoint(doc: ArchDocument, edge: EdgeItem, end: 'source' | 'target', point: Vec3): RoutedEdge | null {
  const stays = end === 'source' ? 'target' : 'source'
  const left = doc.nodes[edge[end].nodeId]
  const kept = doc.nodes[edge[stays].nodeId]
  if (!left || !kept) return null
  const baseOf = basesOf(doc)
  const held = endOf(baseOf, kept, edge[stays])
  const from = endOf(baseOf, left)
  const air = inTheAir(from, point)
  if (contains(held.shape, air.shape.centre)) return null
  const loose: EdgeEnd = { nodeId: IN_THE_AIR, side: 'auto' }
  const carried: EdgeItem = end === 'source' ? { ...edge, source: loose } : { ...edge, target: loose }
  const source = end === 'source' ? air : held
  const target = end === 'source' ? held : air
  const around = surroundingsOf(doc)
  const field = fieldInTheAir(around, source.shape, target.shape, from.shape, air.shape.centre)
  // The line with given bend points is built once, however often the rule of the bend points asks about it.
  const lines = new Map<string, Built>()
  const built = (line: EdgeItem): Built => {
    const bends = waypointsOf(line).map((w) => `${w.x},${w.z}`).join(' ')
    let made = lines.get(bends)
    if (!made) {
      const resolved = heldInLane(doc, edge, stays, held.shape, resolveSides(line, source, target, field, around))
      made = goneRound(around, from.shape)
        ? builtClearOf(from.shape, line, source, target, resolved, end, field)
        : build(line, source, target, resolved, SOLO, field)
      lines.set(bends, made)
    }
    return made
  }
  return toRoute(carried, built(asItLands(doc, carried, end, built)))
}

/**
 * The plain line of a carried connector, where no route leads to the pointer: straight from the end that
 * stays, where the document's route has it, to `point`. `routeToPoint` has no route with the point in the shape
 * at the other end, and none is asked for a point off the sheet the end was picked up from (a sheet seen
 * edge-on has no place under the pointer). So the connector is drawn to the pointer for as long as its end is
 * carried, and never as it was. Null for a connector the document does not route.
 */
export function lineToPoint(doc: ArchDocument, edge: EdgeItem, end: 'source' | 'target', point: Vec3): RoutedEdge | null {
  const was = getRoutes(doc).get(edge.id)
  if (!was) return null
  const stays = end === 'source' ? was.points[was.points.length - 1] : was.points[0]
  const at: Vec3 = { x: finite(point.x, stays.x), y: finite(point.y, stays.y), z: finite(point.z, stays.z) }
  const points = end === 'source' ? [at, stays] : [stays, at]
  // A line with no length points the way the line as it was came to the end that stays.
  const heading = was.tangentAt(end === 'source' ? 1 : 0)
  return toRoute(edge, { points, samples: points, labelAt: null, sourceSide: was.sourceSide, targetSide: was.targetSide, heading })
}

/** How far each point of a route goes with the route's target end, 0 to 1: by its height between two ends that stand at different heights, else by its share of the way on the plan. */
function sharesOfTarget(points: readonly Vec3[], from: number, to: number): number[] {
  if (Math.abs(to - from) <= 1e-6) return planFractions(points)
  return points.map((p) => Math.min(1, Math.max(0, (p.y - from) / (to - from))))
}

/** A route with its ends raised so far, every point and sample where it was on the plan (`routesRisen` says by what share). */
function risen(edge: EdgeItem, was: RoutedEdge, atSource: number, atTarget: number): RoutedEdge {
  const from = was.points[0].y
  const to = was.points[was.points.length - 1].y
  const raised = (points: readonly Vec3[]): Vec3[] => {
    const shares = sharesOfTarget(points, from, to)
    return points.map((p, i) => ({ x: p.x, y: p.y + atSource * (1 - shares[i]) + atTarget * shares[i], z: p.z }))
  }
  const samples = raised(was.samples)
  // The label goes with the sample it stands nearest to.
  const nearest = was.samples.reduce((best, p, i) => (distance(p, was.labelAt) < distance(was.samples[best], was.labelAt) ? i : best), 0)
  const labelAt = { ...was.labelAt, y: was.labelAt.y + samples[nearest].y - was.samples[nearest].y }
  return toRoute(edge, { points: raised(was.points), samples, labelAt, sourceSide: was.sourceSide, targetSide: was.targetSide, heading: was.tangentAt(0) })
}

/**
 * The document's routes as they are drawn while shapes stand `rises` over their places, in units (a hand carries
 * them up or down the stack: scene/layerCarry). `getRoutes(doc)` itself where no connector's end has risen; else
 * a copy in which every connector with no risen end is the same object, and each with one is the document's
 * route at other heights: every point and sample where it was on the plan, raised by the WHOLE rise at the risen
 * end and by NONE at the other (both risen: each by its own). Between the ends by height where they stand at
 * different heights (a point as high as an end goes with that end, so the upright piece of a connector across
 * layers shortens or lengthens, and is gone where the shape stands level with the other end), and by the share
 * of the way on the plan where they stand at one height (a connector within a layer slopes to the shape).
 *
 * No router runs: a carried shape moves only up and down, so every lane, side and corner is the document's, and
 * a rise of one unit moves no point by more than one. In hand a connector goes round nothing that the document's
 * route did not go round.
 */
export function routesRisen(doc: ArchDocument, rises: ReadonlyMap<ID, number>): ReadonlyMap<ID, RoutedEdge> {
  const routes = getRoutes(doc)
  let drawn: Map<ID, RoutedEdge> | null = null
  for (const [id, was] of routes) {
    const edge = doc.edges[id]
    const atSource = rises.get(edge.source.nodeId) ?? 0
    const atTarget = rises.get(edge.target.nodeId) ?? 0
    if (atSource === 0 && atTarget === 0) continue
    drawn ??= new Map(routes)
    drawn.set(id, risen(edge, was, atSource, atTarget))
  }
  return drawn ?? routes
}

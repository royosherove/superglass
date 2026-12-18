import { anchorOnSide, isCompassSide, nodeFootprint, pointInOutline, standingOutline } from '../../geometry/outline'
import type { CompassSide } from '../../geometry/outline'
import { ROUTE_METRICS } from '../../geometry/routing'
import { edgeAttachY, endAttachY, nodeBaseY, nodeStandingHeight, rotateLocal, unrotateLocal } from '../../model/geometry'
import { visibleNodes } from '../../model/layers'
import type { ArchDocument, EdgeEnd, ID, NodeItem, Vec2 } from '../../model/types'
import { DOT_SIDES } from '../interaction/dots'
import type { DotSide } from '../interaction/dots'
import { intoName, NAME_SIDE, nameOnStage } from '../nodes/labelLayout'
import { floorAlong } from '../stage/sheets/solid'
import { ATTACH_PX, attachmentAtLocal, attachmentOnSide } from './attach'
import type { AttachOptions, Attachment } from './attach'
import type { Ray3 } from './axisMath'
import { SLIDE_REACH_PX } from './metrics'
import { innerOfZones, shapeBeforeZone } from './underPointer'

/**
 * Which shape a connector end would land on if dropped where the pointer is, and where on it. Pure: works on the
 * document, not on meshes, so it is the same in both views and can be tested without a scene.
 *
 * A shape is its footprint outline extruded to its height (the silhouette everything else draws), so dropping
 * next to the tip of a diamond, inside its bounding box but outside the diamond, does not count as on it.
 */

/** Flat shapes (free text has no height at all) still need some thickness to be dropped on. */
const MIN_THICKNESS = 2
const TINY = 1e-9
/** Rounding allowed for where a ray meets the end of an edge, as a share of the lengths involved. */
const END_SLACK = 1e-6
/**
 * A ray whose level part is shorter than this share of its length comes from straight above, as the flat view
 * looks: no wall is seen from there, whatever tilt the rounding of the camera leaves in it.
 */
const STRAIGHT_DOWN = 1e-3
/** Rounding allowed for the height at which a ray meets the base of a shape, in world units. */
const FACE_SLACK = 1e-6

/**
 * How far above its base a shape stands. A basic shape is extruded to its height. Artwork stands on a base of
 * that height and rises above it in steps, and pointing at the raised part is pointing at the shape too.
 */
export function standingHeight(node: NodeItem): number {
  return nodeStandingHeight(node)
}

/** Narrows the stretch [t0, t1] of a ray to where one coordinate is within [lo, hi]; null when it never is. */
function clip(o: number, d: number, lo: number, hi: number, t0: number, t1: number): [number, number] | null {
  if (Math.abs(d) < TINY) return o < lo || o > hi ? null : [t0, t1]
  const a = (lo - o) / d
  const b = (hi - o) / d
  const near = Math.max(t0, Math.min(a, b))
  const far = Math.min(t1, Math.max(a, b))
  return far < near ? null : [near, far]
}

/**
 * How far along the segment p → q (0 … 1) it crosses the edge a → b; null when it does not. `slack` lets a
 * crossing at the very end of either count, for a segment that was cut off exactly where it meets the edge.
 */
function crossing(p: Vec2, q: Vec2, a: Vec2, b: Vec2, slack = 0): number | null {
  const rx = q.x - p.x
  const rz = q.z - p.z
  const ex = b.x - a.x
  const ez = b.z - a.z
  const denom = rx * ez - rz * ex
  if (Math.abs(denom) < 1e-12) return null
  const u = ((a.x - p.x) * ez - (a.z - p.z) * ex) / denom
  const v = ((a.x - p.x) * rz - (a.z - p.z) * rx) / denom
  return u >= -slack && u <= 1 + slack && v >= -slack && v <= 1 + slack ? u : null
}

/** Where a ray meets a shape. */
export interface RayEntry {
  /** How far along the ray it reaches the shape's box (used to rank shapes front to back: precise enough). */
  t: number
  /**
   * Where the ray comes into the shape, seen from above, in the shape's own frame (footprint-local): on the
   * outline when it comes in through a wall, inside it when it comes in through the top (or from below).
   */
  local: Vec2
  /**
   * How high over the base of the shape the ray comes in: through a wall at that height, through the top face
   * at the top. Left out from straight above, where no wall is seen, and from below.
   */
  height?: number
}

/** The part of a ray that is level with a shape and over the box around its footprint, seen from above. */
interface Passage {
  /** How far along the ray that part starts, and how far along it ends. */
  t0: number
  t1: number
  /** Its two ends, in the shape's own frame (footprint-local). */
  from: Vec2
  to: Vec2
  outline: Vec2[]
}

function passage(ray: Ray3, node: NodeItem, baseY: number): Passage | null {
  // In the footprint's own frame: centred, unrotated, height measured up from the base.
  const o = unrotateLocal(node, ray.origin.x - node.position.x, ray.origin.z - node.position.z)
  const d = unrotateLocal(node, ray.direction.x, ray.direction.z)
  const hw = node.size.width / 2
  const hd = node.size.depth / 2

  let stretch = clip(o.x, d.x, -hw, hw, 0, Infinity)
  stretch = stretch && clip(o.z, d.z, -hd, hd, stretch[0], stretch[1])
  stretch =
    stretch &&
    clip(ray.origin.y - baseY, ray.direction.y, 0, Math.max(standingHeight(node), MIN_THICKNESS), stretch[0], stretch[1])
  if (!stretch || !Number.isFinite(stretch[1])) return null
  const [t0, t1] = stretch
  return {
    t0,
    t1,
    from: { x: o.x + d.x * t0, z: o.z + d.z * t0 },
    to: { x: o.x + d.x * t1, z: o.z + d.z * t1 },
    outline: nodeFootprint(node),
  }
}

/** Where the ray enters the shape, when it actually passes through it (not just its bounding box); else null. */
export function rayEntry(ray: Ray3, node: NodeItem, baseY: number): RayEntry | null {
  const level = passage(ray, node, baseY)
  if (!level) return null

  // Seen from above, the part of the ray level with the shape is a segment: it must touch the outline's inside.
  const { t0, t1, from, to, outline } = level
  /** The entry at `local`, the share `along` of the level part of the ray: with its height where the ray says one. */
  const entry = (local: Vec2, along: number): RayEntry => {
    const height = ray.origin.y - baseY + ray.direction.y * (t0 + (t1 - t0) * along)
    // From straight above no wall is seen, and going up the ray comes in at the very base from below.
    const fromAbove = Math.hypot(ray.direction.x, ray.direction.z) < STRAIGHT_DOWN
    const fromBelow = ray.direction.y > 0 && height <= FACE_SLACK
    return fromAbove || fromBelow ? { t: t0, local } : { t: t0, local, height }
  }
  if (pointInOutline(outline, from)) return entry(from, 0)
  let first: number | null = null
  for (let i = 0; i < outline.length; i++) {
    const u = crossing(from, to, outline[i], outline[(i + 1) % outline.length])
    if (u !== null && (first === null || u < first)) first = u
  }
  if (first !== null) return entry({ x: from.x + (to.x - from.x) * first, z: from.z + (to.z - from.z) * first }, first)
  return pointInOutline(outline, to) ? entry(to, 1) : null
}

/**
 * The points of the outline where the ray goes out of the shape through a wall, in the shape's own frame: the
 * walls at the back, which the camera looks at through the shape. Empty when the ray leaves through the base (or
 * misses the shape), and always from straight above, where no wall is seen at all.
 */
export function rayExits(ray: Ray3, node: NodeItem, baseY: number): Vec2[] {
  const level = passage(ray, node, baseY)
  if (!level) return []
  const { from, to, outline } = level
  const rx = to.x - from.x
  const rz = to.z - from.z
  // Which way round the outline runs decides which side of each edge is the outside.
  let turn = 0
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    turn += a.x * b.z - b.x * a.z
  }
  const exits: Vec2[] = []
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    // Going out: the ray crosses the edge towards its outside. Through the straight wall of a box the ray is
    // level with the shape exactly as far as that wall, so the crossing is the very end of the segment.
    if ((rx * (b.z - a.z) - rz * (b.x - a.x)) * turn <= 0) continue
    const u = crossing(from, to, a, b, END_SLACK)
    if (u !== null) exits.push({ x: from.x + rx * u, z: from.z + rz * u })
  }
  return exits
}

/** How far along the ray it reaches the shape, when the ray actually passes through the shape; else null. */
export function rayReachesNode(ray: Ray3, node: NodeItem, baseY: number): number | null {
  return rayEntry(ray, node, baseY)?.t ?? null
}

/** The shape under a ray, and where the ray comes into it (see `RayEntry.local` and `RayEntry.height`). */
export interface DropHit {
  node: NodeItem
  local: Vec2
  height?: number
}

/**
 * The nearest shape along the ray among those `accept` lets through, with where the ray enters it; or null.
 * Of two zones that lie in each other the inner one, however near the outer is.
 */
export function pickDropHit(doc: ArchDocument, ray: Ray3, accept: (node: NodeItem) => boolean): DropHit | null {
  let best: DropHit | null = null
  // No further than a layer's solid sheet, when the ray meets one: what lies behind it cannot be seen, so nothing lands on it.
  const floor = floorAlong(doc, ray) ?? Infinity
  let bestT = floor
  for (const node of visibleNodes(doc)) {
    if (!accept(node)) continue
    const entry = rayEntry(ray, node, nodeBaseY(doc, node))
    if (entry === null || entry.t > floor) continue
    // On a tie the later shape wins: it is drawn on top.
    if ((best && innerOfZones(doc, node, best.node)) ?? entry.t <= bestT) {
      best = { node, local: entry.local, height: entry.height }
      bestT = entry.t
    }
  }
  return best
}

/**
 * What an end is aimed at: `pickDropHit` by the rule of what is under the pointer (underPointer.ts). A shape
 * that is no zone comes before any zone, also where the ray comes into the zone first, as through its near wall
 * in the 3D view.
 */
export function pickAimedHit(doc: ArchDocument, ray: Ray3, accept: (node: NodeItem) => boolean): DropHit | null {
  return shapeBeforeZone((among) => pickDropHit(doc, ray, (node) => among(node) && accept(node)))
}

/** The shape a drop would land on: the nearest one along the ray among those `accept` lets through, or null. */
export function pickDropTarget(
  doc: ArchDocument,
  ray: Ray3,
  accept: (node: NodeItem) => boolean,
): NodeItem | null {
  return pickDropHit(doc, ray, accept)?.node ?? null
}

/* ------------------------------------------------------- where a dragged end lands */

/** Where a connector end would attach if it were let go now. */
export interface Landing {
  node: NodeItem
  attachment: Attachment
}

export interface LandingOptions {
  /**
   * Shapes an end may attach to at all (not on a layer that does not respond, not hidden). A zone that is let
   * through has its turn after every shape that is no zone (`findLanding`).
   */
  accept: (node: NodeItem) => boolean
  /**
   * The shape at the connector's other end. Never a target (a connector cannot run from a shape to itself), but
   * it still hides what is behind it.
   */
  otherId: ID
  /** Snap to the middle of a side (off while Mod is held). */
  snap: boolean
  /** World units per screen pixel at a point of the scene, for the camera as it is now. */
  scaleAt: (point: { x: number; y: number; z: number }) => number
  /**
   * Where the end is attached now, when it is an end that is being moved (not a new connector). On its own
   * shape it stays on the side it is on wherever two sides are equally near (`AttachOptions.keep`).
   */
  current?: { nodeId: ID; side: EdgeEnd['side'] }
  /**
   * The connection dots as they are drawn, from the two drags that show them (a moved end, a new connector). A
   * dot takes the end where it is DRAWN, and the outline alone does not say where that is: outside the shape,
   * under its name, as the camera sees it. Left out where no dots show (the rim of a diagram inside).
   */
  dots?: DotsAsked
  /**
   * How far the ray passes, in pixels as it is seen, from the readable name that stands under a shape: 0 on it,
   * null where the shape has none there. A name too small to read is drawn once more at a readable size (the
   * names of the stage), and that is then the name a person sees and aims at; the document does not say where
   * it stands. From the two drags that show the dots; left out by the rim of a diagram inside.
   */
  readableName?: (node: NodeItem, ray: Ray3) => number | null
}

/** The dots a carried end may land on (see `LandingOptions.dots`). */
export interface DotsAsked {
  /** The shape whose dots are up for the carried end; null while none are. */
  upId: ID | null
  /**
   * How near the ray passes the dot of that side where it is drawn, as a share of the dot's reach (0 on its
   * centre, 1 at the rim of its reach). Null where the dot takes nothing: out of reach, or not there to press.
   */
  nearness: (node: NodeItem, side: DotSide, ray: Ray3) => number | null
  /**
   * True while the ray is on its way from a shape to one of its dots as they are drawn: there the shape whose
   * dots are up keeps the end (`findLanding`). It holds wherever one of those dots is within reach.
   */
  onWay: (node: NodeItem, ray: Ray3) => boolean
}

/** The side to stay on when the pointer is on the shape the end is attached to (see `LandingOptions.current`). */
function sideToKeep(current: LandingOptions['current'], node: NodeItem): CompassSide | undefined {
  return current && current.nodeId === node.id && isCompassSide(current.side) ? current.side : undefined
}

/** How far a point is from the line a ray runs along. */
function rayDistance(ray: Ray3, p: { x: number; y: number; z: number }): number {
  const d = ray.direction
  const length = Math.hypot(d.x, d.y, d.z) || 1
  const vx = p.x - ray.origin.x
  const vy = p.y - ray.origin.y
  const vz = p.z - ray.origin.z
  const along = (vx * d.x + vy * d.y + vz * d.z) / length
  return Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - along * along))
}

/** Where the ray meets the horizontal plane y = planeY, in front of its origin; null when it does not. */
function onPlane(ray: Ray3, planeY: number): { x: number; y: number; z: number } | null {
  if (Math.abs(ray.direction.y) < TINY) return null
  const t = (planeY - ray.origin.y) / ray.direction.y
  if (t < 0) return null
  return { x: ray.origin.x + ray.direction.x * t, y: planeY, z: ray.origin.z + ray.direction.z * t }
}

/** The point of a closed outline that is nearest to `p`, both in the shape's own frame. */
function nearestOnOutline(outline: readonly Vec2[], p: Vec2): Vec2 {
  let best = outline[0]
  let bestSq = Infinity
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const lengthSq = ex * ex + ez * ez
    const along = lengthSq < TINY ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / lengthSq))
    const at = { x: a.x + ex * along, z: a.z + ez * along }
    const distSq = (p.x - at.x) ** 2 + (p.z - at.z) ** 2
    if (distSq < bestSq) {
      best = at
      bestSq = distSq
    }
  }
  return best
}

/**
 * Where a connector end dragged to where the ray points would attach (ARCHITECTURE.md 4.14): ONE rule for a
 * moved end, a new connector and the rim of a diagram inside.
 *
 * A dot holds where it is drawn, and is asked as a dot at rest is pressed: the shape whose dots are up keeps
 * the end on its dots, also where a neighbour's outline is nearer or the edge of a neighbour lies under the
 * pointer. Then the shape under the pointer or just off it (`landingOnShape`). And last, where that finds no
 * shape, the nearest dot of any shape that takes the end. An end on a dot stands on the middle of that side.
 * With the snap off (Mod held) no dot holds.
 *
 * What is drawn is what takes. A pointer that leaves a shape for one of its dots goes there past whatever
 * stands close (a south dot stands below its shape's name, as far as 46 px from the shape). So ON THAT WAY
 * (`DotsAsked.onWay`) the shape whose dots are up keeps the end: a neighbour takes it only where the pointer
 * is on the neighbour itself, not by the catch outside its outline or under its name, nor by a dot of its own,
 * which is not drawn meanwhile. Beside that way the pointer is going somewhere else, and the rule is the one
 * it is with no dots up: a drop just outside a neighbour, under its name or on a dot of it lands there. Over
 * the MIDDLE of another shape that shape has the end, whatever dot is drawn there: the middle is the shape as
 * a whole, and where a quick drop goes.
 *
 * A zone is a backdrop, so all of this is asked of the shapes that are no zones first, and only where they
 * give no landing of the zones: on its frame, its title or its empty ground a zone takes the end as a shape
 * does, and of zones that lie in each other the innermost (underPointer.ts). A shape under the pointer that
 * takes no end, the one at the other end, still hides the zone behind it.
 */
export function findLanding(doc: ArchDocument, ray: Ray3, options: LandingOptions): Landing | null {
  return shapeBeforeZone((among, inFront) => {
    if (pickDropHit(doc, ray, (node) => inFront(node) && options.accept(node))) return null
    return landingAmong(doc, ray, { ...options, accept: (node) => among(node) && options.accept(node) })
  })
}

/** `findLanding` among the shapes that `options.accept` lets through, all of one turn. */
function landingAmong(doc: ArchDocument, ray: Ray3, options: LandingOptions): Landing | null {
  const dots = options.snap ? options.dots : undefined
  if (!dots) return landingOnShape(doc, ray, options)
  const takesEnd = (node: NodeItem): boolean => node.id !== options.otherId && options.accept(node)
  const up = dots.upId ? doc.nodes[dots.upId] : undefined
  if (!up || !takesEnd(up) || !dots.onWay(up, ray)) {
    return landingOnShape(doc, ray, options) ?? landingOnDot(ray, dots, visibleNodes(doc).filter(takesEnd))
  }
  const onShape = landingOnShape(doc, ray, options, up)
  return overMiddleOfAnother(onShape, up) ? onShape : (landingOnDot(ray, dots, [up]) ?? onShape)
}

/** True for a landing over the middle of a shape other than `up`: that shape as a whole, which a neighbour's dot does not hold against. */
function overMiddleOfAnother(found: Landing | null, up: NodeItem): boolean {
  return found !== null && found.node.id !== up.id && found.attachment.side === 'auto'
}

/** The landing on the dot, among those of `nodes`, that the ray passes nearest where it is drawn; null where none takes it. */
function landingOnDot(ray: Ray3, dots: DotsAsked, nodes: readonly NodeItem[]): Landing | null {
  let best: { node: NodeItem; side: DotSide; nearness: number } | null = null
  for (const node of nodes) {
    for (const side of DOT_SIDES) {
      const nearness = dots.nearness(node, side, ray)
      // On a tie the later shape wins: it is drawn on top.
      if (nearness !== null && (!best || nearness <= best.nearness)) best = { node, side, nearness }
    }
  }
  return best && { node: best.node, attachment: { side: best.side, offset: 0 } }
}

/**
 * The wall of a shape where the ray comes into it, as the rule of the height of an end asks it
 * (`AttachOptions.wall`): through the top face that is the top of the wall. Undefined where the ray says no
 * height (`RayEntry.height`). `scale` is the world units of one screen pixel across the view there: up the
 * wall a pixel covers more, by the part of the ray that is level.
 */
function wallMet(doc: ArchDocument, ray: Ray3, hit: DropHit, scale: number): AttachOptions['wall'] {
  if (hit.height === undefined) return undefined
  const foot = endAttachY(doc, hit.node) - nodeBaseY(doc, hit.node)
  return { height: hit.height, foot, scale: scale / Math.hypot(ray.direction.x, ray.direction.z) }
}

/**
 * Where an end attaches on the shape the ray points at, or just off.
 *
 * The pointer on a shape: over its middle the end attaches automatically, anywhere else it goes to the outline
 * beside the pointer, on that side at that point (`attachmentAt`). Coming in through a wall of the shape (the
 * 3D view) is on its edge.
 * The pointer just off a shape, within a few pixels of its outline, still catches that edge, so following an
 * edge with the pointer does not drop the end every time the hand wobbles outside.
 * The pointer under a shape that has its name written underneath, anywhere from its outline down to the bottom
 * of the name, and on its readable name: its south side, level with the pointer (`underName`). On the name
 * itself that holds also where the shape's own outline is within reach of the pointer's ray; another shape's
 * outline still comes first.
 * In the 3D view "level with the pointer" is measured on the level connectors attach at, from the foot of the
 * shape's south wall up to that level as well, so the place does not jump where the wall meets the layer.
 *
 * `keeper` is the shape whose dots are up, where the pointer is on its way to one of them: just off a shape,
 * and under a name, is then just off THAT shape and under ITS name, and no other's (`findLanding` says why).
 */
function landingOnShape(doc: ArchDocument, ray: Ray3, options: LandingOptions, keeper?: NodeItem): Landing | null {
  const { accept, otherId, snap, scaleAt, current } = options
  const hit = pickDropHit(doc, ray, accept)
  if (hit) {
    if (hit.node.id === otherId) return null
    const turned = rotateLocal(hit.node, hit.local.x, hit.local.z)
    const scale = scaleAt({
      x: hit.node.position.x + turned.x,
      y: nodeBaseY(doc, hit.node) + standingHeight(hit.node),
      z: hit.node.position.z + turned.z,
    })
    const keep = sideToKeep(current, hit.node)
    const wall = wallMet(doc, ray, hit, scale)
    const attachment = attachmentAtLocal(hit.node, hit.local, { snap, scale, keep, wall })
    // Through the south wall of a shape with its name underneath, lower down than connectors attach: on that
    // level the ray is still in front of the shape, under it, and the place along the side is taken there, as
    // it is all the way down to the name. So the end does not shift as the pointer crosses the foot of the wall.
    if (attachment.side === NAME_SIDE) {
      const under = underNameOf(doc, ray, hit.node, options)
      if (under && passesFirst(ray, hit.node, under.local, hit.local)) return southSide(under, snap, wall) ?? { node: hit.node, attachment }
    }
    return { node: hit.node, attachment }
  }

  // Just off a shape. Its outline is drawn at its base and again at its top; near either is near its edge.
  // "Near" is as the eye sees it: how far the pointer's ray passes from the nearest point of that outline, in
  // pixels, so an edge seen at a slant in the 3D view is as easy to catch as one seen from straight above.
  let best: { node: NodeItem; local: Vec2; pixels: number; scale: number } | null = null
  for (const node of keeper ? [keeper] : visibleNodes(doc)) {
    if (node.id === otherId || !accept(node)) continue
    const outline = nodeFootprint(node)
    if (outline.length < 3) continue
    const baseY = nodeBaseY(doc, node)
    const reach = Math.hypot(node.size.width, node.size.depth) / 2
    for (const planeY of [baseY + standingHeight(node), baseY]) {
      const point = onPlane(ray, planeY)
      if (!point) continue
      const scale = scaleAt(point)
      // Cheap first: far from the shape's bounding circle is far from its outline.
      if (Math.hypot(point.x - node.position.x, point.z - node.position.z) > reach + 4 * ATTACH_PX.outside * scale) continue
      const local = unrotateLocal(node, point.x - node.position.x, point.z - node.position.z)
      const edge = nearestOnOutline(outline, local)
      const turned = rotateLocal(node, edge.x, edge.z)
      const onEdge = { x: node.position.x + turned.x, y: planeY, z: node.position.z + turned.z }
      const pixels = rayDistance(ray, onEdge) / scale
      // On a tie the later shape wins: it is drawn on top.
      if (pixels <= ATTACH_PX.outside && (!best || pixels <= best.pixels)) best = { node, local, pixels, scale }
    }
  }
  const under = keeper ? underNameOf(doc, ray, keeper, options) : underName(doc, ray, options)
  if (under && (!best || best.node.id === under.node.id)) {
    // Between the outline and the name the shape's own outline may be within reach as well. Where it says
    // another side (the pointer is nearest to a flank of the shape), that side it is; where it says the south
    // side too, the place along it is the one level with the pointer, as everywhere else under the shape.
    if (best && !under.onName) {
      const keep = sideToKeep(current, best.node)
      const attachment = attachmentAtLocal(best.node, best.local, { snap, scale: best.scale, keep })
      if (attachment.side !== 'auto' && attachment.side !== 's') return { node: best.node, attachment }
    }
    return southSide(under, snap)
  }
  if (!best) return null
  // Outside the outline the rule can only answer with an edge.
  const keep = sideToKeep(current, best.node)
  const attachment = attachmentAtLocal(best.node, best.local, { snap, scale: best.scale, keep })
  return attachment.side === 'auto' ? null : { node: best.node, attachment }
}

/** The pointer under a shape that has its name written underneath (see `underName`). */
interface UnderName {
  node: NodeItem
  /** The pointer on the level connectors attach at, in the shape's own frame. */
  local: Vec2
  scale: number
  /** How far the pointer is from the name, in pixels as seen: 0 on it, and between it and the outline. */
  away: number
  /** True from the top of the name down; false above it, between the outline and the name. */
  onName: boolean
}

/**
 * The pointer under a shape that has its name written underneath: anywhere from the shape's outline down to
 * the bottom of the name (and a few pixels below that). There the end goes to the shape's south side, level
 * with the pointer.
 *
 * A connector on the south side of such a shape starts below the name, not on the outline (the router keeps
 * `nameOnStage` with its `captionClear` free: geometry/routing.ts, whose numbers these are), and
 * that is where its end's handle sits: well off the shape, further than "just off" reaches. Without this, an
 * end picked up there and moved along would be over nothing, and so would one carried from there up to the
 * outline, across the strip between the name and the picture. The name is part of its shape for a dragged end
 * as it is for a click.
 *
 * Measured on the level connectors attach at, where the line's end and its handle are: in the 3D view the
 * pointer's ray meets the layer below that level somewhere else, and an end placed by that would not be level
 * with the pointer that holds its handle.
 *
 * Under the shape the ground starts at its outline: the south side's own point at that place along it. The
 * band runs as far to each side as the name or the shape does, whichever is wider (past the end of a short
 * name the line starts on the outline again, and the end must not be dropped on the way there), and a few
 * pixels more. Out there, beside the shape, it starts level with the shape's southernmost point: next to a
 * shape is not under it.
 */
function underName(doc: ArchDocument, ray: Ray3, options: LandingOptions): UnderName | null {
  const { accept, otherId } = options
  let best: UnderName | null = null
  for (const node of visibleNodes(doc)) {
    if (node.id === otherId || !accept(node)) continue
    const under = underNameOf(doc, ray, node, options)
    // Between two names the nearer has the end, as between two outlines. On a tie the later shape wins: it is drawn on top.
    if (under && (!best || under.away <= best.away)) best = under
  }
  return best
}

/**
 * `underName` for one shape: where the pointer is under it, or null when it is not (or the shape has no name there).
 *
 * The readable name of the shape counts as its name does (`LandingOptions.readableName`): on it, and as far
 * round it as the catch outside a shape reaches. It is the name a person sees where the small one cannot be
 * read, it stands out past the small name's room, and the south dot stands under it: the way to that dot
 * leads over it.
 */
function underNameOf(
  doc: ArchDocument,
  ray: Ray3,
  node: NodeItem,
  options: Pick<LandingOptions, 'scaleAt' | 'readableName'>,
): UnderName | null {
  const name = nameOnStage(node, ROUTE_METRICS.captionClear)
  const fromReadable = options.readableName?.(node, ray) ?? Infinity
  const onReadable = fromReadable <= ATTACH_PX.outside
  if (!name && !onReadable) return null
  // The shape as it stands: its name lies level under the south of the stage, however the shape is rotated.
  const outline = standingOutline(node)
  if (outline.length < 3) return null
  const point = onPlane(ray, edgeAttachY(doc, node))
  if (!point) return null
  const scale = options.scaleAt(point)
  const margin = ATTACH_PX.outside * scale
  const level = intoName({ middle: node.position }, point)
  let west = Infinity
  let east = -Infinity
  let south = -Infinity
  for (const p of outline) {
    west = Math.min(west, p.x)
    east = Math.max(east, p.x)
    south = Math.max(south, p.z)
  }
  const top = level.x >= west && level.x <= east ? anchorOnSide(outline, 's', level).point.z : south
  if (level.z < top) return null
  // How far the pointer is south, west or east of the small name's room, which is as wide as the shape at least.
  const fromRoom = name
    ? Math.max(0, level.z - name.bottom, Math.min(west, -name.halfWidth) - level.x, level.x - Math.max(east, name.halfWidth))
    : Infinity
  const inRoom = fromRoom <= margin
  if (!inRoom && !onReadable) return null
  const away = Math.min(inRoom ? fromRoom / scale : Infinity, fromReadable)
  return { node, local: unrotateLocal(node, level.x, level.z), scale, away, onName: !name || !inRoom || level.z >= name.top }
}

/**
 * The landing for a pointer under a shape with its name underneath: the side the name lies under, the south of
 * the stage, level with the pointer.
 */
function southSide(under: UnderName, snap: boolean, wall?: AttachOptions['wall']): Landing | null {
  const attachment = attachmentOnSide(under.node, NAME_SIDE, under.local, { snap, scale: under.scale, wall })
  return attachment.side === 'auto' ? null : { node: under.node, attachment }
}

/**
 * True when a ray is at `first` before it is at `then`: two points of it seen from above, in a shape's own
 * frame. Never from straight above, where the ray is one point.
 */
function passesFirst(ray: Ray3, node: NodeItem, first: Vec2, then: Vec2): boolean {
  const d = unrotateLocal(node, ray.direction.x, ray.direction.z)
  return (then.x - first.x) * d.x + (then.z - first.z) * d.z > 0
}

/* ------------------------------------------------- an end on the far side of its shape */

/**
 * Where an end goes that sits on a wall at the back of its shape, as the pointer moves along that wall.
 *
 * Such an end is seen through the shape: its handle is drawn over the top face, or over the wall in front, and
 * what the pointer is on there (`findLanding`) is another part of the shape altogether. So for as long as the
 * pointer stays on the line the end runs along, the end follows it on the wall at the back: the point of that
 * wall under the pointer, when the dot it would get there (at the height connectors attach at, `attachY`) is
 * within `SLIDE_REACH_PX` of the pointer on screen. Null once the pointer is off that line; from straight
 * above no wall is seen, so always null there.
 */
export function findSlide(
  doc: ArchDocument,
  ray: Ray3,
  node: NodeItem,
  attachY: number,
  options: Pick<LandingOptions, 'snap' | 'scaleAt' | 'current'>,
): Landing | null {
  let best: { local: Vec2; pixels: number; scale: number } | null = null
  for (const local of rayExits(ray, node, nodeBaseY(doc, node))) {
    const turned = rotateLocal(node, local.x, local.z)
    const dot = { x: node.position.x + turned.x, y: attachY, z: node.position.z + turned.z }
    const scale = options.scaleAt(dot)
    const pixels = rayDistance(ray, dot) / scale
    if (pixels <= SLIDE_REACH_PX && (!best || pixels < best.pixels)) best = { local, pixels, scale }
  }
  if (!best) return null
  const keep = sideToKeep(options.current, node)
  const attachment = attachmentAtLocal(node, best.local, { snap: options.snap, scale: best.scale, keep })
  return attachment.side === 'auto' ? null : { node, attachment }
}

import { outlineExit } from '../../geometry/outline'
import { footprintBounds, rectsIntersect, rotateLocal, unrotateLocal } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { NodeItem, Vec2 } from '../../model/types'
import { nameRoom } from '../nodes/labelLayout'
import { outlineOf } from './footprint'

/**
 * Geometry of the connection dots: where they sit on a shape and where a connector preview should leave a
 * shape. Pure functions of the shape.
 */

export type DotSide = 'n' | 'e' | 's' | 'w'

export const DOT_SIDES: readonly DotSide[] = ['n', 'e', 's', 'w']

/* Dots keep a constant size on screen: all of these are in screen pixels. */

/**
 * How far outside the middle of a side a dot sits. A selected shape has a resize handle on the outline at that
 * very spot, which grabs up to 8 px around it (handles/metrics.ts). At 14 the two read as separate things and
 * the handle keeps its whole visible square to itself, however generous the dot's own grab area is.
 */
export const DOT_OFFSET_PX = 14
export const DOT_RADIUS_PX = 4.5
/** How close to a dot's centre the pointer grabs it: generous, so it is easy to hit. Fingers get more. */
export const DOT_GRAB_PX = 10
export const DOT_GRAB_PX_COARSE = 16
/** While the pointer stays this close to a shape its dots stay up, so the pointer can travel from shape to dot. */
export const DOT_REACH_PX = DOT_OFFSET_PX + DOT_GRAB_PX_COARSE + 4

/**
 * Up to this height (world units) a shape's dots stand round its top face. A taller shape stands as walls before
 * the eye and a connector leaves it near its foot, so the dots of the sides that are seen stand at the foot of
 * the wall (view/dotPlacement.ts). A cloud's height, the tallest of the kinds that lie as slabs: no flat shape
 * and no box changes at its catalogue size.
 */
export const DOTS_AT_TOP_UP_TO = 32

/** True for a shape that stands taller than its dots stay round its top for. */
export function standsTall(node: NodeItem): boolean {
  return node.size.height > DOTS_AT_TOP_UP_TO
}

/** Outward direction of each side in the footprint's own (unrotated) frame. */
const OUTWARD: Record<DotSide, Vec2> = {
  n: { x: 0, z: -1 },
  e: { x: 1, z: 0 },
  s: { x: 0, z: 1 },
  w: { x: -1, z: 0 },
}

export interface SideAnchor {
  /**
   * The middle of the side, on the shape's outline, on its layer plane. For the south side of a shape that has
   * its name underneath: the spot just below the name (see `belowName`).
   */
  point: Vec2
  /** Unit vector pointing away from the shape there. */
  normal: Vec2
  /** True when the point is below the name written under the shape, on the sheet, rather than on its outline. */
  belowName: boolean
}

/**
 * The middle of a side on the shape's real silhouette (the tip of a diamond, the slanted edge of a
 * parallelogram, a lobe of a cloud, the outline around a piece of artwork), so a dot never floats away from a
 * shape that is not a rectangle.
 *
 * A shape with its name underneath is the exception on its south side: there the spot is just below the name,
 * which is where a connector that leaves southward starts (geometry/routing.ts keeps the name clear). A dot on
 * the outline would sit on the name, and a click meant for the name would add a shape instead of selecting.
 */
export function sideAnchor(node: NodeItem, side: DotSide): SideAnchor {
  const out = OUTWARD[side]
  const exit = outlineExit(outlineOf(node), out.x, out.z)
  const room = side === 's' ? nameRoom(node) : null
  const belowName = room !== null && room.bottom > exit.z
  const offset = rotateLocal(node, exit.x, belowName ? room.bottom : exit.z)
  return {
    point: { x: node.position.x + offset.x, z: node.position.z + offset.z },
    normal: rotateLocal(node, out.x, out.z),
    belowName,
  }
}

/** How far a south side must face down the screen for a name under the shape to be under that side: about 11°. */
const FACES_DOWN = 0.2

/**
 * Where the south dot stands when its shape's readable name stands under the shape (the names of the stage: a
 * name too small to read is drawn once more at a readable size, facing the screen): DOT_OFFSET_PX under the
 * middle of the foot of that name's box. Under the small name's block, where it stands otherwise, it would lie
 * in the readable name. The box and the answer are in pixels of the stage, y down.
 *
 * `south` is the way the south side faces as it is seen (pixels, y down). The name is under the SHAPE as seen,
 * so it is under the south side only while that side faces down the screen: for a shape turned on its sheet or
 * seen from behind in the 3D view the dot stays where it is. Null where it stays: no such name, or a south
 * side that faces sideways or away.
 */
export function dotUnderName(
  box: { x: number; y: number; width: number; height: number } | null,
  south: { x: number; y: number },
): { x: number; y: number } | null {
  if (!box || !(south.y > FACES_DOWN * Math.hypot(south.x, south.y))) return null
  return { x: box.x + box.width / 2, y: box.y + box.height + DOT_OFFSET_PX }
}

/** The point on a shape's outline that faces a point on its layer plane (the shape's centre when they coincide). */
export function outlineToward(node: NodeItem, toward: Vec2): Vec2 {
  const local = unrotateLocal(node, toward.x - node.position.x, toward.z - node.position.z)
  const exit = outlineExit(outlineOf(node), local.x, local.z)
  const offset = rotateLocal(node, exit.x, exit.z)
  return { x: node.position.x + offset.x, z: node.position.z + offset.z }
}

function shrink(r: Rect2, by: number): Rect2 {
  return { minX: r.minX + by, maxX: r.maxX - by, minZ: r.minZ + by, maxZ: r.maxZ - by }
}

/** True when a same-sized shape centred at `at` would overlap the source it is being connected to. */
export function overlapsSource(source: NodeItem, at: Vec2): boolean {
  return rectsIntersect(footprintBounds(source), shrink(footprintBounds({ ...source, position: at }), 1))
}

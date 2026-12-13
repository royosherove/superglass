import { outlineExit, standingOutline } from '../../geometry/outline'
import { facedOnStage } from '../../geometry/stageSides'
import { footprintBounds, rectsIntersect, rotateLocal } from '../../model/geometry'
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

/** Outward direction of each side: the four dots stand north, east, south and west of the shape as it stands on the stage. */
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
  /** Unit vector pointing away from the shape there, along the stage: the way a connector leaves that side. */
  normal: Vec2
  /**
   * The way the outline itself faces there. It is `normal` on a shape that is not rotated; the wall of a rotated
   * shape slants away from the side, and which wall the eye sees is asked of this.
   */
  faces: Vec2
  /** True when the point is below the name written under the shape, on the sheet, rather than on its outline. */
  belowName: boolean
  /**
   * How many times DOT_OFFSET_PX the dot stands out along `normal`: 1, and more where the outline of a rotated
   * shape slants away from the side there, so that the dot is as clear of the slanted edge as of a square one.
   */
  standOff: number
}

/** A dot never stands further out than this many times DOT_OFFSET_PX, however flat the outline slants away from its side. */
const MOST_STAND_OFF = 2

/**
 * The way an outline faces at `at`, a point of it: square to the edge through the point, out of the shape; at a
 * corner, between its two edges. `out` where no edge passes through the point.
 */
function facingAt(outline: readonly Vec2[], at: Vec2, out: Vec2): Vec2 {
  let x = 0
  let z = 0
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 1e-9) continue
    const off = Math.abs((at.x - a.x) * (b.z - a.z) - (at.z - a.z) * (b.x - a.x)) / length
    const along = ((at.x - a.x) * (b.x - a.x) + (at.z - a.z) * (b.z - a.z)) / (length * length)
    if (off > 1e-6 || along < -1e-6 || along > 1 + 1e-6) continue
    // Outlines run clockwise as seen from above (geometry/outline.ts): out of the shape is to the left of an edge.
    x += (b.z - a.z) / length
    z -= (b.x - a.x) / length
  }
  const size = Math.hypot(x, z)
  return size > 1e-9 ? { x: x / size, z: z / size } : out
}

/**
 * The middle of a side on the shape's real silhouette (the tip of a diamond, the slanted edge of a
 * parallelogram, a lobe of a cloud, the outline around a piece of artwork), so a dot never floats away from a
 * shape that is not a rectangle.
 *
 * A shape with its name underneath is the exception on its south side: there the spot is just below the name,
 * which is where a connector that leaves southward starts (geometry/routing.ts keeps the name clear). A dot on
 * the outline would sit on the name, and a click meant for the name would add a shape instead of selecting.
 * The name still turns with a rotated shape, so there the exception is the side its own south has come to face.
 */
export function sideAnchor(node: NodeItem, side: DotSide): SideAnchor {
  const out = OUTWARD[side]
  const normal = { x: out.x, z: out.z }
  const own = outlineOf(node)
  const standing = standingOutline(node, own)
  const exit = outlineExit(standing, out.x, out.z)
  const room = side === facedOnStage(node, 's') ? nameRoom(node) : null
  if (room !== null) {
    // The name lies under the shape's own south side: of a shape that is not rotated, the side that was just asked.
    const south = standing === own ? exit : outlineExit(own, 0, 1)
    if (room.bottom > south.z) {
      const under = rotateLocal(node, south.x, room.bottom)
      return { point: { x: node.position.x + under.x, z: node.position.z + under.z }, normal, faces: rotateLocal(node, 0, 1), belowName: true, standOff: 1 }
    }
  }
  // A shape that is not rotated keeps its dots where they always stood, on a diamond's tip too.
  const faces = standing === own ? normal : facingAt(standing, exit, out)
  const standOff = Math.min(MOST_STAND_OFF, 1 / Math.max(faces.x * out.x + faces.z * out.z, 1e-9))
  return { point: { x: node.position.x + exit.x, z: node.position.z + exit.z }, normal, faces, belowName: false, standOff }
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
  const exit = outlineExit(standingOutline(node, outlineOf(node)), toward.x - node.position.x, toward.z - node.position.z)
  return { x: node.position.x + exit.x, z: node.position.z + exit.z }
}

function shrink(r: Rect2, by: number): Rect2 {
  return { minX: r.minX + by, maxX: r.maxX - by, minZ: r.minZ + by, maxZ: r.maxZ - by }
}

/** True when a same-sized shape centred at `at` would overlap the source it is being connected to. */
export function overlapsSource(source: NodeItem, at: Vec2): boolean {
  return rectsIntersect(footprintBounds(source), shrink(footprintBounds({ ...source, position: at }), 1))
}

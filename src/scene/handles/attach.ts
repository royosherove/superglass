import { anchorOnSide, nearestAnchor, pointInOutline, sideAnchor, standingOutline } from '../../geometry/outline'
import type { CompassSide, NearestAnchor } from '../../geometry/outline'
import { END_RISE_BOUNDS, rotateLocal } from '../../model/geometry'
import type { EdgeEnd, NodeItem, Vec2 } from '../../model/types'
import { DOT_SIDES, hasTallWalls } from '../interaction/dots'
import { MIDDLE_PART } from './metrics'

/**
 * Where a connector's end attaches when it is let go at a point of a shape (ARCHITECTURE.md 4.14).
 *
 *   over its middle             wherever suits the route best: `{ side: 'auto' }`
 *   anywhere else on the shape  on the outline beside the point, and it stays there: `{ side, offset }`
 *   close to the middle of a side, along the outline   on that middle, where the side's dot points: `{ side, offset: 0 }`
 *   close to an end of the side it would stand on      on that end, a corner of the shape: `{ side, offset: -1 }` or `1`
 *   through a wall of a shape that stands tall (the 3D view)   on that side, at that height too: `{ side, offset, rise }`,
 *                               the share of the shape's height; close to the foot (0), the middle (0.5) or the
 *                               top (1) of the wall, on it
 *   on the top face of such a shape, off its middle            on the side beside the point, at the top: `rise: 1`
 *
 * The sides are sides of the stage (north is the top of the page), read on the outline of the shape as it stands
 * (`standingOutline`): a shape that is rotated is met where its outline now is, and its ends keep their sides.
 *
 * One rule for every way of putting an end somewhere: dragging the handle on the end of a selected connector
 * (edgeDrags.ts) and dropping a new connector pulled out of a connection dot (the interaction module). Pure: it
 * works from the shape and a point, so it is the same in both views and can be tested without a scene.
 */
export type Attachment =
  | { side: 'auto' }
  | {
      side: CompassSide
      offset: number
      /**
       * How high on the shape the end stands, as `EdgeEnd.rise` says it: a share of the shape's height, and 0 for
       * the foot of the wall. Left out where the pointer says nothing of a height.
       */
      rise?: number
    }

/**
 * The rule's distances, in screen pixels: what counts as "near" must feel the same at every zoom, so none of
 * these are world units (see `scale` in `AttachOptions`).
 */
export const ATTACH_PX = {
  /**
   * Outside the shape, this close to its outline still catches the edge: the pointer may wobble off it, and a
   * rounded corner is caught from as far outside its arc as a straight side is. Two shapes that stand close
   * keep empty stage between them.
   */
  outside: 12,
  /**
   * An end that would stand nearer than this to the middle of a side, along the outline, stands on the middle.
   * Less than 5 mm off the point (16 to 25 px by the screen), so an end let go that far off on purpose stays there.
   * An end of the side it would stand on holds it from as near.
   */
  middle: 12,
} as const

/**
 * On a side that is short on screen the snap would swallow it whole: the middle never takes more than this share
 * of half a side each way (15 per cent of the side), and each end as much of it, so between them the side stays
 * free. There the dot itself is what holds.
 */
const MIDDLE_SHARE = 0.3

export interface AttachOptions {
  /** Snap to the middle of a side when close to it. Off while Mod is held: the end stays exactly where it is put. */
  snap: boolean
  /**
   * World units per screen pixel at the shape (`worldPerPixel` in screenSpace.ts, or `pixelScale` in pointer.ts).
   * Leave it out where there is no camera: a pixel is then one world unit, as at 100% zoom.
   */
  scale?: number
  /**
   * The side the end is on now, when it is being moved along its own shape. It stays on that side wherever that
   * side is as near as any other: at a corner, and anywhere on a round shape, where one point of the outline
   * belongs to two sides and only the way the connector leaves it differs.
   */
  keep?: CompassSide
  /**
   * The wall of the shape that the pointer meets (the 3D view): how high over the base of the shape it meets
   * it (on the top face of the shape, at the top), how high over the base an end without a rise meets the shape
   * (`endAttachY`), and the world units that one screen pixel covers up the wall, which is seen shorter than it
   * stands from a camera above it. Left out where the pointer says nothing of a height.
   */
  wall?: { height: number; foot: number; scale: number }
}

/** A side counts as "as near" when it is within this many pixels of the nearest one. */
const KEEP_PX = 1

/** Positions along a side and up a wall are kept to a thousandth: fine enough to be invisible, tidy in a file. */
function toThousandth(share: number): number {
  return Math.round(share * 1000) / 1000 + 0
}

/** `nearestAnchor`, staying on the side the end is on when that side is as near as the nearest. */
function nearestKeeping(outline: readonly Vec2[], p: Vec2, keep: CompassSide | undefined, slack: number): NearestAnchor {
  const near = nearestAnchor(outline, p)
  if (!keep || keep === near.side) return near
  const kept = anchorOnSide(outline, keep, p)
  return kept.distance <= near.distance + slack ? kept : near
}

/** How wide and how deep an outline is. */
function extentOf(outline: readonly Vec2[]): { width: number; depth: number } {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of outline) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minZ = Math.min(minZ, p.z)
    maxZ = Math.max(maxZ, p.z)
  }
  return { width: maxX - minX, depth: maxZ - minZ }
}

/** World units for one screen pixel, as the caller gave it; one unit where it gave none that can be used. */
function scaleOf(options: AttachOptions): number {
  return options.scale !== undefined && options.scale > 0 ? options.scale : 1
}

/** How long a side of an outline of this extent is. */
function sideLength(side: CompassSide, extent: { width: number; depth: number }): number {
  return side === 'n' || side === 's' ? extent.width : extent.depth
}

/**
 * How close to a place that holds an end, along a side or up a wall of this length, an end snaps to it (world
 * units; `scale` is the world units of one pixel along it).
 */
function holdReach(length: number, scale: number): number {
  return Math.min(ATTACH_PX.middle * scale, (MIDDLE_SHARE * length) / 2)
}

/** The foot of a wall as a rise: where an end without one meets its shape. An end there is written without a rise. */
const FOOT = END_RISE_BOUNDS.least
/** The middle of a wall as a rise. */
const HALF_WAY_UP = 0.5
/**
 * The three heights of a wall that hold an end let go close to them, as rises, from the foot up. One list for
 * the rule (`riseOnWall`) and for whoever shows the places (interaction/wallPlaces.ts).
 */
export const WALL_RISES = [FOOT, HALF_WAY_UP, END_RISE_BOUNDS.most] as const

/** The middle of a side as an offset: where its connection dot points. */
const MIDDLE = 0
/** The two ends of a side as offsets: corners of the shape. */
const SIDE_ENDS = [-1, 1] as const
/**
 * The three places across a side that hold an end let go close to them, as offsets, in the order they stand
 * along it. One list for the rule (`holdNear`) and for whoever shows the places.
 */
export const SIDE_HOLDS = [SIDE_ENDS[0], MIDDLE, SIDE_ENDS[1]] as const

/**
 * The rise of an end let go where the pointer meets a wall of a shape that stands tall (`hasTallWalls`): the
 * share of the shape's height at which it meets it, never over the top, and the foot from where an end without
 * a rise meets the shape down. With the snap on, the foot, the middle and the top of the wall hold an end let
 * go close to them, the nearest where two reach, as the middle and the ends of a side do (`holdReach`).
 * Undefined where the pointer says nothing of a height: off a wall, and on a shape that does not stand tall.
 */
function riseOnWall(node: NodeItem, options: AttachOptions): number | undefined {
  const { wall } = options
  if (!wall || !hasTallWalls(node)) return undefined
  if (wall.height <= wall.foot) return FOOT
  const tall = node.size.height
  if (options.snap) {
    const reach = holdReach(tall, wall.scale)
    let best: { rise: number; distance: number } | null = null
    for (const rise of WALL_RISES) {
      const distance = Math.abs(wall.height - (rise === FOOT ? wall.foot : rise * tall))
      if (distance < reach && (!best || distance < best.distance)) best = { rise, distance }
    }
    if (best) return best.rise
  }
  return Math.min(END_RISE_BOUNDS.most, toThousandth(wall.height / tall))
}

/** A place on a side with the rise that the wall under the pointer gives it, where it gives one. */
function atRise(node: NodeItem, place: Hold, options: AttachOptions): Hold {
  const rise = riseOnWall(node, options)
  return rise === undefined ? place : { ...place, rise }
}

/**
 * The side, among `sides`, whose middle takes an end that would stand at `place` (a point of the outline): the
 * one whose middle is nearer to that place than the snap reaches, the nearest where two are. The middle of a
 * side is where its connection dot points (a tip, on a diamond), so the tip holds from both slopes.
 */
function middleNear(outline: readonly Vec2[], place: Vec2, sides: readonly CompassSide[], scale: number): CompassSide | null {
  const extent = extentOf(outline)
  let best: { side: CompassSide; distance: number } | null = null
  for (const side of sides) {
    const middle = sideAnchor(outline, side, MIDDLE)
    const distance = Math.hypot(place.x - middle.x, place.z - middle.z)
    if (distance < holdReach(sideLength(side, extent), scale) && (!best || distance < best.distance)) best = { side, distance }
  }
  return best?.side ?? null
}

/** An attachment to a place of a side: where it holds an end let go close to it, its middle (0) or one of its ends (-1, 1). */
type Hold = Exclude<Attachment, { side: 'auto' }>

/**
 * The end of a side that takes an end that would stand at `place`: an end of the side it would stand on, nearer
 * to that place than the snap reaches. An end of `keep`, the side it is on now, is asked first: at a corner two
 * sides end, and there it stays on its own.
 */
function endNear(outline: readonly Vec2[], place: NearestAnchor, keep: CompassSide | undefined, scale: number): Hold | null {
  const extent = extentOf(outline)
  for (const side of keep && keep !== place.side ? [keep, place.side] : [place.side]) {
    for (const offset of SIDE_ENDS) {
      const end = sideAnchor(outline, side, offset)
      if (Math.hypot(place.point.x - end.x, place.point.z - end.z) < holdReach(sideLength(side, extent), scale)) return { side, offset }
    }
  }
  return null
}

/**
 * The place that holds an end that would stand at `place`: the middle of a side among `sides`, or else an end of
 * its own side. Where both are within reach (the end of a side of a round shape lies beside the tip of the next)
 * the middle has it: a dot points there.
 */
function holdNear(outline: readonly Vec2[], place: NearestAnchor, sides: readonly CompassSide[], keep: CompassSide | undefined, scale: number): Hold | null {
  const middle = middleNear(outline, place.point, sides, scale)
  return middle ? { side: middle, offset: MIDDLE } : endNear(outline, place, keep, scale)
}

/**
 * True for a point over the middle of a shape: inside its outline shrunk to `MIDDLE_PART` about the shape's own
 * centre. A share of the shape and not a number of pixels, so there is a middle at every zoom.
 */
function overMiddle(outline: readonly Vec2[], local: Vec2): boolean {
  return pointInOutline(outline, { x: local.x / MIDDLE_PART, z: local.z / MIDDLE_PART })
}

/** The rule for a point given from the shape's centre, along the stage. */
function attachmentFromCentre(node: NodeItem, at: Vec2, options: AttachOptions): Attachment {
  const outline = standingOutline(node)
  if (outline.length < 3 || overMiddle(outline, at)) return { side: 'auto' }
  const scale = scaleOf(options)
  const place = nearestKeeping(outline, at, options.keep, KEEP_PX * scale)
  const held = options.snap ? holdNear(outline, place, DOT_SIDES, options.keep, scale) : null
  return atRise(node, held ?? { side: place.side, offset: toThousandth(place.offset) }, options)
}

/**
 * The rule for a point given in the shape's own frame (footprint-local: centred, unrotated), for callers that
 * already have it there: where the pointer's ray meets a shape is found in that frame.
 */
export function attachmentAtLocal(node: NodeItem, local: Vec2, options: AttachOptions): Attachment {
  return attachmentFromCentre(node, rotateLocal(node, local.x, local.z), options)
}

/**
 * The attachment to one given side for a point in the shape's own frame: that side, at the place along it that
 * is level with the point, or its middle or one of its ends when the point is close to it and `snap` is on. For
 * where the side is known and only the place along it is asked: the pointer on the name written under a shape
 * means its south side (`underName` in dropTarget.ts).
 */
export function attachmentOnSide(node: NodeItem, side: CompassSide, local: Vec2, options: AttachOptions): Attachment {
  const outline = standingOutline(node)
  if (outline.length < 3) return { side: 'auto' }
  const place = anchorOnSide(outline, side, rotateLocal(node, local.x, local.z))
  const held = options.snap ? holdNear(outline, place, [side], undefined, scaleOf(options)) : null
  return atRise(node, held ?? { side, offset: toThousandth(place.offset) }, options)
}

/**
 * Where an end let go at `worldPoint` (a point of the layer plane: only x and z are read) attaches to `node`:
 * on the side nearest to the point at that position along it, or automatically when the point is over the
 * middle of the shape. A point outside the shape attaches to the nearest edge; whether it is close enough to
 * count at all is the caller's business.
 */
export function attachmentAt(node: NodeItem, worldPoint: { x: number; z: number }, options: AttachOptions): Attachment {
  return attachmentFromCentre(node, { x: worldPoint.x - node.position.x, z: worldPoint.z - node.position.z }, options)
}

/**
 * The rise that an attachment says for its end: the one of the wall it was let go on, and the foot on the
 * middle of a side where no wall says one, which is where the dot of that side holds an end. Undefined where
 * it says nothing of a height.
 */
function riseSaid(attachment: Attachment): number | undefined {
  if (attachment.side === 'auto') return undefined
  return attachment.rise ?? (attachment.offset === MIDDLE ? FOOT : undefined)
}

/** True for an attachment that puts its end on the dot of a side: on the middle of the side, at the foot. */
export function standsOnDot(attachment: Attachment): attachment is Hold {
  return attachment.side !== 'auto' && attachment.offset === MIDDLE && riseSaid(attachment) === FOOT
}

/**
 * The connector end that an attachment to `node` makes. `offset` and `rise` are always spelled out, so a patch
 * clears an old one. The rise is the one the attachment says, and none at the foot. Where the attachment says
 * nothing of a height, an end that was on this shape before (`had`) keeps the rise it had.
 */
export function endFor(node: NodeItem, attachment: Attachment, had?: EdgeEnd): EdgeEnd {
  const said = riseSaid(attachment)
  const kept = had?.nodeId === node.id ? had.rise : undefined
  const rise = said === undefined ? kept : said > FOOT ? said : undefined
  return attachment.side === 'auto'
    ? { nodeId: node.id, side: 'auto', offset: undefined, rise }
    : { nodeId: node.id, side: attachment.side, offset: attachment.offset, rise }
}

/** True when two ends say the same rise: an end that says none stands at the foot. */
export function sameRise(a: Pick<EdgeEnd, 'rise'>, b: Pick<EdgeEnd, 'rise'>, slack = 1e-6): boolean {
  return Math.abs((a.rise ?? FOOT) - (b.rise ?? FOOT)) <= slack
}

/** True when two ends attach at the same place of the same shape, at the same height. */
export function sameEnd(a: EdgeEnd, b: EdgeEnd): boolean {
  if (a.nodeId !== b.nodeId || a.side !== b.side || !sameRise(a, b)) return false
  if (a.offset === undefined || b.offset === undefined) return a.offset === b.offset
  return Math.abs(a.offset - b.offset) < 1e-6
}

/** The point of the layer plane where a side of a shape is met `offset` along it (`sideAnchor`, in world x / z). */
export function attachmentPoint(node: NodeItem, side: CompassSide, offset: number): Vec2 {
  const p = sideAnchor(standingOutline(node), side, offset)
  return { x: node.position.x + p.x, z: node.position.z + p.z }
}

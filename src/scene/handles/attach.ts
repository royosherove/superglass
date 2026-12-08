import { clampOffset, nearestAnchor, nodeFootprint, pointInOutline, sideAnchor } from '../../geometry/outline'
import type { CompassSide, NearestAnchor } from '../../geometry/outline'
import { rotateLocal, unrotateLocal } from '../../model/geometry'
import type { EdgeEnd, NodeItem, Vec2 } from '../../model/types'
import { DOT_SIDES } from '../interaction/dots'
import { MIDDLE_PART } from './metrics'

/**
 * Where a connector's end attaches when it is let go at a point of a shape (ARCHITECTURE.md 4.14).
 *
 *   over its middle             wherever suits the route best: `{ side: 'auto' }`
 *   anywhere else on the shape  on the outline beside the point, and it stays there: `{ side, offset }`
 *   close to the middle of a side, along the outline   on that middle, where the side's dot points: `{ side, offset: 0 }`
 *   close to an end of the side it would stand on      on that end, a corner of the shape: `{ side, offset: -1 }` or `1`
 *
 * One rule for every way of putting an end somewhere: dragging the handle on the end of a selected connector
 * (edgeDrags.ts) and dropping a new connector pulled out of a connection dot (the interaction module). Pure: it
 * works from the shape and a point, so it is the same in both views and can be tested without a scene.
 */
export type Attachment = { side: 'auto' } | { side: CompassSide; offset: number }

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
}

/** A side counts as "as near" when it is within this many pixels of the nearest one. */
const KEEP_PX = 1

/** Positions along a side are kept to a thousandth: fine enough to be invisible, tidy in a file. */
function tidyOffset(offset: number): number {
  return Math.round(offset * 1000) / 1000 + 0
}

/** The attachment point of one given side that is nearest to `p`: what `nearestAnchor` weighs for each side. */
export function anchorOnSide(outline: readonly Vec2[], side: CompassSide, p: Vec2): NearestAnchor {
  const alongSide = side === 'n' || side === 's'
  const along = alongSide ? p.x : p.z
  // The far end of that half of the side, as `sideAnchor` places it: positions along the side run evenly up to it.
  const end = sideAnchor(outline, side, along >= 0 ? 1 : -1)
  const reach = Math.abs(alongSide ? end.x : end.z)
  const offset = reach > 1e-9 ? clampOffset(along / reach) : 0
  const point = sideAnchor(outline, side, offset)
  return { side, offset, point, distance: Math.hypot(p.x - point.x, p.z - point.z) }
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

/** How close to the middle of a side or to one of its ends, along the outline, an end snaps to it (world units). */
function holdReach(side: CompassSide, extent: { width: number; depth: number }, scale: number): number {
  const alongSide = side === 'n' || side === 's'
  return Math.min(ATTACH_PX.middle * scale, (MIDDLE_SHARE * (alongSide ? extent.width : extent.depth)) / 2)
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
    const middle = sideAnchor(outline, side, 0)
    const distance = Math.hypot(place.x - middle.x, place.z - middle.z)
    if (distance < holdReach(side, extent, scale) && (!best || distance < best.distance)) best = { side, distance }
  }
  return best?.side ?? null
}

/** An attachment to a place of a side that holds an end let go close to it: its middle (0) or one of its ends (-1, 1). */
type Hold = Exclude<Attachment, { side: 'auto' }>

/**
 * The end of a side that takes an end that would stand at `place`: an end of the side it would stand on, nearer
 * to that place than the snap reaches. An end of `keep`, the side it is on now, is asked first: at a corner two
 * sides end, and there it stays on its own.
 */
function endNear(outline: readonly Vec2[], place: NearestAnchor, keep: CompassSide | undefined, scale: number): Hold | null {
  const extent = extentOf(outline)
  for (const side of keep && keep !== place.side ? [keep, place.side] : [place.side]) {
    for (const offset of [-1, 1]) {
      const end = sideAnchor(outline, side, offset)
      if (Math.hypot(place.point.x - end.x, place.point.z - end.z) < holdReach(side, extent, scale)) return { side, offset }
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
  return middle ? { side: middle, offset: 0 } : endNear(outline, place, keep, scale)
}

/**
 * True for a point over the middle of a shape: inside its outline shrunk to `MIDDLE_PART` about the shape's own
 * centre. A share of the shape and not a number of pixels, so there is a middle at every zoom.
 */
function overMiddle(outline: readonly Vec2[], local: Vec2): boolean {
  return pointInOutline(outline, { x: local.x / MIDDLE_PART, z: local.z / MIDDLE_PART })
}

/**
 * The rule for a point given in the shape's own frame (footprint-local: centred, unrotated), for callers that
 * already have it there.
 */
export function attachmentAtLocal(node: NodeItem, local: Vec2, options: AttachOptions): Attachment {
  const outline = nodeFootprint(node)
  if (outline.length < 3 || overMiddle(outline, local)) return { side: 'auto' }
  const scale = scaleOf(options)
  const place = nearestKeeping(outline, local, options.keep, KEEP_PX * scale)
  const held = options.snap ? holdNear(outline, place, DOT_SIDES, options.keep, scale) : null
  return held ?? { side: place.side, offset: tidyOffset(place.offset) }
}

/**
 * The attachment to one given side for a point in the shape's own frame: that side, at the place along it that
 * is level with the point, or its middle or one of its ends when the point is close to it and `snap` is on. For
 * where the side is known and only the place along it is asked: the pointer on the name written under a shape
 * means its south side (`underName` in dropTarget.ts).
 */
export function attachmentOnSide(node: NodeItem, side: CompassSide, local: Vec2, options: AttachOptions): Attachment {
  const outline = nodeFootprint(node)
  if (outline.length < 3) return { side: 'auto' }
  const place = anchorOnSide(outline, side, local)
  const held = options.snap ? holdNear(outline, place, [side], undefined, scaleOf(options)) : null
  return held ?? { side, offset: tidyOffset(place.offset) }
}

/**
 * Where an end let go at `worldPoint` (a point of the layer plane: only x and z are read) attaches to `node`:
 * on the side nearest to the point at that position along it, or automatically when the point is over the
 * middle of the shape. A point outside the shape attaches to the nearest edge; whether it is close enough to
 * count at all is the caller's business.
 */
export function attachmentAt(node: NodeItem, worldPoint: { x: number; z: number }, options: AttachOptions): Attachment {
  const local = unrotateLocal(node, worldPoint.x - node.position.x, worldPoint.z - node.position.z)
  return attachmentAtLocal(node, local, options)
}

/** The connector end that an attachment to `node` makes. `offset` is always spelled out, so a patch clears an old one. */
export function endFor(node: NodeItem, attachment: Attachment): EdgeEnd {
  return attachment.side === 'auto'
    ? { nodeId: node.id, side: 'auto', offset: undefined }
    : { nodeId: node.id, side: attachment.side, offset: attachment.offset }
}

/** True when two ends attach at the same place of the same shape. */
export function sameEnd(a: EdgeEnd, b: EdgeEnd): boolean {
  if (a.nodeId !== b.nodeId || a.side !== b.side) return false
  if (a.offset === undefined || b.offset === undefined) return a.offset === b.offset
  return Math.abs(a.offset - b.offset) < 1e-6
}

/** The point of the layer plane where a side of a shape is met `offset` along it (`sideAnchor`, in world x / z). */
export function attachmentPoint(node: NodeItem, side: CompassSide, offset: number): Vec2 {
  const p = sideAnchor(nodeFootprint(node), side, offset)
  const turned = rotateLocal(node, p.x, p.z)
  return { x: node.position.x + turned.x, z: node.position.z + turned.z }
}

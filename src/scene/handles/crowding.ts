import type { Rect2 } from '../../model/geometry'
import type { Vec2, Vec3 } from '../../model/types'
import { bridge } from '../bridge'
import {
  CORNER_SIZE,
  END_SIZE,
  GIZMO_OUTSET,
  INSIDE_PAD,
  MIN_ACROSS_FOR_SIDE_HANDLE,
  MIN_SIDE_FOR_CORNERS,
  MIN_SIDE_FOR_SIDE_HANDLE,
  SIDE_SIZE,
} from './metrics'
import { screenLength, worldPerPixel } from './screenSpace'
import type { ViewInfo } from './screenSpace'

/**
 * Which handles a shape has room for at the size it has on screen. Pure, so the promise behind it can be tested:
 * **pressing on a selected shape moves it**, at every zoom. Handles keep their size in pixels, so on a shape that
 * is small on screen they would cover it; three rules keep them off it.
 *
 *   1. Over the shape itself a handle is only as big as it looks. Its extra reach, the invisible margin that
 *      makes it easy to catch, is all outside the shape (`insideReach`; HitArea applies it).
 *   2. Handles thin out as the shape gets small: first the ones in the middle of the sides, then the corners
 *      and the rotate knob (`resizeRoom`).
 *   3. The 3D controls never stand on the shape. The move controls (the gizmo's arrows and square, the lift
 *      arrow) stand beside it, outside the corner that is furthest left on screen (`gizmoStand`), and the handle
 *      for its height outside the opposite corner (heightStand.ts).
 *
 * And one rule keeps a connector's end handles off its text (`endsHideText`): on a line too short on the screen
 * to show its text between them, the two end handles give way.
 */

export interface ResizeRoom {
  /** The four corner handles, and the rotate knob that goes with them. */
  corners: boolean
  /** The handles in the middle of the north and south sides. */
  northSouth: boolean
  /** The handles in the middle of the east and west sides. */
  eastWest: boolean
}

/**
 * The resize handles there is room for on a top face that is `widthPx` by `depthPx` on screen (measured across
 * the face through its middle, as the camera sees it right now).
 */
export function resizeRoom(widthPx: number, depthPx: number): ResizeRoom {
  const corners = Math.min(widthPx, depthPx) >= MIN_SIDE_FOR_CORNERS
  // A north / south handle sits in the middle of a side that runs across the width, and vice versa.
  const fits = (along: number, across: number) => along >= MIN_SIDE_FOR_SIDE_HANDLE && across >= MIN_ACROSS_FOR_SIDE_HANDLE
  return { corners, northSouth: fits(widthPx, depthPx), eastWest: fits(depthPx, widthPx) }
}

/** How far a handle of this visible size still grabs from where the pointer is over the shape itself, in pixels. */
export function insideReach(visibleRadius: number): number {
  return visibleRadius + INSIDE_PAD
}

/**
 * The share (0 … 1) of a `widthPx` by `depthPx` face on which a press moves the shape rather than grabbing a
 * resize handle, for the handles `resizeRoom` allows and the reach they have over the shape.
 */
export function bodyShare(widthPx: number, depthPx: number): number {
  const area = widthPx * depthPx
  if (!(area > 0)) return 0
  const room = resizeRoom(widthPx, depthPx)
  const corner = insideReach(CORNER_SIZE / 2)
  const side = insideReach(SIDE_SIZE / 2)
  let taken = 0
  // Over the face a corner handle reaches a quarter of its disc, a side handle half of its disc.
  if (room.corners) taken += Math.PI * corner * corner
  if (room.northSouth) taken += Math.PI * side * side
  if (room.eastWest) taken += Math.PI * side * side
  return Math.max(0, 1 - taken / area)
}

/** The direction on the layer plane that runs to the right on screen in the view the 3D view opens with. */
const RIGHT_AS_IT_OPENS: Vec2 = { x: 0.82, z: -0.57 }

/**
 * The direction on the layer plane that runs to the right on screen, for the camera as it is now (the view the
 * 3D view opens with when there is no scene). Read from the camera's turn, not its matrices: those are only
 * refreshed when a frame is drawn.
 */
export function screenRight(): Vec2 {
  const q = bridge.root?.camera.quaternion
  if (!q) return RIGHT_AS_IT_OPENS
  return { x: 1 - 2 * (q.y * q.y + q.z * q.z), z: 2 * (q.x * q.z - q.w * q.y) }
}

/** Which corner the controls stand at, as two letters (`ws`: the south-west one), for telling when it changes. */
export function standCorner(right: Vec2 = screenRight()): string {
  return (right.x >= 0 ? 'w' : 'e') + (right.z > 0 ? 'n' : 's')
}

/**
 * Where the 3D controls of a shape stand, on the layer plane: outside a corner of the room the shape takes up
 * (`bounds`: its footprint as it lies, turned or not), `GIZMO_OUTSET` screen pixels further out both ways.
 *
 * The corner is the one furthest to the left on screen, so the controls stand beside the shape from wherever
 * the camera looks: never in front of it, where the upright arrow would lie across its walls,
 * nor behind it. From the south-east, as the 3D view opens, that is the south-west corner. The X and Z arrows
 * run along lines outside the shape from any corner, so neither crosses it, whatever its size on screen and
 * however it is turned.
 *
 * `right` is the direction on the layer plane that runs to the right on screen; left out, it is read from the
 * camera as it is now, so everyone who asks (the inspector's floating bar keeps clear of these controls) gets
 * the corner the controls are at.
 */
export function gizmoStand(bounds: Rect2, right: Vec2 = screenRight()): { corner: Vec2; outset: Vec2 } {
  const west = right.x >= 0
  const north = right.z > 0
  return {
    corner: { x: west ? bounds.minX : bounds.maxX, z: north ? bounds.minZ : bounds.maxZ },
    outset: { x: west ? -GIZMO_OUTSET : GIZMO_OUTSET, z: north ? -GIZMO_OUTSET : GIZMO_OUTSET },
  }
}

/** Beyond this many pixels from its middle no handle reaches: the span over which nearness is ranked. */
const RANK_SPAN_PX = 64

/**
 * Where a handle under the pointer stands among the others that are: lower wins. Its rank comes first
 * (`PRIORITY` in metrics.ts), and of two handles of the same rank the one whose middle is nearer the pointer,
 * in pixels on screen, whatever the reach of each: a bend point 8 px from an end's ring is taken by a press on
 * its own dot, though the ring reaches further.
 */
export function hitRank(priority: number, distancePx: number): number {
  return priority + Math.min(1, Math.max(0, distancePx) / RANK_SPAN_PX) * 0.5
}

/**
 * True while a selected connector's line is too short on the screen to show its text between its two end
 * handles. The two handles then give way: they are not drawn and take no press, so the
 * text is what is seen and a press on it is the text's; an end is taken hold of once the view is nearer. The
 * best drawing apps drop the handles of a thing too small on the screen in the same way.
 *
 * Too short is both of two things. The two ends are seen nearer each other than their two handles are wide
 * together. And the text's plate, as it is drawn, comes within a handle's reach over a text of an end's middle
 * (what is drawn of the handle and a pixel more, `insideReach`): `textWithin(end, spare)` says whether the plate
 * as drawn, with `spare` world units round it, holds that end (labelDrag.ts `underLabel`). It never does for a
 * connector with no text, which keeps its end handles at every zoom. A long text on a line that is not that
 * short keeps them too: there a handle is drawn over the plate's rim and grabbed on what is drawn of it.
 */
export function endsHideText(
  view: ViewInfo,
  source: Vec3,
  target: Vec3,
  textAt: Vec3,
  textWithin: (end: Vec3, spare: number) => boolean,
): boolean {
  if (!(screenLength(view.camera, view.viewportHeight, source, target) < 2 * END_SIZE)) return false
  const spare = insideReach(END_SIZE / 2) * worldPerPixel(view.camera, view.viewportHeight, textAt)
  return textWithin(source, spare) || textWithin(target, spare)
}

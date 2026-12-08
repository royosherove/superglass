import { kindHasBody } from '../../geometry/shapes3d'
import { footprintBounds } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { NodeItem, Vec2, Vec3 } from '../../model/types'
import { gizmoStand, screenRight } from './crowding'
import { faceRoom } from './faceRoom'
import {
  AXIS_BLIND_COSINE,
  HEIGHT_NEAR,
  HEIGHT_OUTSET,
  HEIGHT_REACH,
  HEIGHT_SIZE,
  KNOB_EAST,
  KNOB_NORTH,
  KNOB_SIZE,
  PLATE_ASIDE,
  PLATE_LINE,
  PLATE_WRAP,
} from './metrics'
import type { ReadoutPlace } from './Readout'
import { looksAlong, worldPerPixel } from './screenSpace'
import type { ViewInfo } from './screenSpace'

/**
 * Where the handle that changes a shape's height stands, on which side of it its plate is, and where the plates
 * of the two handles that can stand next to it go so that neither lies on it. Nothing here reads a store.
 *
 * It stands at the corner OPPOSITE the move controls' (`gizmoStand` in crowding.ts): the corner of the room the
 * shape takes up that is furthest right on screen, and straight to the right of it. So the promise of
 * crowding.ts holds for it as for them (a press on a selected shape moves it; no 3D control stands on the
 * shape), the arrow that lifts and the handle that makes taller never meet, and the two change corners at the
 * same moment.
 */

const UPRIGHT: Vec3 = { x: 0, y: 1, z: 0 }

/** A point on the page, in pixels. */
interface OnPage {
  x: number
  y: number
}

/**
 * The corner the height's handle stands outside of, and how far out, in screen pixels along the world axes.
 * `roomy` is whether the shape has room on screen for its corner handles: where it has none the handle comes
 * nearer, since no rotate knob stands at that corner then. `right` as `gizmoStand` takes it.
 *
 * The step out is along `right` itself, not along both axes: the camera never rolls, so that is the same number
 * of pixels to the right on screen from wherever it looks, near or far. A step away from the camera would be
 * drawn nearer the middle of the view, towards the rotate knob, which stands at this corner in one view of four.
 */
function heightStand(bounds: Rect2, roomy: boolean, right: Vec2): { corner: Vec2; outset: Vec2 } {
  const arrows = gizmoStand(bounds, right)
  const east = arrows.outset.x < 0
  const south = arrows.outset.z < 0
  const out = (roomy ? HEIGHT_OUTSET : HEIGHT_NEAR) / Math.hypot(right.x, right.z)
  return {
    corner: { x: east ? bounds.maxX : bounds.minX, z: south ? bounds.maxZ : bounds.minZ },
    outset: { x: right.x * out, z: right.z * out },
  }
}

/**
 * Where the capsule's foot is in the world for a view, level with the top face at `top`, and the world units a
 * pixel covers there. Null where the handle is not offered: the camera looks along the upright.
 *
 * The foot stands its outset to the right of its corner AS THE VIEW DRAWS THE SHAPE: seen along a side from
 * near, perspective draws the near corner further right than the far one the handle stands at, and the outset
 * then counts from there, or the capsule and its post would stand on the shape.
 */
function heightFoot(
  bounds: Rect2,
  top: number,
  roomy: boolean,
  view: ViewInfo,
  right: Vec2,
): { foot: Vec3; scale: number } | null {
  const stand = heightStand(bounds, roomy, right)
  const corner = { x: stand.corner.x, y: top, z: stand.corner.z }
  const scale = worldPerPixel(view.camera, view.viewportHeight, corner)
  if (scale <= 0 || looksAlong(view, corner, UPRIGHT, AXIS_BLIND_COSINE)) return null
  const out = Math.hypot(stand.outset.x, stand.outset.z)
  const toRight = { x: stand.outset.x / out, z: stand.outset.z / out }
  const eye = view.camera.position
  /** How many pixels right of the middle of the view a point of the top face's level is drawn. */
  const across = (point: Vec2): number => {
    const perPixel = worldPerPixel(view.camera, view.viewportHeight, { x: point.x, y: top, z: point.z })
    return perPixel > 0 ? ((point.x - eye.x) * toRight.x + (point.z - eye.z) * toRight.z) / perPixel : -Infinity
  }
  const corners = [bounds.minX, bounds.maxX].flatMap((x) => [bounds.minZ, bounds.maxZ].map((z) => ({ x, z })))
  const drawnPast = Math.max(0, ...corners.map((c) => across(c) - across(stand.corner)))
  const step = (out + drawnPast) * scale
  return { foot: { x: corner.x + toRight.x * step, y: top, z: corner.z + toRight.z * step }, scale }
}

/**
 * Where the handle of a shape's height stands for a view, the shape's top face being at world height `top`: THE
 * ONE PLACE that reckons it. The handle draws itself there (HeightHandle.tsx), and what keeps clear of it asks
 * here: the lift arrow's sentence, the rotate knob's angle, the bar over the selection. `roomy`: the shape has
 * room on screen for its corner handles; where it has none the handle has come nearer and carries no word at
 * rest.
 */
export function heightHandleAt(
  node: NodeItem,
  top: number,
  view: ViewInfo,
  right: Vec2 = screenRight(),
): { foot: Vec3; scale: number; roomy: boolean } | null {
  const roomy = faceRoom(node, top, view).corners
  const at = heightFoot(footprintBounds(node), top, roomy, view, right)
  return at && { ...at, roomy }
}

/**
 * The corner of the top face that the handle stands outside of, in the world, whether or not the view offers the
 * handle. The bar over ONE selected shape has kept its room over this corner since the handle came, from
 * wherever the 3D view looks: it asks here, so that it stands still while the view turns down the upright.
 */
export function heightCorner(node: NodeItem, top: number, right: Vec2 = screenRight()): Vec3 {
  const { corner } = heightStand(footprintBounds(node), true, right)
  return { x: corner.x, y: top, z: corner.z }
}

/**
 * True where the view looks down the upright, as the Top view does: at its middle no handle for a height is
 * offered (the cosine is the handle's own), and no height is seen to change, so the two commands say what they
 * did. Read from the camera's turn, as `screenRight` of crowding.ts reads it, not from its matrices.
 */
export function looksDownTheUpright(camera: { quaternion: { x: number; y: number; z: number; w: number } }): boolean {
  const q = camera.quaternion
  // How far the line of sight through the middle of the view leans on the upright: its part along it.
  return Math.abs(2 * (q.y * q.z - q.w * q.x)) > AXIS_BLIND_COSINE
}

/**
 * The shapes of a selection that follow ONE handle for their heights: those that have a height (free text lies
 * flat), and first the one the handle stands at, which is the one selected last (they come in the order they
 * were selected). Empty where only free text is selected.
 */
export function underOneHandle(nodes: readonly NodeItem[]): NodeItem[] {
  const tall = nodes.filter((node) => kindHasBody(node.kind))
  return tall.length > 1 ? [tall[tall.length - 1], ...tall.slice(0, -1)] : tall
}

/**
 * On which side of the handle its plate stands, for a handle `x` px from the left edge of a stage `stageWidth`
 * wide: up and to the right, away from the shape; up and to the left only where the stage has no room for a
 * plate on the right, so that no sentence is cut at the stage's edge.
 */
export function plateSide(x: number, stageWidth: number): ReadoutPlace {
  return x + PLATE_ASIDE + PLATE_WRAP > stageWidth ? 'aboveLeft' : 'above'
}

/**
 * How far up the screen from the capsule's foot the point its plate hangs on stands (Readout.tsx puts a plate
 * up and to one side of its point). On the right the plate has the stage to itself: it begins one line under
 * the capsule's middle, beside it, so that its three lines under a resting pointer reach no higher than two
 * would from the middle. On the left it hangs on the middle: a line lower it would lie on the rotate knob,
 * which stands at that corner of the shape.
 */
export function plateRise(side: ReadoutPlace): number {
  return side === 'above' ? HEIGHT_SIZE - PLATE_LINE : HEIGHT_SIZE
}

/** How far above the capsule's foot the capsule and its plate reach, for what keeps clear of them: the bar over the selection. */
export function heightReach(side: ReadoutPlace): number {
  return HEIGHT_REACH + plateRise(side) - plateRise('above')
}

/**
 * The room on the page that the capsule and its plate take AT THEIR MOST, for a foot drawn at `foot`: the
 * capsule's box, and the box of a plate as wide as a plate gets with the three lines it says under a resting
 * pointer, down to the foot's level. For what asks whether it would lie on them: the bar over several selected
 * shapes.
 */
export function heightDraws(foot: OnPage, side: ReadoutPlace): Array<{ left: number; right: number; top: number; bottom: number }> {
  const capsule = { left: foot.x - HEIGHT_SIZE / 2, right: foot.x + HEIGHT_SIZE / 2, top: foot.y - 2 * HEIGHT_SIZE, bottom: foot.y }
  const near = foot.x + (side === 'above' ? PLATE_ASIDE : -PLATE_ASIDE - PLATE_WRAP)
  return [capsule, { left: near, right: near + PLATE_WRAP, top: foot.y - heightReach(side), bottom: foot.y }]
}

/**
 * On which side of the lift arrow its sentence stands: the sentence names the height's handle, and must never
 * lie on it. `roomLeft` is how many pixels of stage the arrow has on its left, `roomRight` how many it has on
 * its right before the first thing that handle draws (its capsule, or its plate).
 *
 * Up and to the left, away from the shape and from the handle, where a plate has room there; else up and to the
 * right, where a plate ends before the handle. Null where neither holds a plate: the arrow says no sentence.
 */
export function liftSaysSide(roomLeft: number, roomRight: number): ReadoutPlace | null {
  const plate = PLATE_ASIDE + PLATE_WRAP
  if (roomLeft >= plate) return 'aboveLeft'
  return roomRight >= plate ? 'above' : null
}

/**
 * On which side of the rotate knob its angle stands, for the knob's middle and the capsule's foot on the page
 * (null: no capsule is drawn). Beside the knob, as ever; up and to the left of it where the capsule stands
 * beside the knob, level with it and no further right than when the two share a corner (one view of four: the
 * one the 3D view opens with), so that the angle does not lie on the capsule. The floating bar keeps clear of
 * the capsule's own plate up there, so the angle has room where it goes.
 */
export function knobSaysSide(knob: OnPage, foot: OnPage | null): ReadoutPlace {
  if (!foot) return 'beside'
  const beside = foot.x > knob.x && foot.x - knob.x <= HEIGHT_OUTSET + KNOB_EAST + KNOB_NORTH
  const level = foot.y > knob.y - KNOB_SIZE && foot.y - 2 * HEIGHT_SIZE < knob.y + KNOB_SIZE
  return beside && level ? 'aboveLeft' : 'beside'
}

import { kindHasBody } from '../../geometry/shapes3d'
import { footprintBounds } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { ID, NodeItem, Vec2, Vec3 } from '../../model/types'
import { bridge } from '../bridge'
import { nameOnPlate } from '../names'
import { gizmoStand, screenRight } from './crowding'
import { faceRoom } from './faceRoom'
import {
  ARROW_HEAD,
  AXIS_BLIND_COSINE,
  AXIS_TO,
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
 * of the two handles that can stand next to it go so that neither lies on it. Nothing here reads a store; where the
 * readable name of the shape stands is asked of the names (`nameOnPlate`).
 *
 * It stands at the corner OPPOSITE the move controls' (`gizmoStand` in crowding.ts): the corner of the room the
 * shape takes up that is furthest right on screen, and straight to the right of it. So the promise of
 * crowding.ts holds for it as for them (a press on a selected shape moves it; no 3D control stands on the
 * shape), the arrow that lifts and the handle that makes taller never meet, and the two change corners at the
 * same moment.
 *
 * Several selected shapes have their move arrows at the middle of them all and one handle of their heights at
 * the shape selected last. That handle stands at the same corner wherever what it draws keeps `SEVERAL_GAP`
 * from what those arrows draw, and outside the corner furthest left on screen where it would not
 * (`heightOfSeveralAt`).
 *
 * The readable name of the shape may stand at that corner too, over the shape or beside it. The handle then stands on
 * along the same line, `NAME_GAP` past the end of the name (`offName`): a press on the name is the name's, and the
 * handle is gripped beside it. Over the name it would lie under the bar of the selection.
 */

const UPRIGHT: Vec3 = { x: 0, y: 1, z: 0 }

/** A point on the page, in pixels. */
interface OnPage {
  x: number
  y: number
}

/** A box on the page, in pixels. */
interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** How a handle of a height stands for a view: its capsule's foot in the world and the world units of a pixel there. */
interface Standing {
  foot: Vec3
  scale: number
  roomy: boolean
  /** Said of the one handle of several shapes: whether it stands at the left of its bearer. */
  left?: boolean
}

/**
 * The clear room, in pixels on the page, between the handle of the heights of several shapes and the middle
 * lines of their move arrows: the head of an arrow is drawn a few pixels to each side of its line.
 */
export const SEVERAL_GAP = 16

/** The clear room, in pixels on the page, between the capsule and the readable name of its own shape. */
export const NAME_GAP = 4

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
): Standing | null {
  const roomy = faceRoom(node, top, view).corners
  const at = heightFoot(footprintBounds(node), top, roomy, view, right)
  return at && { ...at, foot: offName(node.id, at, view, right), roomy }
}

/**
 * Where a world point is drawn, in pixels right of and below the middle of the view; null at or behind the
 * camera. Read from the camera's turn and place, as `screenRight` of crowding.ts reads it, not from its matrices.
 */
function drawnAt(view: ViewInfo, point: Vec3): OnPage | null {
  const perPixel = worldPerPixel(view.camera, view.viewportHeight, point)
  if (perPixel <= 0) return null
  const { x, y, z, w } = view.camera.quaternion
  const eye = view.camera.position
  const to = { x: point.x - eye.x, y: point.y - eye.y, z: point.z - eye.z }
  const across = to.x * (1 - 2 * (y * y + z * z)) + to.y * 2 * (x * y + w * z) + to.z * 2 * (x * z - w * y)
  const upward = to.x * 2 * (x * y - w * z) + to.y * (1 - 2 * (x * x + z * z)) + to.z * 2 * (y * z + w * x)
  return { x: across / perPixel, y: -upward / perPixel }
}

/** The clear strip between two boxes of the page: the wider of the two, across or down; below nought where they meet. */
function apart(a: Box, b: Box): number {
  return Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom)
}

/** The room on the page that a capsule takes, for a foot drawn at `foot`. */
function capsuleDraws(foot: OnPage): Box {
  return { left: foot.x - HEIGHT_SIZE / 2, right: foot.x + HEIGHT_SIZE / 2, top: foot.y - 2 * HEIGHT_SIZE, bottom: foot.y }
}

/** The plate that the name of a shape is read on, in pixels from the middle of the view as `drawnAt` answers; null where it is read on none. */
function plateFromMiddle(id: ID, view: ViewInfo): Box | null {
  const plate = nameOnPlate(id)?.box
  const width = bridge.root?.size.width
  if (!plate || !width) return null
  const left = plate.x - width / 2
  const top = plate.y - view.viewportHeight / 2
  return { left, right: left + plate.width, top, bottom: top + plate.height }
}

/** The foot of a capsule that stands clear of the readable name of its shape: where it stood, or on along `right` past the end of the name while the stage has room there. */
function offName(id: ID, { foot, scale }: { foot: Vec3; scale: number }, view: ViewInfo, right: Vec2): Vec3 {
  const plate = plateFromMiddle(id, view)
  const drawn = plate && drawnAt(view, foot)
  if (!plate || !drawn) return foot
  const capsule = capsuleDraws(drawn)
  if (apart(capsule, plate) >= NAME_GAP) return foot
  const { x, y, z, w } = view.camera.quaternion
  const toTheRight = right.x * (1 - 2 * (y * y + z * z)) + right.z * 2 * (x * z - w * y) > 0
  const past = toTheRight ? plate.right + NAME_GAP - capsule.left : capsule.right + NAME_GAP - plate.left
  // Past a name that ends at the edge of the stage it would not be seen.
  if (Math.abs(drawn.x + (toTheRight ? past : -past)) + HEIGHT_SIZE / 2 > (bridge.root?.size.width ?? Infinity) / 2) return foot
  const step = (past * scale) / Math.hypot(right.x, right.z)
  return { x: foot.x + right.x * step, y: foot.y, z: foot.z + right.z * step }
}

/** The box on the page of a capsule on its post, the post reaching down to the world height `base`; null where a view does not draw it. */
function onItsPost(foot: Vec3, base: number, view: ViewInfo): Box | null {
  const high = drawnAt(view, foot)
  const low = drawnAt(view, { x: foot.x, y: base, z: foot.z })
  if (!high || !low) return null
  const capsule = capsuleDraws(high)
  return { ...capsule, left: Math.min(capsule.left, low.x), right: Math.max(capsule.right, low.x), bottom: Math.max(capsule.bottom, low.y) }
}

/**
 * The box on the page of the move arrows that several shapes wear at `middle` (MoveGizmo.tsx): from there to
 * the heads of the three arrows, which holds the small square between two of them. Null where a view does not
 * draw them.
 */
function arrowsDraw(middle: Vec3, view: ViewInfo): Box | null {
  const reach = (AXIS_TO + ARROW_HEAD) * worldPerPixel(view.camera, view.viewportHeight, middle)
  const ends = [middle, { ...middle, x: middle.x + reach }, { ...middle, y: middle.y + reach }, { ...middle, z: middle.z + reach }]
  const drawn = ends.flatMap((end) => drawnAt(view, end) ?? [])
  if (drawn.length < ends.length) return null
  const across = drawn.map((end) => end.x)
  const down = drawn.map((end) => end.y)
  return { left: Math.min(...across), right: Math.max(...across), top: Math.min(...down), bottom: Math.max(...down) }
}

/**
 * Where the ONE handle of the heights of several selected shapes stands for a view, and whether that is on the
 * left of its bearer: THE ONE PLACE that reckons it, for the handle (SeveralHandles.tsx) and for what keeps
 * clear of it. `bearer` is the shape selected last that has a height, from `base` to `top` in the world, and
 * `middle` is where the move arrows of the selection stand (`centreOfSeveral` of moveSet.ts).
 *
 * It stands where the handle of one shape stands wherever its capsule and its post keep `SEVERAL_GAP` on the page
 * from those arrows. Where they would not, it stands outside the corner of its bearer that is furthest LEFT on
 * screen, as far out to the left; and where neither place keeps the gap, at the one of the two that is drawn
 * further from the middle.
 */
export function heightOfSeveralAt(
  bearer: NodeItem,
  base: number,
  top: number,
  middle: Vec3,
  view: ViewInfo,
  right: Vec2 = screenRight(),
): Standing | null {
  const usual = heightHandleAt(bearer, top, view, right)
  if (!usual) return null
  const arrows = arrowsDraw(middle, view)
  const centre = drawnAt(view, middle)
  const other = heightHandleAt(bearer, top, view, { x: -right.x, z: -right.z })
  if (!arrows || !centre || !other) return { ...usual, left: false }
  const places = [
    { ...usual, left: false },
    { ...other, left: true },
  ].map((place) => {
    const draws = onItsPost(place.foot, base, view)
    const foot = drawnAt(view, place.foot)
    return {
      place,
      clear: draws ? apart(draws, arrows) : -Infinity,
      away: foot ? Math.hypot(foot.x - centre.x, foot.y - centre.y) : -Infinity,
    }
  })
  const kept = places.find((each) => each.clear >= SEVERAL_GAP) ?? (places[1].away > places[0].away ? places[1] : places[0])
  return kept.place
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
 * On which side its plate stands for a handle as `heightHandleAt` or `heightOfSeveralAt` answers it: a handle
 * that stands on the left of its bearer has its plate on its left, so that no word lies on the bearer.
 */
export function plateSideAt(at: Pick<Standing, 'left'>, x: number, stageWidth: number): ReadoutPlace {
  return at.left ? 'aboveLeft' : plateSide(x, stageWidth)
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
export function heightDraws(foot: OnPage, side: ReadoutPlace): Box[] {
  const capsule = capsuleDraws(foot)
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

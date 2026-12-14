import { useSyncExternalStore } from 'react'
import { invalidate } from '../bridge'

/**
 * Where the reader is looking from, as far as text in the scene is concerned.
 *
 * Text that lies flat reads well from above and from the side its lines face. Walk round to the other side
 * and it is upside down; come down toward level and it thins to a line. So, in the 3D view:
 *
 * - a name that lies flat **turns half round** when the camera is on its far side, so it always reads the
 *   right way up (decided per shape, since shapes can be turned; see `isTurned`);
 * - the name of a layer, which lies along an edge of its sheet, goes **a quarter round** for each side the camera
 *   goes round, so it runs left to right from the east and the west as well (`sideOf`, or `labelSide` in a frame
 *   callback);
 * - when the camera is **near level, or below the sheets**, names stand up and face the camera, whatever the
 *   diagram's "labels face the camera" setting says (`useLowView`, or `lowView` in a frame callback).
 *
 * Both have a little hysteresis, so text does not flutter at the boundary. The flat view never does either:
 * there the diagram is exactly what is drawn, and what the flat exports show.
 */

/** Names stand up when the camera looks down on the sheets by less than this many degrees… */
export const LOW_VIEW_ENTER = 20
/** …and lie down again once it looks down by more than this. */
export const LOW_VIEW_LEAVE = 26
/** A flat name turns once the camera is this far past side-on to it (the sine of 10 degrees). */
export const TURN_MARGIN = 0.174
/** A name that reads from one side keeps to it until the reader is 50 degrees round from that side (the cosine of 50 degrees): 5 past a diagonal. */
export const SIDE_KEEP = 0.643

/** Whether names stand up at this elevation of the view (degrees the camera looks down), given whether they do now. */
export function isLowView(elevation: number, was: boolean): boolean {
  return elevation < (was ? LOW_VIEW_LEAVE : LOW_VIEW_ENTER)
}

/**
 * Whether a flat text is turned half round. `facing` is how much the top of the text points away from the
 * reader, 1 (straight away: upright as it is) … -1 (straight at the reader: upside down as it is).
 */
export function isTurned(facing: number, was: boolean): boolean {
  return facing < (was ? TURN_MARGIN : -TURN_MARGIN)
}

/**
 * How much the top of a flat text points away from the reader: the text lies on a shape turned by
 * `rotationY` (three.js `rotation.y`), its top toward the shape's north.
 */
export function textFacing(rotationY: number, heading: { x: number; z: number }): number {
  return -Math.sin(rotationY) * heading.x - Math.cos(rotationY) * heading.z
}

/**
 * The side a flat name reads from, in quarter turns round from the south: 0 the south, 1 the east, 2 the north,
 * 3 the west (so many quarters of three.js `rotation.y`). It is the side the reader is on, and stays `was` until
 * the reader is a little past a diagonal.
 */
export function sideOf(heading: { x: number; z: number }, was: number): number {
  if (textFacing((was * Math.PI) / 2, heading) > SIDE_KEEP) return was
  return (Math.round(Math.atan2(-heading.x, -heading.z) / (Math.PI / 2)) + 4) % 4
}

/** What a camera must have for the view to be read from it. */
export interface ViewCamera {
  quaternion: { x: number; y: number; z: number; w: number }
}

/** The way the reader faces, on the ground (a unit vector), and how steeply they look down, in degrees. */
export function viewOf(camera: ViewCamera): { x: number; z: number; elevation: number } | null {
  const { x, y, z, w } = camera.quaternion
  // The camera looks along its own -Z; its own +Y is up on the screen.
  const fx = -2 * (x * z + w * y)
  const fy = -2 * (y * z - w * x)
  const fz = -(1 - 2 * (x * x + y * y))
  const ux = 2 * (x * y - w * z)
  const uz = 2 * (y * z + w * x)
  // Looking down, both point away from the reader along the ground: forward when near level, up-the-screen
  // when straight down, where forward has no direction on the ground at all.
  const hx = fx + ux
  const hz = fz + uz
  const length = Math.hypot(hx, hz)
  const elevation = (Math.asin(Math.max(-1, Math.min(1, -fy))) * 180) / Math.PI
  if (length < 1e-6) return null
  return { x: hx / length, z: hz / length, elevation }
}

const heading = { x: 0, z: -1 }
let side = 0
let low = false
let last = { x: 0, y: 0, z: 0, w: 1 }
const listeners = new Set<() => void>()

/**
 * Follows the camera. Whoever reads the view in a frame callback calls it first: for one pose of the camera only
 * the first call of a frame does anything, so every reader has this frame's view whichever of them runs first.
 */
export function followLabelView(camera: ViewCamera): void {
  const q = camera.quaternion
  if (q.x === last.x && q.y === last.y && q.z === last.z && q.w === last.w) return
  last = { x: q.x, y: q.y, z: q.z, w: q.w }
  // Whoever moves the camera may run after the shapes in a frame: one more frame lets every name settle.
  invalidate()
  const view = viewOf(camera)
  if (!view) return
  heading.x = view.x
  heading.z = view.z
  side = sideOf(heading, side)
  const next = isLowView(view.elevation, low)
  if (next === low) return
  low = next
  for (const listener of listeners) listener()
}

/** The way the reader faces, on the ground. Read it in a frame callback. */
export function labelHeading(): { readonly x: number; readonly z: number } {
  return heading
}

/** The side a name that lies along an edge reads from (`sideOf`). Read it in a frame callback. */
export function labelSide(): number {
  return side
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether the camera is near level or below the sheets, where flat names cannot be read. Read it in a frame callback. */
export function lowView(): boolean {
  return low
}

/** True while the camera is near level or below the sheets: `lowView`, for a component. */
export function useLowView(): boolean {
  return useSyncExternalStore(subscribe, lowView)
}

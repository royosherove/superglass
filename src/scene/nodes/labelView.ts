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
 * - when the camera is **near level, or below the sheets**, names stand up and face the camera, whatever the
 *   diagram's "labels face the camera" setting says (`useLowView`, or `lowView` in a frame callback).
 *
 * Both have a little hysteresis, so text does not flutter at the boundary. The flat view never does either:
 * there the diagram is exactly what is drawn, and what the flat exports show.
 *
 * The name of a layer has neither step: it faces the camera at every angle (stage/sheets/namePlate.ts).
 */

/** Names stand up when the camera looks down on the sheets by less than this many degrees… */
export const LOW_VIEW_ENTER = 20
/** …and lie down again once it looks down by more than this. */
export const LOW_VIEW_LEAVE = 26
/** A flat name turns once the camera is this far past side-on to it (the sine of 10 degrees). */
export const TURN_MARGIN = 0.174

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
  const next = isLowView(view.elevation, low)
  if (next === low) return
  low = next
  for (const listener of listeners) listener()
}

/** The way the reader faces, on the ground. Read it in a frame callback. */
export function labelHeading(): { readonly x: number; readonly z: number } {
  return heading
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

/**
 * True where what has no body to float above (free text, the title of a zone and the picture before it) stands
 * up and faces the camera: in the 3D view, while the view is low or the names of the diagram face the camera.
 */
export function standsUp(low: boolean, in3d: boolean, billboard: boolean): boolean {
  return in3d && (low || billboard)
}

/** True while the camera is near level or below the sheets: `lowView`, for a component. */
export function useLowView(): boolean {
  return useSyncExternalStore(subscribe, lowView)
}

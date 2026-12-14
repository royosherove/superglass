import type { Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { bridge, pointerRay, screenToPlane, worldToScreen } from '../bridge'
import type { Ray3 } from './axisMath'
import { worldPerPixel } from './screenSpace'

/** Small helpers the handle drags share for turning a pointer position into something on the diagram. */

/** Below this slope the pointer ray nearly skims the plane and a pixel of movement becomes a huge distance. */
const MIN_RAY_SLOPE = 0.04

/**
 * Where a pointer position meets the horizontal plane y = planeY, or null when it does not meet it in any usable
 * way (scene not ready, plane behind the camera, or seen so edge-on that the answer would fly away).
 */
export function planePoint(clientX: number, clientY: number, planeY: number): Vec3 | null {
  const ray = pointerRay(clientX, clientY)
  if (!ray || Math.abs(ray.direction.y) < MIN_RAY_SLOPE) return null
  return screenToPlane(clientX, clientY, planeY)
}

/** The pointer ray as plain data for the pure maths, or null when the scene is not ready. */
export function rayAt(clientX: number, clientY: number): Ray3 | null {
  const ray = pointerRay(clientX, clientY)
  if (!ray) return null
  return {
    origin: { x: ray.origin.x, y: ray.origin.y, z: ray.origin.z },
    direction: { x: ray.direction.x, y: ray.direction.y, z: ray.direction.z },
  }
}

/**
 * The step a drag snaps to right now: the grid (divided by `divisor`: vertical moves use half steps) when
 * snapping is on and Mod is not held, otherwise whole units, so free dragging still leaves tidy numbers behind.
 */
export function snapStep(mod: boolean, divisor = 1): number {
  const { snapToGrid, gridSize } = useDoc.getState().doc.settings
  return snapToGrid && !mod && gridSize > 0 ? gridSize / divisor : 1
}

/**
 * World units covered by one screen pixel at a world point, for the camera as it is now: what turns a distance
 * in pixels ("within 14 px of the edge") into a distance on the diagram. 1 when the scene is not ready or the
 * point is behind the camera, so callers never divide by nothing.
 */
export function pixelScale(point: Vec3): number {
  const root = bridge.root
  if (!root) return 1
  const scale = worldPerPixel(root.camera, root.size.height, point)
  return scale > 0 ? scale : 1
}

/** The world point `offset` screen pixels (along the world axes) away from `anchor`, for the camera as it is now. */
export function offsetPoint(anchor: Vec3, offset: Vec3): Vec3 {
  const root = bridge.root
  if (!root) return anchor
  const scale = worldPerPixel(root.camera, root.size.height, anchor)
  return { x: anchor.x + offset.x * scale, y: anchor.y + offset.y * scale, z: anchor.z + offset.z * scale }
}

/** Back within this many pixels of where its handle was picked up, an end is where it was. */
export const HOME_PX = 2
/** A press further than this from the handle it takes hold of is not on it: the end then follows the pointer. */
const MAX_GRAB_PX = 24

/**
 * How the handle on an end is held, for the press that takes hold of it and the place where it was picked up.
 * The handle is taken hold of anywhere within its reach, and it is the handle that is put somewhere: the
 * pointer keeps its place on it, so the end does not jump to the pointer when the drag starts. `home`: where the
 * handle is on the screen at the press. `put`: where it is for a place of the pointer, and whether that is back
 * where it was picked up, where the end is where it was: nobody puts a handle down on the very same pixel.
 */
export function heldAt(
  press: { clientX: number; clientY: number },
  pickedUpAt: Vec3,
): { home: { x: number; y: number }; put: (pointer: { clientX: number; clientY: number }) => { x: number; y: number; back: boolean } } {
  const handle = worldToScreen(pickedUpAt)
  const off = handle && !handle.behind ? { x: handle.x - press.clientX, y: handle.y - press.clientY } : { x: 0, y: 0 }
  const grab = Math.hypot(off.x, off.y) <= MAX_GRAB_PX ? off : { x: 0, y: 0 }
  const home = { x: press.clientX + grab.x, y: press.clientY + grab.y }
  const put = (pointer: { clientX: number; clientY: number }): { x: number; y: number; back: boolean } => {
    const x = pointer.clientX + grab.x
    const y = pointer.clientY + grab.y
    return { x, y, back: Math.hypot(x - home.x, y - home.y) <= HOME_PX }
  }
  return { home, put }
}

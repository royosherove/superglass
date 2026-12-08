import type { RimSide } from './rimLayout'

/**
 * THE SIDES OF A SHAPE THAT FACE THE CAMERA. In the 3D view an arrow at a side of its shape that faces away from
 * the camera has its head, and the strong first stretch of a line that fades from the shape, behind the shape's
 * own body: what is left to see is a faded tail. So an arrow that nobody placed keeps to the sides that face the
 * camera (`edges/leavesInside.ts`). Which sides those are is settled here, from the camera's direction alone:
 *
 * - when the camera has come to rest (the rim's frame step asks in the one frame in which the view stands again,
 *   and as the rim appears): no arrow changes sides under a hand that turns the view;
 * - with a margin: a side goes on facing the camera until the camera stands clearly past the quarter turn at
 *   which it stops doing so, so that a view near a quarter does not change the side at every rest;
 * - looking straight down (the flat view, the 3D view from the top) every side is seen alike: there is no
 *   choice, and every arrow stands where it stands in the flat view.
 */

/** The two sides of an upright shape that face the camera: one of east and west, one of south and north. */
export interface Facing {
  x: 'e' | 'w'
  z: 's' | 'n'
}

/** How far past a quarter turn the camera stands before a side changes: the sine of that angle (about 12 degrees). */
export const FACING_MARGIN = 0.2

/** The least share of the camera's direction that runs along the ground for a side to face it: under it the view is from above. */
export const FACING_LEAST = 0.1

/**
 * The sides that face a camera at rest; null where it looks down from above. `toCamera`: the direction from what
 * it looks at toward the camera, of any length. `was`: the sides chosen at the rest before, kept while the camera
 * stands within the margin of them; where nothing changes the very same choice is handed back.
 */
export function facingAtRest(was: Facing | null, toCamera: { x: number; y: number; z: number }): Facing | null {
  const ground = Math.hypot(toCamera.x, toCamera.z)
  if (ground <= FACING_LEAST * Math.hypot(ground, toCamera.y)) return null
  const east = toCamera.x / ground
  const south = toCamera.z / ground
  const x = was ? (east > FACING_MARGIN ? 'e' : east < -FACING_MARGIN ? 'w' : was.x) : east >= 0 ? 'e' : 'w'
  const z = was ? (south > FACING_MARGIN ? 's' : south < -FACING_MARGIN ? 'n' : was.z) : south >= 0 ? 's' : 'n'
  return was && was.x === x && was.z === z ? was : { x, z }
}

/** Whether a side of a shape is in the camera's sight: one of the two that face it, or any side seen from above. */
export function inSight(facing: Facing | null, side: RimSide): boolean {
  return facing === null || side === facing.x || side === facing.z
}

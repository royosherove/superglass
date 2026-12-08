import type { Vec2 } from '../model/types'
import { bridge } from '../scene/bridge'

/**
 * Which way "left", "right", "up" and "down" point on a layer plane, as the person at the keyboard sees it.
 *
 * In the 2D view, and in the 3D view looked at from the usual side, right is +X and up is −Z (away from the
 * viewer), exactly like a flat diagram. Once the camera has been walked round to another side, a fixed mapping
 * would make the → key move a shape to the left of the screen, or straight toward the viewer where the movement
 * cannot even be seen. So arrow-key commands (nudge, select the neighbour, add a connected shape, align) ask
 * here, and get the layer axis that is closest to that screen direction.
 */

export type ScreenDirection = 'left' | 'right' | 'up' | 'down'

export interface PlanAxes {
  /** Unit vector along a layer axis that points to the right of the screen. */
  right: Vec2
  /** Unit vector along the other layer axis that points up the screen (away from the viewer). */
  up: Vec2
}

/** The flat-diagram mapping: right = +X, up = −Z. */
export const DIAGRAM_AXES: PlanAxes = { right: { x: 1, z: 0 }, up: { x: 0, z: -1 } }

/**
 * A view has to be turned this far past the diagonal before the axes swap. The classic isometric corner sits
 * exactly on the diagonal; the bias keeps it (and float noise around it) on the flat-diagram mapping.
 */
const DIAGONAL_BIAS = 1.15

/**
 * Snaps the camera's directions onto the layer axes.
 * @param right the camera's right vector, projected onto the layer plane
 * @param away  the direction on the layer plane that runs up the screen (need not be normalised)
 */
export function planAxes(right: Vec2, away: Vec2): PlanAxes {
  if (Math.hypot(right.x, right.z) < 1e-6) return DIAGRAM_AXES
  const alongX = Math.abs(right.x) * DIAGONAL_BIAS >= Math.abs(right.z)
  const r: Vec2 = alongX ? { x: right.x >= 0 ? 1 : -1, z: 0 } : { x: 0, z: right.z >= 0 ? 1 : -1 }
  // "Up" lies along the other axis. Seen from above it is `right` turned a quarter turn; `away` says whether
  // the camera really is above the plane (it flips when looking up at a layer from underneath).
  const turned: Vec2 = { x: r.z, z: -r.x }
  const facing = turned.x * away.x + turned.z * away.z
  const sign = facing < -1e-6 ? -1 : 1
  // `|| 0` keeps negative zero out of the result.
  return { right: r, up: { x: sign * turned.x || 0, z: sign * turned.z || 0 } }
}

/** The layer axes as seen through the current camera (the flat-diagram mapping until the scene has mounted). */
export function currentAxes(): PlanAxes {
  const camera = bridge.root?.camera
  if (!camera) return DIAGRAM_AXES
  // Columns of the camera's world matrix: its right, up and backward directions in world space.
  const e = camera.matrixWorld.elements
  const right: Vec2 = { x: e[0], z: e[2] }
  const upOnPlane: Vec2 = { x: e[4], z: e[6] }
  const forwardOnPlane: Vec2 = { x: -e[8], z: -e[10] }
  // Looking down at any angle, the camera's own "up" leans the way that runs up the screen. Only a camera
  // that looks exactly level has no such lean; there, further away is up.
  const away = Math.hypot(upOnPlane.x, upOnPlane.z) > 0.05 ? upOnPlane : forwardOnPlane
  return planAxes(right, away)
}

/** The unit step on the layer plane for a screen direction. */
export function directionVector(direction: ScreenDirection, axes: PlanAxes = currentAxes()): Vec2 {
  switch (direction) {
    case 'left':
      return { x: -axes.right.x || 0, z: -axes.right.z || 0 }
    case 'right':
      return { ...axes.right }
    case 'up':
      return { ...axes.up }
    case 'down':
      return { x: -axes.up.x || 0, z: -axes.up.z || 0 }
  }
}

/** The compass side of a shape that faces the given layer-plane direction. */
export function sideFacing(direction: Vec2): 'n' | 's' | 'e' | 'w' {
  if (Math.abs(direction.x) >= Math.abs(direction.z)) return direction.x >= 0 ? 'e' : 'w'
  return direction.z >= 0 ? 's' : 'n'
}

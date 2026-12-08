import { DEG2RAD } from '../../model/geometry'
import type { Vec2 } from '../../model/types'

/**
 * Rotating a shape by its knob. Pure: no scene, no store.
 * Angles are degrees clockwise seen from above (the model's sense), with 0 pointing north (−Z).
 */

/** Steps the knob snaps to unless Shift is held. */
export const ROTATE_SNAP_DEGREES = 15

/** Folds any angle into one turn: 0 up to, not including, 360 (the range the rest of the app stores). */
export function normalizeAngle(degrees: number): number {
  return (((degrees % 360) + 360) % 360) + 0
}

/** Direction from `centre` to `point` on the layer plane, as a rotation: north 0, east 90, south 180, west 270. */
export function pointerAngle(centre: Vec2, point: Vec2): number {
  return normalizeAngle(Math.atan2(point.x - centre.x, -(point.z - centre.z)) / DEG2RAD)
}

/** The same turn expressed as the shortest way round: −180 (exclusive) to 180. */
export function shortestTurn(degrees: number): number {
  const a = normalizeAngle(degrees)
  return a > 180 ? a - 360 : a
}

/**
 * Rotation after dragging the knob.
 * The pointer's turn about the centre since the grab is added to the rotation the shape started with (so grabbing
 * the knob off-centre does not make the shape jump), then snapped to `step` degrees (0 = free, whole degrees).
 */
export function rotationFromDrag(startRotation: number, grabAngle: number, angle: number, step: number): number {
  const turned = startRotation + shortestTurn(angle - grabAngle)
  const snapped = step > 0 ? Math.round(turned / step) * step : Math.round(turned)
  return normalizeAngle(snapped)
}

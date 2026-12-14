import { MAX_HEIGHT, MIN_HEIGHT, stepHeight } from '../../commands/arrange'
import { clamp, snap } from '../../model/geometry'
import type { Vec3 } from '../../model/types'

/**
 * Moving things along one axis (the gizmo arrows, the lift arrow, the height handle). Pure: no scene, no store.
 */

export interface Ray3 {
  origin: Vec3
  /** Unit length. */
  direction: Vec3
}

/** Beyond this the pointer is past the axis' vanishing point and the answer is noise. */
const MAX_TRAVEL = 1e5

/**
 * How far along the axis line (`origin + s · direction`, unit direction) the point closest to the pointer ray is.
 * This is what "the spot on the arrow under the pointer" means in a perspective view.
 * Null when the ray runs (nearly) along the axis, where the pointer cannot tell positions on it apart.
 */
export function closestOnAxis(ray: Ray3, origin: Vec3, direction: Vec3): number | null {
  const d = ray.direction
  const wx = ray.origin.x - origin.x
  const wy = ray.origin.y - origin.y
  const wz = ray.origin.z - origin.z
  const b = d.x * direction.x + d.y * direction.y + d.z * direction.z
  const denom = 1 - b * b
  if (denom < 1e-4) return null
  const dDotW = d.x * wx + d.y * wy + d.z * wz
  const aDotW = direction.x * wx + direction.y * wy + direction.z * wz
  const s = (aDotW - b * dDotW) / denom
  return Number.isFinite(s) && Math.abs(s) <= MAX_TRAVEL ? s : null
}

/**
 * The point of a ray nearest to `p`, never behind the ray's origin: where a thing that stood at `p` is under
 * the pointer now, as near to where it stood as the pointer allows.
 */
export function nearestOnRay(ray: Ray3, p: Vec3): Vec3 {
  const d = ray.direction
  const along = Math.max(0, (p.x - ray.origin.x) * d.x + (p.y - ray.origin.y) * d.y + (p.z - ray.origin.z) * d.z)
  return { x: ray.origin.x + d.x * along, y: ray.origin.y + d.y * along, z: ray.origin.z + d.z * along }
}

function tidy(value: number): number {
  return Math.round(value * 100) / 100 + 0
}

/**
 * The distance to actually move, given how far the pointer travelled.
 * With a grid the anchor (the shape, or the first of several) lands on a grid line and everything else moves by
 * the same amount, so several shapes keep their arrangement.
 */
export function snappedTravel(anchorStart: number, travel: number, grid: number): number {
  return tidy(grid > 0 ? snap(anchorStart + travel, grid) - anchorStart : travel)
}

/**
 * How far to raise or lower a set of shapes by their lift: snapped like `snappedTravel` (anchored on the first),
 * and stopped when the lowest of them touches its layer, so nothing sinks below the sheet and the shapes keep their
 * arrangement.
 */
export function liftTravel(startLifts: readonly number[], travel: number, step: number): number {
  if (startLifts.length === 0) return 0
  const lowest = Math.min(...startLifts)
  return Math.max(-lowest, snappedTravel(startLifts[0], travel, step)) + 0
}

/** Height after dragging the top of a shape up or down. */
export function heightFromDrag(startHeight: number, travel: number, step: number, min: number): number {
  const raw = startHeight + travel
  return Math.max(min, tidy(step > 0 ? snap(raw, step) : raw))
}

/**
 * The heights of a set of shapes after their handle was dragged `travel` up or down, from their heights at the
 * press. The first is the shape the handle stands at: it lands on the step, and every other one changes by as
 * much. The travel stops where the lowest of them reaches the least height or the tallest the greatest, so the
 * shapes keep their differences (as `liftTravel` holds a lift). A shape that a file gave less than the least
 * holds a drag down still: no drag raises it that way.
 */
export function heightsFromDrag(starts: readonly number[], travel: number, step: number): number[] {
  if (starts.length === 0) return []
  const wanted = heightFromDrag(starts[0], travel, step, 0) - starts[0]
  const change = clamp(wanted, Math.min(0, MIN_HEIGHT - Math.min(...starts)), Math.max(0, MAX_HEIGHT - Math.max(...starts)))
  return starts.map((start) => tidy(stepHeight(start, change)))
}

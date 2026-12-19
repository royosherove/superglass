import * as THREE from 'three'
import { PLANE_BLIND_SINE } from '../handles/metrics'
import { cursorForScreenDirection, sightLine, worldPerPixel } from '../handles/screenSpace'
import { HIT_SLOP } from '../stage/sheets/tabHit'

/**
 * Whether the ray of the pointer passes a side of a sheet near enough to take it: within the few px that the
 * edge of a name tab forgives (stage/sheets/tabHit.ts), at every zoom. Geometry alone: who else may keep the
 * press is the side's own to ask (./SheetSides.tsx).
 */

/** A side that a ray has met. */
export interface SideMet {
  /** How far along the ray the side is taken: where the ray passes it, less its reach, so that the side comes before the sheet that it bounds. */
  distance: number
  /** The point of the side that the ray passes nearest. */
  point: THREE.Vector3
  /** The two-way arrow that says which way the side moves as the screen shows it. */
  cursor: string
}

const onRay = new THREE.Vector3()
const onSide = new THREE.Vector3()
const seen = new THREE.Vector3()
const moved = new THREE.Vector3()

/**
 * The side between the points `from` and `to` of the stage as that ray meets it, or null where the ray passes it
 * further off than its reach, or where the plane of the sheet is seen so nearly edge-on that the pointer has no
 * place on it that a drag could follow. `axis`: the way the side moves.
 */
export function sideMet(ray: THREE.Ray, camera: THREE.Camera, viewport: { width: number; height: number }, from: THREE.Vector3, to: THREE.Vector3, axis: 'x' | 'z'): SideMet | null {
  const distanceSq = ray.distanceSqToSegment(from, to, onRay, onSide)
  const reach = HIT_SLOP * worldPerPixel(camera, viewport.height, onSide)
  if (!(reach > 0) || !(distanceSq <= reach * reach)) return null
  if (Math.abs(sightLine(camera, onSide).y) <= PLANE_BLIND_SINE) return null
  seen.copy(onSide).project(camera)
  moved.copy(onSide)
  moved[axis] += reach
  moved.project(camera)
  // The screen's y runs down.
  const cursor = cursorForScreenDirection((moved.x - seen.x) * viewport.width, (seen.y - moved.y) * viewport.height)
  return { distance: Math.max(0, ray.origin.distanceTo(onRay) - reach), point: onSide.clone(), cursor }
}

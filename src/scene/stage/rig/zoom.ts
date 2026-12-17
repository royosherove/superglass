import * as THREE from 'three'
import { diagramAsDrawn } from '../drawn'
import { visibleElevations } from '../bounds'
import { MAX_SCALE, MIN_SCALE, ZOOM_GLIDE } from '../constants'
import { clamp, rayToHeight, scaleForDistance, viewBasis, zoomParallel, zoomTowards } from '../math'
import { isDiving } from './dive'
import { contentAlong } from './focus'
import type { PointerRay, RigCamera } from './RigCamera'

/** A zoom request, limited to the allowed range without ever pulling a view that is already outside it back in. */
export function limitScale(current: number, wanted: number): number {
  if (wanted > current) return Math.min(wanted, Math.max(MAX_SCALE, current))
  return Math.max(wanted, Math.min(MIN_SCALE, current))
}

/**
 * Zooms by `factor` so that whatever is under the given client position stays under it. The factor is cut short
 * at the zoom limits; returns the factor that was applied.
 *
 * With the parallel camera that is a shift of the target. With the lens the camera travels along the ray through
 * the pointer, toward the diagram it finds there (a shape, else a layer), so the thing you point at grows by
 * exactly `factor` and the camera can never fly through it. The limits are measured there too: at how big the
 * thing under the pointer is drawn, not at the focus point, which may be on another layer altogether.
 *
 * Diving through layers (docs/ARCHITECTURE.md §4.9) is the one exception to "never through it": what the camera
 * heads for is then the highest layer under the pointer that is still solid (`pickDistance` in bounds.ts), and
 * once that layer has turned to a ghost the next step heads for the one below, all the way down the stack.
 */
export function zoomAt(camera: RigCamera, factor: number, clientX: number, clientY: number): number {
  const point = camera.toView(clientX, clientY)
  if (!point) return 1
  const c = camera.controls
  const target = c.getTarget(new THREE.Vector3(), false)
  let next: THREE.Vector3
  let applied: number
  if (camera.kind === 'orthographic') {
    const scale = camera.parallel.zoom
    applied = limitScale(scale, scale * factor) / scale
    const basis = viewBasis(c.azimuthAngle, c.polarAngle)
    next = zoomParallel(target, basis, scale, applied, (point.x * point.width) / 2, (point.y * point.height) / 2)
    void c.zoomTo(scale * applied, false)
  } else {
    const ray = camera.pointerRay(clientX, clientY)
    if (!ray) return 1
    const along = ray.direction.dot(camera.forward())
    let reach = contentAlong(ray, target.y)
    // Nothing there, or so far off (a ray grazing the horizon) that a notch would be a leap: use the focus depth.
    if (reach === null || reach * along > c.distance * 20) reach = along > 1e-3 ? c.distance / along : c.distance
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.lens.fov) / 2)
    const scale = scaleForDistance(Math.max(limitDepth(ray, reach) * along, 1e-3), camera.viewport.height, tanHalf)
    applied = limitScale(scale, scale * factor) / scale
    next = zoomTowards(target, ray.origin.addScaledVector(ray.direction, reach), applied)
    c.setDistance(c.distance / applied)
  }
  void c.moveTo(next.x, next.y, next.z, false)
  camera.settle()
  return applied
}

/**
 * How far along the pointer's ray the surface is that the zoom-in limit is measured against. Normally that is
 * what the pointer is on. While diving through layers it is the bottom of the stack: the camera must be free to
 * close in on an upper layer until that layer turns to a ghost and lets it through.
 */
function limitDepth(ray: PointerRay, reach: number): number {
  if (!isDiving()) return reach
  const elevations = visibleElevations(diagramAsDrawn())
  if (elevations.length === 0) return reach
  return Math.max(reach, rayToHeight(ray.origin, ray.direction, Math.min(...elevations)) ?? reach)
}

/** The most zoom (natural log) a glide may have in hand: spinning the wheel wildly is still only so much. */
const MAX_PENDING = Math.log(12)

/**
 * Wheel zoom that has been asked for but not applied yet. Most of it is applied in the next frame and the rest
 * over a few more, which turns the notches of a mouse wheel into fluid motion without making a trackpad feel late.
 */
export class WheelGlide {
  /** Natural log of the zoom factor still to apply. */
  private remaining = 0
  private x = 0
  private y = 0

  get pending(): boolean {
    return this.remaining !== 0
  }

  /** Which way the zoom still in hand goes. */
  get direction(): 'in' | 'out' {
    return this.remaining >= 0 ? 'in' : 'out'
  }

  /** Adds e^step of zoom, aimed at a client position. */
  add(camera: RigCamera, step: number, clientX: number, clientY: number): void {
    this.remaining = clamp(this.remaining + step, -MAX_PENDING, MAX_PENDING)
    this.x = clientX
    this.y = clientY
    camera.invalidate()
  }

  /** Applies this frame's share. */
  step(camera: RigCamera, delta: number): void {
    let share = this.remaining * (1 - Math.exp(-Math.min(delta, 1 / 30) / ZOOM_GLIDE))
    if (Math.abs(this.remaining - share) < 0.002) share = this.remaining
    this.remaining -= share
    const applied = zoomAt(camera, Math.exp(share), this.x, this.y)
    // Cut short by a limit: the rest of this glide would only push against it.
    if (Math.abs(Math.log(applied) - share) > 1e-9) this.remaining = 0
    if (this.remaining !== 0) camera.invalidate()
  }

  cancel(): void {
    this.remaining = 0
  }
}

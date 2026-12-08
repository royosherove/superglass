import * as THREE from 'three'
import type { Vec3 } from '../../model/types'

/**
 * Screen-space measurements for handles, which are sized in pixels rather than world units.
 *
 * Everything here reads the camera's `position` and `quaternion` directly instead of its matrices: the matrices
 * are only refreshed when a frame is rendered, while these run before the render (in `useFrame`) and from pointer
 * events in between frames. The camera is assumed to have no transformed parent, which holds for the scene's
 * default camera.
 */

const forward = new THREE.Vector3()
const sight = new THREE.Vector3()

function isOrthographic(camera: THREE.Camera): camera is THREE.OrthographicCamera {
  return (camera as THREE.OrthographicCamera).isOrthographicCamera === true
}

/**
 * World units covered by one CSS pixel at a world point: multiply a size in pixels by this to get the world size
 * that appears that big there. Works for perspective and orthographic cameras.
 * Returns 0 for a point at or behind the camera (nothing should be drawn there).
 */
export function worldPerPixel(camera: THREE.Camera, viewportHeight: number, point: Vec3): number {
  if (!(viewportHeight > 0)) return 0
  if (isOrthographic(camera)) {
    return (camera.top - camera.bottom) / camera.zoom / viewportHeight
  }
  const cam = camera as THREE.PerspectiveCamera
  forward.set(0, 0, -1).applyQuaternion(cam.quaternion)
  // Depth along the view axis, not the distance to the eye: that is what perspective divides by.
  const depth =
    (point.x - cam.position.x) * forward.x +
    (point.y - cam.position.y) * forward.y +
    (point.z - cam.position.z) * forward.z
  if (depth <= cam.near) return 0
  return (2 * depth * Math.tan((cam.fov * Math.PI) / 360)) / cam.zoom / viewportHeight
}

/** Unit direction along which the camera sees a world point. (Reuses one vector: copy it to keep it.) */
export function sightLine(camera: THREE.Camera, point: Vec3): THREE.Vector3 {
  if (isOrthographic(camera)) return sight.set(0, 0, -1).applyQuaternion(camera.quaternion)
  return sight
    .set(point.x - camera.position.x, point.y - camera.position.y, point.z - camera.position.z)
    .normalize()
}

/**
 * Length in pixels of the segment a → b as seen on screen: the part of it across the sight line, at the scale
 * of its midpoint. Exact for an orthographic camera, and close for a perspective one at handle sizes.
 */
export function screenLength(camera: THREE.Camera, viewportHeight: number, a: Vec3, b: Vec3): number {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }
  const scale = worldPerPixel(camera, viewportHeight, mid)
  if (scale <= 0) return 0
  const s = sightLine(camera, mid)
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const along = dx * s.x + dy * s.y + dz * s.z
  const across = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along))
  return across / scale
}

/** What a handle needs to know about the view to decide whether it is usable right now. */
export interface ViewInfo {
  camera: THREE.Camera
  viewportHeight: number
}

/** True when the camera looks (nearly) along `axis` at `point`, so dragging along that axis cannot work. */
export function looksAlong(view: ViewInfo, point: Vec3, axis: Vec3, cosine: number): boolean {
  const s = sightLine(view.camera, point)
  return Math.abs(s.x * axis.x + s.y * axis.y + s.z * axis.z) > cosine
}

/** The four resize cursors, by the direction a handle moves in on screen (y down), so they follow the view. */
export function cursorForScreenDirection(dx: number, dy: number): string {
  if (dx === 0 && dy === 0) return 'move'
  // Fold the direction into half a turn: a double-headed arrow looks the same both ways.
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 180
  if (angle < 22.5 || angle >= 157.5) return 'ew-resize'
  if (angle < 67.5) return 'nwse-resize'
  if (angle < 112.5) return 'ns-resize'
  return 'nesw-resize'
}

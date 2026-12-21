import * as THREE from 'three'

/** Helpers for editor visuals that keep a constant size on screen whatever the zoom or camera angle. */

const eye = new THREE.Vector3()
const forward = new THREE.Vector3()

/** How many world units one screen pixel covers at a world point, for the camera in use. */
export function unitsPerPixel(camera: THREE.Camera, viewportHeight: number, at: THREE.Vector3): number {
  if (viewportHeight <= 0) return 1
  if (camera instanceof THREE.OrthographicCamera) {
    return (camera.top - camera.bottom) / camera.zoom / viewportHeight
  }
  if (camera instanceof THREE.PerspectiveCamera) {
    camera.getWorldPosition(eye)
    camera.getWorldDirection(forward)
    const depth = Math.max(camera.near, forward.dot(eye.subVectors(at, eye)))
    return (2 * depth * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom / viewportHeight
  }
  return 1
}

/** Editor helpers never take pointer events (ARCHITECTURE.md 4.2). */
export const noRaycast = (): null => null

/** Draw order of the editor visuals, all above the diagram itself (they ignore depth). */
export const RENDER_ORDER = {
  ghost: 900,
  guide: 910,
  preview: 920,
  /** The marks of a wall's places: under the dots, and clear of what others reckon from the preview and from the dots. */
  wallMarkHalo: 924,
  wallMark: 925,
  wallMarkLit: 926,
  dotHalo: 930,
  dot: 931,
} as const

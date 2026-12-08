import type { Camera, OrthographicCamera, PerspectiveCamera } from 'three'
import type { Vec3 } from '../../model/types'

/** Sizes on screen: how much of the world one pixel covers, for whichever camera is in use. */

function isOrthographic(camera: Camera): camera is OrthographicCamera {
  return (camera as OrthographicCamera).isOrthographicCamera === true
}

/** How much the world size of a pixel grows per world unit of depth: zero without a lens. */
export function pixelGrowth(camera: Camera, viewportHeight: number): number {
  if (isOrthographic(camera) || !(viewportHeight > 0)) return 0
  const lens = camera as PerspectiveCamera
  return (2 * Math.tan((lens.fov * Math.PI) / 360)) / Math.max(lens.zoom, 1e-6) / viewportHeight
}

/** World units covered by one screen pixel at `at` (viewport height in CSS pixels). */
export function worldPerPixel(camera: Camera, viewportHeight: number, at: Vec3): number {
  if (!(viewportHeight > 0)) return 0
  if (isOrthographic(camera)) return (camera.top - camera.bottom) / Math.max(camera.zoom, 1e-6) / viewportHeight
  // Depth along the line of sight, from the third row of the view matrix.
  const e = camera.matrixWorldInverse.elements
  const depth = -(e[2] * at.x + e[6] * at.y + e[10] * at.z + e[14])
  const near = (camera as PerspectiveCamera).near ?? 0.1
  return Math.max(depth, near) * pixelGrowth(camera, viewportHeight)
}

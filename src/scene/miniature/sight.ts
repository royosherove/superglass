import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import type { Camera } from 'three'
import type { Vec3 } from '../../model/types'
import { worldPerPixel } from '../handles/screenSpace'
import type { Sight } from './place'

const right = new Vector3()
const up = new Vector3()
const ahead = new Vector3()
const eye = new Vector3()
const point = new Vector3()

/**
 * How the camera that draws the stage sees the middle of a shape's top: the lens, or the parallel camera of the
 * 3D view without perspective. Null for a point the camera does not draw. (Reuses its vectors: one sight at a time.)
 */
export function sightOf(camera: Camera, top: Vec3, size: { width: number; height: number }): Sight | null {
  if (!(camera instanceof PerspectiveCamera || camera instanceof OrthographicCamera)) return null
  camera.updateMatrixWorld()
  // World units a pixel there; nothing where the point is not before the lens.
  const unit = worldPerPixel(camera, size.height, top)
  if (!(unit > 0)) return null
  right.setFromMatrixColumn(camera.matrixWorld, 0)
  up.setFromMatrixColumn(camera.matrixWorld, 1)
  camera.getWorldDirection(ahead)
  camera.getWorldPosition(eye)
  const depthOf = (spot: Vec3): number => point.set(spot.x, spot.y, spot.z).sub(eye).dot(ahead)
  const projected = (spot: Vec3): { x: number; y: number } => {
    const seen = point.set(spot.x, spot.y, spot.z).project(camera)
    return { x: ((seen.x + 1) / 2) * size.width, y: ((1 - seen.y) / 2) * size.height }
  }
  const pixels = 1 / unit
  const at = projected(top)
  const draws = (spot: Vec3): { x: number; y: number } => {
    if (camera instanceof OrthographicCamera || depthOf(spot) > camera.near) return projected(spot)
    // The lens draws nothing that is not before it, and would mirror it: such a point is said where the
    // pixels a unit takes at the shape's top put it.
    const from = point.set(spot.x - top.x, spot.y - top.y, spot.z - top.z)
    return { x: at.x + from.dot(right) * pixels, y: at.y - from.dot(up) * pixels }
  }
  return { right, up, ahead, near: camera.near, far: camera.far, pixels, depth: depthOf(top), draws }
}

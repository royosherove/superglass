import { Vector3 } from 'three'
import type { Camera, Object3D, PerspectiveCamera } from 'three'

const middle = new Vector3()
const eye = new Vector3()

/** How far a thing of the stage is from the reader: from the eye of a camera that has one, else from the middle of the picture. */
export function farOf(thing: Object3D, camera: Camera): number {
  thing.localToWorld(middle.set(0, 0, 0))
  if ((camera as PerspectiveCamera).isPerspectiveCamera) return middle.distanceTo(camera.getWorldPosition(eye))
  middle.project(camera)
  return Math.hypot(middle.x, middle.y)
}

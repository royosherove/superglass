import { act } from 'react'
import * as THREE from 'three'
import { frame, state } from '../../nodes/ringStage.testkit'
import { viewBasis } from '../math'

/**
 * What the tests of the real name tab share: the sheet that a tab hangs from, the stage it is drawn on, the
 * cameras that look at it and the plate as it is drawn. The group `sheet-tab` is the frame of the plate: x along
 * the name and y across it.
 */

export const SHEET = { minX: 0, minZ: 0, maxX: 400, maxZ: 300 }
export const STAGE = { width: 800, height: 600 }
export const DEG = Math.PI / 180

/** Stands a camera `azimuth` degrees round from the south and `far` from the middle of the sheet at `height`, looking down on it by `down` degrees (up at it when negative), and draws a frame. */
function stand<Camera extends THREE.OrthographicCamera | THREE.PerspectiveCamera>(camera: Camera, far: number, azimuth: number, down: number, height: number): Camera {
  const middle = new THREE.Vector3((SHEET.minX + SHEET.maxX) / 2, height, (SHEET.minZ + SHEET.maxZ) / 2)
  // Turned by the rig's own axes: straight above, the camera is still as far round the drawing as it was.
  const { right, up, forward } = viewBasis(azimuth * DEG, (90 - down) * DEG)
  camera.position.copy(forward).multiplyScalar(-far).add(middle)
  camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, forward.negate()))
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  act(() => state().set({ camera }))
  frame()
  return camera
}

/** A camera with no perspective, `azimuth` degrees round from the south and `down` degrees down, and a frame drawn. */
export function lookFrom(azimuth: number, down: number, zoom = 1, height = 0): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 0.1, 20_000)
  camera.zoom = zoom
  return stand(camera, 3000, azimuth, down, height)
}

/** A camera in perspective from the same side, near enough that an upright line of the stage leans on the screen, and a frame drawn. */
export function lookNearFrom(azimuth: number, down: number): THREE.PerspectiveCamera {
  return stand(new THREE.PerspectiveCamera(45, STAGE.width / STAGE.height, 0.1, 20_000), 1000, azimuth, down, 0)
}

/** The name tabs on the stage, in the order they were drawn. */
export function tabs(): THREE.Object3D[] {
  const found: THREE.Object3D[] = []
  state().scene.traverse((object) => {
    if (object.name === 'sheet-tab') found.push(object)
  })
  return found
}

/** A point of the plate (x along the name, y across it) in the world, and on the screen in pixels from its middle, up the screen positive. */
export function ofPlate(tab: THREE.Object3D, camera: THREE.Camera, x: number, y: number): { world: THREE.Vector3; screen: THREE.Vector2 } {
  tab.updateWorldMatrix(true, false)
  const world = new THREE.Vector3(x, y, 0).applyMatrix4(tab.matrixWorld)
  const seen = world.clone().project(camera)
  return { world, screen: new THREE.Vector2((seen.x * STAGE.width) / 2, (seen.y * STAGE.height) / 2) }
}

import * as THREE from 'three'

/**
 * For tests that need a real camera (the connection dots are placed and pressed for the camera in use): a stage
 * of 1280 x 720 seen from straight above with one pixel a unit, so the plan's point (x, z) is seen at
 * (640 + x, 360 + z) and a distance on the plan is that many pixels.
 */
export const STAGE = { width: 1280, height: 720 }

export function flatCamera(): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-640, 640, 360, -360, 1, 5000)
  camera.position.set(0, 2000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

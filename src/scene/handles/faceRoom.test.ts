import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { resizeRoom } from './crowding'
import { faceRoom } from './faceRoom'

const STAGE_HEIGHT = 720
const SHAPE = createNode({ layerId: 'l', kind: 'box', x: 0, z: 0, size: { width: 160, depth: 80 } })
const TOP = SHAPE.size.height

/** A camera that looks straight down on the shape and draws `unitsPerPixel` world units in each pixel. */
function fromAbove(unitsPerPixel: number): THREE.OrthographicCamera {
  const half = (STAGE_HEIGHT * unitsPerPixel) / 2
  const camera = new THREE.OrthographicCamera(-half * 2, half * 2, half, -half, 0.1, 5000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}
const roomAt = (unitsPerPixel: number) => faceRoom(SHAPE, TOP, { camera: fromAbove(unitsPerPixel), viewportHeight: STAGE_HEIGHT })

describe('the room a top face has on screen for its resize handles', () => {
  it('is the room of its width and its depth as they are drawn: across the face, through its middle', () => {
    expect(roomAt(1)).toEqual(resizeRoom(160, 80))
    expect(roomAt(4)).toEqual(resizeRoom(40, 20))
  })

  it('has room for the corner handles close up, and none once the shape is small on screen', () => {
    expect(roomAt(1).corners).toBe(true)
    expect(roomAt(4).corners).toBe(false)
  })

  it('follows a shape that is turned: its own width and depth, not those of the room it takes up', () => {
    const turned = { ...SHAPE, rotation: 90 }
    expect(faceRoom(turned, TOP, { camera: fromAbove(1), viewportHeight: STAGE_HEIGHT })).toEqual(resizeRoom(160, 80))
  })
})

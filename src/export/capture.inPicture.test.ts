import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { drawingOf } from '../geometry/testing/homeLoops'
import { shapeInPicture } from './capture'

/** Straight down on the ground, north at the top: 800 by 600 of it in the picture, about `x`. */
function downOn(x: number): THREE.Camera {
  const camera = new THREE.OrthographicCamera(-400, 400, 300, -300, 1, 100_000)
  camera.position.set(x, 5000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(x, 0, 0)
  camera.updateMatrixWorld()
  return camera
}

describe('whether a shape stands in the picture of a camera', () => {
  const doc = drawingOf(
    [
      { id: 'near', x: 0, z: 0 },
      { id: 'edge', x: 440, z: 0 },
      { id: 'far', x: 5000, z: 0 },
      { id: 'wide', x: 0, z: 0, width: 4000, depth: 3000 },
    ],
    [],
  )

  it('is so for a shape inside the frame and for one that the frame cuts, and not for one beside it', () => {
    expect(['near', 'edge', 'far'].map((shape) => shapeInPicture(doc, shape, downOn(0)))).toEqual([true, true, false])
    expect(['near', 'edge', 'far'].map((shape) => shapeInPicture(doc, shape, downOn(5000)))).toEqual([false, false, true])
  })

  it('is so for a shape that fills the frame, none of whose corners is in it', () => {
    expect(shapeInPicture(doc, 'wide', downOn(0))).toBe(true)
  })

  it('is not so for a shape that the drawing does not hold', () => {
    expect(shapeInPicture(doc, 'gone', downOn(0))).toBe(false)
  })

  it('is so for a shape that stands behind a camera with a lens: a part of it may be seen', () => {
    const lens = new THREE.PerspectiveCamera(35, 16 / 9, 1, 100_000)
    lens.position.set(0, 20, 0)
    lens.lookAt(0, 20, -100)
    lens.updateMatrixWorld()
    expect(shapeInPicture(doc, 'wide', lens)).toBe(true)
  })
})

import { OrthographicCamera, PerspectiveCamera } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { dashesInPicture, drawsStageAt, pictureDot, pointsOf, widthInPicture } from './pictureLine'
import { worldPerPixel } from './screen'

/** Straight down on 1000 units of ground, on a stage of 500 pixels: a pixel of it covers two units. */
function above(): OrthographicCamera {
  const camera = new OrthographicCamera(-800, 800, 500, -500, 1, 5000)
  camera.position.set(0, 1000, 0)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}

/** Through a lens, level along the ground to the north. */
function level(): PerspectiveCamera {
  const camera = new PerspectiveCamera(35, 1.6, 1, 10_000)
  camera.updateMatrixWorld()
  return camera
}

const NEAR = { x: 0, y: 0, z: -100 }
const FAR = { x: 0, y: 0, z: -900 }

afterEach(() => drawsStageAt(null))

describe('how much of the world a pixel of a picture covers', () => {
  it('is nothing while no picture is drawn, and then no way is read', () => {
    let read = 0
    const way = () => {
      read++
      return [NEAR]
    }
    expect(pictureDot(above(), way)).toBe(0)
    drawsStageAt({ scale: 0, stageHeight: 500 })
    expect(pictureDot(above(), way)).toBe(0)
    expect(read).toBe(0)
  })

  it('is twice what a pixel of the stage covers where the picture is half as large', () => {
    drawsStageAt({ scale: 0.5, stageHeight: 500 })
    expect(pictureDot(above(), () => [NEAR, FAR])).toBeCloseTo(4, 9)
    drawsStageAt({ scale: 2, stageHeight: 500 })
    expect(pictureDot(above(), () => [NEAR, FAR])).toBeCloseTo(1, 9)
  })

  it('through a lens is what it covers at the end of the way that is furthest off, whichever end that is', () => {
    drawsStageAt({ scale: 1, stageHeight: 500 })
    const most = worldPerPixel(level(), 500, FAR)
    expect(pictureDot(level(), () => [NEAR, FAR])).toBeCloseTo(most, 9)
    expect(pictureDot(level(), () => [FAR, NEAR])).toBeCloseTo(most, 9)
  })
})

describe('a line in a picture', () => {
  it('is one pixel of the picture wide at the least, and as wide as on the stage where that is more', () => {
    expect(widthInPicture(2.5, 4)).toBe(4)
    expect(widthInPicture(2.5, 1)).toBe(2.5)
    expect(widthInPicture(2.5, 0)).toBe(2.5)
  })

  it('keeps its dashes apart: a gap is two pixels long at the least, and the dash grows with it', () => {
    expect(dashesInPicture({ dash: 10, gap: 5 }, 4)).toEqual({ dash: 16, gap: 8 })
    const open = { dash: 10, gap: 8 }
    expect(dashesInPicture(open, 4)).toBe(open)
  })
})

it('reads the points of a way that is kept as numbers', () => {
  expect(pointsOf(new Float32Array([1, 2, 3, 4, 5, 6]))).toEqual([
    { x: 1, y: 2, z: 3 },
    { x: 4, y: 5, z: 6 },
  ])
})

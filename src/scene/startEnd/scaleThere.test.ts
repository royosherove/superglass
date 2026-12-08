// @vitest-environment jsdom
import { Group, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { plainThere, roomOnPage, unitAt } from './scaleThere'

/** A stage of 800 x 600 px whose content stands where the world does. */
const root = new Group()
root.updateMatrixWorld(true)

/** The flat view from above, one pixel a unit at a zoom of 1. */
function flat(zoom: number): OrthographicCamera {
  const camera = new OrthographicCamera(-400, 400, 300, -300, 0.1, 2000)
  camera.position.set(0, 500, 0)
  camera.lookAt(0, 0, 0)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  return camera
}

describe('the drawing’s own scale where a flag stands', () => {
  it('in the flat view is the zoom: one pixel a unit at 100 per cent', () => {
    expect(unitAt(new Vector3(120, 0, -40), root, flat(1), 800, 600)).toBeCloseTo(1)
    expect(unitAt(new Vector3(120, 0, -40), root, flat(0.2), 800, 600)).toBeCloseTo(0.2)
  })

  it('in 3D is read at the point itself: less far from the camera than near it, and 0 behind it', () => {
    const camera = new PerspectiveCamera(45, 800 / 600, 1, 5000)
    camera.position.set(0, 300, 600)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld(true)
    const near = unitAt(new Vector3(0, 0, 200), root, camera, 800, 600)
    const far = unitAt(new Vector3(0, 0, -800), root, camera, 800, 600)
    expect(near).toBeGreaterThan(far)
    expect(far).toBeGreaterThan(0)
    expect(unitAt(new Vector3(0, 300, 2000), root, camera, 800, 600)).toBe(0)
  })
})

describe('the room a flag takes on the page', () => {
  const large = { width: 38, height: 46 }
  const shape = { x: 0, y: 0, width: 132, height: 100 }

  it('is its table’s box at 100 per cent and nearer, and shrinks with the drawing when the view is zoomed out', () => {
    expect(roomOnPage(large, 1, shape)).toEqual(large)
    expect(roomOnPage(large, 3, shape)).toEqual(large)
    expect(roomOnPage(large, 0.5, { ...shape, width: 66, height: 50 })).toEqual({ width: 19, height: 23 })
  })

  it('is never wider or taller than its shape is on the page', () => {
    expect(roomOnPage(large, 1, { ...shape, width: 30 })).toEqual({ width: 30, height: 36 })
    expect(roomOnPage(large, 1, { ...shape, height: 23 })).toEqual({ width: 19, height: 23 })
  })

  it('zoomed out stays a flag while its shape is 16 px across or more: 8 px wide at the least, and never more than half as wide as its shape', () => {
    expect(roomOnPage(large, 0.15, { ...shape, width: 20, height: 15 })).toEqual({ width: 8, height: 10 })
    expect(roomOnPage(large, 0.15, { ...shape, width: 16, height: 12 })).toEqual({ width: 8, height: 10 })
    expect(roomOnPage(large, 0.9, { ...shape, width: 60, height: 45 })).toEqual({ width: 30, height: 36 })
    expect(plainThere({ ...shape, width: 16 })).toBe(false)
    // A zone has no room of its own: its flag stays a flag.
    expect(roomOnPage(large, 0, undefined)).toEqual({ width: 8, height: 10 })
    expect(plainThere(undefined)).toBe(false)
  })

  it('on a shape under 16 px across is a plain mark at the drawing’s scale, which never goes entirely: a sign’s least size remains', () => {
    expect(plainThere({ ...shape, width: 15 })).toBe(true)
    expect(roomOnPage(large, 0.11, { ...shape, width: 15, height: 11 })).toEqual({ width: 4, height: 5 })
    expect(roomOnPage(large, 0.01, { ...shape, width: 1, height: 1 })).toEqual({ width: 4, height: 5 })
  })
})

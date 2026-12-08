import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { cursorForScreenDirection, looksAlong, screenLength, sightLine, worldPerPixel } from './screenSpace'

const HEIGHT = 800

function perspective(position: [number, number, number], target: [number, number, number]): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(35, 1.6, 1, 100000)
  camera.position.set(...position)
  camera.lookAt(...target)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

function topDown(zoom: number): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-640, 640, 400, -400, 1, 100000)
  camera.zoom = zoom
  camera.position.set(0, 2000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

/** Pixel distance between two world points as the camera really projects them. */
function projectedPixels(camera: THREE.Camera, a: THREE.Vector3, b: THREE.Vector3, width: number): number {
  const pa = a.clone().project(camera)
  const pb = b.clone().project(camera)
  return Math.hypot(((pa.x - pb.x) * width) / 2, ((pa.y - pb.y) * HEIGHT) / 2)
}

describe('world units per pixel', () => {
  it('is one over the zoom for an orthographic camera, wherever the point is', () => {
    expect(worldPerPixel(topDown(1), HEIGHT, { x: 0, y: 0, z: 0 })).toBeCloseTo(1)
    expect(worldPerPixel(topDown(2), HEIGHT, { x: 300, y: 50, z: -200 })).toBeCloseTo(0.5)
    expect(worldPerPixel(topDown(0.25), HEIGHT, { x: 0, y: 0, z: 0 })).toBeCloseTo(4)
  })

  it('matches what a perspective camera actually projects', () => {
    const camera = perspective([520, 640, 860], [0, 0, 0])
    for (const point of [new THREE.Vector3(0, 0, 0), new THREE.Vector3(-300, 28, 120), new THREE.Vector3(400, 240, -200)]) {
      const scale = worldPerPixel(camera, HEIGHT, point)
      // A segment of 10 pixels' worth of world units, across the view, must cover 10 pixels.
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
      const other = point.clone().addScaledVector(right, scale * 10)
      expect(projectedPixels(camera, point, other, HEIGHT * 1.6)).toBeCloseTo(10, 1)
    }
  })

  it('grows with distance and shrinks with zoom for a perspective camera', () => {
    const camera = perspective([0, 0, 1000], [0, 0, 0])
    const near = worldPerPixel(camera, HEIGHT, { x: 0, y: 0, z: 500 })
    const far = worldPerPixel(camera, HEIGHT, { x: 0, y: 0, z: 0 })
    expect(far).toBeCloseTo(near * 2)
    camera.zoom = 2
    expect(worldPerPixel(camera, HEIGHT, { x: 0, y: 0, z: 0 })).toBeCloseTo(far / 2)
  })

  it('is zero behind the camera and for a viewport without height', () => {
    const camera = perspective([0, 0, 1000], [0, 0, 0])
    expect(worldPerPixel(camera, HEIGHT, { x: 0, y: 0, z: 1500 })).toBe(0)
    expect(worldPerPixel(camera, 0, { x: 0, y: 0, z: 0 })).toBe(0)
  })
})

describe('what the camera can tell apart', () => {
  it('a top-down view looks along the vertical axis but not along the layer axes', () => {
    const view = { camera: topDown(1), viewportHeight: HEIGHT }
    const at = { x: 100, y: 0, z: 50 }
    expect(looksAlong(view, at, { x: 0, y: 1, z: 0 }, 0.97)).toBe(true)
    expect(looksAlong(view, at, { x: 1, y: 0, z: 0 }, 0.97)).toBe(false)
    expect(looksAlong(view, at, { x: 0, y: 0, z: 1 }, 0.97)).toBe(false)
  })

  it('a view from the front looks along Z', () => {
    const view = { camera: perspective([0, 20, 900], [0, 20, 0]), viewportHeight: HEIGHT }
    const at = { x: 0, y: 20, z: 0 }
    expect(looksAlong(view, at, { x: 0, y: 0, z: 1 }, 0.97)).toBe(true)
    expect(looksAlong(view, at, { x: 1, y: 0, z: 0 }, 0.97)).toBe(false)
    expect(looksAlong(view, at, { x: 0, y: 1, z: 0 }, 0.97)).toBe(false)
  })

  it('the sight line of a perspective camera points from the eye to the point', () => {
    const camera = perspective([0, 0, 1000], [0, 0, 0])
    const s = sightLine(camera, { x: 1000, y: 0, z: 0 })
    expect(s.x).toBeCloseTo(Math.SQRT1_2)
    expect(s.z).toBeCloseTo(-Math.SQRT1_2)
  })
})

describe('length on screen', () => {
  it('is the world length over the scale for a segment across the view', () => {
    const camera = topDown(2)
    expect(screenLength(camera, HEIGHT, { x: 0, y: 0, z: 0 }, { x: 160, y: 0, z: 0 })).toBeCloseTo(320)
  })

  it('is nothing for a segment seen end-on', () => {
    const camera = topDown(1)
    expect(screenLength(camera, HEIGHT, { x: 0, y: 0, z: 0 }, { x: 0, y: 120, z: 0 })).toBeCloseTo(0)
  })

  it('agrees with a real projection in perspective', () => {
    const camera = perspective([520, 640, 860], [0, 0, 0])
    const a = new THREE.Vector3(-80, 28, -40)
    const b = new THREE.Vector3(80, 28, -40)
    const real = projectedPixels(camera, a, b, HEIGHT * 1.6)
    expect(screenLength(camera, HEIGHT, a, b)).toBeGreaterThan(real * 0.93)
    expect(screenLength(camera, HEIGHT, a, b)).toBeLessThan(real * 1.07)
  })
})

describe('resize cursors', () => {
  it('follow the direction on screen (y down)', () => {
    expect(cursorForScreenDirection(10, 0)).toBe('ew-resize')
    expect(cursorForScreenDirection(-10, 0)).toBe('ew-resize')
    expect(cursorForScreenDirection(0, 10)).toBe('ns-resize')
    expect(cursorForScreenDirection(0, -10)).toBe('ns-resize')
    // towards the bottom right: the ↘ diagonal
    expect(cursorForScreenDirection(10, 10)).toBe('nwse-resize')
    expect(cursorForScreenDirection(-10, -10)).toBe('nwse-resize')
    // towards the top right: the ↗ diagonal
    expect(cursorForScreenDirection(10, -10)).toBe('nesw-resize')
    expect(cursorForScreenDirection(-10, 10)).toBe('nesw-resize')
    expect(cursorForScreenDirection(0, 0)).toBe('move')
  })

  it('switch at the eighths of a turn', () => {
    expect(cursorForScreenDirection(10, 4)).toBe('ew-resize')
    expect(cursorForScreenDirection(10, 4.2)).toBe('nwse-resize')
    expect(cursorForScreenDirection(4, 10)).toBe('ns-resize')
  })
})

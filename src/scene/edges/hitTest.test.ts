import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../../model/types'
import { boundingRadius, hitPath, hitPlate, rayGap } from './hitTest'
import type { PickRay } from './hitTest'

/** A ray straight down onto the layer plane at (x, z), from 500 above. */
function down(x: number, z: number): PickRay {
  return { origin: { x, y: 500, z }, direction: { x: 0, y: -1, z: 0 } }
}

const PATH: Vec3[] = [
  { x: 0, y: 12, z: 0 },
  { x: 100, y: 12, z: 0 },
  { x: 100, y: 12, z: 80 },
]
const within5 = () => 5

describe('hitPath', () => {
  it('hits a path the ray passes within reach of', () => {
    const hit = hitPath(down(50, 3), PATH, within5)!
    expect(hit.distance).toBeCloseTo(488, 9)
    expect(hit.point).toEqual({ x: 50, y: 12, z: 0 })
    expect(hit.miss).toBeCloseTo(0.6, 9)
  })

  it('misses a path the ray passes outside reach of', () => {
    expect(hitPath(down(50, 5.1), PATH, within5)).toBeNull()
    expect(hitPath(down(-6, 0), PATH, within5)).toBeNull()
    expect(hitPath(down(104, 84), PATH, within5)).toBeNull()
  })

  it('is dead on when the ray crosses the path', () => {
    const hit = hitPath(down(100, 40), PATH, within5)!
    expect(hit.miss).toBeCloseTo(0, 9)
    expect(hit.point).toEqual({ x: 100, y: 12, z: 40 })
  })

  it('prefers the piece the ray comes closest to', () => {
    const hit = hitPath(down(97, 4), PATH, within5)!
    // 3 from the second leg, 4 from the first.
    expect(hit.point.x).toBe(100)
    expect(hit.miss).toBeCloseTo(0.6, 9)
  })

  it('works for a slanted ray and reports the point on the path, not on the ray', () => {
    const d = Math.SQRT1_2
    const ray: PickRay = { origin: { x: 50, y: 112, z: -100 }, direction: { x: 0, y: -d, z: d } }
    const hit = hitPath(ray, PATH, within5)!
    expect(hit.point.x).toBeCloseTo(50, 9)
    expect(hit.point.z).toBeCloseTo(0, 9)
    expect(hit.distance).toBeCloseTo(100 * Math.SQRT2, 6)
  })

  it('lets the tolerance vary along the path', () => {
    const farEndOnly = (p: Vec3) => (p.z > 40 ? 10 : 1)
    expect(hitPath(down(108, 60), PATH, farEndOnly)).not.toBeNull()
    expect(hitPath(down(50, 8), PATH, farEndOnly)).toBeNull()
  })

  it('ignores what lies behind the start of the ray', () => {
    const up: PickRay = { origin: { x: 50, y: 500, z: 0 }, direction: { x: 0, y: 1, z: 0 } }
    expect(hitPath(up, PATH, within5)).toBeNull()
  })

  it('copes with a path of one point or none', () => {
    expect(hitPath(down(0, 0), [], within5)).toBeNull()
    expect(hitPath(down(0, 0), [PATH[0]], within5)).toBeNull()
    expect(hitPath(down(0, 0), [PATH[0], PATH[0]], within5)).not.toBeNull()
  })
})

describe('hitPlate', () => {
  const flat = {
    centre: { x: 50, y: 14, z: 0 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 0, z: -1 },
    halfWidth: 20,
    halfHeight: 8,
  }

  it('hits inside the rectangle and misses outside it', () => {
    expect(hitPlate(down(65, 5), flat)).toEqual({ distance: 486, point: { x: 65, y: 14, z: 5 } })
    expect(hitPlate(down(71, 0), flat)).toBeNull()
    expect(hitPlate(down(50, 9), flat)).toBeNull()
  })

  it('misses a plate seen edge-on or lying behind the ray', () => {
    const along: PickRay = { origin: { x: 0, y: 14, z: 0 }, direction: { x: 1, y: 0, z: 0 } }
    expect(hitPlate(along, flat)).toBeNull()
    const away: PickRay = { origin: { x: 50, y: 500, z: 0 }, direction: { x: 0, y: 1, z: 0 } }
    expect(hitPlate(away, flat)).toBeNull()
  })

  it('works for a plate that faces the camera', () => {
    const facing = { ...flat, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } }
    const ray: PickRay = { origin: { x: 60, y: 18, z: 300 }, direction: { x: 0, y: 0, z: -1 } }
    expect(hitPlate(ray, facing)).toEqual({ distance: 300, point: { x: 60, y: 18, z: 0 } })
    expect(hitPlate({ ...ray, origin: { x: 60, y: 30, z: 300 } }, facing)).toBeNull()
  })
})

describe('bounds', () => {
  it('measures the sphere that holds a path', () => {
    expect(boundingRadius(PATH, { x: 50, y: 12, z: 40 })).toBeCloseTo(Math.hypot(50, 40), 9)
    expect(boundingRadius([], { x: 0, y: 0, z: 0 })).toBe(0)
  })

  it('measures how close a ray passes to a point', () => {
    expect(rayGap(down(3, 4), { x: 0, y: 12, z: 0 })).toBeCloseTo(5, 9)
    // Behind the ray's start the gap is measured from the start itself.
    expect(rayGap(down(0, 0), { x: 0, y: 600, z: 0 })).toBeCloseTo(100, 9)
  })
})

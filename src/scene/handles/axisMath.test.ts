import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../../model/types'
import { MAX_HEIGHT, MIN_HEIGHT } from '../../commands/arrange'
import { closestOnAxis, heightFromDrag, heightsFromDrag, liftTravel, nearestOnRay, snappedTravel } from './axisMath'
import type { Ray3 } from './axisMath'

const X: Vec3 = { x: 1, y: 0, z: 0 }
const Y: Vec3 = { x: 0, y: 1, z: 0 }

function rayThrough(from: Vec3, to: Vec3): Ray3 {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
  const len = Math.hypot(d.x, d.y, d.z)
  return { origin: from, direction: { x: d.x / len, y: d.y / len, z: d.z / len } }
}

describe('closest point on an axis', () => {
  it('is where a ray that crosses the axis meets it', () => {
    const eye = { x: 200, y: 300, z: 400 }
    const origin = { x: 10, y: 5, z: -20 }
    expect(closestOnAxis(rayThrough(eye, { x: 73, y: 5, z: -20 }), origin, X)).toBeCloseTo(63)
    expect(closestOnAxis(rayThrough(eye, { x: -40, y: 5, z: -20 }), origin, X)).toBeCloseTo(-50)
    expect(closestOnAxis(rayThrough(eye, { x: 10, y: 95, z: -20 }), origin, Y)).toBeCloseTo(90)
  })

  it('is the foot of the common perpendicular when the ray passes beside the axis', () => {
    // A ray straight down at x = 30, 12 units in front of the X axis: nearest point on the axis is x = 30.
    const ray: Ray3 = { origin: { x: 30, y: 100, z: 12 }, direction: { x: 0, y: -1, z: 0 } }
    expect(closestOnAxis(ray, { x: 0, y: 0, z: 0 }, X)).toBeCloseTo(30)
  })

  it('matches the vertical-line maths used for lifting (axis through x, z)', () => {
    const ray = rayThrough({ x: 500, y: 420, z: 700 }, { x: 40, y: 64, z: -30 })
    expect(closestOnAxis(ray, { x: 40, y: 0, z: -30 }, Y)).toBeCloseTo(64)
  })

  it('gives up when the pointer looks straight along the axis', () => {
    const along: Ray3 = { origin: { x: -500, y: 0.1, z: 0 }, direction: X }
    expect(closestOnAxis(along, { x: 0, y: 0, z: 0 }, X)).toBeNull()
    const down: Ray3 = { origin: { x: 3, y: 900, z: 4 }, direction: { x: 0, y: -1, z: 0 } }
    expect(closestOnAxis(down, { x: 0, y: 0, z: 0 }, Y)).toBeNull()
  })
})

describe('the point of a ray nearest to a place', () => {
  it('is the foot of the perpendicular from that place: on the ray, so under the pointer', () => {
    // Seen from the front: a ray along -z, 40 above and 30 beside a place on the ground.
    const ray: Ray3 = { origin: { x: 30, y: 40, z: 500 }, direction: { x: 0, y: 0, z: -1 } }
    expect(nearestOnRay(ray, { x: 0, y: 0, z: 120 })).toEqual({ x: 30, y: 40, z: 120 })
  })

  it('is never behind the eye', () => {
    const ray: Ray3 = { origin: { x: 0, y: 0, z: 500 }, direction: { x: 0, y: 0, z: -1 } }
    expect(nearestOnRay(ray, { x: 5, y: 5, z: 900 })).toEqual({ x: 0, y: 0, z: 500 })
  })
})

describe('travel along an axis', () => {
  it('is the pointer travel when snapping is off', () => {
    expect(snappedTravel(13, 37.456, 0)).toBe(37.46)
    expect(Object.is(snappedTravel(13, -0.001, 0), 0)).toBe(true)
  })

  it('lands the anchor on the grid when snapping is on', () => {
    expect(snappedTravel(13, 31, 20)).toBe(27) // 13 → 40
    expect(snappedTravel(-150, 4, 20)).toBe(10) // −150 → −140
    expect(snappedTravel(-150, -6, 20)).toBe(-10) // −150 → −160
  })

  it('stays put for small moves of something already on the grid', () => {
    expect(snappedTravel(40, 9, 20)).toBe(0)
    expect(snappedTravel(40, 11, 20)).toBe(20)
  })
})

describe('lifting', () => {
  it('snaps to the step and never goes below the layer', () => {
    expect(liftTravel([0], 23, 10)).toBe(20)
    expect(liftTravel([0], -50, 10)).toBe(0)
    expect(liftTravel([60], -200, 10)).toBe(-60)
    expect(liftTravel([60], -33, 10)).toBe(-30)
    expect(liftTravel([7], 4.2, 0)).toBe(4.2)
  })

  it('moves several shapes together and stops when the lowest shape lands', () => {
    expect(liftTravel([40, 10, 80], -25, 10)).toBe(-10)
    expect(liftTravel([40, 10, 80], 24, 10)).toBe(20) // anchor 40 → 60
    expect(liftTravel([], 25, 10)).toBe(0)
  })
})

describe('height', () => {
  it('follows the drag, snapped, and keeps a minimum', () => {
    expect(heightFromDrag(28, 14, 10, 2)).toBe(40)
    expect(heightFromDrag(28, 14.337, 0, 2)).toBe(42.34)
    expect(heightFromDrag(28, -100, 10, 2)).toBe(2)
    expect(heightFromDrag(28, -27, 10, 2)).toBe(2)
  })

  it('of several shapes: the first lands on the step and every other one changes by as much', () => {
    expect(heightsFromDrag([28], 14, 10)).toEqual([40])
    expect(heightsFromDrag([28, 90, 50], 14, 10)).toEqual([40, 102, 62])
    expect(heightsFromDrag([28], 14.337, 1)).toEqual([42])
    expect(heightsFromDrag([], 14, 10)).toEqual([])
  })

  it('stops where the lowest reaches the least or the tallest the greatest, so the shapes keep their differences', () => {
    expect(heightsFromDrag([28], -100, 10)).toEqual([MIN_HEIGHT])
    expect(heightsFromDrag([28, 10], -100, 10)).toEqual([20, MIN_HEIGHT])
    expect(heightsFromDrag([28, MAX_HEIGHT - 5], 100, 10)).toEqual([33, MAX_HEIGHT])
  })

  it('leaves a shape that a file gave less than the least as it is in a drag down, and a drag up takes it past the least', () => {
    expect(heightsFromDrag([0], -30, 10)).toEqual([0])
    expect(heightsFromDrag([28, 0], -30, 10)).toEqual([28, 0])
    expect(heightsFromDrag([0], 6, 10)).toEqual([10])
    expect(heightsFromDrag([0], 1.3, 1)).toEqual([MIN_HEIGHT])
  })
})

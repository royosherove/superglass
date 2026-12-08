import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { rotateLocal } from '../../model/geometry'
import { normalizeAngle, pointerAngle, rotationFromDrag, shortestTurn } from './rotateMath'

describe('angles', () => {
  it('normalise into one turn without a negative zero', () => {
    expect(normalizeAngle(0)).toBe(0)
    expect(Object.is(normalizeAngle(-0), 0)).toBe(true)
    expect(normalizeAngle(360)).toBe(0)
    expect(normalizeAngle(-15)).toBe(345)
    expect(normalizeAngle(725)).toBe(5)
  })

  it('read the pointer direction clockwise from north', () => {
    const c = { x: 10, z: 20 }
    expect(pointerAngle(c, { x: 10, z: -30 })).toBeCloseTo(0)
    expect(pointerAngle(c, { x: 60, z: 20 })).toBeCloseTo(90)
    expect(pointerAngle(c, { x: 10, z: 70 })).toBeCloseTo(180)
    expect(pointerAngle(c, { x: -40, z: 20 })).toBeCloseTo(270)
  })

  it('agree with the model: the knob of a shape rotated by r sits at angle r', () => {
    for (const rotation of [0, 20, 90, 145, 200, 359]) {
      const node = createNode({ layerId: 'l', x: 5, z: 7, rotation })
      const north = rotateLocal(node, 0, -100)
      const knob = { x: node.position.x + north.x, z: node.position.z + north.z }
      expect(pointerAngle(node.position, knob)).toBeCloseTo(rotation)
    }
  })

  it('take the short way round', () => {
    expect(shortestTurn(350)).toBe(-10)
    expect(shortestTurn(10)).toBe(10)
    expect(shortestTurn(180)).toBe(180)
    expect(shortestTurn(-190)).toBe(170)
  })
})

describe('rotating by the knob', () => {
  it('snaps to 15 degree steps', () => {
    expect(rotationFromDrag(0, 0, 7, 15)).toBe(0)
    expect(rotationFromDrag(0, 0, 8, 15)).toBe(15)
    expect(rotationFromDrag(0, 0, 44, 15)).toBe(45)
    expect(rotationFromDrag(0, 0, 100, 15)).toBe(105)
  })

  it('snaps the resulting rotation, not the amount turned', () => {
    // A shape at 20° turned by 2° is at 22°, nearest step 15°; turned by 4° it is at 24°, nearest step 30°.
    expect(rotationFromDrag(20, 0, 2, 15)).toBe(15)
    expect(rotationFromDrag(20, 0, 4, 15)).toBe(30)
  })

  it('does not jump when the knob is grabbed off-centre', () => {
    expect(rotationFromDrag(30, 33, 33, 15)).toBe(30)
    expect(rotationFromDrag(30, 33, 48, 15)).toBe(45)
  })

  it('turns freely in whole degrees when snapping is off', () => {
    expect(rotationFromDrag(20, 0, 3.4, 0)).toBe(23)
    expect(rotationFromDrag(0, 10, 47.6, 0)).toBe(38)
  })

  it('wraps around a full turn in both directions', () => {
    expect(rotationFromDrag(350, 350, 5, 15)).toBe(0)
    expect(rotationFromDrag(350, 350, 20, 15)).toBe(15)
    expect(rotationFromDrag(10, 10, 350, 15)).toBe(345)
    expect(rotationFromDrag(0, 0, 359, 0)).toBe(359)
    expect(Object.is(rotationFromDrag(0, 5, 1, 15), 0)).toBe(true)
  })
})

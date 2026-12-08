import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../model/types'
import { planLength, runsRound, selfCrossings, turningCorners, turnsBack } from './selfCross'

const route = (...corners: Array<[x: number, z: number]>): Vec3[] => corners.map(([x, z]) => ({ x, y: 0, z }))

/** T1's first connector as the router gives it: a C round its end shape. */
const ROUND = route([80, 0], [108, 0], [108, -68], [-408, -68], [-408, 40], [-380, 40])

describe('what one route does to itself', () => {
  it('counts the pairs of its legs, not neighbours, that cut each other', () => {
    expect(selfCrossings(route([0, 0], [100, 0], [100, 100], [50, 100], [50, -50]))).toBe(1)
    expect(selfCrossings(ROUND)).toBe(0)
    // Two legs that only meet at a corner, or touch at an end, do not cut.
    expect(selfCrossings(route([0, 0], [100, 0], [100, 100], [0, 100], [0, 0]))).toBe(0)
  })

  it('counts a leg that ends on an earlier leg, and one that runs along it: a ring that closes on its own line', () => {
    // East to 450, down, back west, up to the line again at 250 and on east along the first leg.
    expect(selfCrossings(route([80, 0], [450, 0], [450, 68], [250, 68], [250, 0], [620, 0]))).toBeGreaterThan(0)
    // A leg that only ends on an earlier one.
    expect(selfCrossings(route([0, 0], [200, 0], [200, 100], [100, 100], [100, 0]))).toBe(1)
    // A leg that lies on an earlier one end to end.
    expect(selfCrossings(route([0, 0], [100, 0], [100, 50], [100, 0], [0, 0]))).toBe(1)
    // Three legs on one line, one after the other, meet nowhere but at their ends.
    expect(selfCrossings(route([0, 0], [100, 0], [200, 0], [300, 0]))).toBe(0)
  })

  it('says whether a route runs past a rectangle on two opposite sides', () => {
    const shape = { minX: -80, maxX: 80, minZ: -40, maxZ: 40 }
    // Out by the west side, under the shape, up east of it and back west over it.
    expect(runsRound(route([-80, 0], [-108, 0], [-108, 68], [300, 68], [300, -68], [-392, -68], [-392, 0], [-420, 0]), shape)).toBe(true)
    // Over it alone (a C round the other end) is not round it.
    expect(runsRound(ROUND, { minX: -80, maxX: 80, minZ: -40, maxZ: 40 })).toBe(false)
    expect(runsRound(route([-200, -100], [-200, 100], [200, 100], [200, -100]), shape)).toBe(true)
  })

  it('counts the turns back along one axis: a U is one, round its own end is two', () => {
    expect(turnsBack(route([0, 0], [100, 0], [100, 50]))).toBe(0)
    expect(turnsBack(route([0, 0], [100, 0], [100, 50], [0, 50]))).toBe(1)
    expect(turnsBack(ROUND)).toBe(2)
  })

  it('measures a route on the plan and finds the corners it turns at; a point met twice is one', () => {
    expect(planLength(ROUND)).toBe(28 + 68 + 516 + 108 + 28)
    expect(turningCorners(route([0, 0], [50, 0], [50, 0], [100, 0], [100, 80], [200, 80]))).toEqual(route([100, 0], [100, 80]))
  })
})

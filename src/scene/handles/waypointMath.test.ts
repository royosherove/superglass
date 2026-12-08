import { describe, expect, it } from 'vitest'
import type { Vec2, Vec3 } from '../../model/types'
import {
  bendableLegs,
  insertIndexForLeg,
  nearestOnPath,
  waypointStations,
  waypointWorld,
  withWaypointInserted,
  withWaypointMoved,
  withWaypointRemoved,
} from './waypointMath'

const p = (x: number, z: number, y = 12): Vec3 => ({ x, y, z })
const w = (x: number, z: number): Vec2 => ({ x, z })

describe('legs of a route', () => {
  it('have a handle in the middle of each', () => {
    const legs = bendableLegs([p(0, 0), p(100, 0), p(100, 60)])
    expect(legs.map((l) => l.index)).toEqual([0, 1])
    expect(legs[0].mid).toEqual({ x: 50, y: 12, z: 0 })
    expect(legs[1].mid).toEqual({ x: 100, y: 12, z: 30 })
  })

  it('skip risers between layers: a vertical leg cannot be bent on the plan', () => {
    const route = [p(0, 0, 12), p(80, 0, 12), p(80, 0, 252), p(200, 0, 252)]
    expect(bendableLegs(route).map((l) => l.index)).toEqual([0, 2])
  })

  it('a sloping leg between layers is bendable and its handle sits half way up', () => {
    const legs = bendableLegs([p(0, 0, 12), p(100, 0, 252)])
    expect(legs).toHaveLength(1)
    expect(legs[0].mid).toEqual({ x: 50, y: 132, z: 0 })
  })
})

describe('order of bend points', () => {
  it('a first bend goes at index 0', () => {
    expect(insertIndexForLeg([p(0, 0), p(200, 0)], undefined, 0)).toBe(0)
    expect(insertIndexForLeg([p(0, 0), p(200, 0)], [], 0)).toBe(0)
  })

  it('a bend on a leg goes after the bend points the route has already passed', () => {
    // source → W1 → corner → W2 → target
    const route = [p(0, 0), p(100, 0), p(100, 80), p(220, 80), p(220, 160)]
    const bends = [w(100, 0), w(220, 80)]
    expect(waypointStations(route, bends)).toEqual([100, 300])
    expect(insertIndexForLeg(route, bends, 0)).toBe(0)
    expect(insertIndexForLeg(route, bends, 1)).toBe(1)
    expect(insertIndexForLeg(route, bends, 2)).toBe(1)
    expect(insertIndexForLeg(route, bends, 3)).toBe(2)
  })

  it('handles a bend point that sits inside a straight leg', () => {
    // The router merged collinear corners: one leg, with a bend point 30% along it.
    const route = [p(0, 0), p(200, 0)]
    expect(insertIndexForLeg(route, [w(60, 0)], 0)).toBe(1)
    expect(insertIndexForLeg(route, [w(140, 0)], 0)).toBe(0)
  })

  it('walks a route that passes the same place twice in order', () => {
    // Out along z = 0, a loop, and back through (100, 0) again.
    const route = [p(0, 0), p(100, 0), p(100, 100), p(200, 100), p(200, 0), p(100, 0), p(100, -80)]
    const bends = [w(100, 0), w(200, 100), w(100, 0)]
    const stations = waypointStations(route, bends)
    expect(stations).toEqual([100, 300, 500])
    // A bend on the last leg comes after all three.
    expect(insertIndexForLeg(route, bends, 5)).toBe(3)
    // A bend on the leg before the loop closes goes between the second and the third.
    expect(insertIndexForLeg(route, bends, 4)).toBe(2)
  })

  it('ignores risers when measuring along the route', () => {
    const route = [p(0, 0, 12), p(100, 0, 12), p(100, 0, 252), p(300, 0, 252)]
    expect(waypointStations(route, [w(100, 0), w(200, 0)])).toEqual([100, 200])
    expect(insertIndexForLeg(route, [w(200, 0)], 2)).toBe(1)
    expect(insertIndexForLeg(route, [w(200, 0)], 0)).toBe(0)
  })

  it('copes with bend points the route does not pass through exactly', () => {
    // A curved route only approximates its bend points.
    const route = [p(0, 0), p(90, 10), p(210, 70), p(300, 80)]
    const bends = [w(100, 0), w(200, 80)]
    const [a, b] = waypointStations(route, bends)
    expect(a).toBeLessThan(b)
    expect(insertIndexForLeg(route, bends, 1)).toBe(1)
  })
})

describe('bend point handles', () => {
  it('sit at the height the route has there', () => {
    const route = [p(0, 0, 12), p(100, 0, 12), p(100, 0, 252), p(300, 0, 252)]
    expect(waypointWorld(route, w(50, 0), 0)).toEqual({ x: 50, y: 12, z: 0 })
    expect(waypointWorld(route, w(200, 0), 0)).toEqual({ x: 200, y: 252, z: 0 })
    // half way up a sloping leg
    expect(waypointWorld([p(0, 0, 0), p(100, 0, 200)], w(50, 0), 0).y).toBeCloseTo(100)
  })

  it('stay where the bend point is even when the route does not reach it', () => {
    expect(waypointWorld([p(0, 0), p(100, 0)], w(40, 90), 0)).toEqual({ x: 40, y: 12, z: 90 })
    expect(waypointWorld([], w(40, 90), 33)).toEqual({ x: 40, y: 33, z: 90 })
  })
})

describe('nearest point on a drawn path', () => {
  it('snaps a point onto the path', () => {
    const path = [p(0, 0, 0), p(100, 0, 0), p(100, 100, 0)]
    expect(nearestOnPath(path, { x: 40, y: 0, z: 30 })).toEqual({ x: 40, y: 0, z: 0 })
    expect(nearestOnPath(path, { x: 140, y: 0, z: 60 })).toEqual({ x: 100, y: 0, z: 60 })
    expect(nearestOnPath(path, { x: -50, y: 0, z: -50 })).toEqual({ x: 0, y: 0, z: 0 })
    expect(nearestOnPath([], { x: 1, y: 2, z: 3 })).toEqual({ x: 1, y: 2, z: 3 })
  })
})

describe('editing the list of bend points', () => {
  const list = [w(1, 1), w(2, 2)]

  it('inserts without touching the original', () => {
    expect(withWaypointInserted(list, 1, w(9, 9))).toEqual([w(1, 1), w(9, 9), w(2, 2)])
    expect(withWaypointInserted(undefined, 0, w(9, 9))).toEqual([w(9, 9)])
    expect(withWaypointInserted(list, 99, w(9, 9))).toEqual([w(1, 1), w(2, 2), w(9, 9)])
    expect(list).toEqual([w(1, 1), w(2, 2)])
  })

  it('moves one', () => {
    const moved = withWaypointMoved(list, 0, w(7, 8))
    expect(moved).toEqual([w(7, 8), w(2, 2)])
    expect(moved[1]).not.toBe(list[1])
  })

  it('removes one', () => {
    expect(withWaypointRemoved(list, 0)).toEqual([w(2, 2)])
    expect(withWaypointRemoved(list, 5)).toEqual(list)
    expect(withWaypointRemoved(undefined, 0)).toEqual([])
  })
})

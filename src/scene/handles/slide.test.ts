import { describe, expect, it } from 'vitest'
import { getRoutes, routeEdge } from '../../geometry/routing'
import type { ArchDocument, EdgeItem, Vec2, Vec3 } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { tiny } from '../../samples/testing'
import { workflowFlat } from '../../samples/workflow'
import {
  allOnLine,
  doublingsBack,
  insertIndexAt,
  isRise,
  pieceAt,
  placeOnPlan,
  planOf,
  pullOf,
  sameCorners,
  slideLeg,
  stationOf,
} from './waypointMath'

/** A route as rule A's tests ask it: a copy of the connector with other bend points, routed alone. */
function routed(doc: ArchDocument, edge: EdgeItem, waypoints: Vec2[] | undefined): Vec3[] {
  const copy = { ...edge }
  if (waypoints && waypoints.length > 0) copy.waypoints = waypoints
  else delete copy.waypoints
  const route = routeEdge(doc, copy)
  if (!route) throw new Error(`no route for ${edge.id}`)
  return route.points
}

/** True when the plan of a route holds a leg from `a` to `b`. */
function holdsLeg(points: readonly Vec3[], a: Vec2, b: Vec2): boolean {
  const { corners } = planOf(points)
  return corners.some(
    (c, i) => i + 1 < corners.length && Math.hypot(c.x - a.x, c.z - a.z) < 1 && Math.hypot(corners[i + 1].x - b.x, corners[i + 1].z - b.z) < 1,
  )
}

/** Every leg of the plan is level or upright. */
function square(points: readonly Vec3[]): boolean {
  const { corners } = planOf(points)
  return corners.every((c, i) => i === 0 || Math.abs(c.x - corners[i - 1].x) < 1e-6 || Math.abs(c.z - corners[i - 1].z) < 1e-6)
}

const at = (x: number, z: number, y = 0): Vec3 => ({ x, y, z })

describe('the plan of a route', () => {
  it('counts the foot and the head of a rise as one place, in the middle of one leg', () => {
    const route = [at(0, 0, 0), at(100, 0, 0), at(100, 0, 60), at(200, 0, 60), at(200, 80, 60)]
    const plan = planOf(route)
    expect(plan.corners).toEqual([{ x: 0, z: 0 }, { x: 200, z: 0 }, { x: 200, z: 80 }])
    expect(plan.stations).toEqual([0, 200, 280])
    expect(isRise(route, 1)).toBe(true)
    expect(isRise(route, 0)).toBe(false)
    // A point in space on the rise is on that piece; one on the run after it is on the next.
    expect(pieceAt(route, at(100, 0, 30))).toBe(1)
    expect(pieceAt(route, at(150, 0, 60))).toBe(2)
  })

  it('finds the leg under a point, how far along it and along the route', () => {
    const plan = planOf([at(0, 0), at(100, 0), at(100, 50), at(200, 50)])
    expect(placeOnPlan(plan, { x: 98, z: 20 })).toMatchObject({ leg: 1, t: 0.4, station: 120, distance: 2 })
    expect(placeOnPlan(plan, { x: 30, z: -4 })).toMatchObject({ leg: 0, station: 30, distance: 4 })
    expect(placeOnPlan(planOf([at(0, 0)]), { x: 1, z: 1 })).toBeNull()
  })

  it('gives a new bend point its index among those that are there, in the order the route runs', () => {
    const route = [at(0, 0), at(100, 0), at(100, 50), at(200, 50)]
    const waypoints = [{ x: 40, z: 0 }, { x: 150, z: 50 }]
    expect(insertIndexAt(route, waypoints, stationOf(route, { x: 10, z: 0 }))).toBe(0)
    expect(insertIndexAt(route, waypoints, stationOf(route, { x: 100, z: 20 }))).toBe(1)
    expect(insertIndexAt(route, waypoints, stationOf(route, { x: 190, z: 50 }))).toBe(2)
    expect(insertIndexAt(route, undefined, 60)).toBe(0)
  })

  it('says what a pull does to each leg', () => {
    const plan = planOf([at(0, 0), at(30, 0), at(30, 80), at(60, 110), at(200, 110)])
    expect(pullOf(plan, 0)).toBe('none') // a first leg of 30 units: no room for its jog
    expect(pullOf(plan, 1)).toBe('slide')
    expect(pullOf(plan, 2)).toBe('bend') // neither level nor upright
    expect(pullOf(plan, 3)).toBe('slide')
  })
})

describe('a slid leg is stored as its two corners (rule A)', () => {
  it("slides tiny's one leg: five square legs, the corners a quarter of the leg from the shapes", () => {
    const doc = tiny()
    const edge = doc.edges.e_ab
    const before = routed(doc, edge, undefined)
    expect(planOf(before).corners).toEqual([{ x: -120, z: 0 }, { x: -35, z: 0 }])
    for (const pull of [20, 50, 120, -50]) {
      const slid = slideLeg(before, undefined, 0, { x: -80, z: pull })
      expect(slid, `pulled ${pull}`).not.toBeNull()
      // 85 units long: a quarter is 21.25, between the least stub and the stub.
      expect(slid!.waypoints).toEqual([{ x: -98.75, z: pull }, { x: -56.25, z: pull }])
      expect(slid!.first).toBe(0)
      expect(slid!.rest).toEqual([])
      const after = routed(doc, edge, slid!.waypoints)
      expect(planOf(after).corners).toHaveLength(6)
      expect(square(after)).toBe(true)
      expect(holdsLeg(after, slid!.waypoints[0], slid!.waypoints[1])).toBe(true)
      expect(doublingsBack(after)).toBe(0)
    }
  })

  it('slides a middle leg of four corners and stops 14 units short of the shapes beside it', () => {
    const doc = workflowFlat()
    const edge = doc.edges.e_production_issue_to_decide_triage
    const before = routed(doc, edge, undefined)
    const plan = planOf(before)
    expect(plan.corners).toHaveLength(4)
    const [start, a, b, end] = plan.corners
    const slid = slideLeg(before, undefined, 1, { x: a.x + 20, z: 0 })!
    expect(slid.waypoints).toEqual([{ x: a.x + 20, z: a.z }, { x: b.x + 20, z: b.z }])
    const after = routed(doc, edge, slid.waypoints)
    expect(holdsLeg(after, slid.waypoints[0], slid.waypoints[1])).toBe(true)
    expect(doublingsBack(after)).toBe(0)
    expect(planOf(after).corners.length).toBeLessThanOrEqual(plan.corners.length + 4)
    // Pulled far past either shape, the leg stops the least stub from it.
    expect(slideLeg(before, undefined, 1, { x: a.x - 500, z: 0 })!.waypoints[0].x).toBe(start.x + 14)
    expect(slideLeg(before, undefined, 1, { x: a.x + 500, z: 0 })!.waypoints[0].x).toBe(end.x - 14)
  })

  it('slides a first leg with a jog beside its shape, so the connector still leaves square', () => {
    const doc = workflowFlat()
    const edge = doc.edges.e_production_issue_to_decide_on_call
    const before = routed(doc, edge, undefined)
    const plan = planOf(before)
    const [a, b] = plan.corners
    expect(Math.abs(a.x - b.x)).toBeLessThan(1e-6) // it leaves upright
    for (const pull of [40, -40]) {
      const slid = slideLeg(before, undefined, 0, { x: a.x + pull, z: 0 })!
      // 580 units long: the jog is the stub, 28 units out of the shape.
      expect(slid.waypoints).toEqual([{ x: a.x + pull, z: a.z + Math.sign(b.z - a.z) * 28 }, { x: b.x + pull, z: b.z }])
      const after = routed(doc, edge, slid.waypoints)
      expect(square(after)).toBe(true)
      expect(holdsLeg(after, slid.waypoints[0], slid.waypoints[1])).toBe(true)
      expect(doublingsBack(after)).toBe(0)
      expect(planOf(after).corners.length).toBeLessThanOrEqual(plan.corners.length + 4)
    }
  })

  it('keeps the bend points before and after the leg, and those on it give way to the two corners', () => {
    const route = [at(0, 0), at(100, 0), at(100, 200), at(300, 200), at(300, 400)]
    const waypoints = [{ x: 50, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 90 }, { x: 100, z: 200 }, { x: 300, z: 300 }]
    const slid = slideLeg(route, waypoints, 1, { x: 140, z: 77 })!
    expect(slid.waypoints).toEqual([{ x: 50, z: 0 }, { x: 140, z: 0 }, { x: 140, z: 200 }, { x: 300, z: 300 }])
    expect(slid.first).toBe(1)
    // Given back to the line, the connector keeps all but the two that stood at the leg's own corners.
    expect(slid.rest).toEqual([{ x: 50, z: 0 }, { x: 100, z: 90 }, { x: 300, z: 300 }])
    // The list it was given is not changed.
    expect(waypoints).toHaveLength(5)
  })

  it('does not slide a first or last leg under 42 units, nor a leg that is neither level nor upright', () => {
    expect(slideLeg([at(0, 0), at(41, 0), at(41, 100)], undefined, 0, { x: 0, z: 30 })).toBeNull()
    expect(slideLeg([at(0, 0), at(100, 0), at(100, 41)], undefined, 1, { x: 130, z: 0 })).toBeNull()
    expect(slideLeg([at(0, 0), at(100, 60)], undefined, 0, { x: 0, z: 30 })).toBeNull()
    expect(slideLeg([at(0, 0), at(42, 0), at(42, 100)], undefined, 0, { x: 0, z: 30 })).not.toBeNull()
  })

  it("slides the run that holds the rise as ONE leg: the same two corners left of the rise and right of it", () => {
    const doc = agentPlatform()
    const edge = doc.edges.e_schedule_to_fetch
    const before = routed(doc, edge, undefined)
    // The route in space has the foot of the rise twice; the plan has the run once.
    const rise = before.findIndex((_, i) => isRise(before, i))
    expect(rise).toBeGreaterThan(0)
    const plan = planOf(before)
    const left = before[rise - 1]
    const right = before[rise + 2]
    const foot = before[rise]
    const legLeft = placeOnPlan(plan, { x: (left.x + foot.x) / 2, z: (left.z + foot.z) / 2 })!.leg
    const legRight = placeOnPlan(plan, { x: (right.x + foot.x) / 2, z: (right.z + foot.z) / 2 })!.leg
    expect(legLeft).toBe(legRight)
    const axis = Math.abs(left.x - right.x) < 1e-6 ? 'x' : 'z'
    for (const pull of [40, -40]) {
      // Pulled left of the rise (in space: on the lower sheet) and right of it (on the upper one).
      const lower = { x: (left.x + foot.x) / 2, z: (left.z + foot.z) / 2 }
      const upper = { x: (right.x + foot.x) / 2, z: (right.z + foot.z) / 2 }
      lower[axis] += pull
      upper[axis] += pull
      const fromLeft = slideLeg(before, undefined, legLeft, lower)!
      const fromRight = slideLeg(before, undefined, legRight, upper)!
      expect(fromLeft.waypoints).toEqual(fromRight.waypoints)
      expect(fromLeft.waypoints).toHaveLength(2)
      const after = routed(doc, edge, fromLeft.waypoints)
      expect(holdsLeg(after, fromLeft.waypoints[0], fromLeft.waypoints[1])).toBe(true)
      expect(doublingsBack(after)).toBe(0)
      expect(planOf(after).corners.length).toBeLessThanOrEqual(plan.corners.length + 4)
    }
  })
})

describe('what would lie on the line anyway is given back (rule B)', () => {
  it("brings back a leg that stands off the grid: at its own place the two corners lie on the line", () => {
    const doc = workflowFlat()
    const id = 'e_production_issue_to_decide_triage'
    const bare = getRoutes({ ...doc, edges: { ...doc.edges, [id]: { ...doc.edges[id], waypoints: undefined } } }).get(id)!
    const plan = planOf(bare.points)
    const x = plan.corners[1].x
    // The document's own router has it off the grid (at x -1133.26 as the example stands): with the grid first
    // it could never be brought back.
    expect(Math.abs(x - Math.round(x / 20) * 20)).toBeGreaterThan(3)
    const home = slideLeg(bare.points, undefined, 1, { x: x + 3, z: 0 })!
    expect(allOnLine(bare.points, home.waypoints, 6)).toBe(true)
    const away = slideLeg(bare.points, undefined, 1, { x: x + 20, z: 0 })!
    expect(allOnLine(bare.points, away.waypoints, 6)).toBe(false)
  })

  it('tells a route whose corners stayed from one that moved', () => {
    const route = [at(0, 0), at(100, 0), at(100, 50)]
    expect(sameCorners(route, [at(0, 0), at(50, 0), at(100.2, 0), at(100, 50.4)])).toBe(true)
    expect(sameCorners(route, [at(0, 0), at(100, 0), at(100, 51)])).toBe(false)
    expect(sameCorners(route, [at(0, 0), at(100, 0), at(100, 50), at(140, 50)])).toBe(false)
  })
})

describe('doubling back (rule D)', () => {
  it('counts a leg that runs against the one before it', () => {
    expect(doublingsBack([at(0, 0), at(100, 0), at(60, 0), at(60, 50)])).toBe(1)
    expect(doublingsBack([at(0, 0), at(100, 0), at(100, 50), at(200, 50)])).toBe(0)
  })

  it('counts two legs that run against each other 28 units apart or less, and not further apart', () => {
    // The hairpin this rule was made for: tiny, Client > Route, slid 40, its first corner removed.
    const hairpin = [at(-120, 0), at(-56, 0), at(-56, 40), at(-63, 40), at(-63, 0), at(-35, 0)]
    expect(doublingsBack(hairpin)).toBe(1)
    expect(doublingsBack([at(0, 0), at(0, 40), at(28, 40), at(28, 0)])).toBe(1)
    expect(doublingsBack([at(0, 0), at(0, 40), at(29, 40), at(29, 0)])).toBe(0)
  })

  it('counts a line that runs out and straight back less than a unit beside itself', () => {
    // Dev workflow, Decision model > On call person, one bend point at (-760, -280), made right-angled: a spur
    // 40 units long, 0.06 wide, that a plan read to the unit took for one leg.
    const spur = [at(-897.51, -320), at(-760, -320), at(-760, -280), at(-759.94, -280), at(-759.94, -320), at(-727.49, -320)]
    expect(doublingsBack(spur)).toBe(1)
    for (const gap of [0.01, 0.14, 0.5, 0.99, 1, 14, 28]) {
      expect(doublingsBack([at(0, 0), at(100, 0), at(100, 40), at(100 + gap, 40), at(100 + gap, 0), at(200, 0)]), `${gap} apart`).toBe(1)
    }
    // A second turn beside the first is seen though the corner between them stands 0.14 off.
    expect(doublingsBack([at(0, 0), at(0, 40), at(20.14, 40), at(20.14, 0), at(20, 0), at(20, 40)])).toBe(2)
    // The foot and the head of a rise between two layers are one place still: a straight run through it is no turn.
    const rise = [at(0, 0), { x: 50, y: 0, z: 0 }, { x: 50, y: 300, z: 0 }, { x: 100, y: 300, z: 0 }, { x: 100, y: 300, z: 60 }]
    expect(doublingsBack(rise)).toBe(0)
  })

  it('finds none on the routes of the examples it must leave alone', () => {
    const doc = tiny()
    for (const route of getRoutes(doc).values()) expect(doublingsBack(route.points)).toBe(0)
  })
})

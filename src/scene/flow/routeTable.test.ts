import { describe, expect, it } from 'vitest'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { bandBetween, bandBowHeld, bandPoint } from '../../geometry/sankeyBand'
import type { Vec3 } from '../../model/types'
import { straightRoute } from '../../sim/testkit'
import { buildRouteTable, routeTable, sampleBetween, sampleRoute, shiftAcross } from './routeTable'
import { bandRouteBetween } from './testkit'

/** An L-shaped route: 100 units along X, then 100 units along Z. */
function corner(): RoutedEdge {
  const base = straightRoute('corner', { x: 0, y: 5, z: 0 }, { x: 100, y: 5, z: 0 })
  const pointAt = (t: number): Vec3 => {
    const d = Math.max(0, Math.min(1, t)) * 200
    return d <= 100 ? { x: d, y: 5, z: 0 } : { x: 100, y: 5, z: d - 100 }
  }
  return { ...base, length: 200, pointAt }
}

function at(route: RoutedEdge, t: number): number[] {
  const out = new Float32Array(3)
  sampleRoute(routeTable(route), t, out, 0)
  return [...out]
}

describe('route tables', () => {
  it('sample a straight route exactly', () => {
    const route = straightRoute('r', { x: -50, y: 12, z: 20 }, { x: 150, y: 12, z: 20 })
    expect(at(route, 0)).toEqual([-50, 12, 20])
    expect(at(route, 0.25)).toEqual([0, 12, 20])
    expect(at(route, 1)).toEqual([150, 12, 20])
  })

  it('follow a route round a corner', () => {
    const route = corner()
    expect(at(route, 0.25)).toEqual([50, 5, 0])
    expect(at(route, 0.5)).toEqual([100, 5, 0])
    expect(at(route, 0.75)).toEqual([100, 5, 50])
    const table = routeTable(route)
    expect(table.length).toBe(200)
    // Samples every 4 units at most.
    expect(table.segments).toBeGreaterThanOrEqual(50)
  })

  it('clamp positions before the start and past the end', () => {
    const route = straightRoute('r', { x: 0, y: 0, z: 0 }, { x: 80, y: 0, z: 0 })
    expect(at(route, -0.5)).toEqual([0, 0, 0])
    expect(at(route, 7)).toEqual([80, 0, 0])
  })

  it('write at the offset asked for', () => {
    const route = straightRoute('r', { x: 0, y: 1, z: 2 }, { x: 10, y: 1, z: 2 })
    const out = new Float32Array(8)
    sampleRoute(routeTable(route), 0.5, out, 4)
    expect([...out]).toEqual([0, 0, 0, 0, 5, 1, 2, 0])
  })

  it('carry a second table spaced evenly in plan, so a riser between layers is passed without standing still', () => {
    // 100 along X, 300 straight up, 100 along X: three fifths of the true length cannot be seen from above.
    const d = (t: number) => Math.max(0, Math.min(1, t)) * 500
    const base = straightRoute('riser', { x: 0, y: 0, z: 0 }, { x: 200, y: 300, z: 0 })
    const route: RoutedEdge = {
      ...base,
      length: 500,
      pointAt: (t) => (d(t) <= 100 ? { x: d(t), y: 0, z: 0 } : d(t) <= 400 ? { x: 100, y: d(t) - 100, z: 0 } : { x: d(t) - 300, y: 300, z: 0 }),
    }
    const table = routeTable(route)
    const plan = table.plan!
    expect(plan.length).toBeCloseTo(200)
    const out = new Float32Array(3)
    for (let i = 0; i <= 20; i++) {
      sampleRoute(plan, i / 20, out, 0)
      // The same ground with every step, from one end to the other.
      expect(out[0]).toBeCloseTo(i * 10, 3)
      // On the first layer before the riser, on the second after it.
      if (i < 10) expect(out[1]).toBeCloseTo(0, 3)
      if (i > 10) expect(out[1]).toBeCloseTo(300, 3)
    }
    // By true distance the same fractions stand still at x = 100 for most of the trip.
    expect(at(route, 0.3)[0]).toBeCloseTo(100)
    expect(at(route, 0.7)[0]).toBeCloseTo(100)
  })

  it('keep a packet on the route at every pace between true and plan distance, and never make it jump', () => {
    // 100 along X, 300 straight up, 100 along Z: a riser in the middle, as between two layers.
    const d = (t: number) => Math.max(0, Math.min(1, t)) * 500
    const base = straightRoute('riser', { x: 0, y: 0, z: 0 }, { x: 100, y: 300, z: 100 })
    const route: RoutedEdge = {
      ...base,
      length: 500,
      pointAt: (t) => (d(t) <= 100 ? { x: d(t), y: 0, z: 0 } : d(t) <= 400 ? { x: 100, y: d(t) - 100, z: 0 } : { x: 100, y: 300, z: d(t) - 400 }),
    }
    const table = routeTable(route)
    /** How far a point is from the route: it is on it when it is on one of the three straight stretches. */
    const offRoute = ([x, y, z]: number[]): number => {
      const onFirst = Math.hypot(y, z) + Math.max(0, -x, x - 100)
      const onRiser = Math.hypot(x - 100, z) + Math.max(0, -y, y - 300)
      const onLast = Math.hypot(x - 100, y - 300) + Math.max(0, -z, z - 100)
      return Math.min(onFirst, onRiser, onLast)
    }
    /** Distance along the route of a point that is on it. */
    const along = ([x, y, z]: number[]): number => x + y + z
    const out = new Float32Array(3)
    const steps = 500
    for (const share of [0.01, 0.25, 0.5, 0.62, 0.9, 0.99]) {
      // Seen with this share the route is this long, and the riser takes this much of the trip.
      const total = 500 * (1 - share) + 200 * share
      const riserShare = (300 * (1 - share)) / total
      let before = -1
      let onRiser = 0
      let longestStep = 0
      for (let i = 0; i <= steps; i++) {
        sampleBetween(table, share, i / steps, out, 0)
        const here = [...out]
        expect(offRoute(here)).toBeLessThan(1e-3)
        const now = along(here)
        // Always onwards, and never further in one step than the pace on the riser allows.
        expect(now).toBeGreaterThanOrEqual(before)
        if (before >= 0) longestStep = Math.max(longestStep, now - before)
        before = now
        if (here[1] > 0.5 && here[1] < 299.5) onRiser++
      }
      expect(longestStep).toBeLessThanOrEqual((total / steps / (1 - share)) * 1.001 + 1e-3)
      expect(onRiser / steps).toBeCloseTo(riserShare, 1)
      // It starts at the start and ends at the end, whatever the share.
      sampleBetween(table, share, 0, out, 0)
      expect([...out]).toEqual([0, 0, 0])
      sampleBetween(table, share, 1, out, 0)
      expect([...out]).toEqual([100, 300, 100])
    }
    // At the two ends of the range it agrees with the two tables.
    const other = new Float32Array(3)
    for (let i = 0; i <= 40; i++) {
      sampleBetween(table, 1e-9, i / 40, out, 0)
      sampleRoute(table, i / 40, other, 0)
      for (let k = 0; k < 3; k++) expect(out[k]).toBeCloseTo(other[k], 3)
      if (i === 20) continue // The riser itself: seen from above it is passed in no time, at any height.
      sampleBetween(table, 1 - 1e-9, i / 40, out, 0)
      sampleRoute(table.plan!, i / 40, other, 0)
      for (let k = 0; k < 3; k++) expect(out[k]).toBeCloseTo(other[k], 3)
    }
  })

  it('have no plan table for a connector that goes straight up, and the same one for a flat route', () => {
    const up = straightRoute('up', { x: 5, y: 0, z: 5 }, { x: 5, y: 300, z: 5 })
    expect(routeTable(up).plan).toBeNull()
    expect(routeTable(up).planReach).toBeNull()
    const flat = corner()
    const plan = routeTable(flat).plan!
    expect(plan.length).toBeCloseTo(200)
    const out = new Float32Array(3)
    sampleRoute(plan, 0.75, out, 0)
    expect([...out]).toEqual([100, 5, 50])
  })

  it('are built once per route', () => {
    let calls = 0
    const base = straightRoute('r', { x: 0, y: 0, z: 0 }, { x: 40, y: 0, z: 0 })
    const route: RoutedEdge = {
      ...base,
      pointAt: (t) => {
        calls++
        return base.pointAt(t)
      },
    }
    const first = routeTable(route)
    const built = calls
    expect(routeTable(route)).toBe(first)
    at(route, 0.3)
    expect(calls).toBe(built)
  })

  it('cope with a route of no length', () => {
    const route = straightRoute('r', { x: 3, y: 4, z: 5 }, { x: 3, y: 4, z: 5 })
    expect(buildRouteTable(route).segments).toBe(1)
    expect(at(route, 0.5)).toEqual([3, 4, 5])
  })

  it('carry nothing on a route that cannot be sampled', () => {
    const base = straightRoute('r', { x: 0, y: 0, z: 0 }, { x: 40, y: 0, z: 0 })
    const holed = buildRouteTable({ ...base, pointAt: () => ({ x: Number.NaN, y: 0, z: 0 }) })
    expect(holed.segments).toBe(0)
    const throwing = buildRouteTable({
      ...base,
      pointAt: () => {
        throw new Error('router bug')
      },
    })
    expect(throwing.segments).toBe(0)
    expect(buildRouteTable({ ...base, length: Number.NaN }).length).toBe(0)
  })

  it('keep very long routes within a bounded table', () => {
    const route = straightRoute('r', { x: 0, y: 0, z: 0 }, { x: 1e6, y: 0, z: 0 })
    const table = buildRouteTable(route)
    expect(table.segments).toBeLessThanOrEqual(4096)
    const out = new Float32Array(3)
    sampleRoute(table, 0.5, out, 0)
    expect(out[0]).toBeCloseTo(5e5, -1)
  })
})

describe('the table of a band of a Sankey', () => {
  /** A band 40 wide that runs 240 along the flow and 120 across it, on one height. */
  const from = { x: 0, y: 3, z: 0 }
  const to = { x: 240, y: 3, z: 120 }
  const table = buildRouteTable(bandRouteBetween('band', from, to, 40))
  const step = (i: number) => [table.across![i * 2], table.across![i * 2 + 1]]

  it('carries the step from the middle line to the edge of the band at each of its points: half the width, square to the line', () => {
    expect(table.reach).toBe(20)
    expect(table.across).toHaveLength((table.segments + 1) * 2)
    // The band leaves its bar level and lands level: there the edge lies straight across the flow.
    expect(step(0)[0]).toBeCloseTo(0, 3)
    expect(step(0)[1]).toBeCloseTo(20, 3)
    expect(step(table.segments)[0]).toBeCloseTo(0, 3)
    expect(step(table.segments)[1]).toBeCloseTo(20, 3)
    for (let i = 0; i <= table.segments; i++) expect(Math.hypot(...step(i))).toBeCloseTo(20, 3)
    // Midway it slants toward +z, so the edge toward +z lies back along the flow.
    const [x, z] = step(table.segments / 2)
    expect(x).toBeLessThan(-5)
    expect(z).toBeLessThan(19)
  })

  it('carries the steps of the bent band where its route says a bend: half the width, square to the bent line', () => {
    const bow = Math.floor(bandBowHeld(from, to, 40, 1e9) / 2)
    expect(bow).toBeGreaterThan(5)
    const band = bandBetween(from, to, 40, bow)
    const bent = buildRouteTable(bandRouteBetween('band', from, to, 40, bow))
    expect([band.bow, bent.reach]).toEqual([bow, 20])
    for (let i = 0; i <= bent.segments; i++) {
      const [middle, edge] = [bandPoint(band, i / bent.segments, 0), bandPoint(band, i / bent.segments, 1)]
      expect(bent.points[i * 3 + 2]).toBeCloseTo(middle.z, 3)
      expect(bent.across![i * 2]).toBeCloseTo(edge.x - middle.x, 3)
      expect(bent.across![i * 2 + 1]).toBeCloseTo(edge.z - middle.z, 3)
    }
  })

  it('moves a point to its share of the width, where the band itself has that share', () => {
    const band = bandBetween(from, to, 40)
    const out = new Float32Array(4)
    for (const t of [0, 0.2, 0.5, 0.77, 1]) {
      for (const share of [-1, -0.4, 0, 0.6, 1]) {
        sampleRoute(table, t, out, 1)
        shiftAcross(table, t, share, out, 1)
        const there = bandPoint(band, t, share)
        expect(Math.hypot(out[1] - there.x, out[3] - there.z), `at ${t}, share ${share}`).toBeLessThan(0.25)
        expect(out[2]).toBe(3)
        expect(out[0]).toBe(0)
      }
    }
  })

  it('goes the simple way with a band that would fold: straight across the flow all along', () => {
    const tight = { x: 60, y: 3, z: 200 }
    expect(bandBetween(from, tight, 80).simple).toBe(true)
    const folded = buildRouteTable(bandRouteBetween('band', from, tight, 80))
    for (let i = 0; i <= folded.segments; i++) expect([folded.across![i * 2], folded.across![i * 2 + 1]]).toEqual([0, 40])
  })

  it('has one step for every tilt: a band that steps down is, share for share, the flat band seen from above', () => {
    const down = buildRouteTable(bandRouteBetween('band', { x: 0, y: 83, z: 0 }, to, 40))
    const tilted = new Float32Array(3)
    const between = new Float32Array(3)
    const above = new Float32Array(3)
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      sampleRoute(down, t, tilted, 0)
      sampleBetween(down, 0.5, t, between, 0)
      sampleRoute(down.plan!, t, above, 0)
      expect(Math.hypot(between[0] - tilted[0], between[2] - tilted[2]), `halfway at ${t}`).toBeLessThan(0.25)
      expect(Math.hypot(above[0] - tilted[0], above[2] - tilted[2]), `from above at ${t}`).toBeLessThan(0.25)
    }
    expect(down.plan!.across).toBeNull()
  })

  it('is carried by no other route, which is asked for the same points as ever', () => {
    let asked = 0
    const plain = corner()
    const built = buildRouteTable({ ...plain, pointAt: (t) => (asked++, plain.pointAt(t)) })
    expect(built.across).toBeNull()
    expect(built.reach).toBe(0)
    expect(asked).toBe(built.segments + 1)
  })

  it.each([0, -4, Number.NaN, Number.POSITIVE_INFINITY])('is not carried by a route whose reach is %s', (reach) => {
    const built = buildRouteTable({ ...bandRouteBetween('band', from, to, 40), reach })
    expect(built.across).toBeNull()
    expect(built.reach).toBe(0)
    expect(built.segments).toBeGreaterThan(0)
  })
})

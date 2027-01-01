import { describe, expect, it, vi } from 'vitest'
import type { Rect2 } from '../model/geometry'
import type { Vec2, Vec3 } from '../model/types'
import {
  cross,
  dedupe,
  densify,
  distance,
  dot,
  finite,
  longestLegMiddle,
  magnitude,
  measurePath,
  nearestDistance,
  normalize,
  offsetPlanPath,
  orthogonalPath,
  orthogonalPathWithin,
  orthogonalThrough,
  planClearance,
  planPathNear,
  pointAtDistance,
  roundCorners,
  sampleCubic,
  sampleSpline,
  searchSteps,
  simplify,
  slicePath,
  sub,
  sweepCorners,
  tangentAtDistance,
  vec,
} from './path'
import type { Obstacles, PlanEnd } from './path'

const OPTIONS = { stub: 28, minStub: 14 }

function isFinitePoint(p: Vec3): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
}

/** Largest turn, in radians, between consecutive pieces of a polyline. */
function sharpestTurn(points: readonly Vec3[]): number {
  let worst = 0
  for (let i = 1; i + 1 < points.length; i++) {
    const u = normalize(sub(points[i], points[i - 1]))
    const v = normalize(sub(points[i + 1], points[i]))
    worst = Math.max(worst, Math.acos(Math.max(-1, Math.min(1, dot(u, v)))))
  }
  return worst
}

describe('vectors', () => {
  it('normalises to unit length', () => {
    expect(magnitude(normalize(vec(3, 4, 12)))).toBeCloseTo(1, 12)
  })

  it('falls back instead of dividing by zero', () => {
    expect(normalize(vec(0, 0, 0))).toEqual({ x: 1, y: 0, z: 0 })
    expect(normalize(vec(0, 0, 0), vec(0, 1, 0))).toEqual({ x: 0, y: 1, z: 0 })
    expect(normalize(vec(Number.NaN, 0, 0))).toEqual({ x: 1, y: 0, z: 0 })
  })

  it('replaces numbers that cannot be computed with', () => {
    expect(finite(5)).toBe(5)
    expect(finite(Number.NaN)).toBe(0)
    expect(finite(Number.POSITIVE_INFINITY, 7)).toBe(7)
  })
})

describe('cleaning up polylines', () => {
  it('drops repeated points', () => {
    expect(dedupe([vec(0, 0, 0), vec(0, 0, 0), vec(1, 0, 0), vec(1, 0, 0)])).toEqual([vec(0, 0, 0), vec(1, 0, 0)])
  })

  it('drops points in the middle of a straight run but keeps corners', () => {
    const out = simplify([vec(0, 0, 0), vec(5, 0, 0), vec(10, 0, 0), vec(10, 0, 10)])
    expect(out).toEqual([vec(0, 0, 0), vec(10, 0, 0), vec(10, 0, 10)])
  })

  it('keeps a point where the path doubles back', () => {
    const out = simplify([vec(0, 0, 0), vec(10, 0, 0), vec(4, 0, 0)])
    expect(out).toHaveLength(3)
  })
})

describe('roundCorners', () => {
  const corner = [vec(0, 0, 0), vec(100, 0, 0), vec(100, 0, 100)]

  it('keeps the two ends exactly and never touches the corner point itself', () => {
    const out = roundCorners(corner, 12)
    expect(out[0]).toEqual(corner[0])
    expect(out[out.length - 1]).toEqual(corner[2])
    for (const p of out) expect(distance(p, corner[1])).toBeGreaterThan(12 * (Math.SQRT2 - 1) - 1e-6)
  })

  it('draws an arc of the asked radius, tangent to both legs', () => {
    const out = roundCorners(corner, 12)
    const centre = vec(88, 0, 12)
    const onArc = out.filter((p) => p.x > 88 + 1e-9 && p.z < 12 - 1e-9)
    expect(onArc.length).toBeGreaterThan(3)
    for (const p of onArc) expect(distance(p, centre)).toBeCloseTo(12, 6)
    // Tangent: the arc starts on the first leg and ends on the second.
    expect(out.some((p) => Math.abs(p.x - 88) < 1e-9 && Math.abs(p.z) < 1e-9)).toBe(true)
    expect(out.some((p) => Math.abs(p.x - 100) < 1e-9 && Math.abs(p.z - 12) < 1e-9)).toBe(true)
  })

  it('is smooth: no visible kink between its pieces', () => {
    expect(sharpestTurn(roundCorners(corner, 12))).toBeLessThan((15 * Math.PI) / 180)
  })

  it('shrinks the radius when legs are short, sharing a leg between its two corners', () => {
    const zig = [vec(0, 0, 0), vec(50, 0, 0), vec(50, 0, 10), vec(100, 0, 10)]
    const out = roundCorners(zig, 12)
    // The 10-unit jog is split 5 / 5, so no arc may reach past its middle.
    for (const p of out) {
      if (p.x > 45 && p.x < 55) expect(p.z).toBeGreaterThanOrEqual(-1e-9)
    }
    expect(out.some((p) => Math.abs(p.x - 50) < 1e-9 && Math.abs(p.z - 5) < 1e-9)).toBe(true)
    expect(sharpestTurn(out)).toBeLessThan((40 * Math.PI) / 180)
  })

  it('keeps a straight run at both ends for arrowheads', () => {
    const out = roundCorners([vec(0, 0, 0), vec(28, 0, 0), vec(28, 0, 200)], 20, { endReserve: 14 })
    // First leg is 28 long: 14 stay straight, so the arc begins at x = 14, not at x = 8.
    expect(out[1].x).toBeCloseTo(14, 6)
    expect(out[1].z).toBeCloseTo(0, 9)
  })

  it('gives up the reserve gradually on a very short end leg', () => {
    const out = roundCorners([vec(0, 0, 0), vec(9, 0, 0), vec(9, 0, 200)], 12, { endReserve: 14 })
    expect(out[1].x).toBeCloseTo(6, 6)
  })

  it('rounds corners in any plane, a vertical riser included', () => {
    const riser = [vec(0, 0, 0), vec(100, 0, 0), vec(100, 240, 0), vec(200, 240, 0)]
    const out = roundCorners(riser, 12)
    for (const p of out) expect(p.z).toBeCloseTo(0, 9)
    expect(sharpestTurn(out)).toBeLessThan((15 * Math.PI) / 180)
    expect(out.some((p) => p.y > 1 && p.y < 11)).toBe(true)
  })

  it('leaves straight runs, reversals and two-point paths alone', () => {
    expect(roundCorners([vec(0, 0, 0), vec(5, 0, 0), vec(9, 0, 0)], 12)).toEqual([vec(0, 0, 0), vec(5, 0, 0), vec(9, 0, 0)])
    expect(roundCorners([vec(0, 0, 0), vec(9, 0, 0), vec(2, 0, 0)], 12)).toHaveLength(3)
    expect(roundCorners([vec(0, 0, 0), vec(9, 0, 0)], 12)).toHaveLength(2)
    expect(roundCorners(corner, 0)).toEqual(corner)
  })

  it('never produces NaN, whatever the input', () => {
    const out = roundCorners([vec(0, 0, 0), vec(0, 0, 0), vec(1e-9, 0, 0), vec(1e-9, 0, 5), vec(3, 0, 5)], 12)
    expect(out.every(isFinitePoint)).toBe(true)
  })
})

describe('sweepCorners', () => {
  /** Distance from each point to the nearest of the given arc centres, for the points that are on no straight leg. */
  function offLegs(out: readonly Vec3[], legs: ReadonlyArray<[Vec3, Vec3]>): Vec3[] {
    return out.filter((p) =>
      legs.every(([a, b]) => {
        const ab = sub(b, a)
        const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / dot(ab, ab)))
        return distance(p, vec(a.x + ab.x * t, a.y + ab.y * t, a.z + ab.z * t)) > 1e-6
      }),
    )
  }

  it('takes the asked radius where the legs are long enough, tangent to both', () => {
    const corner = [vec(0, 0, 0), vec(200, 0, 0), vec(200, 0, 200)]
    const out = sweepCorners(corner, { radius: 40 })
    expect(out[0]).toEqual(corner[0])
    expect(out[out.length - 1]).toEqual(corner[2])
    const centre = vec(160, 0, 40)
    const onArc = offLegs(out, [
      [corner[0], corner[1]],
      [corner[1], corner[2]],
    ])
    expect(onArc.length).toBeGreaterThan(8)
    for (const p of onArc) expect(distance(p, centre)).toBeCloseTo(40, 6)
    expect(out.some((p) => distance(p, vec(160, 0, 0)) < 1e-9)).toBe(true)
    expect(out.some((p) => distance(p, vec(200, 0, 40)) < 1e-9)).toBe(true)
    expect(sharpestTurn(out)).toBeLessThan((6 * Math.PI) / 180)
  })

  it('turns two corners close together into one even half circle', () => {
    // A U-turn 60 across with long legs either side: both bends get radius 30, whatever was asked.
    const u = [vec(0, 0, 0), vec(300, 0, 0), vec(300, 0, 60), vec(0, 0, 60)]
    const out = sweepCorners(u, { radius: 100 })
    const centre = vec(270, 0, 30)
    const onArc = out.filter((p) => p.x > 270 + 1e-9)
    expect(onArc.length).toBeGreaterThan(20)
    for (const p of onArc) expect(distance(p, centre)).toBeCloseTo(30, 6)
    expect(sharpestTurn(out)).toBeLessThan((6 * Math.PI) / 180)
  })

  it('gives a corner what its neighbour cannot use, where roundCorners would halve the leg', () => {
    // The first corner can only take 10 (its own short leg); the second gets the other 50 of the shared leg.
    const path = [vec(0, 0, 0), vec(10, 0, 0), vec(10, 0, 60), vec(300, 0, 60)]
    const out = sweepCorners(path, { radius: 100 })
    expect(out.some((p) => distance(p, vec(10, 0, 10)) < 1e-9)).toBe(true)
    const wide = out.filter((p) => p.x > 10 + 1e-9 && p.z < 60 - 1e-9)
    expect(wide.length).toBeGreaterThan(8)
    for (const p of wide) expect(distance(p, vec(60, 0, 10))).toBeCloseTo(50, 6)
    const halved = roundCorners(path, 100).filter((p) => p.x > 10 + 1e-9 && p.z < 60 - 1e-9)
    for (const p of halved) expect(distance(p, vec(40, 0, 30))).toBeCloseTo(30, 6)
  })

  it('accepts a radius for each corner', () => {
    const path = [vec(0, 0, 0), vec(200, 0, 0), vec(200, 0, 200), vec(400, 0, 200)]
    const out = sweepCorners(path, { radius: [20, 50] })
    expect(out.some((p) => distance(p, vec(180, 0, 0)) < 1e-9)).toBe(true)
    expect(out.some((p) => distance(p, vec(200, 0, 150)) < 1e-9)).toBe(true)
    // A corner with no radius stays a corner.
    const sharp = sweepCorners(path, { radius: [0, 50] })
    expect(sharp.some((p) => distance(p, path[1]) < 1e-9)).toBe(true)
  })

  it('keeps a straight run at both ends for arrowheads, giving it up gradually on a short leg', () => {
    const path = [vec(0, 0, 0), vec(48, 0, 0), vec(48, 0, 300), vec(57, 0, 300)]
    const out = sweepCorners(path, { radius: 100, startReserve: 16, endReserve: 16 })
    // First leg 48 long: 16 stay straight. Last leg 9 long: it cannot afford that, and gives the bend a third.
    expect(out[1].x).toBeCloseTo(16, 6)
    expect(out[1].z).toBeCloseTo(0, 9)
    expect(out[out.length - 2].x).toBeCloseTo(51, 6)
    expect(out[out.length - 2].z).toBeCloseTo(300, 9)
  })

  it('sweeps corners in any plane and at any angle', () => {
    const riser = [vec(0, 0, 0), vec(100, 0, 0), vec(100, 240, 0), vec(200, 240, 0)]
    const up = sweepCorners(riser, { radius: 40 })
    for (const p of up) expect(p.z).toBeCloseTo(0, 9)
    expect(sharpestTurn(up)).toBeLessThan((6 * Math.PI) / 180)
    const slanted = sweepCorners([vec(0, 0, 0), vec(200, 0, 0), vec(350, 0, 150)], { radius: 60 })
    expect(sharpestTurn(slanted)).toBeLessThan((6 * Math.PI) / 180)
    // A 45° turn of radius 60 leaves the first leg 60·tan(22.5°) before the corner.
    expect(slanted[1].x).toBeCloseTo(200 - 60 * Math.tan(Math.PI / 8), 6)
  })

  it('leaves straight runs, reversals and two-point paths alone, and never produces NaN', () => {
    expect(sweepCorners([vec(0, 0, 0), vec(5, 0, 0), vec(9, 0, 0)], { radius: 30 })).toEqual([vec(0, 0, 0), vec(5, 0, 0), vec(9, 0, 0)])
    expect(sweepCorners([vec(0, 0, 0), vec(9, 0, 0), vec(2, 0, 0)], { radius: 30 })).toHaveLength(3)
    expect(sweepCorners([vec(0, 0, 0), vec(9, 0, 0)], { radius: 30 })).toHaveLength(2)
    const corner = [vec(0, 0, 0), vec(100, 0, 0), vec(100, 0, 100)]
    expect(sweepCorners(corner, { radius: 0 })).toEqual(corner)
    expect(sweepCorners(corner, { radius: Number.NaN })).toEqual(corner)
    const odd = sweepCorners([vec(0, 0, 0), vec(0, 0, 0), vec(1e-9, 0, 0), vec(1e-9, 0, 5), vec(3, 0, 5)], { radius: 30 })
    expect(odd.every(isFinitePoint)).toBe(true)
  })
})

describe('densify', () => {
  it('cuts long pieces into equal parts no longer than the spacing, keeping every point', () => {
    const path = [vec(0, 0, 0), vec(100, 0, 0), vec(100, 0, 3), vec(100, 40, 3)]
    const out = densify(path, 8)
    for (const p of path) expect(out.some((q) => distance(p, q) < 1e-12)).toBe(true)
    for (let i = 1; i < out.length; i++) expect(distance(out[i - 1], out[i])).toBeLessThanOrEqual(8 + 1e-9)
    // 100 / 8 → 13 equal parts, the short piece untouched, 40 / 8 → 5 parts.
    expect(out).toHaveLength(1 + 13 + 1 + 5)
    expect(out[1].x).toBeCloseTo(100 / 13, 9)
  })

  it('leaves a path of short pieces, an empty path and a senseless spacing alone', () => {
    const short = [vec(0, 0, 0), vec(3, 0, 0), vec(3, 0, 4)]
    expect(densify(short, 8)).toEqual(short)
    expect(densify([], 8)).toEqual([])
    expect(densify(short, 0)).toEqual(short)
    expect(densify([vec(0, 0, 0), vec(Number.POSITIVE_INFINITY, 0, 0)], 8)).toHaveLength(2)
  })
})

describe('curves', () => {
  it('samples a cubic from its first point to its last, exactly', () => {
    const p0 = vec(0, 0, 0)
    const p1 = vec(200, 0, 100)
    const out = sampleCubic(p0, vec(100, 0, 0), vec(100, 0, 100), p1)
    expect(out[0]).toBe(p0)
    expect(out[out.length - 1]).toBe(p1)
    expect(out.length).toBeGreaterThanOrEqual(13)
    expect(out.length).toBeLessThanOrEqual(97)
    expect(sharpestTurn(out)).toBeLessThan((10 * Math.PI) / 180)
  })

  it('threads a spline through every point, leaving and arriving in the asked directions', () => {
    const stops = [vec(0, 0, 0), vec(100, 0, -80), vec(220, 0, 40), vec(300, 0, 0)]
    const out = sampleSpline(stops, vec(1, 0, 0), vec(0, 0, -1))
    for (const stop of stops) expect(out.some((p) => distance(p, stop) < 1e-9)).toBe(true)
    const leave = normalize(sub(out[1], out[0]))
    const arrive = normalize(sub(out[out.length - 1], out[out.length - 2]))
    expect(leave.x).toBeGreaterThan(0.99)
    expect(arrive.z).toBeLessThan(-0.99)
    expect(sharpestTurn(out)).toBeLessThan((12 * Math.PI) / 180)
  })
})

describe('measured paths', () => {
  const path = measurePath([vec(0, 0, 0), vec(10, 0, 0), vec(10, 0, 0), vec(10, 5, 0), vec(10, 5, 20)])

  it('measures distance along the path', () => {
    expect(path.length).toBeCloseTo(35, 12)
    expect(path.samples).toHaveLength(4)
    expect(path.stations).toEqual([0, 10, 15, 35])
  })

  it('returns the two ends exactly and clamps outside them', () => {
    expect(pointAtDistance(path, 0)).toEqual(vec(0, 0, 0))
    expect(pointAtDistance(path, 35)).toEqual(vec(10, 5, 20))
    expect(pointAtDistance(path, -4)).toEqual(vec(0, 0, 0))
    expect(pointAtDistance(path, 999)).toEqual(vec(10, 5, 20))
    expect(pointAtDistance(path, Number.NaN)).toEqual(vec(0, 0, 0))
  })

  it('interpolates inside a piece', () => {
    expect(pointAtDistance(path, 12.5)).toEqual(vec(10, 2.5, 0))
    expect(pointAtDistance(path, 25)).toEqual(vec(10, 5, 10))
  })

  it('reports the direction of travel as a unit vector', () => {
    expect(tangentAtDistance(path, 3)).toEqual(vec(1, 0, 0))
    expect(tangentAtDistance(path, 12)).toEqual(vec(0, 1, 0))
    expect(tangentAtDistance(path, 35)).toEqual(vec(0, 0, 1))
    expect(tangentAtDistance(path, 0)).toEqual(vec(1, 0, 0))
  })

  it('cuts a piece out of the path', () => {
    const piece = slicePath(path, 5, 20)
    expect(piece[0]).toEqual(vec(5, 0, 0))
    expect(piece[piece.length - 1]).toEqual(vec(10, 5, 5))
    expect(piece).toHaveLength(4)
    expect(slicePath(path, 2, 2)).toHaveLength(2)
  })

  it('finds how far along the path a point is', () => {
    expect(nearestDistance(path, vec(4, 3, 0))).toBeCloseTo(4, 9)
    expect(nearestDistance(path, vec(40, 5, 12))).toBeCloseTo(27, 9)
  })

  it('copes with a path that has no length', () => {
    const still = measurePath([vec(3, 4, 5), vec(3, 4, 5)], vec(0, 0, 2))
    expect(still.length).toBe(0)
    expect(still.samples).toHaveLength(2)
    expect(pointAtDistance(still, 10)).toEqual(vec(3, 4, 5))
    expect(tangentAtDistance(still, 0)).toEqual(vec(0, 0, 1))
    expect(measurePath([]).samples).toHaveLength(2)
  })
})

describe('longestLegMiddle', () => {
  it('picks the middle of the longest leg', () => {
    expect(longestLegMiddle([vec(0, 0, 0), vec(20, 0, 0), vec(20, 0, 100), vec(50, 0, 100)])).toEqual(vec(20, 0, 50))
  })

  it('prefers the leg nearest the middle of the path among equals, then the earlier one', () => {
    const zig = [vec(0, 0, 0), vec(50, 0, 0), vec(50, 0, 50), vec(100, 0, 50), vec(100, 0, 100)]
    // Four equal legs: the second and third are equally central, so the earlier wins.
    expect(longestLegMiddle(zig)).toEqual(vec(50, 0, 25))
  })
})

/* -------------------------------------------------------------------------------- orthogonal paths */

function rect(cx: number, cz: number, width = 160, depth = 80): Rect2 {
  return { minX: cx - width / 2, maxX: cx + width / 2, minZ: cz - depth / 2, maxZ: cz + depth / 2 }
}

type SideName = 'n' | 's' | 'e' | 'w'
const NORMAL: Record<SideName, Vec2> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } }

function end(r: Rect2, side: SideName): PlanEnd {
  const cx = (r.minX + r.maxX) / 2
  const cz = (r.minZ + r.maxZ) / 2
  const n = NORMAL[side]
  return {
    point: { x: cx + (n.x * (r.maxX - r.minX)) / 2, z: cz + (n.z * (r.maxZ - r.minZ)) / 2 },
    dir: n,
    rect: r,
  }
}

function bends(path: readonly Vec2[]): number {
  return path.length - 2
}

function expectAxisAligned(path: readonly Vec2[]): void {
  for (let i = 0; i + 1 < path.length; i++) {
    const dx = Math.abs(path[i + 1].x - path[i].x)
    const dz = Math.abs(path[i + 1].z - path[i].z)
    expect(Math.min(dx, dz)).toBeLessThan(1e-6)
    expect(Math.max(dx, dz)).toBeGreaterThan(1e-6)
  }
}

/** True when some point of the path lies strictly inside the rectangle. */
function entersRect(path: readonly Vec2[], r: Rect2): boolean {
  for (let i = 0; i + 1 < path.length; i++) {
    for (let k = 0; k <= 40; k++) {
      const t = k / 40
      const x = path[i].x + (path[i + 1].x - path[i].x) * t
      const z = path[i].z + (path[i + 1].z - path[i].z) * t
      if (x > r.minX + 1e-6 && x < r.maxX - 1e-6 && z > r.minZ + 1e-6 && z < r.maxZ - 1e-6) return true
    }
  }
  return false
}

function expectLeavesAndArrivesSquare(path: readonly Vec2[], a: PlanEnd, b: PlanEnd): void {
  expect(path[0]).toEqual(a.point)
  expect(path[path.length - 1]).toEqual(b.point)
  const out = { x: path[1].x - path[0].x, z: path[1].z - path[0].z }
  const last = path.length - 1
  const inn = { x: path[last].x - path[last - 1].x, z: path[last].z - path[last - 1].z }
  expect(out.x * a.dir.x + out.z * a.dir.z).toBeGreaterThan(0)
  expect(Math.abs(out.x * a.dir.z - out.z * a.dir.x)).toBeLessThan(1e-6)
  expect(inn.x * b.dir.x + inn.z * b.dir.z).toBeLessThan(0)
  expect(Math.abs(inn.x * b.dir.z - inn.z * b.dir.x)).toBeLessThan(1e-6)
}

describe('orthogonalPath', () => {
  const A = rect(0, 0)

  it('joins aligned facing sides with one straight segment', () => {
    const path = orthogonalPath(end(A, 'e'), end(rect(300, 0), 'w'), OPTIONS)
    expect(path).toEqual([
      { x: 80, z: 0 },
      { x: 220, z: 0 },
    ])
  })

  it('joins offset facing sides with a Z through the middle of the gap', () => {
    const path = orthogonalPath(end(A, 'e'), end(rect(300, 60), 'w'), OPTIONS)
    expect(path).toEqual([
      { x: 80, z: 0 },
      { x: 150, z: 0 },
      { x: 150, z: 60 },
      { x: 220, z: 60 },
    ])
  })

  it('bends in the middle of the gap however narrow it is', () => {
    const path = orthogonalPath(end(A, 's'), end(rect(40, 90), 'n'), OPTIONS)
    expect(path).toEqual([
      { x: 0, z: 40 },
      { x: 0, z: 45 },
      { x: 40, z: 45 },
      { x: 40, z: 50 },
    ])
  })

  it('joins sides at right angles with an L', () => {
    const b = end(rect(400, 250), 'n')
    const path = orthogonalPath(end(A, 'e'), b, OPTIONS)
    expect(path).toEqual([{ x: 80, z: 0 }, { x: 400, z: 0 }, b.point])
  })

  it('joins sides that look the same way with a U a stub beyond the further one', () => {
    const path = orthogonalPath(end(A, 'e'), end(rect(300, 60), 'e'), OPTIONS)
    expect(path).toEqual([
      { x: 80, z: 0 },
      { x: 408, z: 0 },
      { x: 408, z: 60 },
      { x: 380, z: 60 },
    ])
  })

  it('loops round both shapes to reach a target behind the source side', () => {
    const a = end(A, 'e')
    const b = end(rect(-300, 0), 'w')
    const path = orthogonalPath(a, b, OPTIONS)
    expect(bends(path)).toBe(4)
    expectAxisAligned(path)
    expectLeavesAndArrivesSquare(path, a, b)
    expect(entersRect(path, a.rect)).toBe(false)
    expect(entersRect(path, b.rect)).toBe(false)
    // Out a stub, round, and in a stub: the loop hugs neither shape.
    expect(path[1]).toEqual({ x: 108, z: 0 })
    expect(path[path.length - 2]).toEqual({ x: -408, z: 0 })
  })

  it('uses the free space between the shapes for the long run of a loop', () => {
    const path = orthogonalPath(end(A, 'e'), end(rect(-300, 200), 'w'), OPTIONS)
    // Shapes are 120 apart on z (40 … 160): the run across goes down the middle.
    expect(path.filter((p) => Math.abs(p.z - 100) < 1e-6)).toHaveLength(2)
  })

  it('takes a detour rather than bend right next to a shape', () => {
    const a = end(A, 'e')
    const b = end(rect(85, 200), 'n')
    const path = orthogonalPath(a, b, OPTIONS)
    // An L would turn 5 units from the source's side; the path steps out a full stub instead.
    expect(path[1]).toEqual({ x: 108, z: 0 })
    expect(bends(path)).toBe(3)
    expect(entersRect(path, a.rect)).toBe(false)
  })

  it('allows a shorter stub when that gives a clean L', () => {
    const b = end(rect(100, 200), 'n')
    const path = orthogonalPath(end(A, 'e'), b, OPTIONS)
    expect(path).toEqual([{ x: 80, z: 0 }, { x: 100, z: 0 }, b.point])
  })

  const SIDES: SideName[] = ['n', 's', 'e', 'w']
  const PLACES: Array<[string, number, number]> = [
    ['right', 400, 0],
    ['right and below', 400, 250],
    ['below', 0, 300],
    ['left and below', -400, 250],
    ['left', -400, 0],
    ['left and above', -400, -250],
    ['above', 0, -300],
    ['right and above', 400, -250],
    ['close on the right', 190, 20],
    ['close below', 30, 100],
  ]

  for (const [place, x, z] of PLACES) {
    it(`routes every pair of sides cleanly to a target ${place}`, () => {
      const B = rect(x, z)
      for (const from of SIDES) {
        for (const to of SIDES) {
          const a = end(A, from)
          const b = end(B, to)
          const path = orthogonalPath(a, b, OPTIONS)
          const label = `${from} → ${to}`
          expect(path.length, label).toBeGreaterThanOrEqual(2)
          expect(bends(path), label).toBeLessThanOrEqual(4)
          expectAxisAligned(path)
          expectLeavesAndArrivesSquare(path, a, b)
          expect(entersRect(path, A), label).toBe(false)
          expect(entersRect(path, B), label).toBe(false)
          for (const p of path) expect(Number.isFinite(p.x) && Number.isFinite(p.z), label).toBe(true)
        }
      }
    })
  }

  it('gives the same path every time', () => {
    const a = end(A, 'w')
    const b = end(rect(-300, 0), 'w')
    expect(orthogonalPath(a, b, OPTIONS)).toEqual(orthogonalPath(a, b, OPTIONS))
  })

  it('still returns a finite path for shapes that overlap or coincide', () => {
    for (const B of [rect(60, 30), rect(0, 0), rect(160, 0)]) {
      for (const from of SIDES) {
        for (const to of SIDES) {
          const path = orthogonalPath(end(A, from), end(B, to), OPTIONS)
          expect(path.length).toBeGreaterThanOrEqual(2)
          for (const p of path) expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true)
        }
      }
    }
  })

  it('loops from a shape back to itself without touching it', () => {
    const a = end(A, 'e')
    const b = end(A, 'n')
    const path = orthogonalPath(a, b, OPTIONS)
    expect(path).toEqual([
      { x: 80, z: 0 },
      { x: 108, z: 0 },
      { x: 108, z: -68 },
      { x: 0, z: -68 },
      { x: 0, z: -40 },
    ])
  })
})

describe('orthogonalPath among other shapes', () => {
  const A = rect(0, 0)

  /** Other shapes as a path is given them, with a note of every question asked. */
  function among(rects: Rect2[], tight: Rect2[] = []): Obstacles & { asked: number } {
    return {
      asked: 0,
      inWay(points, berth) {
        this.asked++
        return rects.filter((r) => planPathNear(points, r, tight.includes(r) ? 0 : berth))
      },
      tight: (r) => tight.includes(r),
    }
  }

  it('is the path of two shapes that stand alone, while nothing is in its way', () => {
    const a = end(A, 'e')
    const b = end(rect(600, 200), 'w')
    const far = among([rect(300, -400), rect(900, 500)])
    expect(orthogonalPath(a, b, OPTIONS, far)).toEqual(orthogonalPath(a, b, OPTIONS))
    // One question: is anything in the way of that path. No search among the other shapes.
    expect(far.asked).toBe(1)
  })

  it('goes round a shape in its way, a berth away from it', () => {
    const a = end(A, 'e')
    const b = end(rect(600, 0), 'w')
    const block = rect(300, 0, 120, 120)
    const path = orthogonalPath(a, b, OPTIONS, among([block]))
    expectAxisAligned(path)
    expectLeavesAndArrivesSquare(path, a, b)
    expect(entersRect(path, block)).toBe(false)
    expect(planPathNear(path, block, OPTIONS.minStub)).toBe(false)
    expect(planPathNear(path, block, OPTIONS.minStub + 1)).toBe(true)
  })

  it('a long search and then short ones answer what each answers alone', async () => {
    // Every search of one copy of the module shares what a walk keeps: a copy of its own for each answer that stands alone.
    const ownCopy = async () => {
      vi.resetModules()
      return (await import('./path')).orthogonalPath
    }
    const wall = Array.from({ length: 40 }, (_, i) => rect(300 + (i % 8) * 260, -500 + Math.floor(i / 8) * 250 + (i % 2) * 90, 180, 150))
    const sides: SideName[] = ['n', 's', 'e', 'w']
    const searches: Array<(search: typeof orthogonalPath) => Vec2[]> = [
      (search) => search(end(A, 'e'), end(rect(2500, 700), 'w'), OPTIONS, among(wall)),
      ...sides.flatMap((from) => sides.map((to) => (search: typeof orthogonalPath) => search(end(A, from), end(rect(0, 300), to), OPTIONS))),
    ]
    const alone: Vec2[][] = []
    for (const one of searches) alone.push(one(await ownCopy()))

    const search = await ownCopy()
    searches.forEach((one, i) => expect(one(search), `search ${i}`).toEqual(alone[i]))
  })

  it('goes round the next shape too, when the way round the first runs into it', () => {
    const a = end(A, 'e')
    const b = end(rect(600, 0), 'w')
    const first = rect(300, 0, 120, 120)
    // Where the way round the first shape would pass, above it and below it.
    const above = rect(300, -110, 200, 60)
    const below = rect(300, 110, 200, 60)
    const path = orthogonalPath(a, b, OPTIONS, among([first, above, below]))
    expectAxisAligned(path)
    for (const r of [first, above, below]) expect(entersRect(path, r)).toBe(false)
  })

  it('finds the path a search of every shape finds, having looked at the few in its way', () => {
    // A sheet of shapes and a path from one corner to the other: the same corners with the whole sheet as walls.
    const sheet: Rect2[] = []
    for (let row = 0; row < 6; row++) {
      for (let column = 0; column < 8; column++) {
        if ((row === 0 && column === 0) || (row === 5 && column === 7)) continue
        sheet.push(rect(column * 240, row * 160, 120, 80))
      }
    }
    const a = end(rect(0, 0, 120, 80), 'e')
    const b = end(rect(7 * 240, 5 * 160, 120, 80), 'n')
    const some = among(sheet)
    const path = orthogonalPath(a, b, OPTIONS, some)
    expectAxisAligned(path)
    expectLeavesAndArrivesSquare(path, a, b)
    for (const r of sheet) expect(entersRect(path, r)).toBe(false)
    expect(path.length - 2).toBe(3)
    // Far fewer than the sheet were ever named as in the way.
    const named = new Set<Rect2>()
    const few: Obstacles = {
      inWay: (points, berth) => {
        const found = sheet.filter((r) => planPathNear(points, r, berth))
        for (const r of found) named.add(r)
        return found
      },
    }
    expect(orthogonalPath(a, b, OPTIONS, few)).toEqual(path)
    expect(named.size).toBeLessThan(sheet.length / 2)
    const all: Obstacles = { inWay: (points, berth) => (sheet.some((r) => planPathNear(points, r, berth)) ? sheet : []) }
    expect(orthogonalPath(a, b, OPTIONS, all)).toEqual(path)
  })

  it('stays as it was when the shapes are packed too close to pass', () => {
    const a = end(A, 'e')
    const b = end(rect(600, 0), 'w')
    // A wall of shapes from far above to far below, one unit apart.
    const wall: Rect2[] = []
    for (let i = -20; i <= 20; i++) wall.push(rect(300, i * 81, 100, 80))
    expect(orthogonalPath(a, b, OPTIONS, among(wall))).toEqual(orthogonalPath(a, b, OPTIONS))
  })

  it('answers null rather than a path with more bends than it was asked for', () => {
    const a = end(A, 'e')
    const b = end(rect(600, 0), 'w')
    const block = rect(300, 0, 120, 120)
    const round = orthogonalPath(a, b, OPTIONS, among([block]))
    expect(round.length - 2).toBe(4)
    expect(orthogonalPathWithin(a, b, OPTIONS, among([block]), 2)).toBeNull()
    expect(orthogonalPathWithin(a, b, OPTIONS, among([block]), 3)).toBeNull()
    expect(orthogonalPathWithin(a, b, OPTIONS, among([block]), 4)).toEqual(round)
    // A path with nothing in its way is what it is, whatever the limit.
    expect(orthogonalPathWithin(a, b, OPTIONS, among([]), 0)).toEqual([a.point, b.point])
  })

  /** What a search that may take so many bends answers, in how many steps, and the most bends that a look of it had to allow. */
  function asked(a: PlanEnd, b: PlanEnd, shapes: readonly Rect2[], most: number): { path: Vec2[] | null; steps: number; heard: number } {
    const before = searchSteps()
    let heard = -Infinity
    const path = orthogonalPathWithin(a, b, OPTIONS, among([...shapes]), most, (looked) => (heard = Math.max(heard, looked)))
    return { path, steps: searchSteps() - before, heard }
  }

  it('finds the same path in as many steps for every number of bends from the one that its looks needed', () => {
    const sheet = Array.from({ length: 35 }, (_, at) => rect((at % 7) * 200, Math.floor(at / 7) * 150, 120, 80))
    const sides: SideName[] = ['n', 'e', 's', 'w']
    const needed = new Set<number>()
    for (const [from, to] of [[0, 34], [7, 13], [3, 30], [16, 18]]) {
      const shapes = sheet.filter((_, at) => at !== from && at !== to)
      for (const leaves of sides) {
        for (const arrives of sides) {
          const [a, b] = [end(sheet[from], leaves), end(sheet[to], arrives)]
          const any = asked(a, b, shapes, Infinity)
          needed.add(any.heard)
          for (let most = Math.max(0, any.heard); most <= 11; most++) expect(asked(a, b, shapes, most), `${from} ${leaves} to ${to} ${arrives}, ${most} bends`).toEqual(any)
          if (any.heard > 1) expect(asked(a, b, shapes, any.heard - 2).path, `${from} ${leaves} to ${to} ${arrives}, two bends fewer`).toBeNull()
        }
      }
    }
    expect([...needed].filter((bends) => bends > 0).length, 'several numbers of bends').toBeGreaterThan(1)
    expect(needed).not.toContain(Infinity)
  })

  it('says that a path which took a look at the whole grid answers no other number of bends', () => {
    // Six walls one behind the other, open above and below in turn, in a closed yard.
    const yard = [rect(700, -330, 1900, 20), rect(700, 330, 1900, 20), rect(-240, 0, 20, 700), rect(1640, 0, 20, 700)]
    const walls = Array.from({ length: 6 }, (_, at) => rect(200 + at * 200, at % 2 === 0 ? -70 : 70, 20, 500))
    const [a, b] = [end(rect(0, 0, 120, 80), 'e'), end(rect(1400, 0, 120, 80), 'w')]
    const any = asked(a, b, [...yard, ...walls], Infinity)
    expect(bends(any.path!)).toBeGreaterThan(9)
    expect(any.heard).toBe(Infinity)
  })

  it('may run right along bounds that are marked tight, and starts on their edge', () => {
    // A name under the first shape: the path leaves from its lower edge and comes back up beside it.
    const name: Rect2 = { minX: -60, maxX: 60, minZ: 48, maxZ: 90 }
    const a: PlanEnd = { point: { x: 0, z: 90 }, dir: { x: 0, z: 1 }, rect: { minX: -80, maxX: 80, minZ: -40, maxZ: 90 } }
    const b = end(rect(0, -300), 's')
    const path = orthogonalPath(a, b, OPTIONS, among([name], [name]))
    expect(path[0]).toEqual(a.point)
    expectAxisAligned(path)
    expect(entersRect(path, name)).toBe(false)
  })

  /** The steps that the searches of `run` took. */
  function stepsOf(run: () => unknown): number {
    const before = searchSteps()
    run()
    return searchSteps() - before
  }

  it('counts no step for a path that is found without a search, and the same steps each time for the same search', () => {
    expect(stepsOf(() => orthogonalPath(end(A, 'e'), end(rect(300, 0), 'w'), OPTIONS))).toBe(0)
    // Two sides that look the same way: a search on the grid of the two shapes alone.
    const round = (): Vec2[] => orthogonalPath(end(A, 'e'), end(rect(300, 60), 'e'), OPTIONS)
    const steps = stepsOf(round)
    expect(steps).toBeGreaterThan(0)
    expect(stepsOf(round)).toBe(steps)
  })

  it('counts more steps the more shapes a path goes round: a sheet of them costs over five times what one costs, and a shape far from the path costs nothing', () => {
    const a = end(A, 'e')
    const one = stepsOf(() => orthogonalPath(a, end(rect(600, 0), 'w'), OPTIONS, among([rect(300, 0, 120, 120)])))
    const sheet: Rect2[] = []
    for (let row = 0; row < 6; row++) {
      for (let column = 0; column < 8; column++) {
        if ((row === 0 && column === 0) || (row === 5 && column === 7)) continue
        sheet.push(rect(column * 240, row * 160, 120, 80))
      }
    }
    const [from, to] = [end(rect(0, 0, 120, 80), 'e'), end(rect(7 * 240, 5 * 160, 120, 80), 'n')]
    const many = stepsOf(() => orthogonalPath(from, to, OPTIONS, among(sheet)))
    expect(one).toBeGreaterThan(0)
    expect(many / one, `${many} steps round the sheet against ${one} round one shape`).toBeGreaterThan(5)
    // With nothing in the way of the path the other shapes are never searched among.
    const alone = stepsOf(() => orthogonalPath(a, end(rect(600, 200), 'w'), OPTIONS))
    expect(stepsOf(() => orthogonalPath(a, end(rect(600, 200), 'w'), OPTIONS, among([rect(300, -400), rect(900, 500)])))).toBe(alone)
  })
})

describe('planPathNear', () => {
  const box = rect(0, 0, 100, 100)

  it('is true for a path through the bounds and false for one that only touches their edge', () => {
    expect(planPathNear([{ x: -200, z: 0 }, { x: 200, z: 0 }], box)).toBe(true)
    expect(planPathNear([{ x: -200, z: 50 }, { x: 200, z: 50 }], box)).toBe(false)
    expect(planPathNear([{ x: -200, z: -200 }, { x: 200, z: 200 }], box)).toBe(true)
    expect(planPathNear([{ x: -200, z: 60 }, { x: 200, z: 60 }], box)).toBe(false)
  })

  it('counts a path nearer than the berth, and lets one pass exactly at the berth', () => {
    expect(planPathNear([{ x: -200, z: 60 }, { x: 200, z: 60 }], box, 14)).toBe(true)
    expect(planPathNear([{ x: -200, z: 64 }, { x: 200, z: 64 }], box, 14)).toBe(false)
    expect(planPathNear([{ x: -200, z: 63.9 }, { x: 200, z: 63.9 }], box, 14)).toBe(true)
  })
})

describe('orthogonalThrough', () => {
  const a = end(rect(0, 0), 'e')
  const b = end(rect(400, 100), 'w')

  function passesThrough(path: readonly Vec2[], p: Vec2): boolean {
    for (let i = 0; i + 1 < path.length; i++) {
      const s = path[i]
      const e = path[i + 1]
      const onLeg =
        Math.abs((e.x - s.x) * (p.z - s.z) - (e.z - s.z) * (p.x - s.x)) < 1e-6 &&
        p.x >= Math.min(s.x, e.x) - 1e-6 &&
        p.x <= Math.max(s.x, e.x) + 1e-6 &&
        p.z >= Math.min(s.z, e.z) - 1e-6 &&
        p.z <= Math.max(s.z, e.z) + 1e-6
      if (onLeg) return true
    }
    return false
  }

  it('is the plain route when there is nothing to pass through', () => {
    expect(orthogonalThrough(a, [], b, OPTIONS)).toEqual(orthogonalPath(a, b, OPTIONS))
  })

  it('moves the middle leg to a bend point dragged along it', () => {
    const path = orthogonalThrough(a, [{ x: 240, z: 50 }], b, OPTIONS)
    expect(path).toEqual([
      { x: 80, z: 0 },
      { x: 240, z: 0 },
      { x: 240, z: 100 },
      { x: 320, z: 100 },
    ])
  })

  it('visits every bend point in order with axis-aligned legs', () => {
    const via = [
      { x: 140, z: -100 },
      { x: 300, z: -100 },
      { x: 300, z: 20 },
    ]
    const path = orthogonalThrough(a, via, b, OPTIONS)
    expectAxisAligned(path)
    expectLeavesAndArrivesSquare(path, a, b)
    for (const p of via) expect(passesThrough(path, p)).toBe(true)
  })

  it('reaches a bend point behind the source side round the end of a stub', () => {
    const path = orthogonalThrough(a, [{ x: -200, z: -120 }], b, OPTIONS)
    expectAxisAligned(path)
    expectLeavesAndArrivesSquare(path, a, b)
    expect(passesThrough(path, { x: -200, z: -120 })).toBe(true)
    expect(entersRect(path, a.rect)).toBe(false)
    expect(entersRect(path, b.rect)).toBe(false)
  })
})

describe('offsetPlanPath', () => {
  const zig: Vec2[] = [
    { x: 80, z: 0 },
    { x: 150, z: 0 },
    { x: 150, z: 60 },
    { x: 220, z: 60 },
  ]

  it('moves every leg sideways by the same distance, to the right of travel', () => {
    const out = offsetPlanPath(zig, 7)!
    expect(out).toEqual([
      { x: 80, z: 7 },
      { x: 143, z: 7 },
      { x: 143, z: 67 },
      { x: 220, z: 67 },
    ])
  })

  it('puts the two directions of travel on opposite sides', () => {
    const forward = offsetPlanPath(zig, 7)!
    const backward = offsetPlanPath([...zig].reverse(), 7)!
    expect(backward[backward.length - 1]).toEqual({ x: 80, z: -7 })
    expect(forward[0]).toEqual({ x: 80, z: 7 })
  })

  it('handles slanted legs', () => {
    const out = offsetPlanPath(
      [
        { x: 0, z: 0 },
        { x: 100, z: 100 },
      ],
      Math.SQRT2,
    )!
    expect(out[0].x).toBeCloseTo(-1, 9)
    expect(out[0].z).toBeCloseTo(1, 9)
  })

  it('refuses when a leg is too short to survive', () => {
    expect(
      offsetPlanPath(
        [
          { x: 0, z: 0 },
          { x: 5, z: 0 },
          { x: 5, z: 50 },
        ],
        9,
      ),
    ).toBeNull()
  })

  it('returns a copy when there is nothing to move', () => {
    const out = offsetPlanPath(zig, 0)!
    expect(out).toEqual(zig)
    expect(out[0]).not.toBe(zig[0])
  })
})

describe('planClearance', () => {
  it('is the usual minimum for shapes that stand well apart', () => {
    expect(planClearance(rect(0, 0), rect(400, 0), 14)).toBe(14)
  })

  it('is half the gap between shapes that stand close', () => {
    expect(planClearance(rect(0, 0), rect(170, 0), 14)).toBe(5)
  })

  it('is zero for shapes that overlap', () => {
    expect(planClearance(rect(0, 0), rect(60, 30), 14)).toBe(0)
  })
})

describe('never NaN', () => {
  it('keeps cross products and lengths finite for degenerate input', () => {
    expect(isFinitePoint(cross(vec(0, 0, 0), vec(1, 2, 3)))).toBe(true)
    expect(isFinitePoint(pointAtDistance(measurePath([vec(1, 1, 1)]), 3))).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { packArtIds, packArtwork } from '../../art/registry'
import { buildRelief } from '../../art/relief'
import type { Vec2 } from '../../model/types'
import { roomFor } from '../../testing/time'
import { artOutlines } from './artOutline'
import { GLOW_OPACITY, GLOW_WIDTH } from './constants'
import { glowGeometry, glowReach } from './glow'

const W = 16

/** A rectangle, clockwise as seen from above (north is −Z). */
function rect(x0: number, z0: number, x1: number, z1: number): Vec2[] {
  return [
    { x: x0, z: z0 },
    { x: x1, z: z0 },
    { x: x1, z: z1 },
    { x: x0, z: z1 },
  ]
}

/** A head with an antenna: a wide body, a thin stem on top of it, inside corners where the two meet. */
const ROBOT: Vec2[] = [
  { x: -40, z: 0 },
  { x: -3, z: 0 },
  { x: -3, z: -30 },
  { x: 3, z: -30 },
  { x: 3, z: 0 },
  { x: 40, z: 0 },
  { x: 40, z: 50 },
  { x: -40, z: 50 },
]

/** Distance from a point to the nearest side of any of the rings. */
function distance(rings: Vec2[][], p: Vec2): number {
  let least = Infinity
  for (const ring of rings) {
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k]
      const b = ring[(k + 1) % ring.length]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
      least = Math.min(least, Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z))
    }
  }
  return least
}

/**
 * Triangles of the band beyond the outline that run the other way round from the rest: where the band folds
 * over itself. (Every third point is the one under the edge of the shape: what is drawn there is hidden.)
 */
function folds(rings: Vec2[][]): number {
  const geometry = glowGeometry(rings, 0, W, 0.5)
  const p = geometry.getAttribute('position')
  const index = geometry.getIndex()!
  let sign = 0
  let folded = 0
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    if (a % 3 === 0 || b % 3 === 0 || c % 3 === 0) continue
    const area = (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getX(c) - p.getX(a)) * (p.getZ(b) - p.getZ(a))
    if (Math.abs(area) < 1e-6) continue
    if (sign === 0) sign = Math.sign(area)
    if (Math.sign(area) !== sign) folded++
  }
  geometry.dispose()
  return folded
}

describe('the glow round a picture', () => {
  it('reaches its full width from an outline with nothing in the way, whichever way round it runs', () => {
    for (const ring of [rect(-50, -30, 50, 30), rect(-50, -30, 50, 30).reverse()]) {
      const [points] = glowReach([ring], W)
      expect(points.length).toBeGreaterThan(40)
      for (const { edge, out, reach } of points) {
        expect(reach).toBe(W)
        expect(Math.hypot(out.x, out.z)).toBeCloseTo(1, 6)
        // Out of the shape: away from its middle.
        expect(edge.x * out.x + edge.z * out.z).toBeGreaterThan(0)
      }
    }
  })

  it('stops half way to the outline that faces it, at an inside corner and in a gap between two parts', () => {
    // The corner where the stem meets the head: nothing at the corner itself, and from the head beside it as
    // far as the line between the two.
    const [points] = glowReach([ROBOT], W)
    const corner = points.filter((p) => p.edge.x === 3 && p.edge.z === 0)
    expect(corner).toHaveLength(2)
    for (const p of corner) expect(p.reach).toBeLessThan(0.1)
    const beside = points.filter((q) => q.edge.z === 0 && q.edge.x > 3 && q.edge.x < 3 + W * 0.9)
    expect(beside.length).toBeGreaterThan(2)
    for (const p of beside) {
      expect(p.reach).toBeGreaterThan(p.edge.x - 3 - 0.05)
      expect(p.reach).toBeLessThan(p.edge.x - 3 + 0.05)
    }
    // Round a corner that points outward there is a fan of lines, none in the way of another.
    const tip = points.filter((p) => p.edge.x === 40 && p.edge.z === 0)
    expect(tip.length).toBeGreaterThan(3)
    for (const p of tip) expect(p.reach).toBe(W)
    // Two parts 8 apart: each lights its half of the gap.
    const parts = [rect(-60, -20, -4, 20), rect(4, -20, 60, 20)]
    const [left] = glowReach(parts, W)
    const facing = left.filter((p) => p.edge.x === -4 && Math.abs(p.edge.z) < 10)
    expect(facing.length).toBeGreaterThan(2)
    for (const p of facing) {
      expect(p.reach).toBeGreaterThan(3.9)
      expect(p.reach).toBeLessThan(4.05)
    }
  })

  it('is as strong at its far edge as the nearest outline makes it there, so facing bands meet without a seam', () => {
    const rings = [ROBOT, rect(48, 10, 70, 40)]
    for (const points of glowReach(rings, W)) {
      for (const { edge, out, reach } of points) {
        const far = { x: edge.x + out.x * reach, z: edge.z + out.z * reach }
        // No nearer to any other outline than to where it started.
        expect(distance(rings, far)).toBeGreaterThan(reach - 0.05)
      }
    }
    const geometry = glowGeometry(rings, 0.3, W, 0.5)
    const p = geometry.getAttribute('position')
    const c = geometry.getAttribute('color')
    expect(c.itemSize).toBe(4)
    for (let k = 0; k < p.count; k++) {
      expect(p.getY(k)).toBeCloseTo(0.3, 6)
      const d = distance(rings, { x: p.getX(k), z: p.getZ(k) })
      const alpha = c.getW(k)
      expect(alpha).toBeGreaterThanOrEqual(0)
      expect(alpha).toBeLessThanOrEqual(0.5 + 1e-6)
      // Strength follows distance from the outline (the three points across the band: inside, on, beyond).
      if (k % 3 === 2) expect(Math.abs(alpha - 0.5 * (1 - d / W))).toBeLessThan(0.005)
      else expect(alpha).toBeCloseTo(0.5, 6)
    }
    geometry.dispose()
  })

  it('never folds over itself', () => {
    expect(folds([ROBOT])).toBe(0)
    expect(folds([ROBOT, rect(48, 10, 70, 40)])).toBe(0)
    expect(folds([rect(-60, -20, -4, 20), rect(4, -20, 60, 20)])).toBe(0)
  })

  it('has nothing to draw for outlines that are not outlines, or for no width', () => {
    expect(glowReach([[{ x: 0, z: 0 }, { x: 10, z: 0 }]], W)).toEqual([[]])
    expect(glowReach([ROBOT], 0)).toEqual([])
    expect(glowGeometry([], 0, W, 0.5).getAttribute('position').count).toBe(0)
  })

  // Every point of every outline of every picture of every shape theme: the one long test here, and longer with
  // each picture a theme gains. It is given the time that takes on a busy machine, not the usual five seconds.
  it('goes round every part of every built-in picture, each point no nearer to other outline than to its own', { timeout: roomFor(54) }, () => {
    const ids = packArtIds()
    expect(ids.length).toBeGreaterThan(400)
    for (const id of ids) {
      const art = packArtwork(id)
      if (!art) continue
      const rings = artOutlines(buildRelief(art, { width: art.width, depth: art.depth, height: art.height ?? 20 }))
      const reach = glowReach(rings, GLOW_WIDTH)
      expect(reach.length, id).toBe(rings.length)
      for (const points of reach) {
        expect(points.length, id).toBeGreaterThan(2)
        for (const { edge, out, reach: far } of points) {
          expect(far >= 0 && far <= GLOW_WIDTH, id).toBe(true)
          const d = distance(rings, { x: edge.x + out.x * far, z: edge.z + out.z * far })
          expect(d, id).toBeGreaterThan(far - 0.05)
        }
      }
      const geometry = glowGeometry(rings, 0.3, GLOW_WIDTH, GLOW_OPACITY)
      expect(geometry.getIndex()!.count, id).toBeGreaterThan(0)
      geometry.dispose()
    }
  })
})

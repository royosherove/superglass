import { describe, expect, it } from 'vitest'
import type { BufferGeometry } from 'three'
import { createNode, KINDS } from '../model/defaults'
import { shapeFillRun, withFillRun } from '../model/fillRun'
import type { ShapeDash, ShapeKind, Size3, Vec2 } from '../model/types'
import { cornerRadius, nodeFootprint, pointInOutline, standingOutline } from './outline'
import { bodyOutlines, flatTop, nodeParts, offsetOutline, outlineLoops, releaseNodeParts, retainNodeParts } from './shapes3d'
import type { NodeParts } from './shapes3d'
import { NO_ZONE_WALLS, ZONE_LINE_DASH, ZONE_WALLS_USUAL, zoneDashThick, zoneLineDashes, zoneWallThick } from './zoneWall'

const MANY = 2000
/** The most bodies that are kept for shapes that nothing shows. */
const KEPT_AT_MOST = 240
/** The most pieces that one corner of a body is cut into. */
const PIECES_AT_MOST = 16
const YARD: Size3 = { width: 600, depth: 400, height: KINDS.zone.size.height }
const ROUND = 60
const DASHES = Object.keys(ZONE_LINE_DASH) as ShapeDash[]

const yard = (radius?: number) => ({ kind: 'zone' as const, size: YARD, style: radius === undefined ? {} : { radius } })
const body = (radius?: number, dash?: ShapeDash, walls: number = ZONE_WALLS_USUAL, size: Size3 = YARD) => nodeParts('zone', size, 2, walls, dash, undefined, radius)

/** The points of a geometry as seen from above. */
function seenFromAbove(geometry: BufferGeometry | null): Vec2[] {
  if (!geometry) return []
  const at = geometry.getAttribute('position')
  return Array.from({ length: at.count }, (_, i) => ({ x: at.getX(i), z: at.getZ(i) }))
}

/** How many triangles each part of a body has. */
function triangles(parts: NodeParts): number[] {
  return [parts.fill, parts.rim, parts.trim].map((part) => (part ? (part.getIndex()?.count ?? 0) / 3 : 0))
}

/** How far a point lies from a closed outline. */
function fromOutline(p: Vec2, outline: readonly Vec2[]): number {
  let least = Infinity
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]
    const along = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1)))
    least = Math.min(least, Math.hypot(p.x - (a.x + along * (b.x - a.x)), p.z - (a.z + along * (b.z - a.z))))
  })
  return least
}

/** Nine points of the true arc of the south-east corner of the yard, end to end. */
function nineOnTheArc(radius: number): Vec2[] {
  const centre = { x: YARD.width / 2 - radius, z: YARD.depth / 2 - radius }
  return Array.from({ length: 9 }, (_, i) => ({ x: centre.x + Math.cos((i / 8) * (Math.PI / 2)) * radius, z: centre.z + Math.sin((i / 8) * (Math.PI / 2)) * radius }))
}

/** How far each point that lies in the square of the south-east corner of the yard is from the centre of the arc. */
function inCorner(points: readonly Vec2[], radius: number): number[] {
  const centre = { x: YARD.width / 2 - radius, z: YARD.depth / 2 - radius }
  return points.filter((p) => p.x > centre.x + 1e-6 && p.z > centre.z + 1e-6).map((p) => Math.hypot(p.x - centre.x, p.z - centre.z))
}

/** How far the farthest point lies from the middle of the yard. */
const reach = (points: readonly Vec2[]): number => Math.max(0, ...points.map((p) => Math.hypot(p.x, p.z)))

/** How often two sides of a closed outline that are no neighbours cross one another. */
function crossings(outline: readonly Vec2[]): number {
  const turn = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
  const sides = outline.map((a, i) => [a, outline[(i + 1) % outline.length]] as const).filter(([a, b]) => Math.hypot(b.x - a.x, b.z - a.z) > 1e-9)
  let count = 0
  for (let i = 0; i < sides.length; i++) {
    for (let j = i + 1; j < sides.length; j++) {
      const [a, b] = sides[i]
      const [c, d] = sides[j]
      if (turn(a, b, c) * turn(a, b, d) < -1e-9 && turn(c, d, a) * turn(c, d, b) < -1e-9) count++
    }
  }
  return count
}

describe('a zone that says no radius', () => {
  it('is one body for 2,000 zones of one size, the body that the corner of the kind handed in answers too', () => {
    expect(new Set(Array.from({ length: MANY }, () => nodeParts('zone', { ...YARD }, 2))).size).toBe(1)
    expect(body(undefined)).toBe(nodeParts('zone', YARD, 2))
    expect(body(cornerRadius('zone', YARD.width, YARD.depth))).toBe(nodeParts('zone', YARD, 2))
    expect(outlineLoops('zone', YARD, undefined)).toBe(outlineLoops('zone', YARD))
    expect(bodyOutlines('zone', YARD.width, YARD.depth, undefined)).toEqual(bodyOutlines('zone', YARD.width, YARD.depth))
  })

  it('has the corner of 14 and the triangles that it had: with its wall, in dashes, and with walls not shown', () => {
    expect(Math.max(...inCorner(bodyOutlines('zone', YARD.width, YARD.depth)[0], 14))).toBeCloseTo(14, 6)
    expect(triangles(body())).toEqual([156, 80, 240])
    expect(triangles(body(undefined, 'dashed'))).toEqual([156, 0, 504])
    expect(triangles(body(undefined, undefined, NO_ZONE_WALLS))).toEqual([156, 80, 0])
  })
})

describe('a zone 600 by 400 that says a radius of 60', () => {
  const [built] = bodyOutlines('zone', YARD.width, YARD.depth, ROUND)

  it('its outline and its line round the top lie on the arc to a tenth at nine points, and its footprint within the sag of its six pieces', () => {
    const traced = outlineLoops('zone', YARD, ROUND)[0].map((p) => ({ x: p.x, z: p.z }))
    const footprint = nodeFootprint(yard(ROUND))
    for (const p of nineOnTheArc(ROUND)) {
      expect(fromOutline(p, built)).toBeLessThan(0.1)
      expect(fromOutline(p, traced)).toBeLessThan(0.1)
      expect(fromOutline(p, footprint)).toBeLessThan(ROUND * (1 - Math.cos(Math.PI / 24)) + 1e-6)
    }
  })

  it('its floor reaches the arc and the wall stands between the arc and the arc of its inner edge', () => {
    const thick = zoneWallThick(YARD)
    const parts = body(ROUND)
    const floor = inCorner(seenFromAbove(parts.fill), ROUND)
    expect(Math.max(...floor)).toBeLessThanOrEqual(ROUND + 1e-3)
    expect(Math.max(...floor)).toBeGreaterThan(ROUND - 0.1)
    const wall = inCorner([...seenFromAbove(parts.trim), ...seenFromAbove(parts.rim)], ROUND)
    expect(Math.max(...wall)).toBeLessThanOrEqual(ROUND + 1e-3)
    expect(Math.max(...wall)).toBeGreaterThan(ROUND - 0.1)
    expect(Math.min(...wall)).toBeGreaterThan(ROUND - thick - 0.1)
    expect(Math.min(...wall)).toBeLessThan(ROUND - thick + 0.1)
  })

  it.each([
    ['with walls', ZONE_WALLS_USUAL],
    ['with walls not shown', NO_ZONE_WALLS],
  ])('its dashes go round the same corner, %s', (_what, walls) => {
    for (const dash of DASHES) {
      const parts = body(ROUND, dash, walls)
      const dashes = seenFromAbove(walls > NO_ZONE_WALLS ? parts.trim : parts.rim)
      const wide = walls > NO_ZONE_WALLS ? zoneDashThick(YARD, 2, walls) : 2
      expect(dashes.length).toBeGreaterThan(0)
      expect(inCorner(dashes, ROUND).length).toBeGreaterThan(0)
      expect(Math.max(...inCorner(dashes, ROUND))).toBeLessThanOrEqual(ROUND + 1e-3)
      expect(Math.min(...inCorner(dashes, ROUND))).toBeGreaterThan(ROUND - wide - 0.1)
      expect(Math.max(...inCorner(seenFromAbove(parts.fill), ROUND))).toBeLessThanOrEqual(ROUND + 1e-3)
    }
  })

  it('a fill that runs and a picture on its floor are cut to the corner', () => {
    const run = shapeFillRun({ kind: 'zone', style: withFillRun(createNode({ id: 'yard', kind: 'zone', layerId: 'deck' }).style, { from: '#103050', to: '#e0a040', direction: 'right' }) })
    const parts = nodeParts('zone', YARD, 2, ZONE_WALLS_USUAL, undefined, run, ROUND)
    expect(parts.fill.hasAttribute('color')).toBe(true)
    expect(Math.max(...inCorner(seenFromAbove(parts.fill), ROUND))).toBeLessThanOrEqual(ROUND + 1e-3)
    const top = flatTop('zone', YARD, ROUND)
    expect(top?.ring.length).toBeGreaterThan(8)
    expect(Math.max(...inCorner(top?.ring ?? [], ROUND))).toBeLessThanOrEqual(ROUND + 1e-3)
    expect(top?.ring.every((p) => pointInOutline(offsetOutline(built, -1e-3), p))).toBe(true)
  })

  it('turned by 30 degrees it turns its corners', () => {
    const zone = { ...createNode({ id: 'yard', kind: 'zone', layerId: 'deck' }), size: YARD, rotation: 30 }
    zone.style = { ...zone.style, radius: ROUND }
    const standing = standingOutline(zone)
    const lying = nodeFootprint(zone)
    expect(standing.map((p) => Math.hypot(p.x, p.z).toFixed(6))).toEqual(lying.map((p) => Math.hypot(p.x, p.z).toFixed(6)))
    expect(reach(standing)).toBeCloseTo(Math.hypot(YARD.width / 2 - ROUND, YARD.depth / 2 - ROUND) + ROUND, 0)
    expect(standing).not.toEqual(lying)
  })

  it('a radius past half the short side builds the zone of half the short side', () => {
    expect(body(400)).toBe(body(YARD.depth / 2))
    expect(body(50_000)).toBe(body(YARD.depth / 2))
    expect(bodyOutlines('zone', YARD.width, YARD.depth, Infinity)).toEqual(bodyOutlines('zone', YARD.width, YARD.depth, YARD.depth / 2))
  })
})

describe('the wall and the dashes of a zone at a corner of any radius', () => {
  const thick = zoneWallThick(YARD)
  const RADII = [0.004, 0.1, 5, 9, thick - 0.1, thick, thick + 0.1, 20, ROUND, 200]

  it.each(RADII)('at a radius of %s the inner edge of the wall does not cross itself and lies inside the zone', (radius) => {
    const [outer] = bodyOutlines('zone', YARD.width, YARD.depth, radius)
    const inner = offsetOutline(outer, thick)
    expect(crossings(inner)).toBe(0)
    expect(inner.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))).toBe(true)
    for (const p of inner) expect(fromOutline(p, outer)).toBeGreaterThan(thick - 0.1)
    for (const part of [body(radius).trim, body(radius).rim]) for (const p of seenFromAbove(part)) expect(Math.abs(p.x) <= YARD.width / 2 + 1e-6 && Math.abs(p.z) <= YARD.depth / 2 + 1e-6).toBe(true)
  })

  it.each(RADII)('at a radius of %s no dash ends in a sliver, and the dashes are as many as a zone with the usual corner may have at the least', (radius) => {
    const [outline] = bodyOutlines('zone', YARD.width, YARD.depth, radius)
    for (const dash of DASHES) {
      const cut = zoneLineDashes(outline, zoneDashThick(YARD, 2), dash)
      const sides = cut.outline.map((p, k) => Math.hypot(cut.outline[(k + 1) % cut.outline.length].x - p.x, cut.outline[(k + 1) % cut.outline.length].z - p.z))
      expect(Math.min(...sides)).toBeGreaterThan(1e-3)
      expect(cut.gaps.filter((gap, k) => gap && !cut.gaps[(k + 1) % cut.gaps.length]).length).toBeGreaterThanOrEqual(15)
    }
  })

  it('a zone that says less than a hundredth has as many dashes on the outline that a saved file asks as on the body that the stage builds', () => {
    const count = (outline: readonly Vec2[]) => zoneLineDashes(outline, zoneDashThick(YARD, 2), 'dashed').gaps.filter((gap, k, gaps) => gap && !gaps[(k + 1) % gaps.length]).length
    expect(count(bodyOutlines('zone', YARD.width, YARD.depth, 0.004)[0])).toBe(count(bodyOutlines('zone', YARD.width, YARD.depth, 0.1)[0]))
  })
})

describe('a shape that says a radius under a hundredth of a unit', () => {
  it.each<ShapeKind>(['zone', 'roundedBox', 'box'])('a %s draws one corner, square to a tenth: its body, its outline, its line round the top and its footprint', (kind) => {
    const corner = Math.hypot(YARD.width / 2, YARD.depth / 2)
    const parts = nodeParts(kind, YARD, 0, ZONE_WALLS_USUAL, undefined, undefined, 0.004)
    expect(parts).toBe(nodeParts(kind, YARD, 0, ZONE_WALLS_USUAL, undefined, undefined, 0.1))
    expect(reach(seenFromAbove(parts.fill))).toBeGreaterThan(corner - 0.1)
    expect(reach(bodyOutlines(kind, YARD.width, YARD.depth, 0.004)[0])).toBeGreaterThan(corner - 0.1)
    expect(reach(outlineLoops(kind, YARD, 0.004)[0].map((p) => ({ x: p.x, z: p.z })))).toBeGreaterThan(corner - 0.1)
    expect(reach(nodeFootprint({ kind, size: YARD, style: { radius: 0.004 } }))).toBeGreaterThan(corner - 0.1)
  })
})

describe('the bounds of what a zone with a radius builds', () => {
  it('of 2,000 radii keeps no more bodies than the cache may hold, and a body that a shape holds stays', () => {
    const held = body(0.5)
    retainNodeParts(held)
    let letGo = 0
    let heldGone = false
    held.fill.addEventListener('dispose', () => void (heldGone = true))
    const made = new Set<BufferGeometry>()
    for (let i = 0; i < MANY; i++) {
      const { fill } = body(1 + i / 10)
      if (!made.has(fill)) fill.addEventListener('dispose', () => letGo++)
      made.add(fill)
    }
    expect(made.size).toBeGreaterThan(MANY * 0.9)
    expect(made.size - letGo).toBeLessThanOrEqual(KEPT_AT_MOST)
    expect(made.size - letGo).toBeGreaterThan(0)
    expect(heldGone).toBe(false)
    releaseNodeParts(held)
  })

  it('a zone 100,000 by 100,000 that says 50,000 has no more points at a corner than a corner may have', () => {
    const [outline] = bodyOutlines('zone', 100_000, 100_000, 50_000)
    expect(outline.length).toBeLessThanOrEqual(4 * (PIECES_AT_MOST + 1))
    expect(nodeFootprint({ kind: 'zone', size: { width: 100_000, depth: 100_000, height: 2 }, style: { radius: 50_000 } }).length).toBeLessThanOrEqual(4 * 7)
  })
})

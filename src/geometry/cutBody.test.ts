import { describe, expect, it } from 'vitest'
import type { BufferGeometry } from 'three'
import { createNode, KINDS } from '../model/defaults'
import { shapeFillRun, withFillRun } from '../model/fillRun'
import { cutCorner } from '../model/radiusWord'
import type { ShapeDash, ShapeKind, Size3, Vec2 } from '../model/types'
import { footprintOutline, pointInOutline } from './outline'
import { bodyOutlines, flatTop, nodeParts, offsetOutline, outlineLoops, releaseNodeParts, retainNodeParts } from './shapes3d'
import type { NodeParts } from './shapes3d'
import { NO_ZONE_WALLS, ZONE_LINE_DASH, ZONE_WALLS_USUAL, zoneDashThick, zoneLineDashes, zoneWallThick } from './zoneWall'

const MANY = 2000
/** The most bodies and the most outlines that are kept for shapes that nothing shows. */
const KEPT_AT_MOST = 240
const ALL_KINDS = Object.keys(KINDS) as ShapeKind[]
const CRATE: Size3 = { width: 200, depth: 100, height: 24 }
const YARD: Size3 = { width: 600, depth: 400, height: KINDS.zone.size.height }
const CUT = 28
const WIDE_CUT = 60
const DASHES = Object.keys(ZONE_LINE_DASH) as ShapeDash[]

const crate = (corner?: number | ReturnType<typeof cutCorner>, stroke = 0, kind: ShapeKind = 'box', size: Size3 = CRATE) => nodeParts(kind, size, stroke, ZONE_WALLS_USUAL, undefined, undefined, corner)
const yard = (corner?: number | ReturnType<typeof cutCorner>, dash?: ShapeDash, walls: number = ZONE_WALLS_USUAL) => nodeParts('zone', YARD, 2, walls, dash, undefined, corner)
const runOf = (kind: ShapeKind) => shapeFillRun({ kind, style: withFillRun(createNode({ id: 'run', kind, layerId: 'deck' }).style, { from: '#204060', to: '#d09030', direction: 'right' }) })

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

/** How far past the line of the chord of its nearest corner the farthest of some points lies; under nought inside it. */
function pastChord(points: readonly Vec2[], size: Size3, cut: number): number {
  return Math.max(...points.map((p) => (Math.abs(p.x) + Math.abs(p.z) - (size.width / 2 + size.depth / 2 - cut)) * Math.SQRT1_2))
}

/** Nine points along the chord of the south-east corner, end to end, each a hundredth inside it. */
function nineOnTheChord(size: Size3, cut: number): Vec2[] {
  return Array.from({ length: 9 }, (_, i) => ({ x: size.width / 2 - (cut * (i + 0.5)) / 9 - 0.01, z: size.depth / 2 - cut + (cut * (i + 0.5)) / 9 - 0.01 }))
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

describe('a body with nothing or a number handed in', () => {
  it.each(ALL_KINDS)('a %s has the body, the line and the top of before, the same objects by the same keys', (kind) => {
    const size = { ...KINDS[kind].size }
    for (const radius of [undefined, 12]) {
      expect(nodeParts(kind, size, 2, ZONE_WALLS_USUAL, undefined, undefined, { size: radius, cut: false })).toBe(nodeParts(kind, size, 2, ZONE_WALLS_USUAL, undefined, undefined, radius))
      expect(outlineLoops(kind, size, { size: radius, cut: false })).toBe(outlineLoops(kind, size, radius))
      expect(flatTop(kind, size, { size: radius, cut: false })).toEqual(flatTop(kind, size, radius))
    }
    expect(nodeParts(kind, size, 2, ZONE_WALLS_USUAL, undefined, undefined, undefined)).toBe(nodeParts(kind, size, 2))
  })

  it('2,000 boxes of one size are one body and one line', () => {
    expect(new Set(Array.from({ length: MANY }, () => crate(undefined, 2))).size).toBe(1)
    expect(new Set(Array.from({ length: MANY }, () => crate(CUT, 2))).size).toBe(1)
    expect(new Set(Array.from({ length: MANY }, () => outlineLoops('box', { ...CRATE }))).size).toBe(1)
  })
})

describe('the body of a box 200 by 100 that says cut and a radius of 28', () => {
  const cut = cutCorner(CUT)

  it('lies inside the chord and reaches it, and its top lies inside it', () => {
    const body = seenFromAbove(crate(cut).fill)
    expect(pastChord(body, CRATE, CUT)).toBeLessThanOrEqual(1e-3)
    expect(pastChord(body, CRATE, CUT)).toBeGreaterThan(-0.1)
    const top = flatTop('box', CRATE, cut)
    expect(top?.ring).toHaveLength(8)
    expect(pastChord(top?.ring ?? [], CRATE, CUT)).toBeLessThan(0)
    for (const p of nineOnTheChord(CRATE, CUT)) expect(pointInOutline(bodyOutlines('box', CRATE.width, CRATE.depth, cut)[0], p)).toBe(true)
    expect(pastChord(seenFromAbove(crate(CUT).fill), CRATE, CUT)).toBeGreaterThan(CUT * 0.28)
  })

  it('2,000 of them are one body and one line, apart from the round box of that radius and from the square one', () => {
    const bodies = new Set(Array.from({ length: MANY }, () => nodeParts('box', { ...CRATE }, 2, ZONE_WALLS_USUAL, undefined, undefined, { size: CUT, cut: true })))
    expect(bodies.size).toBe(1)
    expect(new Set([crate(cut, 2), crate(CUT, 2), crate(undefined, 2)]).size).toBe(3)
    expect(new Set(Array.from({ length: MANY }, () => outlineLoops('box', { ...CRATE }, { size: CUT, cut: true }))).size).toBe(1)
    expect(new Set([outlineLoops('box', CRATE, cut), outlineLoops('box', CRATE, CUT), outlineLoops('box', CRATE)]).size).toBe(3)
    expect(crate(cutCorner(CUT + 1), 2)).not.toBe(crate(cut, 2))
  })

  it('a fill that runs is cut to the chord and bears a colour at every point', () => {
    const parts = nodeParts('box', CRATE, 2, ZONE_WALLS_USUAL, undefined, runOf('box'), cut)
    expect(parts.fill.getAttribute('color').count).toBe(parts.fill.getAttribute('position').count)
    expect(pastChord(seenFromAbove(parts.fill), CRATE, CUT)).toBeLessThanOrEqual(1e-3)
    expect(parts).not.toBe(crate(cut, 2))
  })

  it('its top has no more triangles than the top of the round one', () => {
    expect(triangles(crate(cut, 2))[0]).toBeLessThanOrEqual(triangles(crate(CUT, 2))[0])
    expect(flatTop('box', CRATE, cut)!.triangles.length).toBeLessThanOrEqual(flatTop('box', CRATE, CUT)!.triangles.length)
  })
})

describe('the size of the cut of a body', () => {
  it.each(['roundedBox', 'zone'] satisfies ShapeKind[])('a %s that says cut and no radius is cut by the corner of its kind, a body of its own', (kind) => {
    const own = crate(undefined, 2, kind)
    const cutByOwn = crate(cutCorner(undefined), 2, kind)
    expect(cutByOwn).not.toBe(own)
    expect(cutByOwn).toBe(crate(cutCorner(kind === 'zone' ? 14 : 16), 2, kind))
    expect(bodyOutlines(kind, CRATE.width, CRATE.depth, cutCorner(undefined))[0]).toHaveLength(8)
    expect(outlineLoops(kind, CRATE, cutCorner(undefined))).not.toBe(outlineLoops(kind, CRATE))
  })

  it('a plain box that says cut and no radius is the square box of before, by the same key', () => {
    expect(crate(cutCorner(undefined), 2)).toBe(crate(undefined, 2))
    expect(outlineLoops('box', CRATE, cutCorner(undefined))).toBe(outlineLoops('box', CRATE))
    expect(flatTop('box', CRATE, cutCorner(undefined))).toEqual(flatTop('box', CRATE))
  })

  it('a cut past half the short side is the body of half the short side', () => {
    expect(crate(cutCorner(50_000), 2)).toBe(crate(cutCorner(CRATE.depth / 2), 2))
  })

  it('a square box cut by half its side builds a body in which every number is finite', () => {
    const parts = nodeParts('box', { width: 100, depth: 100, height: 24 }, 2, ZONE_WALLS_USUAL, undefined, undefined, cutCorner(50))
    for (const part of [parts.fill, parts.rim, parts.trim]) {
      if (!part) continue
      for (const name of ['position', 'normal']) expect(Array.from(part.getAttribute(name).array as ArrayLike<number>).every(Number.isFinite)).toBe(true)
    }
    expect(parts.fill.getAttribute('position').count).toBeGreaterThan(0)
  })

  it.each(['note', 'image', 'cylinder', 'ellipse', 'diamond'] satisfies ShapeKind[])('a %s keeps its body whatever cut is handed in', (kind) => {
    expect(crate(cutCorner(CUT), 2, kind)).toBe(crate(undefined, 2, kind))
  })
})

describe('the bounds of what cut bodies build', () => {
  it('of 2,000 different cuts no more bodies are kept than the cache may hold, and a body that a shape holds stays', () => {
    const held = crate(cutCorner(0.5), 2)
    retainNodeParts(held)
    let letGo = 0
    let heldGone = false
    held.fill.addEventListener('dispose', () => void (heldGone = true))
    const made = new Set<BufferGeometry>()
    for (let i = 0; i < MANY; i++) {
      const { fill } = nodeParts('box', { width: 1000, depth: 800, height: 24 }, 2, ZONE_WALLS_USUAL, undefined, undefined, cutCorner(1 + i / 10))
      if (!made.has(fill)) fill.addEventListener('dispose', () => letGo++)
      made.add(fill)
    }
    expect(made.size).toBeGreaterThan(MANY * 0.9)
    expect(made.size - letGo).toBeLessThanOrEqual(KEPT_AT_MOST)
    expect(made.size - letGo).toBeGreaterThan(0)
    expect(heldGone).toBe(false)
    releaseNodeParts(held)
  }, 60_000)
})

describe('a zone 600 by 400 with a cut of 60', () => {
  const cut = cutCorner(WIDE_CUT)
  const thick = zoneWallThick(YARD)

  it('its floor reaches the chord, and its wall stands between the chord and the chord of its inner edge', () => {
    const parts = yard(cut)
    expect(pastChord(seenFromAbove(parts.fill), YARD, WIDE_CUT)).toBeLessThanOrEqual(1e-3)
    expect(pastChord(seenFromAbove(parts.fill), YARD, WIDE_CUT)).toBeGreaterThan(-0.1)
    const wall = [...seenFromAbove(parts.trim), ...seenFromAbove(parts.rim)]
    expect(pastChord(wall, YARD, WIDE_CUT)).toBeLessThanOrEqual(1e-3)
    expect(pastChord(wall, YARD, WIDE_CUT)).toBeGreaterThan(-0.1)
    expect(parts).not.toBe(yard(WIDE_CUT))
  })

  it.each([0.004, 0.1, 5, 9, thick - 0.1, thick, thick + 0.1, 20, WIDE_CUT, 200])('at a cut of %s the inner edge of the wall does not cross itself and lies inside the zone', (size) => {
    const [outer] = bodyOutlines('zone', YARD.width, YARD.depth, cutCorner(size))
    const inner = offsetOutline(outer, thick)
    expect(crossings(inner)).toBe(0)
    expect(inner.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))).toBe(true)
    for (const p of inner) expect(fromOutline(p, outer)).toBeGreaterThan(thick - 0.1)
    for (const part of [yard(cutCorner(size)).trim, yard(cutCorner(size)).rim]) for (const p of seenFromAbove(part)) expect(Math.abs(p.x) <= YARD.width / 2 + 1e-6 && Math.abs(p.z) <= YARD.depth / 2 + 1e-6).toBe(true)
  })

  it.each([
    ['with walls', ZONE_WALLS_USUAL],
    ['with walls not shown', NO_ZONE_WALLS],
  ])('its dashes go along the same chord and none ends in a sliver, %s', (_what, walls) => {
    const [outline] = bodyOutlines('zone', YARD.width, YARD.depth, cut)
    for (const dash of DASHES) {
      const parts = yard(cut, dash, walls)
      const dashes = seenFromAbove(walls > NO_ZONE_WALLS ? parts.trim : parts.rim)
      expect(dashes.length).toBeGreaterThan(0)
      expect(pastChord(dashes, YARD, WIDE_CUT)).toBeLessThanOrEqual(1e-3)
      expect(pastChord(seenFromAbove(parts.fill), YARD, WIDE_CUT)).toBeLessThanOrEqual(1e-3)
      const line = zoneLineDashes(outline, zoneDashThick(YARD, 2, walls), dash)
      const sides = line.outline.map((p, k) => Math.hypot(line.outline[(k + 1) % line.outline.length].x - p.x, line.outline[(k + 1) % line.outline.length].z - p.z))
      expect(Math.min(...sides)).toBeGreaterThan(1e-3)
    }
  })

  it('a fill that runs and a picture on its floor are cut to the chord', () => {
    const parts = nodeParts('zone', YARD, 2, ZONE_WALLS_USUAL, undefined, runOf('zone'), cut)
    expect(parts.fill.getAttribute('color').count).toBe(parts.fill.getAttribute('position').count)
    expect(pastChord(seenFromAbove(parts.fill), YARD, WIDE_CUT)).toBeLessThanOrEqual(1e-3)
    const top = flatTop('zone', YARD, cut)
    expect(top?.ring).toHaveLength(8)
    expect(pastChord(top?.ring ?? [], YARD, WIDE_CUT)).toBeLessThanOrEqual(1e-3)
    expect(top?.ring.every((p) => pointInOutline(offsetOutline(footprintOutline('zone', YARD.width, YARD.depth, cut), -1e-3), p))).toBe(true)
  })
})

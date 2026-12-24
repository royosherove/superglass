import { describe, expect, it } from 'vitest'
import type { BufferGeometry } from 'three'
import { createNode } from '../model/defaults'
import { shapeFillRun, withFillRun } from '../model/fillRun'
import type { Size3, Vec2 } from '../model/types'
import { cornerRadius, footprintOutline, pointInOutline } from './outline'
import { bodyOutlines, flatTop, nodeOutlines, nodeParts, outlineLoops, releaseNodeParts, retainNodeParts } from './shapes3d'
import { ZONE_WALLS_USUAL } from './zoneWall'

const MANY = 2000
/** The most bodies and the most outlines that are kept for shapes that nothing shows. */
const KEPT_AT_MOST = 240
const SIZE: Size3 = { width: 200, depth: 100, height: 24 }
const RADIUS = 30
const RUN = shapeFillRun({ kind: 'box', style: withFillRun(createNode({ id: 'crate', kind: 'box', layerId: 'deck' }).style, { from: '#103050', to: '#e0a040', direction: 'right' }) })

/** The points of a geometry as seen from above. */
function seenFromAbove(geometry: BufferGeometry): Vec2[] {
  const at = geometry.getAttribute('position')
  return Array.from({ length: at.count }, (_, i) => ({ x: at.getX(i), z: at.getZ(i) }))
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

/** Nine points of the true arc of the south-east corner of a box of `SIZE`, end to end. */
function nineOnTheArc(radius: number): Vec2[] {
  const centre = { x: SIZE.width / 2 - radius, z: SIZE.depth / 2 - radius }
  return Array.from({ length: 9 }, (_, i) => ({ x: centre.x + Math.cos((i / 8) * (Math.PI / 2)) * radius, z: centre.z + Math.sin((i / 8) * (Math.PI / 2)) * radius }))
}

/** How far the points of a body that lie in the square of its south-east corner reach from the centre of the arc. */
function reachInCorner(points: readonly Vec2[], radius: number): number {
  const centre = { x: SIZE.width / 2 - radius, z: SIZE.depth / 2 - radius }
  return Math.max(0, ...points.filter((p) => p.x > centre.x && p.z > centre.z).map((p) => Math.hypot(p.x - centre.x, p.z - centre.z)))
}

describe('a body with no radius handed in', () => {
  it('is one body for 2,000 boxes of one size, the body that a call with every argument left out answers', () => {
    const bodies = new Set(Array.from({ length: MANY }, () => nodeParts('box', { ...SIZE }, 2)))
    expect(bodies.size).toBe(1)
    expect(nodeParts('box', SIZE, 2, ZONE_WALLS_USUAL, undefined, undefined, undefined)).toBe(nodeParts('box', SIZE, 2))
    expect(new Set(Array.from({ length: MANY }, () => outlineLoops('box', { ...SIZE }))).size).toBe(1)
    expect(outlineLoops('box', SIZE, undefined)).toBe(outlineLoops('box', SIZE))
  })

  it('has the square corners of a box: its outline, its top and its body reach the corner of its footprint', () => {
    expect(bodyOutlines('box', SIZE.width, SIZE.depth)).toEqual([footprintOutline('box', SIZE.width, SIZE.depth)])
    expect(outlineLoops('box', SIZE)[0]).toHaveLength(5)
    expect(flatTop('box', SIZE, undefined)).toEqual(flatTop('box', SIZE))
    expect(flatTop('box', SIZE)?.ring).toHaveLength(4)
    expect(reachInCorner(seenFromAbove(nodeParts('box', SIZE).fill), RADIUS)).toBeCloseTo(RADIUS * Math.SQRT2, 3)
  })

  it.each(['ellipse', 'diamond', 'note', 'cylinder', 'person'] as const)('a %s handed a radius is the body, the outline and the top that it is without', (kind) => {
    expect(nodeParts(kind, SIZE, 2, ZONE_WALLS_USUAL, undefined, undefined, RADIUS)).toBe(nodeParts(kind, SIZE, 2))
    expect(outlineLoops(kind, SIZE, RADIUS)).toBe(outlineLoops(kind, SIZE))
    expect(bodyOutlines(kind, SIZE.width, SIZE.depth, RADIUS)).toEqual(bodyOutlines(kind, SIZE.width, SIZE.depth))
    expect(flatTop(kind, SIZE, RADIUS)).toEqual(flatTop(kind, SIZE))
  })

  it('a rounded box handed the radius that it reckons is the body that it is without', () => {
    const reckoned = cornerRadius('roundedBox', SIZE.width, SIZE.depth)
    expect(nodeParts('roundedBox', SIZE, 2, ZONE_WALLS_USUAL, undefined, undefined, reckoned)).toBe(nodeParts('roundedBox', SIZE, 2))
    expect(outlineLoops('roundedBox', SIZE, reckoned)).toBe(outlineLoops('roundedBox', SIZE))
  })
})

describe('a body with a radius handed in', () => {
  it('is one body for 2,000 boxes of one size and one radius, and another than the box with square corners', () => {
    const bodies = new Set(Array.from({ length: MANY }, () => nodeParts('box', { ...SIZE }, 2, ZONE_WALLS_USUAL, undefined, undefined, RADIUS)))
    expect(bodies.size).toBe(1)
    expect(bodies.has(nodeParts('box', SIZE, 2))).toBe(false)
    const loops = new Set(Array.from({ length: MANY }, () => outlineLoops('box', { ...SIZE }, RADIUS)))
    expect(loops.size).toBe(1)
    expect(loops.has(outlineLoops('box', SIZE))).toBe(false)
  })

  it('of 2,000 radii keeps no more bodies than the cache may hold, and a body that a shape holds stays', () => {
    const hall: Size3 = { width: 640, depth: 480, height: 24 }
    const held = nodeParts('box', hall, 0, ZONE_WALLS_USUAL, undefined, undefined, 0.5)
    retainNodeParts(held)
    let letGo = 0
    let heldGone = false
    held.fill.addEventListener('dispose', () => void (heldGone = true))
    const made = new Set<BufferGeometry>()
    for (let i = 0; i < MANY; i++) {
      const { fill } = nodeParts('box', hall, 0, ZONE_WALLS_USUAL, undefined, undefined, 1 + i / 10)
      if (!made.has(fill)) fill.addEventListener('dispose', () => letGo++)
      made.add(fill)
    }
    expect(made.size).toBe(MANY)
    expect(made.size - letGo).toBeLessThanOrEqual(KEPT_AT_MOST)
    expect(made.size - letGo).toBeGreaterThan(0)
    expect(heldGone).toBe(false)
    releaseNodeParts(held)
  })

  it('of 2,000 radii keeps the outlines of the last ones alone', () => {
    const hall: Size3 = { width: 640, depth: 480, height: 24 }
    const first = outlineLoops('box', hall, 1)
    const last = Array.from({ length: MANY }, (_, i) => outlineLoops('box', hall, 1 + i / 10)).at(-1)
    expect(outlineLoops('box', hall, 1 + (MANY - 1) / 10)).toBe(last)
    expect(outlineLoops('box', hall, 1)).not.toBe(first)
  })

  it('shares one body between radii that differ by less than a tenth of a unit', () => {
    const body = (radius: number) => nodeParts('box', SIZE, 0, ZONE_WALLS_USUAL, undefined, undefined, radius)
    expect(body(30.01)).toBe(body(30.04))
    expect(body(30.01)).not.toBe(body(30.2))
  })

  it('a box handed the radius that a rounded box reckons is built on the outline of that rounded box, point for point', () => {
    const reckoned = cornerRadius('roundedBox', SIZE.width, SIZE.depth)
    expect(bodyOutlines('box', SIZE.width, SIZE.depth, reckoned)).toEqual(bodyOutlines('roundedBox', SIZE.width, SIZE.depth))
    expect(outlineLoops('box', SIZE, reckoned)).toEqual(outlineLoops('roundedBox', SIZE))
    expect(flatTop('box', SIZE, reckoned)).toEqual(flatTop('roundedBox', SIZE))
    expect(seenFromAbove(nodeParts('box', SIZE, 2, ZONE_WALLS_USUAL, undefined, undefined, reckoned).fill)).toEqual(seenFromAbove(nodeParts('roundedBox', SIZE, 2).fill))
  })

  it('its outline, its line round the top and its footprint lie on the arc at nine points round a corner, and its body and its top inside it', () => {
    const footprint = footprintOutline('box', SIZE.width, SIZE.depth, RADIUS)
    const [built] = bodyOutlines('box', SIZE.width, SIZE.depth, RADIUS)
    const traced = outlineLoops('box', SIZE, RADIUS)[0].map((p) => ({ x: p.x, z: p.z }))
    for (const p of nineOnTheArc(RADIUS)) {
      expect(fromOutline(p, footprint)).toBeLessThan(0.3)
      expect(fromOutline(p, built)).toBeLessThan(0.3)
      expect(fromOutline(p, traced)).toBeLessThan(0.3)
    }
    for (const stroke of [0, 2]) {
      const body = nodeParts('box', SIZE, stroke, ZONE_WALLS_USUAL, undefined, undefined, RADIUS)
      for (const part of [body.fill, body.rim, body.trim]) if (part) expect(reachInCorner(seenFromAbove(part), RADIUS)).toBeLessThanOrEqual(RADIUS + 1e-3)
      expect(reachInCorner(seenFromAbove(body.fill), RADIUS)).toBeGreaterThan(RADIUS - (stroke + 3))
    }
    const top = flatTop('box', SIZE, RADIUS)
    expect(top?.ring.every((p) => pointInOutline(footprint, p))).toBe(true)
    expect(reachInCorner(top?.ring ?? [], RADIUS)).toBeLessThanOrEqual(RADIUS)
    expect(top?.ring.length).toBeGreaterThan(8)
  })

  it('a fill that runs is cut to the corner', () => {
    const body = nodeParts('box', SIZE, 0, ZONE_WALLS_USUAL, undefined, RUN, RADIUS)
    expect(body.fill.hasAttribute('color')).toBe(true)
    expect(body).not.toBe(nodeParts('box', SIZE, 0, ZONE_WALLS_USUAL, undefined, RUN))
    expect(reachInCorner(seenFromAbove(body.fill), RADIUS)).toBeLessThanOrEqual(RADIUS + 1e-3)
    expect(reachInCorner(seenFromAbove(nodeParts('box', SIZE, 0, ZONE_WALLS_USUAL, undefined, RUN).fill), RADIUS)).toBeGreaterThan(RADIUS + 5)
  })

  it('a radius past half the short side builds the body of half the short side', () => {
    const body = (radius: number) => nodeParts('box', SIZE, 0, ZONE_WALLS_USUAL, undefined, undefined, radius)
    expect(body(400)).toBe(body(SIZE.depth / 2))
    expect(outlineLoops('box', SIZE, Infinity)).toBe(outlineLoops('box', SIZE, SIZE.depth / 2))
  })

  it('a rounded box takes it in place of the radius that it reckons', () => {
    expect(bodyOutlines('roundedBox', SIZE.width, SIZE.depth, RADIUS)).toEqual(bodyOutlines('box', SIZE.width, SIZE.depth, RADIUS))
    expect(reachInCorner(seenFromAbove(nodeParts('roundedBox', SIZE, 0, ZONE_WALLS_USUAL, undefined, undefined, RADIUS).fill), RADIUS)).toBeLessThanOrEqual(RADIUS + 1e-3)
  })
})

describe('the outlines of a shape whose style says a radius', () => {
  it('follow the radius on a box, on a rounded box and on a zone, and on no other kind', () => {
    const shape = (kind: 'box' | 'roundedBox' | 'ellipse' | 'zone') => ({ kind, size: SIZE, style: { radius: RADIUS } })
    expect(nodeOutlines(shape('box'))).toEqual(bodyOutlines('box', SIZE.width, SIZE.depth, RADIUS))
    expect(nodeOutlines(shape('roundedBox'))).toEqual(bodyOutlines('box', SIZE.width, SIZE.depth, RADIUS))
    expect(nodeOutlines(shape('ellipse'))).toEqual(bodyOutlines('ellipse', SIZE.width, SIZE.depth))
    expect(nodeOutlines(shape('zone'))).toEqual(bodyOutlines('box', SIZE.width, SIZE.depth, RADIUS))
    expect(nodeOutlines({ kind: 'box', size: SIZE })).toEqual(bodyOutlines('box', SIZE.width, SIZE.depth))
  })
})

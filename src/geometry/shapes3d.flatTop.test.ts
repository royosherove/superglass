import { describe, expect, it } from 'vitest'
import { KINDS } from '../model/defaults'
import { wearsPicture } from '../model/pictureFill'
import type { ShapeKind, Size3, Vec2 } from '../model/types'
import { pointInOutline } from './outline'
import { bodyOutlines, flatTop, nodeGeometry, nodeParts, offsetOutline, topFaceInset } from './shapes3d'
import type { FlatTop } from './shapes3d'

const ALL_KINDS = Object.keys(KINDS) as ShapeKind[]
/** The kinds that answer a piece, written out here: the row "nothing" holds this list against `wearsPicture`. */
const FLAT_KINDS: ShapeKind[] = ['box', 'roundedBox', 'ellipse', 'hexagon', 'diamond', 'parallelogram', 'zone']

/** Sizes beside a kind's usual one: long and thin, too small for a rounded edge, large. */
const RIBBON: Size3 = { width: 400, depth: 40, height: 24 }
const CRUMB: Size3 = { width: 4, depth: 3, height: 2 }
const HALL: Size3 = { width: 960, depth: 640, height: 48 }
const sizesOf = (kind: ShapeKind): Size3[] => [KINDS[kind].size, RIBBON, CRUMB, HALL]

/** A corner of an outline sharper than this (degrees) keeps a body's edge nearer than the inset: the body holds its mitre. */
const SHARP_DEGREES = 39
const HAIR = 1e-3

function piece(kind: ShapeKind, size: Size3): FlatTop {
  const top = flatTop(kind, size)
  if (!top) throw new Error(`no flat top for ${kind} ${size.width} x ${size.depth} x ${size.height}`)
  return top
}

function toSide(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const along = dx * dx + dz * dz > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz))) : 0
  return Math.hypot(p.x - a.x - along * dx, p.z - a.z - along * dz)
}

/** How far a point is from the nearest side of a closed outline. */
function toOutline(p: Vec2, outline: readonly Vec2[]): number {
  let least = Infinity
  for (let k = 0; k < outline.length; k++) least = Math.min(least, toSide(p, outline[k], outline[(k + 1) % outline.length]))
  return least
}

/** The corners of an outline that are sharper than SHARP_DEGREES. */
function sharpCorners(outline: readonly Vec2[]): Vec2[] {
  const n = outline.length
  return outline.filter((p, k) => {
    const a = outline[(k + n - 1) % n]
    const b = outline[(k + 1) % n]
    const ua = Math.hypot(a.x - p.x, a.z - p.z)
    const ub = Math.hypot(b.x - p.x, b.z - p.z)
    if (ua === 0 || ub === 0) return false
    const cos = ((a.x - p.x) * (b.x - p.x) + (a.z - p.z) * (b.z - p.z)) / (ua * ub)
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI < SHARP_DEGREES
  })
}

/** Twice the signed area of a triangle of the ring, positive where it faces up. */
function facing(ring: readonly Vec2[], a: number, b: number, c: number): number {
  return (ring[b].z - ring[a].z) * (ring[c].x - ring[a].x) - (ring[b].x - ring[a].x) * (ring[c].z - ring[a].z)
}

function ringArea(ring: readonly Vec2[]): number {
  let twice = 0
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k]
    const b = ring[(k + 1) % ring.length]
    twice += a.x * b.z - b.x * a.z
  }
  return Math.abs(twice) / 2
}

function trianglesArea(top: FlatTop): number {
  let twice = 0
  for (let k = 0; k < top.triangles.length; k += 3) twice += facing(top.ring, top.triangles[k], top.triangles[k + 1], top.triangles[k + 2])
  return twice / 2
}

const finite = (top: FlatTop): boolean =>
  [top.y, ...top.triangles, ...top.ring.flatMap((p) => [p.x, p.z]), ...top.fromCorner.flatMap((p) => [p.x, p.z])].every(Number.isFinite)

describe('the flat piece of a top', () => {
  it('lies inside the outline of its kind, a rounded edge away from it, at one height', () => {
    let sharpMet = 0
    for (const kind of FLAT_KINDS) {
      for (const size of sizesOf(kind)) {
        const top = piece(kind, size)
        const [outline] = bodyOutlines(kind, size.width, size.depth)
        const inset = topFaceInset(size)
        const sharp = sharpCorners(outline)
        const said = `${kind} ${size.width} x ${size.depth}`
        expect(top.y, said).toBe(size.height)
        expect(top.ring.length, said).toBeGreaterThanOrEqual(3)
        for (const p of top.ring) {
          // nudged outward by a hair, so that a point on the outline itself (no rounded edge) counts as inside
          expect(pointInOutline(offsetOutline(outline, -0.01), p), `${said}: ${p.x},${p.z} is inside`).toBe(true)
          const atSharp = sharp.some((corner) => Math.hypot(p.x - corner.x, p.z - corner.z) <= 3 * inset + HAIR)
          if (atSharp) sharpMet++
          else expect(toOutline(p, outline), `${said}: ${p.x},${p.z} keeps the inset`).toBeGreaterThanOrEqual(inset - HAIR)
        }
      }
    }
    // The two tips of the long thin diamond, and nothing else of the table, stand at a sharp corner.
    expect(sharpMet).toBe(2)
  })

  it('is cut into triangles that face up and cover its ring once', () => {
    for (const kind of FLAT_KINDS) {
      for (const size of sizesOf(kind)) {
        const top = piece(kind, size)
        const said = `${kind} ${size.width} x ${size.depth}`
        expect(top.triangles.length % 3, said).toBe(0)
        expect(top.triangles.length, said).toBeGreaterThan(0)
        for (let k = 0; k < top.triangles.length; k += 3) {
          const [a, b, c] = top.triangles.slice(k, k + 3)
          for (const index of [a, b, c]) expect(Number.isInteger(index) && index >= 0 && index < top.ring.length, said).toBe(true)
          expect(facing(top.ring, a, b, c), `${said}: triangle ${k / 3} faces up`).toBeGreaterThan(0)
        }
        const area = ringArea(top.ring)
        expect(Math.abs(trianglesArea(top) - area), said).toBeLessThanOrEqual(area * 1e-9)
      }
    }
  })

  it('is the flat cap of the body: every point is a point of the body at its top', () => {
    for (const kind of FLAT_KINDS) {
      for (const size of sizesOf(kind)) {
        const top = piece(kind, size)
        const said = `${kind} ${size.width} x ${size.depth}`
        const body = nodeGeometry(kind, size)
        const positions = body.getAttribute('position')
        const atTop: Vec2[] = []
        for (let k = 0; k < positions.count; k++) {
          if (Math.abs(positions.getY(k) - size.height) < 1e-4) atTop.push({ x: positions.getX(k), z: positions.getZ(k) })
        }
        for (const p of top.ring) {
          const nearest = Math.min(...atTop.map((q) => Math.hypot(q.x - p.x, q.z - p.z)))
          expect(nearest, `${said}: ${p.x},${p.z} is a point of the body`).toBeLessThan(HAIR)
        }
        if (kind === 'zone') continue
        // A body with no line has no other flat triangle at its top than its cap: as many as the piece has.
        const index = body.index!
        let flat = 0
        for (let k = 0; k < index.count; k += 3) {
          if ([0, 1, 2].every((corner) => Math.abs(positions.getY(index.getX(k + corner)) - size.height) < 1e-4)) flat++
        }
        expect(top.triangles.length / 3, said).toBe(flat)
      }
    }
  })

  it('counts its points in units from the corner of the shape, east and south', () => {
    for (const kind of FLAT_KINDS) {
      for (const size of sizesOf(kind)) {
        const top = piece(kind, size)
        const said = `${kind} ${size.width} x ${size.depth}`
        expect(top.fromCorner.length, said).toBe(top.ring.length)
        top.fromCorner.forEach((from, k) => {
          expect(from.x, said).toBeGreaterThanOrEqual(0)
          expect(from.z, said).toBeGreaterThanOrEqual(0)
          expect(from.x, said).toBeLessThanOrEqual(size.width)
          expect(from.z, said).toBeLessThanOrEqual(size.depth)
          expect(from.x, said).toBeCloseTo(top.ring[k].x + size.width / 2, 9)
          expect(from.z, said).toBeCloseTo(top.ring[k].z + size.depth / 2, 9)
        })
      }
    }
  })

  it('does not stretch with the shape: a box twice as wide answers the same numbers beside its corner', () => {
    const beside = (size: Size3): Vec2 => piece('box', size).fromCorner.reduce((least, p) => (p.x + p.z < least.x + least.z ? p : least))
    const narrow = beside({ width: 160, depth: 80, height: 30 })
    const wide = beside({ width: 320, depth: 80, height: 30 })
    const inset = topFaceInset({ width: 160, depth: 80, height: 30 })
    expect(inset).toBeGreaterThan(0)
    expect(narrow.x).toBeCloseTo(inset, 9)
    expect(narrow.z).toBeCloseTo(inset, 9)
    expect(wide.x).toBeCloseTo(narrow.x, 9)
    expect(wide.z).toBeCloseTo(narrow.z, 9)
  })

  it('answers a piece for the kinds that wear a picture and nothing for every other kind', () => {
    for (const kind of ALL_KINDS) {
      const answered = flatTop(kind, KINDS[kind].size) !== null
      expect(answered, kind).toBe(wearsPicture(kind))
      expect(answered, kind).toBe(FLAT_KINDS.includes(kind))
    }
    for (const kind of ['text', 'pipe', 'actor'] as const) expect(flatTop(kind, KINDS[kind].size), kind).toBeNull()
    expect(flatTop('zone', KINDS.zone.size)).not.toBeNull()
  })

  it('answers nothing or finite numbers for a size that is no size, and never throws', () => {
    const odd = [0, -40, Number.NaN, 1e308, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
    let pieces = 0
    let nothing = 0
    for (const kind of FLAT_KINDS) {
      for (const side of ['width', 'depth', 'height'] as const) {
        for (const value of odd) {
          const top = flatTop(kind, { ...KINDS[kind].size, [side]: value })
          if (top === null) nothing++
          else {
            pieces++
            expect(finite(top), `${kind} ${side} ${value}`).toBe(true)
            expect(top.triangles.length, `${kind} ${side} ${value}`).toBeGreaterThan(0)
          }
        }
      }
    }
    // The body reads nought, less than nought and what is no finite number as its least size: such a size answers
    // that body's piece. A number that rounds past every number (1e308) answers nothing.
    expect(pieces).toBe(FLAT_KINDS.length * 3 * 5)
    expect(nothing).toBe(FLAT_KINDS.length * 3)
    for (const side of ['width', 'depth', 'height'] as const) expect(flatTop('ellipse', { ...KINDS.ellipse.size, [side]: 1e308 }), side).toBeNull()
    expect(piece('box', { width: Number.NaN, depth: 60, height: 20 }).fromCorner.every((p) => p.x <= 1)).toBe(true)
  })

  it('never has more points than the outline of its kind', () => {
    let most = 0
    for (const kind of FLAT_KINDS) {
      for (const size of sizesOf(kind)) {
        const top = piece(kind, size)
        const [outline] = bodyOutlines(kind, size.width, size.depth)
        expect(top.ring.length, `${kind} ${size.width} x ${size.depth}`).toBeLessThanOrEqual(outline.length)
        most = Math.max(most, top.ring.length)
      }
    }
    // The most is the ellipse at its largest: 192 points.
    expect(most).toBe(192)
    expect(piece('ellipse', HALL).ring.length).toBe(192)
  })

  it('reads the size as the body does: to a tenth of a unit', () => {
    const exact = piece('hexagon', { width: 120, depth: 90, height: 30 })
    const near = piece('hexagon', { width: 120.04, depth: 89.96, height: 30.04 })
    expect(near).toEqual(exact)
  })

  it('leaves the parts of a body as they were, and hands each asker numbers of its own', () => {
    for (const kind of FLAT_KINDS) {
      const size = KINDS[kind].size
      const before = nodeParts(kind, size, 2)
      const kept = [before.fill, before.rim, before.trim].map((part) => (part ? Array.from(part.getAttribute('position').array) : null))
      const first = piece(kind, size)
      const copy = JSON.parse(JSON.stringify(first)) as FlatTop
      // an asker that writes in its answer changes nobody else's
      first.ring[0].x += 1000
      first.fromCorner[0].z -= 1000
      first.triangles.length = 0
      expect(piece(kind, size), kind).toEqual(copy)
      const after = nodeParts(kind, size, 2)
      expect(after, kind).toBe(before)
      expect(after.fill, kind).toBe(before.fill)
      expect(
        [after.fill, after.rim, after.trim].map((part) => (part ? Array.from(part.getAttribute('position').array) : null)),
        kind,
      ).toEqual(kept)
    }
  })
})

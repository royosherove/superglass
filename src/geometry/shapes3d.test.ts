import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { KINDS } from '../model/defaults'
import type { ShapeKind, Size3, Vec2 } from '../model/types'
import { footprintOutline, parallelogramSkew, pointInOutline } from './outline'
import {
  bodyOutlines,
  kindHasBody,
  nodeGeometry,
  nodeParts,
  offsetOutline,
  outlineHeight,
  outlineLoop,
  outlineLoops,
  releaseNodeParts,
  retainNodeParts,
  topFaceInset,
} from './shapes3d'

const ALL_KINDS = Object.keys(KINDS) as ShapeKind[]
const SOLID_KINDS = ALL_KINDS.filter(kindHasBody)
/** Kinds built as a straight extrusion of their outline. */
const PRISM_KINDS = SOLID_KINDS.filter((k) => k !== 'pipe' && k !== 'actor')
/** Kinds whose parts tile ONE closed body. A zone is a floor with a wall on it, open at the wall's feet: zoneWall.test.ts holds it. */
const CLOSED_KINDS = SOLID_KINDS.filter((k) => k !== 'zone')

type Triangle = [number[], number[], number[]]

function vertex(geometry: BufferGeometry, index: number): number[] {
  const p = geometry.getAttribute('position')
  return [p.getX(index), p.getY(index), p.getZ(index)]
}

function vertexNormal(geometry: BufferGeometry, index: number): number[] {
  const n = geometry.getAttribute('normal')
  return [n.getX(index), n.getY(index), n.getZ(index)]
}

function triangleIndices(geometry: BufferGeometry): Array<[number, number, number]> {
  const index = geometry.getIndex()!
  const out: Array<[number, number, number]> = []
  for (let k = 0; k < index.count; k += 3) out.push([index.getX(k), index.getX(k + 1), index.getX(k + 2)])
  return out
}

function triangles(geometry: BufferGeometry): Triangle[] {
  return triangleIndices(geometry).map(([a, b, c]) => [vertex(geometry, a), vertex(geometry, b), vertex(geometry, c)])
}

function sub(a: number[], b: number[]): number[] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function cross(a: number[], b: number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function dot(a: number[], b: number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function area(t: Triangle): number {
  return Math.hypot(...cross(sub(t[1], t[0]), sub(t[2], t[0]))) / 2
}

function surfaceArea(geometries: Array<BufferGeometry | null>): number {
  let total = 0
  for (const g of geometries) if (g) for (const t of triangles(g)) total += area(t)
  return total
}

function bounds(geometries: Array<BufferGeometry | null>) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const g of geometries) {
    if (!g) continue
    const p = g.getAttribute('position')
    for (let k = 0; k < p.count; k++) {
      const v = vertex(g, k)
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], v[axis])
        max[axis] = Math.max(max[axis], v[axis])
      }
    }
  }
  return { min, max }
}

/**
 * Number of edges that are not shared by exactly two triangles facing the same way round.
 * 0 means the triangles form a closed, consistently wound surface.
 */
function openEdges(geometries: Array<BufferGeometry | null>): number {
  const id = (v: number[]) => v.map((c) => Math.round(c * 1e3)).join(',')
  const edges = new Map<string, number>()
  for (const g of geometries) {
    if (!g) continue
    for (const t of triangles(g)) {
      if (area(t) < 1e-9) continue
      const ids = t.map(id)
      for (let k = 0; k < 3; k++) {
        const a = ids[k]
        const b = ids[(k + 1) % 3]
        if (a === b) continue
        const forward = `${a}>${b}`
        const backward = `${b}>${a}`
        if (edges.has(backward)) {
          const left = edges.get(backward)! - 1
          if (left === 0) edges.delete(backward)
          else edges.set(backward, left)
        } else edges.set(forward, (edges.get(forward) ?? 0) + 1)
      }
    }
  }
  let open = 0
  for (const count of edges.values()) open += count
  return open
}

function outlineBounds(outlines: Vec2[][]) {
  const points = outlines.flat()
  return {
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    minZ: Math.min(...points.map((p) => p.z)),
    maxZ: Math.max(...points.map((p) => p.z)),
  }
}

/** The (x, z) of every vertex lying on the ground plane. */
function baseVertices(geometry: BufferGeometry): Vec2[] {
  const p = geometry.getAttribute('position')
  const out: Vec2[] = []
  for (let k = 0; k < p.count; k++) if (Math.abs(p.getY(k)) < 1e-4) out.push({ x: p.getX(k), z: p.getZ(k) })
  return out
}

/** Distance from a point to the nearest side of a closed polygon. */
function distanceToLoop(loop: Vec2[], p: Vec2): number {
  let best = Infinity
  for (let k = 0; k < loop.length; k++) {
    const a = loop[k]
    const b = loop[(k + 1) % loop.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1)))
    best = Math.min(best, Math.hypot(p.x - a.x - ex * t, p.z - a.z - ez * t))
  }
  return best
}

function near(points: Vec2[], target: Vec2, tolerance = 1e-3): boolean {
  return points.some((p) => Math.hypot(p.x - target.x, p.z - target.z) < tolerance)
}

describe('nodeGeometry', () => {
  it.each(SOLID_KINDS)('%s stays inside its footprint, from the ground to its height', (kind) => {
    const size = KINDS[kind].size
    const { min, max } = bounds([nodeGeometry(kind, size)])
    expect(min[1]).toBeCloseTo(0, 3)
    expect(max[1]).toBeCloseTo(size.height, 3)
    expect(min[0]).toBeGreaterThanOrEqual(-size.width / 2 - 1e-3)
    expect(max[0]).toBeLessThanOrEqual(size.width / 2 + 1e-3)
    expect(min[2]).toBeGreaterThanOrEqual(-size.depth / 2 - 1e-3)
    expect(max[2]).toBeLessThanOrEqual(size.depth / 2 + 1e-3)
  })

  it.each(SOLID_KINDS)('%s is exactly as wide and deep as its outline', (kind) => {
    const size = KINDS[kind].size
    const { min, max } = bounds([nodeGeometry(kind, size)])
    const expected = outlineBounds(bodyOutlines(kind, size.width, size.depth))
    expect(min[0]).toBeCloseTo(expected.minX, 2)
    expect(max[0]).toBeCloseTo(expected.maxX, 2)
    expect(min[2]).toBeCloseTo(expected.minZ, 2)
    expect(max[2]).toBeCloseTo(expected.maxZ, 2)
  })

  it('keeps odd sizes inside the footprint too', () => {
    const sizes: Size3[] = [
      { width: 40, depth: 30, height: 4 },
      { width: 31, depth: 220, height: 160 },
      { width: 400, depth: 36, height: 12 },
    ]
    for (const kind of SOLID_KINDS) {
      for (const size of sizes) {
        const { min, max } = bounds([nodeGeometry(kind, size)])
        expect(min[1], `${kind} base`).toBeCloseTo(0, 3)
        expect(max[1], `${kind} top`).toBeCloseTo(size.height, 3)
        expect(Math.max(-min[0], max[0]), `${kind} width`).toBeLessThanOrEqual(size.width / 2 + 1e-3)
        expect(Math.max(-min[2], max[2]), `${kind} depth`).toBeLessThanOrEqual(size.depth / 2 + 1e-3)
      }
    }
  })

  it.each(PRISM_KINDS)('%s stands on its own outline (not a mirror image of it)', (kind) => {
    const size = KINDS[kind].size
    const base = baseVertices(nodeGeometry(kind, size))
    const outline = bodyOutlines(kind, size.width, size.depth).flat()
    for (const p of outline) expect(near(base, p), `outline point ${p.x},${p.z} has a wall under it`).toBe(true)
    for (const p of base) expect(near(outline, p), `base vertex ${p.x},${p.z} is on the outline`).toBe(true)
  })

  it('the cloud and the parallelogram would fail that check if they were mirrored', () => {
    for (const kind of ['cloud', 'parallelogram'] as const) {
      const size = KINDS[kind].size
      const base = baseVertices(nodeGeometry(kind, size))
      const outline = footprintOutline(kind, size.width, size.depth)
      expect(outline.every((p) => near(base, { x: -p.x, z: p.z }))).toBe(false)
      expect(outline.every((p) => near(base, { x: p.x, z: -p.z }))).toBe(false)
    }
  })

  it('the parallelogram leans right at the top: its north edge is shifted toward +X', () => {
    const size = KINDS.parallelogram.size
    const skew = parallelogramSkew(size.width, size.depth)
    for (const geometry of [nodeGeometry('parallelogram', size), nodeParts('parallelogram', size, 2).fill]) {
      const p = geometry.getAttribute('position')
      const north = { min: Infinity, max: -Infinity }
      const south = { min: Infinity, max: -Infinity }
      for (let k = 0; k < p.count; k++) {
        const edge = p.getZ(k) < -size.depth / 2 + 1e-3 ? north : p.getZ(k) > size.depth / 2 - 1e-3 ? south : null
        if (!edge) continue
        edge.min = Math.min(edge.min, p.getX(k))
        edge.max = Math.max(edge.max, p.getX(k))
      }
      expect(north.min).toBeCloseTo(-size.width / 2 + skew, 3)
      expect(north.max).toBeCloseTo(size.width / 2, 3)
      expect(south.min).toBeCloseTo(-size.width / 2, 3)
      expect(south.max).toBeCloseTo(size.width / 2 - skew, 3)
    }
  })

  it.each(SOLID_KINDS)('%s is a closed surface whose triangles all face outward', (kind) => {
    const geometry = nodeGeometry(kind, KINDS[kind].size)
    expect(openEdges([geometry])).toBe(0)
    for (const [a, b, c] of triangleIndices(geometry)) {
      const t: Triangle = [vertex(geometry, a), vertex(geometry, b), vertex(geometry, c)]
      if (area(t) < 1e-9) continue
      const face = cross(sub(t[1], t[0]), sub(t[2], t[0]))
      const shading = [a, b, c].map((i) => vertexNormal(geometry, i)).reduce((sum, n) => [sum[0] + n[0], sum[1] + n[1], sum[2] + n[2]])
      expect(dot(face, shading), `${kind}: a triangle faces against its normals`).toBeGreaterThan(0)
    }
    const normals = geometry.getAttribute('normal')
    for (let k = 0; k < normals.count; k++) {
      expect(Math.hypot(...vertexNormal(geometry, k))).toBeCloseTo(1, 4)
    }
  })

  it('has the volume of the solid it stands for (so no face is missing or inside out)', () => {
    // Signed volume by the divergence theorem; a box of 160 × 80 × 28 loses only its rounded top edge.
    const volume = (geometry: BufferGeometry) => triangles(geometry).reduce((sum, t) => sum + dot(t[0], cross(t[1], t[2])) / 6, 0)
    const box = KINDS.box.size
    const full = box.width * box.depth * box.height
    expect(volume(nodeGeometry('box', box))).toBeGreaterThan(full * 0.99)
    expect(volume(nodeGeometry('box', box))).toBeLessThan(full)
    const can = KINDS.cylinder.size
    const canVolume = Math.PI * (can.width / 2) * (can.depth / 2) * can.height
    expect(volume(nodeGeometry('cylinder', can))).toBeGreaterThan(canVolume * 0.97)
    expect(volume(nodeGeometry('cylinder', can))).toBeLessThan(canVolume)
    const tube = KINDS.pipe.size
    const tubeVolume = Math.PI * (tube.height / 2) * (tube.depth / 2) * tube.width
    expect(volume(nodeGeometry('pipe', tube))).toBeGreaterThan(tubeVolume * 0.97)
    expect(volume(nodeGeometry('pipe', tube))).toBeLessThan(tubeVolume)
  })

  it('lays the pipe along X and stands the figure up', () => {
    const tube = nodeGeometry('pipe', { width: 200, depth: 60, height: 40 })
    // Along its length the pipe's cross-section fills the height; at the very ends it is rounded off.
    const p = tube.getAttribute('position')
    let topAtMiddle = -Infinity
    let topAtEnd = -Infinity
    for (let k = 0; k < p.count; k++) {
      if (Math.abs(p.getX(k)) < 80) topAtMiddle = Math.max(topAtMiddle, p.getY(k))
      if (p.getX(k) > 99.99) topAtEnd = Math.max(topAtEnd, p.getY(k))
    }
    expect(topAtMiddle).toBeCloseTo(40, 3)
    expect(topAtEnd).toBeLessThan(40) // the ends are rounded off

    const figure = nodeGeometry('actor', KINDS.actor.size)
    const f = figure.getAttribute('position')
    let widestAboveFeet = 0
    for (let k = 0; k < f.count; k++) {
      if (f.getY(k) > 20) widestAboveFeet = Math.max(widestAboveFeet, Math.hypot(f.getX(k), f.getZ(k)))
    }
    // body and head are narrower than the base plate that fills the footprint
    expect(widestAboveFeet).toBeLessThan(KINDS.actor.size.width / 2 - 2)
  })

  it('has no body for free text', () => {
    expect(kindHasBody('text')).toBe(false)
    const geometry = nodeGeometry('text', KINDS.text.size)
    expect(geometry.getAttribute('position')).toBeUndefined()
    expect(nodeParts('text', KINDS.text.size, 2).rim).toBeNull()
  })

  it('is cached by kind and rounded size', () => {
    const a = nodeGeometry('roundedBox', { width: 160, depth: 80, height: 28 })
    expect(nodeGeometry('roundedBox', { width: 160, depth: 80, height: 28 })).toBe(a)
    expect(nodeGeometry('roundedBox', { width: 160.004, depth: 79.996, height: 28.01 })).toBe(a)
    expect(nodeGeometry('roundedBox', { width: 161, depth: 80, height: 28 })).not.toBe(a)
    expect(nodeGeometry('box', { width: 160, depth: 80, height: 28 })).not.toBe(a)
    expect(nodeParts('roundedBox', { width: 160, depth: 80, height: 28 }, 0).fill).toBe(a)
    const stroked = nodeParts('roundedBox', { width: 160, depth: 80, height: 28 }, 2)
    expect(nodeParts('roundedBox', { width: 160, depth: 80, height: 28 }, 2)).toBe(stroked)
    expect(stroked.fill).not.toBe(a)
  })

  it('keeps held parts alive while the cache turns over', () => {
    const size = { width: 123, depth: 45, height: 6 }
    const held = nodeParts('note', size, 2)
    let disposed = false
    held.fill.addEventListener('dispose', () => {
      disposed = true
    })
    retainNodeParts(held)
    for (let w = 0; w < 600; w++) nodeGeometry('box', { width: 500 + w, depth: 50, height: 10 })
    expect(disposed).toBe(false)
    expect(nodeParts('note', size, 2)).toBe(held)
    releaseNodeParts(held)
    for (let w = 0; w < 600; w++) nodeGeometry('box', { width: 1500 + w, depth: 50, height: 10 })
    expect(disposed).toBe(true)
    expect(nodeParts('note', size, 2)).not.toBe(held)
  })
})

describe('bodies that many shapes ask for at once', () => {
  /** More bodies than the cache keeps: what one change of a large drawing asks for before any body is held. */
  const MORE_THAN_THE_CACHE_KEEPS = 600
  /** Widths that no other row asks for: the cache is the module's, so every row here takes sizes of its own. */
  let nextWidth = 3000
  const newSize = (): Size3 => ({ width: nextWidth++, depth: 61, height: 7 })
  const body = (size: Size3) => nodeParts('box', size, 2)

  function turnTheCacheOver(): void {
    for (let n = 0; n < MORE_THAN_THE_CACHE_KEEPS; n++) body(newSize())
  }

  /** How often a geometry was given back since now, as a renderer that drew it hears it. */
  function givenBack(geometry: BufferGeometry): () => number {
    let times = 0
    geometry.addEventListener('dispose', () => times++)
    return () => times
  }

  /** A body that the cache let go before anything held it, as in a change that makes many bodies at once. */
  function letGoBeforeHeld(): { size: Size3; parts: ReturnType<typeof nodeParts> } {
    const size = newSize()
    const parts = body(size)
    turnTheCacheOver()
    return { size, parts }
  }

  it('gives a body back once, after its last holder let it go, though the cache had let it go before it was held', () => {
    const { parts } = letGoBeforeHeld()
    retainNodeParts(parts)
    const fill = givenBack(parts.fill)
    const rim = givenBack(parts.rim as BufferGeometry)
    releaseNodeParts(parts)
    turnTheCacheOver()
    expect([fill(), rim()]).toEqual([1, 1])
  })

  it('gives all of them back where a whole drawing changes its sizes at once', () => {
    const shapes = 200
    const standing = Array.from({ length: shapes }, () => body(newSize()))
    standing.forEach(retainNodeParts)
    const changed = Array.from({ length: shapes }, () => body(newSize()))
    changed.forEach(retainNodeParts)
    standing.forEach(releaseNodeParts)
    const counts = changed.map((parts) => givenBack(parts.fill))
    changed.forEach(releaseNodeParts)
    turnTheCacheOver()
    expect(counts.filter((count) => count() === 1)).toHaveLength(shapes)
  })

  it('shares a held body with the next shape of its size', () => {
    const { size, parts } = letGoBeforeHeld()
    retainNodeParts(parts)
    expect(body(size)).toBe(parts)
    releaseNodeParts(parts)
  })

  it('gives a body back the moment its last holder lets go, where another body took its place in the cache', () => {
    const { size, parts } = letGoBeforeHeld()
    const twin = body(size)
    expect(twin).not.toBe(parts)
    retainNodeParts(parts)
    retainNodeParts(parts)
    const first = givenBack(parts.fill)
    const second = givenBack(twin.fill)
    releaseNodeParts(parts)
    expect(first()).toBe(0)
    releaseNodeParts(parts)
    expect([first(), second()]).toEqual([1, 0])
    expect(body(size)).toBe(twin)
  })

  it('never gives back a body that something still holds', () => {
    const { size, parts } = letGoBeforeHeld()
    retainNodeParts(parts)
    retainNodeParts(parts)
    const fill = givenBack(parts.fill)
    releaseNodeParts(parts)
    turnTheCacheOver()
    expect(fill()).toBe(0)
    expect(body(size)).toBe(parts)
    releaseNodeParts(parts)
    turnTheCacheOver()
    expect(fill()).toBe(1)
  })

  it('gives a body that the cache kept back once: not when it is let go, only when the cache lets it go', () => {
    const parts = body(newSize())
    retainNodeParts(parts)
    const fill = givenBack(parts.fill)
    releaseNodeParts(parts)
    expect(fill()).toBe(0)
    turnTheCacheOver()
    expect(fill()).toBe(1)
  })
})

describe('nodeParts', () => {
  it.each(CLOSED_KINDS)('%s: fill, rim and trim tile the body without gaps or overlaps', (kind) => {
    const size = KINDS[kind].size
    for (const stroke of [1, 2, 3.5, 6]) {
      const parts = nodeParts(kind, size, stroke)
      const all = [parts.fill, parts.rim, parts.trim]
      expect(parts.rim, `${kind} has a border at stroke ${stroke}`).not.toBeNull()
      expect(openEdges(all), `${kind} at stroke ${stroke} is closed`).toBe(0)
      // Splitting the surface into parts must not change it (a little slack for the re-cut rounded edge).
      const whole = surfaceArea([nodeGeometry(kind, size)])
      expect(Math.abs(surfaceArea(all) - whole) / whole).toBeLessThan(0.004)
    }
  })

  it('stays closed and inside its box for any size and stroke a shape can be given', () => {
    // A fixed pseudo-random walk over sizes (down to the smallest allowed, up to huge, flat to tall) and strokes
    // (hairline to far thicker than the shape can carry).
    let seed = 20240607
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 2 ** 32
    }
    for (let n = 0; n < 400; n++) {
      const kind = CLOSED_KINDS[n % CLOSED_KINDS.length]
      const min = KINDS[kind].minSize
      const size = {
        width: Math.round(min.width + random() ** 2 * 700),
        depth: Math.round(min.depth + random() ** 2 * 500),
        height: Math.round((random() < 0.25 ? random() * 4 : random() ** 2 * 260) * 10) / 10,
      }
      const stroke = random() < 0.25 ? 0 : Math.round(random() ** 2 * 140) / 10
      const parts = nodeParts(kind, size, stroke)
      const all = [parts.fill, parts.rim, parts.trim]
      const where = `${kind} ${size.width} × ${size.depth} × ${size.height}, stroke ${stroke}`
      const { min: lo, max: hi } = bounds(all)
      expect(Number.isFinite(lo[0] + lo[1] + lo[2] + hi[0] + hi[1] + hi[2]), where).toBe(true)
      expect(Math.max(-lo[0], hi[0]), where).toBeLessThanOrEqual(size.width / 2 + 1e-3)
      expect(Math.max(-lo[2], hi[2]), where).toBeLessThanOrEqual(size.depth / 2 + 1e-3)
      expect(lo[1], where).toBeGreaterThanOrEqual(-1e-3)
      expect(hi[1], where).toBeLessThanOrEqual(Math.max(0.1, size.height) + 1e-3)
      expect(openEdges(all), where).toBe(0)
    }
  })

  it('has no rim or trim without a stroke', () => {
    for (const kind of CLOSED_KINDS) {
      const parts = nodeParts(kind, KINDS[kind].size, 0)
      expect(parts.rim).toBeNull()
      expect(parts.trim).toBeNull()
    }
  })

  it('draws the border as a band of the stroke width just inside the outline, as seen from above', () => {
    const size = { width: 160, depth: 80, height: 28 }
    for (const stroke of [1, 2, 4]) {
      const rim = nodeParts('box', size, stroke).rim!
      const p = rim.getAttribute('position')
      let innermost = 0
      for (let k = 0; k < p.count; k++) {
        const inset = Math.min(size.width / 2 - Math.abs(p.getX(k)), size.depth / 2 - Math.abs(p.getZ(k)))
        expect(inset).toBeGreaterThanOrEqual(-1e-4)
        innermost = Math.max(innermost, inset)
        expect(p.getY(k)).toBeGreaterThan(size.height - 2.5)
      }
      expect(innermost).toBeCloseTo(stroke, 3)
    }
  })

  it('keeps the border of every flat-topped kind inside its outline', () => {
    for (const kind of PRISM_KINDS) {
      const size = KINDS[kind].size
      const rim = nodeParts(kind, size, 2).rim!
      const outlines = bodyOutlines(kind, size.width, size.depth)
      const p = rim.getAttribute('position')
      for (let k = 0; k < p.count; k++) {
        // nudge toward the middle of the rim band so points on the outline itself count as inside
        const at = { x: p.getX(k), z: p.getZ(k) }
        const inside = outlines.some((o) => pointInOutline(offsetOutline(o, -0.01), at))
        expect(inside, `${kind} rim vertex ${at.x},${at.z}`).toBe(true)
      }
    }
  })

  it('gives the database its bands and lid ring, and the pipe its collars', () => {
    const can = nodeParts('cylinder', KINDS.cylinder.size, 2)
    expect(can.trim).not.toBeNull()
    const ys = new Set<number>()
    const p = can.trim!.getAttribute('position')
    for (let k = 0; k < p.count; k++) ys.add(Math.round(p.getY(k)))
    expect(ys.has(30)).toBe(true) // lower band at a third of the height
    expect(ys.has(60)).toBe(true) // upper band
    expect(ys.has(90)).toBe(true) // ring on the lid
    expect(nodeParts('pipe', KINDS.pipe.size, 2).trim).not.toBeNull()
    expect(nodeParts('roundedBox', KINDS.roundedBox.size, 2).trim).toBeNull()
  })
})

describe('outlines', () => {
  it('outlineLoop is the closed footprint outline at the top edge', () => {
    // Kinds with straight sides (and the cloud) use the shared outline point for point.
    for (const kind of ['box', 'diamond', 'hexagon', 'parallelogram', 'cloud'] as const) {
      const size = KINDS[kind].size
      const loop = outlineLoop(kind, size)
      const outline = footprintOutline(kind, size.width, size.depth)
      expect(loop).toHaveLength(outline.length + 1)
      expect(loop[loop.length - 1].equals(loop[0])).toBe(true)
      outline.forEach((p, k) => {
        expect(loop[k].x).toBeCloseTo(p.x, 6)
        expect(loop[k].y).toBeCloseTo(size.height, 6)
        expect(loop[k].z).toBeCloseTo(p.z, 6)
      })
    }
    // Curved kinds are cut to suit their size, but start at the same point and run the same way round.
    for (const kind of ['roundedBox', 'ellipse', 'cylinder', 'note', 'zone', 'image'] as const) {
      const size = KINDS[kind].size
      const loop = outlineLoop(kind, size)
      const outline = footprintOutline(kind, size.width, size.depth)
      expect(loop[loop.length - 1].equals(loop[0])).toBe(true)
      expect(loop[1].x).toBeGreaterThan(loop[0].x) // leaving the starting point eastward: clockwise from above
      expect(loop[0].x).toBeCloseTo(outline[0].x, 6)
      expect(loop[0].z).toBeCloseTo(outline[0].z, 6)
      for (const p of loop) expect(p.y).toBeCloseTo(size.height, 6)
    }
  })

  it('draws curved outlines on the very curve the shared outline describes, only in finer pieces', () => {
    const sizes: Size3[] = [
      { width: 160, depth: 80, height: 28 },
      { width: 620, depth: 440, height: 28 },
      { width: 44, depth: 36, height: 10 },
    ]
    for (const kind of ALL_KINDS.filter((k) => k !== 'person')) {
      for (const size of sizes) {
        const [fine] = bodyOutlines(kind, size.width, size.depth)
        const shared = footprintOutline(kind, size.width, size.depth)
        // a 64-sided circle 620 across is at most 0.4 inside the true circle, and the fine one closer still
        const slack = 0.45
        for (const p of fine) expect(distanceToLoop(shared, p), `${kind}: fine point off the shared outline`).toBeLessThan(slack)
        for (const p of shared) expect(distanceToLoop(fine, p), `${kind}: shared point off the fine outline`).toBeLessThan(slack)
        // and it never leaves the footprint
        for (const p of fine) {
          expect(Math.abs(p.x)).toBeLessThanOrEqual(size.width / 2 + 1e-9)
          expect(Math.abs(p.z)).toBeLessThanOrEqual(size.depth / 2 + 1e-9)
        }
      }
    }
  })

  it('keeps curves smooth at any size: no piece of a circle or a corner is longer than a few units', () => {
    const longest = (outline: Vec2[], curvedOnly: (a: Vec2, b: Vec2) => boolean) => {
      let max = 0
      outline.forEach((a, k) => {
        const b = outline[(k + 1) % outline.length]
        if (curvedOnly(a, b)) max = Math.max(max, Math.hypot(b.x - a.x, b.z - a.z))
      })
      return max
    }
    expect(longest(bodyOutlines('ellipse', 130, 90)[0], () => true)).toBeLessThan(6)
    expect(longest(bodyOutlines('cylinder', 400, 400)[0], () => true)).toBeLessThan(7)
    // a rounded box: the pieces that are neither horizontal nor vertical are its corners
    const slanted = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) > 1e-6 && Math.abs(a.z - b.z) > 1e-6
    expect(longest(bodyOutlines('roundedBox', 160, 80)[0], slanted)).toBeLessThan(3)
    expect(longest(footprintOutline('roundedBox', 160, 80), slanted)).toBeGreaterThan(4)
  })

  it('puts the outline of the pipe and of free text on the ground, and the figure\'s on its base plate', () => {
    expect(outlineHeight('pipe', KINDS.pipe.size)).toBe(0)
    expect(outlineHeight('text', KINDS.text.size)).toBe(0)
    const plate = outlineHeight('actor', KINDS.actor.size)
    expect(plate).toBeGreaterThan(0)
    expect(plate).toBeLessThan(KINDS.actor.size.height * 0.1)
    expect(outlineLoop('actor', KINDS.actor.size)[0].y).toBeCloseTo(plate, 6)
  })

  it('gives the person pictogram a loop for the head and one for the shoulders', () => {
    const size = KINDS.person.size
    const loops = outlineLoops('person', size)
    expect(loops).toHaveLength(2)
    const [head, shoulders] = loops
    const headBottom = Math.max(...head.map((p) => p.z))
    const shouldersTop = Math.min(...shoulders.map((p) => p.z))
    expect(headBottom).toBeLessThan(shouldersTop) // the head is north of the shoulders, with a gap
    expect(outlineLoop('person', size)).toBe(shoulders)
    expect(outlineLoops('person', size)).toBe(loops)
  })

  it('offsets an outline inward and outward by the given distance, whichever way round it is drawn', () => {
    const square: Vec2[] = [
      { x: -10, z: -10 },
      { x: 10, z: -10 },
      { x: 10, z: 10 },
      { x: -10, z: 10 },
    ]
    for (const outline of [square, square.slice().reverse()]) {
      const inner = offsetOutline(outline, 2)
      const outer = offsetOutline(outline, -3)
      expect(Math.max(...inner.map((p) => Math.max(Math.abs(p.x), Math.abs(p.z))))).toBeCloseTo(8, 6)
      expect(Math.min(...inner.map((p) => Math.min(Math.abs(p.x), Math.abs(p.z))))).toBeCloseTo(8, 6)
      expect(Math.min(...outer.map((p) => Math.min(Math.abs(p.x), Math.abs(p.z))))).toBeCloseTo(13, 6)
    }
    // A circle offset inward by 5 is a circle 5 smaller.
    const ring = footprintOutline('ellipse', 100, 100)
    for (const p of offsetOutline(ring, 5)) expect(Math.hypot(p.x, p.z)).toBeCloseTo(45, 1)
  })

  it('reports where the flat top begins', () => {
    expect(topFaceInset(KINDS.roundedBox.size)).toBeGreaterThan(1)
    expect(topFaceInset(KINDS.roundedBox.size)).toBeLessThan(4)
    expect(topFaceInset(KINDS.zone.size)).toBe(0) // too thin for a rounded edge
  })
})

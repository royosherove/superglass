/**
 * THE ROUNDED EDGE of a part: a slanted band where two sides meet, whose light runs from the one side to the other, so
 * that it reads as round. A box has one along all its edges, a cylinder round its top and its foot, and an outline
 * along its front and its back.
 *
 * An outline is drawn in by the bevel on its two faces. A corner that is smaller than that closes up, as it does where
 * a carpenter cuts one. Where the outline is too thin for the whole bevel, a smaller one is tried, and none is cut
 * where even that leaves nothing of a face.
 */
import { pointInRing, ringArea } from '../art/flatten'
import type { Point, Region } from '../art/flatten'
import { crosses, turnOf } from './crossing'
import type { Triple } from './parts'

/** What a part is laid with: its triangles with a normal at each corner, turned to face the way these point. */
export interface Laying {
  triangle(a: Triple, na: Triple, b: Triple, nb: Triple, c: Triple, nc: Triple): void
  quad(a: Triple, b: Triple, c: Triple, d: Triple, normal: Triple): void
  flat(a: Triple, b: Triple, c: Triple, normal: Triple): void
}
export type Place = (p: Triple) => Triple

/** Lays a band between two edges, each with its own normal. */
function band(mesh: Laying, a0: Triple, a1: Triple, na: Triple, b0: Triple, b1: Triple, nb: Triple): void {
  mesh.triangle(a0, na, a1, na, b1, nb)
  mesh.triangle(a0, na, b1, nb, b0, nb)
}

/** A box about the origin with a bevel along its twelve edges. */
export function bevelledBox(mesh: Laying, size: Triple, bevel: number, place: Place, turned: Place): void {
  const half = size.map((side) => side / 2)
  const inner = half.map((side) => side - bevel)
  const normals = [0, 1, 2].map((axis) => [1, -1].map((side) => turned([0, 1, 2].map((other) => (other === axis ? side : 0)) as Triple)))
  const normal = (axis: number, side: number): Triple => normals[axis][side > 0 ? 0 : 1]
  /** The corner on the side that looks along `axis`, as far as that side reaches. */
  const on = (axis: number, sides: readonly number[]): Triple => place([0, 1, 2].map((other) => sides[other] * (other === axis ? half[other] : inner[other])) as Triple)
  for (const axis of [0, 1, 2]) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3]
    const at = (a: number, b: number, c: number): number[] => {
      const sides = [0, 0, 0]
      sides[axis] = a
      sides[u] = b
      sides[v] = c
      return sides
    }
    for (const side of [1, -1]) {
      if (inner[u] > 0 && inner[v] > 0) {
        mesh.quad(on(axis, at(side, -1, -1)), on(axis, at(side, 1, -1)), on(axis, at(side, 1, 1)), on(axis, at(side, -1, 1)), normal(axis, side))
      }
      // The four edges that run along this axis lie between the two other sides.
      if (inner[axis] <= 0) continue
      for (const other of [1, -1]) {
        band(mesh, on(u, at(-1, side, other)), on(u, at(1, side, other)), normal(u, side), on(v, at(-1, side, other)), on(v, at(1, side, other)), normal(v, other))
      }
    }
  }
  for (const x of [1, -1]) {
    for (const y of [1, -1]) {
      for (const z of [1, -1]) mesh.triangle(on(0, [x, y, z]), normal(0, x), on(1, [x, y, z]), normal(1, y), on(2, [x, y, z]), normal(2, z))
    }
  }
}

/** An upright cylinder about the origin with a bevel round its top and its foot. */
export function bevelledCylinder(mesh: Laying, radius: number, height: number, bevel: number, sides: number, place: Place, turned: Place): void {
  const [wall, face] = [height / 2 - bevel, radius - bevel]
  const at = (i: number, out: number, level: number): Triple => {
    const a = (i / sides) * Math.PI * 2
    return place([Math.cos(a) * out, level, Math.sin(a) * out])
  }
  const outward = (i: number): Triple => {
    const a = (i / sides) * Math.PI * 2
    return turned([Math.cos(a), 0, Math.sin(a)])
  }
  for (let i = 0; i < sides; i++) {
    const [n0, n1] = [outward(i), outward(i + 1)]
    if (wall > 0) {
      mesh.triangle(at(i, radius, -wall), n0, at(i + 1, radius, -wall), n1, at(i, radius, wall), n0)
      mesh.triangle(at(i + 1, radius, -wall), n1, at(i + 1, radius, wall), n1, at(i, radius, wall), n0)
    }
    for (const side of [1, -1]) {
      const up = turned([0, side, 0])
      const [low, high] = [side * wall, (side * height) / 2]
      mesh.triangle(at(i, radius, low), n0, at(i + 1, radius, low), n1, at(i, Math.max(0, face), high), up)
      if (face <= 0) continue
      mesh.triangle(at(i + 1, radius, low), n1, at(i + 1, face, high), up, at(i, face, high), up)
      mesh.flat(place([0, high, 0]), at(i, face, high), at(i + 1, face, high), up)
    }
  }
}

/** An outline drawn in: its rings by the bevel, and for each point of the ring it was, the point that it went to. */
export interface DrawnIn {
  bevel: number
  rings: Array<{ was: Point[]; now: Point[] }>
  /** What is left of a face, cut into triangles. */
  face: readonly Corner[]
}

type Corner = readonly [Point, Point, Point]
/** A face as its triangles, and the points that were gone through to cut it. */
export interface FaceCut {
  triangles: readonly Corner[]
  took: number
}
/** How far the triangles of a face may miss its area, as a share of it, and be the face. */
const MISSED = 0.001
/** Twice the area that a triangle of a band may be folded by: a rounded number's. */
const FOLDED = 1e-6

/** The shares of a bevel that are tried on an outline, one after the other. */
const TRIED = [1, 0.7, 0.45, 0.25, 0.12]

/**
 * A region drawn in by a bevel, or by as much of it as the region is wide enough for. Null where it is too thin for
 * any, or where `hold` says that no more points are gone through. `cut` cuts a face into triangles: what that takes is
 * counted where the face is not used, since one that is used stands in the place of the whole outline's.
 */
export function drawnIn({ outer, holes }: Region, bevel: number, hold: (points: number) => boolean, cut: (region: Region) => FaceCut): DrawnIn | null {
  // Each runs so that the material lies to its left as x runs to the right and y down: the outer ring one way, a hole the other.
  const rings = [running(outer, true), ...holes.map((hole) => running(hole, false))].map(apart)
  if (rings.some((ring) => ring.length < 3)) return null
  for (const share of TRIED) {
    const moved: Point[][] = []
    for (const ring of rings) {
      if (!hold(ring.length * 4)) return null
      const now = inset(ring, bevel * share)
      if (!now) break
      moved.push(now)
    }
    if (moved.length < rings.length) continue
    const shrunk = moved.map(apart)
    const [face, ...open] = shrunk
    const sound =
      shrunk.every((ring, i) => ring.length >= 3 && ringArea(ring) > 0 === ringArea(rings[i]) > 0) &&
      open.every((hole) => pointInRing(face, hole[0])) &&
      pointInRing(rings[0], face[0]) &&
      rings.every((ring, i) => ring.every((_, at) => slants(ring, moved[i], at)))
    if (!sound) continue
    // Nor may a face reach over the wall it was drawn in from: the point of a sharp notch is thrown far.
    const crossing = cross([...shrunk, ...rings], hold)
    if (crossing === null) return null
    if (crossing) continue
    const { triangles, took } = cut({ outer: face, holes: open })
    const area = shrunk.reduce((sum, ring, i) => sum + Math.abs(ringArea(ring)) * (i === 0 ? 1 : -1), 0)
    const filled = triangles.reduce((sum, triangle) => sum + Math.abs(ringArea([...triangle])), 0)
    if (Math.abs(filled - area) > area * MISSED) {
      if (!hold(took)) return null
      continue
    }
    return { bevel: bevel * share, rings: rings.map((was, i) => ({ was, now: moved[i] })), face: triangles }
  }
  return null
}

const running = (ring: readonly Point[], positive: boolean): Point[] => (ringArea(ring as Point[]) > 0 === positive ? [...ring] : [...ring].reverse())

/** A ring without the points that lie on the one before them. */
function apart(ring: readonly Point[]): Point[] {
  const near = (a: Point, b: Point): boolean => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
  const kept = ring.filter((p, i) => i === 0 || !near(p, ring[i - 1]))
  while (kept.length > 1 && near(kept[0], kept[kept.length - 1])) kept.pop()
  return kept
}

/** A side of a ring, moved in: a point on it and the way it runs. */
interface Side {
  on: Point
  way: Point
}

/**
 * Where each point of a ring goes when every side moves in by `by`. A side that would turn round is gone, and the two
 * beside it meet. Null where two sides that are left never meet.
 */
function inset(ring: readonly Point[], by: number): Point[] | null {
  const n = ring.length
  const sides = ring.map((p, i): Side => {
    const q = ring[(i + 1) % n]
    const long = Math.hypot(q.x - p.x, q.y - p.y)
    const way = { x: (q.x - p.x) / long, y: (q.y - p.y) / long }
    return { on: { x: p.x - way.y * by, y: p.y + way.x * by }, way }
  })
  const before = ring.map((_, i) => (i + n - 1) % n)
  const after = ring.map((_, i) => (i + 1) % n)
  const gone = new Set<number>()
  // Asked again beside each side that goes. Each goes once, so this ends.
  const asked = ring.map((_, i) => i)
  while (asked.length > 0) {
    const i = asked.pop() as number
    if (gone.has(i)) continue
    if (n - gone.size < 3) return null
    const [from, to] = [meeting(sides[before[i]], sides[i]), meeting(sides[i], sides[after[i]])]
    if (!from || !to) return null
    if ((to.x - from.x) * sides[i].way.x + (to.y - from.y) * sides[i].way.y >= -1e-9) continue
    gone.add(i)
    after[before[i]] = after[i]
    before[after[i]] = before[i]
    asked.push(before[i], after[i])
  }
  const first = ring.findIndex((_, i) => !gone.has(i))
  const moved: Point[] = new Array(n)
  let last = before[first]
  for (let step = 0; step < n; step++) {
    // The point at the head of side i lies between the last side before it that is left and the next one from it on.
    const i = (first + step) % n
    const next = gone.has(i) ? after[last] : i
    const at = meeting(sides[last], sides[next])
    if (!at) return null
    moved[i] = at
    if (!gone.has(i)) last = i
  }
  return moved
}

/** Whether the band beside one side of a ring runs in from it, and is not folded under. */
function slants(was: readonly Point[], now: readonly Point[], at: number): boolean {
  const next = (at + 1) % was.length
  const [p, q, pIn, qIn] = [was[at], was[next], now[at], now[next]]
  return turnOf(p, q, pIn) > -FOLDED && turnOf(p, q, qIn) > -FOLDED && turnOf(q, qIn, pIn) > -FOLDED
}

/** Where two sides meet, the first running into the second; null for two that never do. */
function meeting(a: Side, b: Side): Point | null {
  const turn = a.way.x * b.way.y - a.way.y * b.way.x
  const [x, y] = [b.on.x - a.on.x, b.on.y - a.on.y]
  if (Math.abs(turn) < 1e-7) {
    // One line that goes on: it is met where the second begins.
    const beside = Math.abs(x * a.way.y - y * a.way.x)
    return a.way.x * b.way.x + a.way.y * b.way.y > 0 && beside < 1e-3 ? { ...b.on } : null
  }
  const along = (x * b.way.y - y * b.way.x) / turn
  return { x: a.on.x + a.way.x * along, y: a.on.y + a.way.y * along }
}

/** Whether any two sides of these rings cross. Null where `hold` ends it. */
function cross(rings: readonly Point[][], hold: (points: number) => boolean): boolean | null {
  const sides = rings.flatMap((ring) => ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length] }))).map(({ a, b }) => ({ a, b, left: Math.min(a.x, b.x), right: Math.max(a.x, b.x) }))
  sides.sort((one, other) => one.left - other.left)
  for (const [i, one] of sides.entries()) {
    let to = i + 1
    for (; to < sides.length && sides[to].left <= one.right; to++) if (crosses(one.a, one.b, sides[to].a, sides[to].b)) return true
    if (!hold(to - i)) return null
  }
  return false
}

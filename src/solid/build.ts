/**
 * Parts to ONE solid, as plain arrays: three corners a triangle, each with its place, its normal and its colour.
 * Nothing here knows of a graphics card or of three.js: the stage makes its geometry from these arrays, the front
 * picture is painted from them and the 3D export writes them, in the page, in a worker and in Node alike.
 *
 * The solid is built in the parts' own units, then stood in the middle of its box with its lowest point at 0, so
 * that fitting it to a shape is one number of scale (see solid.ts).
 */
import { flattenPath, ringArea, toRegions } from '../art/flatten'
import type { Point, Region } from '../art/flatten'
import { opened } from '../art/unite'
import { bevelledBox, bevelledCylinder, drawnIn } from './bevel'
import type { DrawnIn, Laying, Place } from './bevel'
import { crosses, turnOf } from './crossing'
import type { ShapePart, ShapeParts, Triple } from './parts'
import { NOTHING_STANDS, tooManyTriangles } from './words'

/** A solid is refused beyond this many triangles, whatever it came from. */
export const MAX_TRIANGLES = 100_000

/** Sides of a round part: the builder's choice, never the file's. */
const ROUND_SIDES = 24
const ROD_SIDES = 12
const SPHERE_RINGS = 16

/** The corners of a part that is seen through, from the first to before the last, and how solid it is seen. */
export interface SeeThrough {
  from: number
  to: number
  opacity: number
}

export interface SolidArrays {
  /** x, y, z of every corner, three corners a triangle. */
  positions: Float32Array
  /** The normal at every corner. */
  normals: Float32Array
  /** Red, green and blue of every corner, 0 to 255. Corners of a part with no colour hold nothing that is read. */
  colours: Uint8Array
  /** The corners of parts with no colour of their own, as stretches [from, to): they take the shape's fill. */
  unpainted: Array<[number, number]>
  /** The parts that are seen through, where there are any: they stand behind all the corners of those that are not. */
  seeThrough?: SeeThrough[]
  /** How many parts have less of a rounded edge than they ask for, since they are too thin for it. Left out where none has. */
  thinned?: number
  /** The box the solid fills. It stands in the middle of it, on its base. */
  width: number
  height: number
  depth: number
  triangles: number
}

/** What building draws on: the steps that are left, each about a microsecond. */
export interface BuildWork {
  left: number
}

/** `steps`: what building it drew, the same whenever it is built. */
export type BuiltSolid = ({ ok: true; solid: SolidArrays } | { ok: false; problem: string }) & { steps: number }

/** Points of an outline that are held against a corner or a cut for one step. A triangle that is laid is a step as well. */
const HELD_A_STEP = 100

/** Steps of work for the rounded edges of all the outlines of one figure: those after that have none. */
const BEVEL_STEPS = 30_000

/** Collects triangles. Each is turned to face the way its normals point, so no part minds its own winding. */
class Mesh implements Laying {
  /** What drawing outlines in for their rounded edges may still take. */
  readonly bevelling = { left: BEVEL_STEPS * HELD_A_STEP }
  /** The part that is built has less of a rounded edge than it asks for. */
  thin = false
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly colours: number[] = []
  private rgb: Triple = [0, 0, 0]
  private held = 0

  /** Counts points of an outline that were gone through. False once more is drawn than was left: what is built then is of no use. */
  hold(points: number): boolean {
    this.held += points
    return this.steps < this.left
  }

  get steps(): number {
    return Math.ceil(this.held / HELD_A_STEP) + this.corners / 3
  }

  private readonly left: number
  constructor(left: number) {
    this.left = left
  }

  get corners(): number {
    return this.positions.length / 3
  }

  paint(colour: string | undefined): void {
    this.rgb = colour ? [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)) as Triple : [0, 0, 0]
  }

  triangle(a: Triple, na: Triple, b: Triple, nb: Triple, c: Triple, nc: Triple): void {
    const face = cross(minus(b, a), minus(c, a))
    const out = dot(face, [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]]) >= 0
    for (const [p, n] of out ? [[a, na], [b, nb], [c, nc]] : [[a, na], [c, nc], [b, nb]]) {
      this.positions.push(p[0], p[1], p[2])
      this.normals.push(n[0], n[1], n[2])
      this.colours.push(this.rgb[0], this.rgb[1], this.rgb[2])
    }
  }

  /** A flat triangle: one normal for its three corners. */
  flat(a: Triple, b: Triple, c: Triple, normal: Triple): void {
    this.triangle(a, normal, b, normal, c, normal)
  }

  /** A flat four-sided face, its corners in order round it. */
  quad(a: Triple, b: Triple, c: Triple, d: Triple, normal: Triple): void {
    this.flat(a, b, c, normal)
    this.flat(a, c, d, normal)
  }
}

const minus = (a: Triple, b: Triple): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Triple, b: Triple): Triple => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
function unit(a: Triple): Triple {
  const length = Math.hypot(a[0], a[1], a[2])
  return length === 0 ? [0, 1, 0] : [a[0] / length, a[1] / length, a[2] / length]
}

/**
 * Builds the solid of readable parts (`readParts`), or says why it cannot be built. Null where that takes more steps
 * than `left`: cutting an outline into triangles goes through its points again and again, and stops there.
 */
export function buildSolid(parts: ShapeParts): BuiltSolid
export function buildSolid(parts: ShapeParts, left: number): BuiltSolid | null
export function buildSolid(parts: ShapeParts, left = Infinity): BuiltSolid | null {
  const mesh = new Mesh(left)
  const unpainted: Array<[number, number]> = []
  const seeThrough: SeeThrough[] = []
  let thinned = 0
  for (const part of solidFirst(parts.parts)) {
    const from = mesh.corners
    mesh.paint(part.colour)
    mesh.thin = false
    buildPart(mesh, part)
    if (mesh.thin) thinned++
    if (!part.colour && mesh.corners > from) unpainted.push([from, mesh.corners])
    if (part.opacity !== undefined && mesh.corners > from) seeThrough.push({ from, to: mesh.corners, opacity: part.opacity })
    if (!mesh.hold(0)) return null
    if (mesh.corners / 3 > MAX_TRIANGLES) return { ok: false, problem: tooManyTriangles(MAX_TRIANGLES, parts.parts.some((one) => 'bevel' in one)), steps: mesh.steps }
  }
  // Outlines that cancel each other leave no triangle, and so no size.
  if (mesh.corners === 0) return { ok: false, problem: NOTHING_STANDS, steps: mesh.steps }
  return { ok: true, solid: { ...stood(mesh, unpainted), ...(seeThrough.length > 0 && { seeThrough }), ...(thinned > 0 && { thinned }) }, steps: mesh.steps }
}

/** The parts in the order they are built: what is seen through comes after what is not. */
function solidFirst(parts: readonly ShapePart[]): readonly ShapePart[] {
  const seen = parts.filter((part) => part.opacity !== undefined)
  return seen.length === 0 ? parts : [...parts.filter((part) => part.opacity === undefined), ...seen]
}

/** How many corners of a solid belong to parts that are not seen through: they come first. */
export const solidCorners = (solid: SolidArrays): number => solid.seeThrough?.[0].from ?? solid.positions.length / 3

/** The collected triangles as typed arrays, moved so that the solid stands in the middle of its box, on y = 0. */
function stood(mesh: Mesh, unpainted: Array<[number, number]>): SolidArrays {
  const positions = Float32Array.from(mesh.positions)
  const low: Triple = [Infinity, Infinity, Infinity]
  const high: Triple = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < positions.length; i++) {
    low[i % 3] = Math.min(low[i % 3], positions[i])
    high[i % 3] = Math.max(high[i % 3], positions[i])
  }
  const shift: Triple = [(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2]
  for (let i = 0; i < positions.length; i++) positions[i] -= shift[i % 3]
  return {
    positions,
    normals: Float32Array.from(mesh.normals),
    colours: Uint8Array.from(mesh.colours),
    unpainted,
    width: high[0] - low[0],
    height: high[1] - low[1],
    depth: high[2] - low[2],
    triangles: positions.length / 9,
  }
}

function buildPart(mesh: Mesh, part: ShapePart): void {
  if (part.is === 'rod') return rod(mesh, part.from, part.to, part.width / 2)
  const turned = turner(part.turn)
  const place: Place = (p) => {
    const t = turned(p)
    return [t[0] + part.at[0], t[1] + part.at[1], t[2] + part.at[2]]
  }
  if (part.is === 'box') return part.bevel ? bevelledBox(mesh, part.size, part.bevel, place, turned) : box(mesh, part.size, place, turned)
  if (part.is === 'sphere') return sphere(mesh, part.size.length === 1 ? [part.size[0], part.size[0], part.size[0]] : part.size, place, turned)
  if (part.is === 'outline') return outline(mesh, part, place, turned)
  const [across, height] = part.size
  if (part.is === 'cylinder' && part.bevel) return bevelledCylinder(mesh, across / 2, height, part.bevel, ROUND_SIDES, place, turned)
  round(mesh, across / 2, part.is === 'cone' ? 0 : across / 2, height, ROUND_SIDES, place, turned)
}

/** Turns a point about x, then y, then z (degrees), about the origin. */
export function turner(turn: Triple | undefined): Place {
  if (!turn) return (p) => p
  const [cx, cy, cz] = turn.map((degrees) => Math.cos((degrees * Math.PI) / 180))
  const [sx, sy, sz] = turn.map((degrees) => Math.sin((degrees * Math.PI) / 180))
  return ([x, y, z]) => {
    // The matrix Rx · Ry · Rz, as a turn written [x, y, z] is read by every 3D program that takes Euler angles.
    const x1 = cz * x - sz * y
    const y1 = sz * x + cz * y
    const x2 = cy * x1 + sy * z
    const z2 = -sy * x1 + cy * z
    return [x2, cx * y1 - sx * z2, sx * y1 + cx * z2]
  }
}

function box(mesh: Mesh, [w, h, d]: Triple, place: Place, turned: Place): void {
  const corner = (x: number, y: number, z: number): Triple => place([(x * w) / 2, (y * h) / 2, (z * d) / 2])
  for (const axis of [0, 1, 2]) {
    for (const side of [-1, 1]) {
      // The two other axes span the face.
      const at = (u: number, v: number): Triple => {
        const p: Triple = [0, 0, 0]
        p[axis] = side
        p[(axis + 1) % 3] = u
        p[(axis + 2) % 3] = v
        return corner(p[0], p[1], p[2])
      }
      const normal: Triple = [0, 0, 0]
      normal[axis] = side
      mesh.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), turned(normal))
    }
  }
}

/** An upright round part about the y axis, its middle at the origin: a cylinder, or a cone where the top is a point. */
function round(mesh: Mesh, bottom: number, top: number, height: number, sides: number, place: Place, turned: Place): void {
  const y = height / 2
  const up = turned([0, 1, 0])
  const down = turned([0, -1, 0])
  const rim = (i: number, radius: number, level: number): Triple => {
    const a = (i / sides) * Math.PI * 2
    return place([Math.cos(a) * radius, level, Math.sin(a) * radius])
  }
  // A side leans by as much as the part narrows towards its top.
  const lean = (i: number): Triple => {
    const a = (i / sides) * Math.PI * 2
    return turned(unit([Math.cos(a) * height, bottom - top, Math.sin(a) * height]))
  }
  for (let i = 0; i < sides; i++) {
    const [n0, n1] = [lean(i), lean(i + 1)]
    mesh.triangle(rim(i, bottom, -y), n0, rim(i + 1, bottom, -y), n1, rim(i, top, y), n0)
    if (top > 0) mesh.triangle(rim(i + 1, bottom, -y), n1, rim(i + 1, top, y), n1, rim(i, top, y), n0)
    mesh.flat(place([0, -y, 0]), rim(i, bottom, -y), rim(i + 1, bottom, -y), down)
    if (top > 0) mesh.flat(place([0, y, 0]), rim(i, top, y), rim(i + 1, top, y), up)
  }
}

/** A cylinder from one point to another. */
function rod(mesh: Mesh, from: Triple, to: Triple, radius: number): void {
  const along = minus(to, from)
  const length = Math.hypot(along[0], along[1], along[2])
  const axis = unit(along)
  // Two directions across the rod, so that an upright round part can be laid along it.
  const side = unit(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))
  const other = cross(axis, side)
  const turned: Place = ([x, y, z]) => [
    side[0] * x + axis[0] * y + other[0] * z,
    side[1] * x + axis[1] * y + other[1] * z,
    side[2] * x + axis[2] * y + other[2] * z,
  ]
  const middle: Triple = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]
  const place: Place = (p) => {
    const t = turned(p)
    return [t[0] + middle[0], t[1] + middle[1], t[2] + middle[2]]
  }
  round(mesh, radius, radius, length, ROD_SIDES, place, turned)
}

function sphere(mesh: Mesh, [w, h, d]: Triple, place: Place, turned: Place): void {
  const at = (ring: number, i: number): { p: Triple; n: Triple } => {
    const polar = (ring / SPHERE_RINGS) * Math.PI
    const a = (i / ROUND_SIDES) * Math.PI * 2
    const on: Triple = [Math.sin(polar) * Math.cos(a), Math.cos(polar), Math.sin(polar) * Math.sin(a)]
    // On a ball that is stretched, a normal leans the other way from the stretch.
    return { p: place([(on[0] * w) / 2, (on[1] * h) / 2, (on[2] * d) / 2]), n: turned(unit([on[0] / w, on[1] / h, on[2] / d])) }
  }
  for (let ring = 0; ring < SPHERE_RINGS; ring++) {
    for (let i = 0; i < ROUND_SIDES; i++) {
      const [a, b, c, e] = [at(ring, i), at(ring, i + 1), at(ring + 1, i + 1), at(ring + 1, i)]
      if (ring > 0) mesh.triangle(a.p, a.n, b.p, b.n, e.p, e.n)
      if (ring < SPHERE_RINGS - 1) mesh.triangle(b.p, b.n, c.p, c.n, e.p, e.n)
    }
  }
}

type Outline = Extract<ShapePart, { is: 'outline' }>

/** Steps of work for opening the holes of one outline that touch its edge. */
const OPENING_STEPS = 50_000

/**
 * An outline drawn as seen from above (the path's x is x, down the page is towards the reader), raised by
 * `height` from where the part is. A sub-path that lies inside another is a hole. With a `bevel` its two faces are
 * drawn in by that, and a band runs from each to the wall.
 */
function outline(mesh: Mesh, { path, height, bevel = 0 }: Outline, place: Place, turned: Place): void {
  const up = turned([0, 1, 0])
  const down = turned([0, -1, 0])
  const at = (p: Point, level: number): Triple => place([p.x, level, p.y])
  const opening = { left: OPENING_STEPS }
  const regions = opened(toRegions(flattenPath(path)), opening)
  mesh.hold((OPENING_STEPS - opening.left) * HELD_A_STEP)
  const bevelling = (points: number): boolean => {
    mesh.bevelling.left -= points
    return mesh.hold(points) && mesh.bevelling.left > 0
  }
  for (const region of regions) {
    const cut = ({ outer, holes }: Region): Corner[] => triangulate(outer, holes, (points) => mesh.hold(points))
    const drawn = bevel > 0 ? drawnIn(region, bevel, bevelling, cut) : null
    if (bevel > 0 && (drawn?.bevel ?? 0) < bevel) mesh.thin = true
    for (const [a, b, c] of drawn?.face ?? cut(region)) {
      mesh.flat(at(a, height), at(b, height), at(c, height), up)
      mesh.flat(at(a, 0), at(b, 0), at(c, 0), down)
    }
    if (drawn) {
      bevelledWalls(mesh, drawn, height, at, turned)
      continue
    }
    // Walls: along the outer ring they face out of it, along a hole into the hole.
    for (const [ring, outwards] of [[region.outer, 1], ...region.holes.map((hole) => [hole, -1])] as Array<[Point[], number]>) {
      const way = Math.sign(ringArea(ring)) * outwards
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]
        if (p.x === q.x && p.y === q.y) return
        const normal = turned(unit([(q.y - p.y) * way, 0, (p.x - q.x) * way]))
        mesh.quad(at(p, 0), at(q, 0), at(q, height), at(p, height), normal)
      })
    }
  }
}

/** The walls of an outline whose faces are drawn in, with the band to each face. */
function bevelledWalls(mesh: Mesh, { rings, bevel }: DrawnIn, height: number, at: (p: Point, level: number) => Triple, turned: Place): void {
  for (const { was, now } of rings) {
    was.forEach((p, i) => {
      const next = (i + 1) % was.length
      const [q, pIn, qIn] = [was[next], now[i], now[next]]
      const out = turned(unit([q.y - p.y, 0, p.x - q.x]))
      if (height > 2 * bevel) mesh.quad(at(p, bevel), at(q, bevel), at(q, height - bevel), at(p, height - bevel), out)
      for (const [edge, face, up] of [[height - bevel, height, 1], [bevel, 0, -1]]) {
        const normal = turned([0, up, 0])
        mesh.triangle(at(p, edge), out, at(q, edge), out, at(pIn, face), normal)
        if (pIn.x !== qIn.x || pIn.y !== qIn.y) mesh.triangle(at(q, edge), out, at(qIn, face), normal, at(pIn, face), normal)
      }
    })
  }
}

/* ------------------------------------------------------------ a ring with holes, cut into triangles */

type Corner = [Point, Point, Point]

/** Counts points that are gone through; false once the steps are drawn. */
type Hold = (points: number) => boolean
/** What sorting a point by how far it lies costs, holding a stretch against a cut, and asking a wall, beside holding a point against a corner. */
const SORTED = 20
const CROSSING = 2
const WALL_ASKED = 4

/** A ring running the given way round (positive: the way `ringArea` counts as positive). */
function running(ring: readonly Point[], positive: boolean): Point[] {
  return ringArea(ring) > 0 === positive ? [...ring] : [...ring].reverse()
}

/**
 * The outer ring with every hole joined to it by a cut there and back, so that what is left is one ring with no
 * hole: a hole is joined at its corner furthest right to the nearest corner of the ring that it can see. No further
 * hole is joined once `hold` says that the steps are drawn.
 */
function joined(outer: readonly Point[], holes: ReadonlyArray<readonly Point[]>, hold: Hold): Point[] {
  let ring = running(outer, true)
  const rightmost = (hole: readonly Point[]): number => hole.reduce((best, p, i) => (p.x > hole[best].x ? i : best), 0)
  const byReach = [...holes].sort((a, b) => b[rightmost(b)].x - a[rightmost(a)].x)
  for (const hole of byReach) {
    const cut = running(hole, false)
    const start = rightmost(cut)
    const from = cut[start]
    const walls = [ring, ...holes]
    const sees = (to: Point): boolean =>
      !walls.some((wall) => !hold(WALL_ASKED + wall.length * CROSSING) || wall.some((p, i) => crosses(from, to, p, wall[(i + 1) % wall.length])))
    if (!hold(ring.length * SORTED)) return ring
    const nearest = ring
      .map((p, i) => ({ i, far: Math.hypot(p.x - from.x, p.y - from.y) }))
      .sort((a, b) => a.far - b.far)
    const to = (nearest.find((candidate) => sees(ring[candidate.i])) ?? nearest[0]).i
    ring = [...ring.slice(0, to + 1), ...cut.slice(start), ...cut.slice(0, start + 1), ...ring.slice(to)]
  }
  return ring
}

/** How near a corner lies to the cut of an ear to be on it, as a share of the ear. */
const ON_THE_CUT = 1e-6

/** Cuts a ring with holes into triangles by clipping ears: corners that stick out and hold no other corner. Stops where `hold` says that the steps are drawn. */
function triangulate(outer: readonly Point[], holes: ReadonlyArray<readonly Point[]>, hold: Hold): Corner[] {
  const ring = joined(outer, holes, hold)
  const triangles: Corner[] = []
  while (ring.length > 3) {
    let ear = -1
    // An ear with a corner on its cut would pinch the ring there: it is taken only where there is no other.
    for (const near of [ON_THE_CUT, 0]) {
      for (let i = 0; i < ring.length && ear < 0; i++) {
        const [a, b, c] = [ring[(i + ring.length - 1) % ring.length], ring[i], ring[(i + 1) % ring.length]]
        const whole = turnOf(a, b, c)
        if (whole <= 0) continue
        const within = ring.findIndex((p) => p !== a && p !== b && p !== c && turnOf(a, b, p) > 0 && turnOf(b, c, p) > 0 && turnOf(c, a, p) > -near * whole)
        if (!hold(within < 0 ? ring.length : within)) return triangles
        if (within < 0) ear = i
      }
    }
    // The corners that were asked for their turn, and the ring that closes up behind the one that is cut.
    if (!hold(ring.length)) return triangles
    // A ring that folds on itself has no clean ear: the first corner is cut anyway, so the walk always ends.
    if (ear < 0) ear = 0
    triangles.push([ring[(ear + ring.length - 1) % ring.length], ring[ear], ring[(ear + 1) % ring.length]])
    ring.splice(ear, 1)
  }
  if (ring.length === 3) triangles.push([ring[0], ring[1], ring[2]])
  return triangles
}

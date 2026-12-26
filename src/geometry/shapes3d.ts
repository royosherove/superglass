import { BufferGeometry, Color as LinearColor, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from 'three'
import { artworkFor, buildRelief, paintOf } from '../art'
import type { ArtElement, Artwork, Relief, ReliefRegion } from '../art'
import { RUN_LIMITS, colourAt, middleOf, runKey } from '../art/run'
import type { Run as FillRun } from '../art/run'
import { wearsPicture } from '../model/pictureFill'
import { cornerHanded, cutCorner } from '../model/radiusWord'
import type { CornerHanded } from '../model/radiusWord'
import type { Color, NodeItem, ShapeKind, Size3, Vec2 } from '../model/types'
import { BRACKETS } from '../model/zoneWords'
import type { ZoneFrame } from '../model/zoneWords'
import { bodyRun, RUN_TOP_TRIANGLES } from './bodyRun'
import type { BodyRun, SeatRun } from './bodyRun'
import { cornerRadius, cutDrawn, footprintOutline, nodeFootprint, personIcon, pointInOutline } from './outline'
import type { Footed } from './outline'
import { runBands } from './runBands'
import type { RunTop } from './runBands'
import { isWalled, ZONE_WALLS_USUAL, zoneBrackets, zoneDashSection, zoneDashThick, zoneLineDashes, zoneWallProfile } from './zoneWall'
import type { DashedOutline, DashPlace } from './zoneWall'

/**
 * 3D bodies for every shape kind, as plain three.js geometry (no React): shared by the scene and the exporters.
 *
 * LOCAL FRAME of every geometry: footprint centred on the origin in X/Z, base at y = 0, top at y = size.height.
 * Outline points (x, z) from `outline.ts` are used as local (x, z) as they are, so nothing is mirrored:
 * seen from straight above, a body looks exactly like its 2D outline.
 *
 * HOW A BODY IS BUILT
 * A body is a *profile* swept around a *contour*. The contour is the footprint outline; the profile is the
 * silhouette of the body's edge walked from the bottom, up the wall, over the rounded top edge and inward
 * across the top. Each profile point says how far the contour is scaled toward the centre (`s`), how far it is
 * inset parallel to itself (`i`) and at what height it sits (`y`), so one mesher makes prisms (inset only),
 * domes and spheres (scale only) and everything in between. Bodies never grow beyond the footprint.
 *
 * PARTS
 * The surface is split into parts that tile it without overlapping, so each can have its own material and
 * nothing z-fights:
 *   fill  everything painted in the fill colour; where the fill runs from one colour into another, each of its
 *         corners bears a colour: the top and its rounded edge the colour of the run at that place, the walls and
 *         the underside the colour at the middle of the run
 *   rim   the border: a band of `strokeWidth` (measured from above) along the top edge, draped over the bevel
 *   trim  small details painted in the stroke colour (database bands, the lid ring, pipe collars)
 * `nodeGeometry` returns the whole body as one geometry (what you get with strokeWidth 0).
 *
 * ARTWORK
 * A shape of kind 'art' is not swept: it is the relief of its artwork (`buildRelief` in src/art), every filled
 * element a slab standing on the base. `artworkParts` turns that into a few merged, vertex-coloured geometries
 * and `artworkGeometry(node)` into a single one (see the artwork section at the end of this file).
 */

export type BodyPart = 'fill' | 'rim' | 'trim'

export interface NodeParts {
  /** Everything painted in the fill colour. With strokeWidth 0 this is the whole body. It has a `color` at each corner where the fill runs. */
  fill: BufferGeometry
  /** The border band along the top edge, painted in the stroke colour. Null when there is none. */
  rim: BufferGeometry | null
  /** Details painted in the stroke colour (bands, rings, collars). Null when there are none. */
  trim: BufferGeometry | null
}

/** Radius of the rounded top edge, in world units (smaller on thin or tiny shapes). */
const BEVEL = 2.4
/** Segments in the quarter-round of the top edge. */
const ARC_STEPS = 3
/** Outline corners sharper than this (degrees) get a hard crease; gentler ones are shaded smooth. */
const CREASE_DEGREES = 32
/** How far a sharp corner may be pushed when an outline is inset, as a multiple of the inset distance. */
const MITER_LIMIT = 3
/** Cached entries nobody holds are dropped beyond this many (resizing creates one entry per size). */
const CACHE_LIMIT = 240
/** Curved outlines are drawn in straight pieces about this long, in world units: smooth even zoomed far in. */
const CHORD = 5

/* ------------------------------------------------------------------ contour */

interface ContourPoint {
  x: number
  z: number
  /** Inward miter: moving the point by `distance × (mx, mz)` insets both adjacent edges by `distance`. */
  mx: number
  mz: number
}

/** One vertical line of vertices on the swept surface. A sharp contour corner has two (one per side). */
interface Column {
  /** Index of the contour point this column stands on. */
  point: number
  /** Outward horizontal unit normal. */
  nx: number
  nz: number
  /** Distance from the contour's centre to this column's tangent line: turns scale changes into slopes. */
  alpha: number
  /** Position along the perimeter, 0..1 (texture u). */
  u: number
}

/** The edge from contour point k to point k + 1. */
interface Side {
  /** Unit direction of travel. */
  dx: number
  dz: number
  /** Inward unit normal. */
  nx: number
  nz: number
  /** The column at its start and the column at its end. */
  columns: [number, number]
}

interface Contour {
  /** The outline, clockwise as seen from above, without duplicate points. */
  points: ContourPoint[]
  sides: Side[]
  columns: Column[]
}

function prepareContour(outline: readonly Vec2[]): Contour {
  let pts: Vec2[] = []
  for (const p of outline) {
    const last = pts[pts.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 1e-6) pts.push(p)
  }
  if (pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) <= 1e-6) pts.pop()
  // Shoelace in (x, z): positive means clockwise on screen (x right, z down), which the mesher assumes.
  let area = 0
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k]
    const b = pts[(k + 1) % pts.length]
    area += a.x * b.z - b.x * a.z
  }
  if (area < 0) pts = pts.slice().reverse()

  const n = pts.length
  const sides: Side[] = []
  const lengths: number[] = []
  let perimeter = 0
  for (let k = 0; k < n; k++) {
    const a = pts[k]
    const b = pts[(k + 1) % n]
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const dx = (b.x - a.x) / len
    const dz = (b.z - a.z) / len
    sides.push({ dx, dz, nx: -dz, nz: dx, columns: [0, 0] })
    lengths.push(len)
    perimeter += len
  }

  const creaseCos = Math.cos((CREASE_DEGREES * Math.PI) / 180)
  const points: ContourPoint[] = []
  const columns: Column[] = []
  let travelled = 0
  for (let k = 0; k < n; k++) {
    const p = pts[k]
    const before = sides[(k + n - 1) % n]
    const after = sides[k]
    const dot = before.nx * after.nx + before.nz * after.nz
    let mx = before.nx
    let mz = before.nz
    if (1 + dot > 1e-3) {
      mx = (before.nx + after.nx) / (1 + dot)
      mz = (before.nz + after.nz) / (1 + dot)
      const len = Math.hypot(mx, mz)
      if (len > MITER_LIMIT) {
        mx *= MITER_LIMIT / len
        mz *= MITER_LIMIT / len
      }
    }
    points.push({ x: p.x, z: p.z, mx, mz })
    const u = perimeter > 0 ? travelled / perimeter : 0
    const column = (nx: number, nz: number): number => {
      columns.push({ point: k, nx, nz, alpha: p.x * nx + p.z * nz, u })
      return columns.length - 1
    }
    if (dot > creaseCos) {
      // gentle turn: one column, shaded smooth across the two sides
      const len = Math.hypot(before.nx + after.nx, before.nz + after.nz) || 1
      const shared = column(-(before.nx + after.nx) / len, -(before.nz + after.nz) / len)
      before.columns[1] = shared
      after.columns[0] = shared
    } else {
      before.columns[1] = column(-before.nx, -before.nz)
      after.columns[0] = column(-after.nx, -after.nz)
    }
    travelled += lengths[k]
  }
  return { points, sides, columns }
}

/**
 * The contour scaled toward the centre by `scale` and moved inward by `inset` (outward when negative):
 * one position per contour point. Where insetting swallows a feature (a corner rounder than the inset, a
 * short side next to a sharp corner) the points involved are gathered into the corner that replaces it,
 * so the ring never crosses itself.
 */
function ringAt(contour: Contour, scale: number, inset: number): Vec2[] {
  const { points, sides } = contour
  const n = points.length
  const ring = points.map((p) => ({ x: p.x * scale + p.mx * inset, z: p.z * scale + p.mz * inset }))
  if (inset === 0 || n < 3) return ring

  const GOOD = 0
  const SPENT = 1 // squeezed to nothing
  const TURNED = 2 // now running backward: the inset has passed the point where this side vanished
  // Each pass can uncover sides that vanish in turn (the tip of a thin ellipse goes one piece at a time).
  for (let pass = 0; pass < 48; pass++) {
    const state: number[] = []
    let turned = false
    for (let k = 0; k < n; k++) {
      const ex = ring[(k + 1) % n].x - ring[k].x
      const ez = ring[(k + 1) % n].z - ring[k].z
      if (ex * sides[k].dx + ez * sides[k].dz < -1e-9) {
        state.push(TURNED)
        turned = true
      } else state.push(Math.hypot(ex, ez) < 1e-9 ? SPENT : GOOD)
    }
    if (!turned) break
    const start = state.indexOf(GOOD)
    if (start < 0) {
      // nothing left of the outline at this inset
      const cx = ring.reduce((sum, p) => sum + p.x, 0) / n
      const cz = ring.reduce((sum, p) => sum + p.z, 0) / n
      for (const p of ring) {
        p.x = cx
        p.z = cz
      }
      break
    }
    for (let step = 1; step < n; ) {
      if (state[(start + step) % n] === GOOD) {
        step++
        continue
      }
      let length = 0
      let hasTurned = false
      while (step + length < n && state[(start + step + length) % n] !== GOOD) {
        if (state[(start + step + length) % n] === TURNED) hasTurned = true
        length++
      }
      if (hasTurned) {
        // Replace the vanished sides by the corner where the sides before and after them now meet.
        const a = (start + step - 1) % n
        const b = (start + step + length) % n
        const ax = points[a].x * scale + sides[a].nx * inset
        const az = points[a].z * scale + sides[a].nz * inset
        const bx = points[b].x * scale + sides[b].nx * inset
        const bz = points[b].z * scale + sides[b].nz * inset
        const denominator = sides[a].dx * sides[b].dz - sides[a].dz * sides[b].dx
        const first = ring[(start + step) % n]
        const last = ring[(start + step + length) % n]
        let x = (first.x + last.x) / 2
        let z = (first.z + last.z) / 2
        if (Math.abs(denominator) > 1e-6) {
          const t = ((bx - ax) * sides[b].dz - (bz - az) * sides[b].dx) / denominator
          x = ax + sides[a].dx * t
          z = az + sides[a].dz * t
        }
        for (let j = 0; j <= length; j++) {
          const p = ring[(start + step + j) % n]
          p.x = x
          p.z = z
        }
      }
      step += length
    }
  }
  return ring
}

/**
 * An outline moved inward (positive distance) or outward (negative) parallel to itself, with mitred corners.
 * The result runs clockwise as seen from above and has one point per distinct input point, so two offsets of
 * the same outline can be zipped into a ribbon.
 */
export function offsetOutline(outline: readonly Vec2[], distance: number): Vec2[] {
  return ringAt(prepareContour(outline), 1, distance)
}

/* ------------------------------------------------------------------ mesher */

class MeshBuilder {
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly uvs: number[] = []
  /** The colour of each corner, where the part bears one: every corner of it then does. */
  readonly colors: number[] = []
  readonly indices: number[] = []

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, color?: Rgb): number {
    this.positions.push(x, y, z)
    this.normals.push(nx, ny, nz)
    this.uvs.push(u, v)
    if (color) this.colors.push(color[0], color[1], color[2])
    return this.positions.length / 3 - 1
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c)
  }

  get isEmpty(): boolean {
    return this.indices.length === 0
  }

  toGeometry(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2))
    if (this.colors.length > 0) geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    return geometry
  }
}

type Builders = Record<BodyPart, MeshBuilder>

/**
 * A point of the profile and the direction the profile is heading there (`ds`, `di`, `dy`: the change of
 * scale, inset and height along it), from which the surface normal follows. Profiles always run the same
 * way: outward across the bottom, up the outside, inward across the top.
 */
interface ProfilePoint {
  s: number
  i: number
  y: number
  ds: number
  di: number
  dy: number
}

/** A stretch of profile shaded as one smooth surface; neighbouring runs meet in a crease. */
interface Run {
  part: BodyPart
  points: ProfilePoint[]
  /** Set for a stretch of the rounded top edge: where the fill runs, each of its corners bears the colour of the run at its place. */
  edge?: true
}

/** A flat face closing the body, at one profile position. */
interface Cap {
  part: BodyPart
  s: number
  i: number
  y: number
  up: boolean
}

interface Recipe {
  contour: Contour
  runs: Run[]
  caps: Cap[]
}

/** Box the texture coordinates are normalised against. */
interface UvBox {
  width: number
  depth: number
  height: number
}

/** What the fill of a body that runs is painted by, corner for corner. */
interface BodyPaint {
  run: BodyRun
  /** The one colour of the walls and the underside: the colour at the middle of the run. */
  middle: Rgb
  /** The upper cap, cut along the lines of one colour of the run. */
  top: RunTop
}

/**
 * How the fill of a body runs: its upper cap cut along the run. Null where the body is one colour: it has no
 * flat top of its fill, or the cut top would have more triangles than one may have.
 */
function bodyPaint(recipe: Recipe, run: BodyRun): BodyPaint | null {
  const cap = recipe.caps.find((c) => c.up && c.part === 'fill')
  if (!cap) return null
  const ring = ringAt(recipe.contour, cap.s, cap.i)
  const faces = ShapeUtils.triangulateShape(ring.map((p) => new Vector2(p.x, p.z)), [])
  const top = runBands(ring, faces, run, RUN_TOP_TRIANGLES)
  return top && { run, middle: rgbOf(middleOf(run)), top }
}

function sweep(out: Builders, recipe: Recipe, box: UvBox, paint: BodyPaint | null = null): void {
  const { contour } = recipe
  const columnCount = contour.columns.length
  const v = (y: number) => (box.height > 0 ? y / box.height : 0)

  for (const run of recipe.runs) {
    if (run.points.length < 2) continue
    const mesh = out[run.part]
    const painted = run.part === 'fill' ? paint : null
    const first = mesh.positions.length / 3
    for (const q of run.points) {
      const ring = ringAt(contour, q.s, q.i)
      for (const c of contour.columns) {
        let nx = c.nx * q.dy
        let ny = q.di - q.ds * c.alpha
        let nz = c.nz * q.dy
        const len = Math.hypot(nx, ny, nz)
        if (len > 1e-9) {
          nx /= len
          ny /= len
          nz /= len
        } else {
          nx = 0
          ny = 1
          nz = 0
        }
        const { x, z } = ring[c.point]
        mesh.vertex(x, q.y, z, nx, ny, nz, c.u, v(q.y), painted ? (run.edge ? rgbOf(colourAt(painted.run, x, z)) : painted.middle) : undefined)
      }
    }
    for (let k = 0; k + 1 < run.points.length; k++) {
      // A ring shrunk to nothing is a pole: its quads degenerate into single triangles.
      const lowerIsPole = run.points[k].s === 0
      const upperIsPole = run.points[k + 1].s === 0
      const lower = first + k * columnCount
      const upper = lower + columnCount
      for (const side of contour.sides) {
        const [a, b] = side.columns
        if (!upperIsPole) mesh.triangle(lower + a, upper + a, upper + b)
        if (!lowerIsPole) mesh.triangle(lower + a, upper + b, lower + b)
      }
    }
  }

  for (const cap of recipe.caps) {
    const mesh = out[cap.part]
    const painted = cap.part === 'fill' ? paint : null
    // The upper cap of a fill that runs is the cap cut along the run: its corners first, then those of the cuts.
    const top = painted && cap.up ? painted.top : null
    const ring = (top ? top.points : ringAt(contour, cap.s, cap.i)).map((p) => new Vector2(p.x, p.z))
    const first = mesh.positions.length / 3
    ring.forEach((p, k) => {
      const color = top ? rgbOf(top.colors[k]) : painted?.middle
      mesh.vertex(p.x, cap.y, p.y, 0, cap.up ? 1 : -1, 0, box.width > 0 ? p.x / box.width + 0.5 : 0, box.depth > 0 ? 0.5 - p.y / box.depth : 0, color)
    })
    // triangulateShape may drop a duplicated end point from the array it is given, so it gets a copy.
    for (const [a, b, c] of top ? top.faces : ShapeUtils.triangulateShape(ring.slice(), [])) {
      const pa = ring[a]
      const pb = ring[b]
      const pc = ring[c]
      // y of the triangle's normal, with the ring's (x, y) read as local (x, z)
      const facesUp = (pb.y - pa.y) * (pc.x - pa.x) - (pb.x - pa.x) * (pc.y - pa.y) > 0
      if (facesUp === cap.up) mesh.triangle(first + a, first + b, first + c)
      else mesh.triangle(first + a, first + c, first + b)
    }
  }
}

/**
 * The dashes of a zone's frame (zoneWall.ts): on each run of sides of the `cut` outline that is no gap, the
 * cross-section `places` is carried along; one of more than two places is a solid, closed at both ends. A dash
 * has ONE point for each place at each point of its run: its faces, its top and its ends share them, and a face
 * shades from the top's light down to its foot. That is what keeps a dashed zone about as light as a solid one.
 */
function sweepDashes(mesh: MeshBuilder, cut: DashedOutline, places: readonly DashPlace[], box: UvBox): void {
  if (places.length < 2) return
  const contour = prepareContour(cut.outline)
  const count = contour.points.length
  const rings = new Map(places.map(({ inset }) => [inset, ringAt(contour, 1, inset)]))
  const along = new Map(contour.columns.map((column) => [column.point, column.u]))
  const perPoint = places.length

  const dash = (start: number, sides: number, ends: boolean) => {
    const first = mesh.positions.length / 3
    for (let step = 0; step <= sides; step++) {
      const at = (start + step) % count
      const point = contour.points[at]
      // The miter points inward and is longer than 1 at a corner: a foot looks level, straight away from the dash.
      const reach = Math.hypot(point.mx, point.mz) || 1
      for (const place of places) {
        const { x, z } = rings.get(place.inset)![at]
        const level = place.looks === 'up' ? 0 : (place.looks === 'out' ? -1 : 1) / reach
        mesh.vertex(x, place.height, z, point.mx * level, place.looks === 'up' ? 1 : 0, point.mz * level, along.get(at) ?? 0, box.height > 0 ? place.height / box.height : 0)
      }
    }
    for (let step = 0; step < sides; step++) {
      for (let place = 0; place + 1 < perPoint; place++) {
        const here = first + step * perPoint + place
        mesh.triangle(here, here + 1, here + perPoint + 1)
        mesh.triangle(here, here + perPoint + 1, here + perPoint)
      }
    }
    if (!ends) return
    const last = first + sides * perPoint
    for (let place = 1; place + 1 < perPoint; place++) {
      mesh.triangle(first, first + place + 1, first + place)
      mesh.triangle(last, last + place, last + place + 1)
    }
  }

  // An outline with no gap is one ring with no end. Otherwise the walk begins at a gap, so no dash is met in its middle.
  const firstGap = cut.gaps.indexOf(true)
  if (firstGap < 0) return dash(0, count, false)
  for (let walked = 0; walked < count; ) {
    const side = (firstGap + walked) % count
    let sides = 0
    while (walked + sides < count && !cut.gaps[(side + sides) % count]) sides++
    if (sides > 0) dash(side, sides, perPoint > 2)
    walked += Math.max(1, sides)
  }
}

/* ----------------------------------------------------------------- profiles */

function point(s: number, i: number, y: number, ds: number, di: number, dy: number): ProfilePoint {
  return { s, i, y, ds, di, dy }
}

/** A straight stretch of profile between two positions. */
function straight(part: BodyPart, from: [number, number, number], to: [number, number, number]): Run {
  const ds = to[0] - from[0]
  const di = to[1] - from[1]
  const dy = to[2] - from[2]
  return { part, points: [point(from[0], from[1], from[2], ds, di, dy), point(to[0], to[1], to[2], ds, di, dy)] }
}

/** A smooth curve through the given positions; directions come from the neighbours unless given for the ends. */
function curve(
  part: BodyPart,
  positions: Array<[number, number, number]>,
  startDirection?: [number, number, number],
  endDirection?: [number, number, number],
): Run {
  const last = positions.length - 1
  const points = positions.map((p, k) => {
    const a = positions[Math.max(0, k - 1)]
    const b = positions[Math.min(last, k + 1)]
    let d: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    if (k === 0 && startDirection) d = startDirection
    if (k === last && endDirection) d = endDirection
    return point(p[0], p[1], p[2], d[0], d[1], d[2])
  })
  return { part, points }
}

/** Radius of the rounded top edge for a body of this height and footprint. */
function bevelRadius(height: number, minDimension: number): number {
  const r = Math.min(BEVEL, height * 0.22, minDimension * 0.1)
  // Below half a unit the rounding cannot be seen; a plain edge is cheaper and cleaner.
  return r < 0.5 ? 0 : r
}

/**
 * Adds the runs of a rounded top edge: from the top of the wall (inset 0, height `top − bevel`), over the
 * quarter-round, to the flat top. The outermost `strokeWidth` of it (measured from above) is the rim.
 * Returns the inset at which the edge ends, where the flat top begins.
 */
function topEdge(runs: Run[], top: number, bevel: number, strokeWidth: number, scale = 1): number {
  const flat = (from: number, to: number, part: BodyPart): Run => straight(part, [scale, from, top], [scale, to, top])
  if (bevel <= 0) {
    if (strokeWidth <= 0) return 0
    runs.push(flat(0, strokeWidth, 'rim'))
    return strokeWidth
  }
  const arcPoint = (angle: number): ProfilePoint =>
    point(scale, bevel * (1 - Math.cos(angle)), top - bevel + bevel * Math.sin(angle), 0, Math.sin(angle), Math.cos(angle))
  const angles = Array.from({ length: ARC_STEPS + 1 }, (_, k) => (k / ARC_STEPS) * (Math.PI / 2))
  if (strokeWidth <= 0) {
    runs.push({ part: 'fill', points: angles.map(arcPoint), edge: true })
    return bevel
  }
  if (strokeWidth >= bevel - 1e-3) {
    runs.push({ part: 'rim', points: angles.map(arcPoint) })
    if (strokeWidth > bevel + 1e-3) runs.push(flat(bevel, strokeWidth, 'rim'))
    return Math.max(bevel, strokeWidth)
  }
  // A stroke narrower than the bevel ends part-way up the quarter-round.
  const split = Math.acos(1 - strokeWidth / bevel)
  runs.push({ part: 'rim', points: [...angles.filter((a) => a < split - 1e-3), split].map(arcPoint) })
  runs.push({ part: 'fill', points: [split, ...angles.filter((a) => a > split + 1e-3)].map(arcPoint), edge: true })
  return bevel
}

/** A V-shaped groove cut into a vertical wall, centred on height `y`. */
function groove(runs: Run[], part: BodyPart, y: number, halfHeight: number, depth: number, scale = 1): void {
  runs.push(straight(part, [scale, 0, y - halfHeight], [scale, depth, y]))
  runs.push(straight(part, [scale, depth, y], [scale, 0, y + halfHeight]))
}

const bottomCap: Cap = { part: 'fill', s: 1, i: 0, y: 0, up: false }

/* ------------------------------------------------------------------ recipes */

interface PrismOptions {
  /** Heights of grooves cut into the wall. */
  grooves?: number[]
  grooveHalfHeight?: number
  grooveDepth?: number
  /** A ring painted on the top face: how far in from the outline it starts, and its width. */
  lidRing?: { inset: number; width: number }
}

/** An outline extruded straight up, with a rounded top edge. */
/** How wide the line on a body's top is: the width asked for, never over three tenths of the body's shorter side. */
function lineOn(strokeWidth: number, minDimension: number): number {
  return Math.min(Math.max(0, strokeWidth), minDimension * 0.3)
}

function prism(outline: readonly Vec2[], height: number, minDimension: number, strokeWidth: number, options: PrismOptions = {}): Recipe {
  const bevel = bevelRadius(height, minDimension)
  const stroke = lineOn(strokeWidth, minDimension)
  const detail: BodyPart = stroke > 0 ? 'trim' : 'fill'
  const runs: Run[] = []

  const wallTop = height - bevel
  let y = 0
  const halfHeight = options.grooveHalfHeight ?? 0
  for (const at of options.grooves ?? []) {
    if (at - halfHeight <= y || at + halfHeight >= wallTop) continue
    runs.push(straight('fill', [1, 0, y], [1, 0, at - halfHeight]))
    groove(runs, detail, at, halfHeight, options.grooveDepth ?? 0)
    y = at + halfHeight
  }
  if (wallTop > y) runs.push(straight('fill', [1, 0, y], [1, 0, wallTop]))

  let capInset = topEdge(runs, height, bevel, stroke)
  const ring = options.lidRing
  if (ring && stroke > 0 && ring.inset > capInset + 0.5) {
    runs.push(straight('fill', [1, capInset, height], [1, ring.inset, height]))
    runs.push(straight('trim', [1, ring.inset, height], [1, ring.inset + ring.width, height]))
    capInset = ring.inset + ring.width
  }
  return {
    contour: prepareContour(outline),
    runs,
    caps: [bottomCap, { part: 'fill', s: 1, i: capInset, y: height, up: true }],
  }
}

/** An upright can: bands around the side and a ring on the lid make it read as a database from any angle. */
function cylinder(size: Size3, strokeWidth: number): Recipe {
  const { width, depth, height } = size
  const m = Math.min(width, depth)
  const grooves = height >= 56 ? [height / 3, (height * 2) / 3] : height >= 26 ? [height / 2] : []
  return prism(shapeOutline('cylinder', width, depth), height, m, strokeWidth, {
    grooves,
    grooveHalfHeight: Math.min(1.5, height * 0.04),
    grooveDepth: Math.min(1.3, m * 0.03),
    lidRing: m >= 44 ? { inset: Math.max(5, Math.min(11, m * 0.09)), width: Math.max(1, strokeWidth * 0.7) } : undefined,
  })
}

/** An ellipse from its north point, clockwise as seen from above (the way `outline.ts` draws one). */
function ellipse(cx: number, cz: number, hw: number, hd: number, segments: number): Vec2[] {
  const out: Vec2[] = []
  for (let k = 0; k < segments; k++) {
    const a = (k / segments) * Math.PI * 2 - Math.PI / 2
    out.push({ x: cx + Math.cos(a) * hw, z: cz + Math.sin(a) * hd })
  }
  return out
}

/** Straight pieces needed to draw an arc of this length smoothly. */
function piecesFor(arcLength: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.ceil(arcLength / CHORD)))
}

/**
 * The outline a body is built on. For curved kinds this is the same curve `footprintOutline` describes
 * (same radii, same corner radius, same starting point and direction) cut into more pieces: the shared
 * outline uses a fixed number, which shows as flat spots on a large circle or a corner seen at high zoom.
 * The two never differ by more than a fraction of a unit. `radius` is what the shape's own style answers for its
 * corners (`cornerRadius` of outline.ts): the corners of a box, of a rounded box and of a zone follow it, round
 * or, where they are cut, as the same straight chord that `footprintOutline` draws.
 */
function shapeOutline(kind: ShapeKind, width: number, depth: number, radius?: CornerHanded): Vec2[] {
  const hw = Math.max(0.5, width / 2)
  const hd = Math.max(0.5, depth / 2)
  switch (kind) {
    case 'ellipse':
    case 'cylinder':
    case 'actor':
      return ellipse(0, 0, hw, hd, 4 * piecesFor((Math.PI * (hw + hd)) / 4, 12, 48))
    case 'box':
    case 'roundedBox':
    case 'zone':
    case 'note':
    case 'image': {
      const r = Math.max(0, Math.min(cornerRadius(kind, width, depth, radius), hw, hd))
      // A corner under a hundredth is square for every piece of the shape, whatever corner its kind has by itself.
      if (r < 0.01) return footprintOutline(kind, width, depth, radius)
      const pieces = cutDrawn(kind, width, depth, radius) === undefined ? piecesFor((Math.PI / 2) * r * 2, 4, 16) : 1
      const out: Vec2[] = []
      // corner centres, each swept through a quarter turn clockwise: nw, ne, se, sw
      const corners: Array<[number, number, number]> = [
        [-hw + r, -hd + r, Math.PI],
        [hw - r, -hd + r, Math.PI * 1.5],
        [hw - r, hd - r, 0],
        [-hw + r, hd - r, Math.PI / 2],
      ]
      for (const [cx, cz, start] of corners) {
        for (let k = 0; k <= pieces; k++) {
          const a = start + (k / pieces) * (Math.PI / 2)
          out.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r })
        }
      }
      return out
    }
    default:
      return footprintOutline(kind, width, depth)
  }
}

/** The two outlines of the flat person pictogram: head, then shoulders. */
function personOutlines(width: number, depth: number): Vec2[][] {
  const icon = personIcon(width, depth)
  return [ellipse(icon.head.cx, icon.head.cz, icon.head.r, icon.head.r, 40), icon.body]
}

/** Height of the base plate the standing figure is on. */
function actorPlinth(height: number): number {
  return Math.min(6, Math.max(2, height * 0.05), height * 0.3)
}

/**
 * A standing figure: the person pictogram turned into a solid. A base plate that fills the footprint (and
 * carries the border, so the figure has a crisp outline from above), a rounded body and a floating head.
 */
function actor(size: Size3, strokeWidth: number): Recipe {
  const { width, depth, height } = size
  const radius = Math.min(width, depth) / 2
  const plinth = actorPlinth(height)
  // The body stands on the inner 80% of the plate, so the rounded edge and the border must stay well outside it.
  const bodyScale = 0.8
  const bevel = Math.min(bevelRadius(plinth * 2, radius * 2), radius * 0.1)
  const stroke = Math.min(Math.max(0, strokeWidth), radius * 0.12)
  const runs: Run[] = []
  if (plinth - bevel > 0) runs.push(straight('fill', [1, 0, 0], [1, 0, plinth - bevel]))
  const edge = topEdge(runs, plinth, bevel, stroke)
  // across the top of the base plate to the foot of the body
  runs.push(straight('fill', [1, edge, plinth], [bodyScale, 0, plinth]))

  // From the top down: the head, a small gap, the body. Every share is capped as a fraction of the height,
  // so even a figure squashed almost flat keeps its parts in order and inside its height.
  const headRadius = Math.min(height * 0.19, radius * 0.52)
  const headScale = headRadius / radius
  const bodyTop = height - headRadius * 2 - Math.min(Math.max(1.5, height * 0.03), height * 0.1)

  // body: straight-ish sides that taper a little and close in a round shoulder (a peg-doll silhouette)
  const body: Array<[number, number, number]> = []
  const steps = 16
  for (let k = 0; k <= steps; k++) {
    const t = (k / steps) * (Math.PI / 2)
    const rise = Math.sin(t) ** 0.8
    const scale = k === steps ? 0 : bodyScale * Math.cos(t) ** 0.62 * (1 - 0.16 * rise)
    body.push([scale, 0, plinth + (bodyTop - plinth) * rise])
  }
  runs.push(curve('fill', body, undefined, [-1, 0, 0]))

  // head: a ball floating just above the shoulders, as in the pictogram
  const headCentre = height - headRadius
  const head: ProfilePoint[] = []
  const rings = 16
  for (let k = 0; k <= rings; k++) {
    const t = (k / rings) * Math.PI - Math.PI / 2
    const scale = k === 0 || k === rings ? 0 : headScale * Math.cos(t)
    head.push(point(scale, 0, headCentre + headRadius * Math.sin(t), -headScale * Math.sin(t), 0, headRadius * Math.cos(t)))
  }
  runs.push({ part: 'fill', points: head })

  return { contour: prepareContour(shapeOutline('actor', width, depth)), runs, caps: [bottomCap] }
}

/**
 * A cylinder lying along X: flat ends with a rounded edge, and a collar near each end, so it reads as a pipe
 * (a queue, a stream) from the side and from above. It is swept upright around its axis (profile height =
 * position along the pipe) and then laid down. The border is the rounded edge of the two ends.
 */
function pipe(size: Size3, strokeWidth: number): NodeParts {
  const { width, depth, height } = size
  const radius = Math.min(height, depth) / 2
  const fillet = Math.min(5, radius * 0.22, width * 0.2)
  const filletScale = fillet / radius
  const stroke = Math.min(Math.max(0, strokeWidth), width * 0.2)
  const detail: BodyPart = stroke > 0 ? 'trim' : 'fill'

  // One end of the pipe: the flat face, then its rounded edge. `face` is the axis position of the flat
  // face and `heading` is +1 at the start (profile leaving the face) and −1 at the far end (arriving at it).
  const end = (face: number, heading: 1 | -1): Run[] => {
    const inOrder = <T,>(list: T[]): T[] => (heading === 1 ? list : list.slice().reverse())
    const at = (angle: number): ProfilePoint =>
      point(
        1 - filletScale * (1 - Math.sin(angle)),
        0,
        face + heading * fillet * (1 - Math.cos(angle)),
        heading * filletScale * Math.cos(angle),
        0,
        fillet * Math.sin(angle),
      )
    const angles = Array.from({ length: 5 }, (_, k) => (k / 4) * (Math.PI / 2))
    // The stroke covers the part of the rounded edge within `stroke` of the face, as seen from above.
    const split = stroke >= fillet - 1e-3 ? Math.PI / 2 : Math.acos(1 - stroke / fillet)
    const pieces: Run[] = [
      { part: 'fill', points: inOrder([0, 1 - filletScale]).map((s) => point(s, 0, face, heading, 0, 0)) },
    ]
    if (stroke <= 0) {
      pieces.push({ part: 'fill', points: inOrder(angles).map(at) })
    } else {
      pieces.push({ part: 'rim', points: inOrder([...angles.filter((a) => a < split - 1e-3), split]).map(at) })
      if (split < Math.PI / 2 - 1e-3) {
        pieces.push({ part: 'fill', points: inOrder([split, ...angles.filter((a) => a > split + 1e-3)]).map(at) })
      }
    }
    return inOrder(pieces)
  }

  // Between the rounded ends: the straight tube, the rest of a wide stroke, and the two collars.
  const tubeStart = Math.max(fillet, stroke)
  const collar = Math.max(fillet + 5, Math.min(width * 0.14, 30))
  const half = 1.4
  const hasCollars = width >= 70 && collar - half > tubeStart && collar + half < width / 2 - 4
  const stretches: Array<[number, number]> = hasCollars
    ? [
        [tubeStart, collar - half],
        [collar + half, width - collar - half],
        [width - collar + half, width - tubeStart],
      ]
    : [[tubeStart, width - tubeStart]]

  const runs: Run[] = end(0, 1)
  if (tubeStart > fillet + 1e-3) runs.push(straight('rim', [1, 0, fillet], [1, 0, tubeStart]))
  stretches.forEach(([from, to], k) => {
    if (to > from) runs.push(straight('fill', [1, 0, from], [1, 0, to]))
    if (k + 1 < stretches.length) groove(runs, detail, k === 0 ? collar : width - collar, half, Math.min(1.1, radius * 0.12))
  })
  if (tubeStart > fillet + 1e-3) runs.push(straight('rim', [1, 0, width - tubeStart], [1, 0, width - fillet]))
  runs.push(...end(width, -1))

  // Upright, the cross-section is the contour: its x becomes −Y once the pipe is laid down, its z stays Z.
  const section: Vec2[] = []
  const segments = 48
  for (let k = 0; k < segments; k++) {
    const a = (k / segments) * Math.PI * 2
    section.push({ x: (Math.cos(a) * height) / 2, z: (Math.sin(a) * depth) / 2 })
  }
  const builders = newBuilders()
  sweep(builders, { contour: prepareContour(section), runs, caps: [] }, { width: height, depth, height: width })
  const parts = toParts(builders)
  for (const geometry of [parts.fill, parts.rim, parts.trim]) {
    geometry?.rotateZ(-Math.PI / 2).translate(-width / 2, height / 2, 0)
  }
  return parts
}

/* --------------------------------------------------------------------- build */

function newBuilders(): Builders {
  return { fill: new MeshBuilder(), rim: new MeshBuilder(), trim: new MeshBuilder() }
}

function toParts(builders: Builders): NodeParts {
  return {
    fill: builders.fill.toGeometry(),
    rim: builders.rim.isEmpty ? null : builders.rim.toGeometry(),
    trim: builders.trim.isEmpty ? null : builders.trim.toGeometry(),
  }
}

/**
 * The parts of a body. With `run` its fill runs; null where the top of such a body would be cut into more
 * triangles than one may have. With `corner` the corners of a box, of a rounded box and of a zone have that
 * radius, or are cut by it: the floor, the wall and the dashes of a zone go round it.
 */
function buildParts(kind: ShapeKind, size: Size3, strokeWidth: number, walls: number, frame: ZoneFrame | undefined, run: BodyRun | null, corner: CornerHanded | undefined): NodeParts | null {
  const { width, depth, height } = size
  if (kind === 'text') return { fill: new BufferGeometry(), rim: null, trim: null }
  let parts: NodeParts
  if (kind === 'pipe') {
    parts = pipe(size, strokeWidth)
  } else {
    const m = Math.min(width, depth)
    let recipes: Recipe[]
    let dashes: { part: BodyPart; cut: DashedOutline; places: DashPlace[] } | null = null
    if (kind === 'cylinder') recipes = [cylinder(size, strokeWidth)]
    else if (kind === 'actor') recipes = [actor(size, strokeWidth)]
    else if (kind === 'person') {
      // The border may be no wider than the thinner part allows: the head's diameter, the shoulders' depth.
      const icon = personIcon(width, depth)
      const shoulders = Math.min(width, depth / 2 - (icon.head.cz + icon.head.r))
      const thinnest = Math.min(icon.head.r * 2, shoulders)
      recipes = personOutlines(width, depth).map((outline) => prism(outline, height, thinnest, strokeWidth))
    } else if (kind === 'zone') {
      // A zone is its floor (the slab it always was, with no line on it) and the low wall round it: one ring
      // swept round the same outline, whose numbers and cross-section are zoneWall.ts's. A zone whose walls
      // are not shown is the frame it was: the slab with its line, as every prism.
      // A zone that says a dash is its floor and its dashes (zoneWall.ts), with no wall and no line between them:
      // each dash a solid of its own in the wall's place, or, with walls not shown, a strip of the line laid on the slab.
      // A zone that draws brackets is the same with four runs round its corners in the place of the dashes.
      // In each of the three the floor comes first: it alone is fill, and it alone runs.
      const outline = shapeOutline(kind, width, depth, corner)
      if (frame) {
        const walled = isWalled(kind, walls)
        const wide = walled ? zoneDashThick(size, strokeWidth, walls) : lineOn(strokeWidth, m)
        recipes = [prism(outline, height, m, 0)]
        const cut = frame === BRACKETS ? zoneBrackets(outline) : zoneLineDashes(outline, wide, frame)
        dashes = { part: walled ? 'trim' : 'rim', cut, places: zoneDashSection(size, wide, walls) }
      } else if (isWalled(kind, walls)) {
        const wall = zoneWallProfile(size, strokeWidth, walls).map(({ part, from, to }) => straight(part, [1, ...from], [1, ...to]))
        recipes = [prism(outline, height, m, 0), { contour: prepareContour(outline), runs: wall, caps: [] }]
      } else recipes = [prism(outline, height, m, strokeWidth)]
    } else recipes = [prism(shapeOutline(kind, width, depth, corner), height, m, strokeWidth)]
    // What runs is the first recipe: the whole of a plain shape, the floor of a zone.
    const paint = run ? bodyPaint(recipes[0], run) : null
    if (run && !paint) return null
    const builders = newBuilders()
    for (const recipe of recipes) sweep(builders, recipe, size, paint)
    if (dashes) sweepDashes(builders[dashes.part], dashes.cut, dashes.places, size)
    parts = toParts(builders)
  }
  inkNormals(parts.rim)
  // A zone's trim is its wall, modelled and not drawn on: it keeps its true normals, so the top takes the light and a face does not.
  if (kind !== 'zone') inkNormals(parts.trim)
  for (const geometry of [parts.fill, parts.rim, parts.trim]) {
    geometry?.computeBoundingBox()
    geometry?.computeBoundingSphere()
  }
  return parts
}

/**
 * The border and the details are ink: drawn on the body, not modelled into it. They take the light like the
 * top face they belong to, the same on every side, so from above a border is one even colour all the way round
 * (with true normals the rounded edge under it would shade it light on one side and dark on the other).
 */
function inkNormals(geometry: BufferGeometry | null): void {
  const normals = geometry?.getAttribute('normal')
  if (!normals) return
  for (let k = 0; k < normals.count; k++) normals.setXYZ(k, 0, 1, 0)
}

/* --------------------------------------------------------------------- cache */

interface Entry {
  /** The key the cache has or had these parts under: a release reads by it whether the cache still has them. */
  key: string
  parts: NodeParts
  /** How many callers asked to keep this entry alive (see `retainNodeParts`). */
  holds: number
}

const cache = new Map<string, Entry>()
const entryOf = new WeakMap<NodeParts, Entry>()

/** Sizes are rounded to a tenth of a unit, so shapes that differ by less share one geometry. */
function roundSize(size: Size3): Size3 {
  const r = (v: number, min: number) => Math.max(min, Math.round((Number.isFinite(v) ? v : 0) * 10) / 10)
  return { width: r(size.width, 1), depth: r(size.depth, 1), height: r(size.height, 0.1) }
}

/**
 * The corners that a kept body or outline is built with, where the shape's own style answers them
 * (`cornerRadius` of outline.ts): their size to a tenth of a unit, as a size is, so that shapes which differ by
 * less share one geometry. Nothing where none is handed in, where the kind takes none, and where the corner is
 * round and the one that the kind has by itself: the answer is then the one that no radius gives, kept by the
 * same key. Corners that are cut are kept as cut, also where their size is the corner of the kind.
 */
function cornerKept(kind: ShapeKind, { width, depth }: Size3, radius: CornerHanded | undefined): CornerHanded | undefined {
  if (radius === undefined) return undefined
  const said = cornerRadius(kind, width, depth, radius)
  const cut = cutDrawn(kind, width, depth, radius) !== undefined
  if (!cut && said === cornerRadius(kind, width, depth)) return undefined
  const size = Math.min(Math.max(0.1, Math.round(said * 10) / 10), Math.min(width, depth) / 2)
  return cut ? cutCorner(size) : size
}

/** What the key of a kept body or outline says of its corners: nothing, their radius, or that they are cut by a size. */
function cornerKey(corner: CornerHanded | undefined): string {
  if (corner === undefined) return ''
  return typeof corner === 'object' ? `|cut ${corner.size}` : `|corner ${corner}`
}

function trimCache(): void {
  if (cache.size <= CACHE_LIMIT) return
  for (const [key, entry] of cache) {
    if (cache.size <= CACHE_LIMIT) break
    if (entry.holds > 0) continue
    cache.delete(key)
    disposeParts(entry.parts)
  }
}

function disposeParts(parts: NodeParts): void {
  parts.fill.dispose()
  parts.rim?.dispose()
  parts.trim?.dispose()
}

/** True for kinds that have a solid body at all (free text does not). */
export function kindHasBody(kind: ShapeKind): boolean {
  return kind !== 'text'
}

/**
 * The body of a shape split into separately paintable parts that tile its surface (see the file header).
 * `strokeWidth` is the border width in world units, as seen from above; 0 gives a body with no rim or trim.
 * `walls` is how large a zone's walls are (zoneWall.ts): the usual for whoever hands nothing.
 * `frame` is what a zone draws in the place of its wall (`zoneFrame`): its dashes, dots or corner brackets; the wall for whoever hands nothing, and nothing of it on every other kind.
 * `run` is the run of a fill that runs from one colour into another, as the shape says it: the top of a plain
 * shape or the floor of a zone, and its rounded edge, then run and the fill bears a colour at each corner: a zone's
 * wall, line and dashes stay as they are. On any other kind, where both
 * colours are the same, and where the shape is too large for a run or its top would be cut too often, the body
 * is the one that no run gives.
 * `radius` is what the shape's own style answers for its corners (`cornerHanded` of model/radiusWord.ts): the
 * corners of a box, of a rounded box and of a zone follow it, round or cut straight; every other kind, and whoever
 * hands nothing, has the body of the kind.
 * Cached by kind, rounded size, stroke width, a zone's walls and frame, the run and such corners: the same
 * arguments return the same objects. Do not modify or dispose them.
 */
export function nodeParts(kind: ShapeKind, size: Size3, strokeWidth = 0, walls = ZONE_WALLS_USUAL, frame?: ZoneFrame, run?: SeatRun, radius?: CornerHanded): NodeParts {
  const rounded = roundSize(size)
  const stroke = Math.max(0, Math.round((Number.isFinite(strokeWidth) ? strokeWidth : 0) * 10) / 10)
  const lays = run && wearsPicture(kind) ? bodyRun(run, rounded) : null
  const corner = cornerKept(kind, rounded, radius)
  const key = `${kind}|${rounded.width}|${rounded.depth}|${rounded.height}|${stroke}|${kind === 'zone' ? `${walls}|${frame ?? ''}` : ''}${lays ? `|${runKey(lays)}` : ''}${cornerKey(corner)}`
  let entry = cache.get(key)
  if (entry) {
    // Re-insert so the entry counts as recently used.
    cache.delete(key)
    cache.set(key, entry)
    return entry.parts
  }
  const parts = buildParts(kind, rounded, stroke, walls, frame, lays, corner)
  if (!parts) return nodeParts(kind, size, strokeWidth, walls, frame, undefined, radius)
  entry = { key, parts, holds: 0 }
  entryOf.set(entry.parts, entry)
  cache.set(key, entry)
  trimCache()
  return entry.parts
}

/**
 * The whole body of a shape as one geometry (no separate border): what the GLB exporter and the placement
 * ghost want. Empty for kinds without a body. Cached like `nodeParts`.
 */
export function nodeGeometry(kind: ShapeKind, size: Size3): BufferGeometry {
  return nodeParts(kind, size, 0).fill
}

/**
 * Keeps cached parts alive while something is showing them, so resizing other shapes cannot free their GPU
 * buffers. Pair every call with `releaseNodeParts`. Optional: parts that were let go still work, they are
 * just uploaded again when next drawn.
 */
export function retainNodeParts(parts: NodeParts): void {
  const entry = entryOf.get(parts)
  if (!entry) return
  entry.holds++
  // A trim may have let the entry go between its making and this moment (many bodies are made in one render,
  // each held only after it). Held, it is the cache's again: the next shape of its size shares it.
  if (!cache.has(entry.key)) cache.set(entry.key, entry)
}

export function releaseNodeParts(parts: NodeParts): void {
  const entry = entryOf.get(parts)
  if (!entry) return
  entry.holds = Math.max(0, entry.holds - 1)
  if (entry.holds > 0) return
  // An entry whose place another took while the trim had let it go is no longer the cache's: no trim would find it.
  if (cache.get(entry.key) === entry) trimCache()
  else disposeParts(entry.parts)
}

/* ------------------------------------------------------------------ outlines */

/**
 * The outlines of a shape's body as seen from above, in footprint-local (x, z): one loop for most kinds, two
 * for the person pictogram (head, then shoulders). Clockwise on screen, not closed. These are the silhouettes
 * of `footprintOutline` / `personIcon`; curved ones are cut into finer pieces (see `shapeOutline`). `radius` is
 * what the shape's own style answers for its corners, as `nodeParts` takes it.
 */
export function bodyOutlines(kind: ShapeKind, width: number, depth: number, radius?: CornerHanded): Vec2[][] {
  return kind === 'person' ? personOutlines(width, depth) : [shapeOutline(kind, width, depth, radius)]
}

/**
 * The height at which a shape's outline is drawn: the top edge for anything with a flat top, the top of the
 * base plate for the standing figure, and the ground for the pipe (whose widest part is not an edge) and for
 * free text.
 */
export function outlineHeight(kind: ShapeKind, size: Size3): number {
  if (kind === 'text' || kind === 'pipe') return 0
  if (kind === 'actor') return actorPlinth(size.height)
  return size.height
}

const loopCache = new Map<string, Vector3[][]>()

/**
 * Every outline loop of a shape, as closed loops of points in the body's local frame (the first point is
 * repeated at the end, so a loop can be handed straight to a line). `radius` is what the shape's own style
 * answers for its corners, as `nodeParts` takes it. Cached: do not modify.
 */
export function outlineLoops(kind: ShapeKind, size: Size3, radius?: CornerHanded): Vector3[][] {
  const rounded = roundSize(size)
  const corner = cornerKept(kind, rounded, radius)
  const key = `${kind}|${rounded.width}|${rounded.depth}|${rounded.height}${cornerKey(corner)}`
  let loops = loopCache.get(key)
  if (!loops) {
    const y = outlineHeight(kind, rounded)
    loops = bodyOutlines(kind, rounded.width, rounded.depth, corner).map((outline) => {
      const loop = outline.map((p) => new Vector3(p.x, y, p.z))
      loop.push(loop[0].clone())
      return loop
    })
    if (loopCache.size >= CACHE_LIMIT) loopCache.delete(loopCache.keys().next().value as string)
    loopCache.set(key, loops)
  }
  return loops
}

/**
 * The closed loop of points along a shape's top edge, for drawing its border (see `outlineHeight` for the
 * few kinds whose outline is not at the top). The person pictogram has two loops; this returns its
 * shoulders, `outlineLoops` returns both.
 */
export function outlineLoop(kind: ShapeKind, size: Size3): Vector3[] {
  const loops = outlineLoops(kind, size)
  return loops[loops.length - 1]
}

/**
 * How far in from the footprint outline the flat part of a shape's top face begins (the width of its rounded
 * edge). Anything laid on the top face, like the picture of an image shape, should stay inside it.
 */
export function topFaceInset(size: Size3): number {
  return bevelRadius(size.height, Math.min(size.width, size.depth))
}

/** The flat part of a shape's top as plain numbers (see `flatTop`). */
export interface FlatTop {
  /** The height of the piece above the shape's base. */
  y: number
  /** Its edge in the body's own (x, z): clockwise as seen from above, not closed. */
  ring: Vec2[]
  /**
   * For each point of the ring, how far it lies from the corner of the shape's box at the least x and the least z,
   * in the drawing's units: `x` to the east, `z` to the south. A tile laid by these numbers keeps its size
   * whatever the size of the shape.
   */
  fromCorner: Vec2[]
  /** Indices into the ring, three a triangle. Every triangle faces up, and together they cover the ring once. */
  triangles: number[]
}

/**
 * The top of a shape inside its rounded edge (the floor of a zone), for whatever lays a picture on it: the cap of
 * the body that `nodeParts` builds with no line, point for point, with the size read as the body reads it. Null
 * for a kind that wears no picture and for a size past every number. `radius` is what the shape's own
 * style answers for its corners, as `nodeParts` takes it: the top is cut to the same corner. The answer is the
 * asker's own: nothing is kept, and no body is built or changed.
 */
export function flatTop(kind: ShapeKind, size: Size3, radius?: CornerHanded): FlatTop | null {
  if (!wearsPicture(kind)) return null
  const rounded = roundSize(size)
  const { width, depth, height } = rounded
  if (!Number.isFinite(width) || !Number.isFinite(depth) || !Number.isFinite(height)) return null
  const inset = bevelRadius(height, Math.min(width, depth))
  const ring = ringAt(prepareContour(shapeOutline(kind, width, depth, cornerKept(kind, rounded, radius))), 1, inset)
  if (ring.length < 3 || ring.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.z))) return null
  const corners = ring.map((p) => new Vector2(p.x, p.z))
  const triangles: number[] = []
  // triangulateShape may drop a duplicated end point from the array it is given, so it gets a copy.
  for (const [a, b, c] of ShapeUtils.triangulateShape(corners.slice(), [])) {
    // y of the triangle's normal, with the corners' (x, y) read as local (x, z)
    const facesUp = (corners[b].y - corners[a].y) * (corners[c].x - corners[a].x) - (corners[b].x - corners[a].x) * (corners[c].y - corners[a].y) > 0
    if (facesUp) triangles.push(a, b, c)
    else triangles.push(a, c, b)
  }
  if (triangles.length === 0) return null
  return { y: height, ring, fromCorner: ring.map((p) => ({ x: p.x + width / 2, z: p.z + depth / 2 })), triangles }
}

/* ------------------------------------------------------------------- artwork */

/**
 * A shape made of artwork (kind 'art') is the relief of its artwork: every filled element is a solid slab
 * standing on the shape's base, later ones taller, and everything stroked is ink lying on top. Seen from
 * straight above it is the artwork's SVG, exactly: slab tops face up and take the light as a flat top does,
 * ink is flat and as wide as the stroke, with the stroke's own joins and caps.
 *
 * A diagram may hold well over a hundred of these, so a shape is three meshes at most, built once per
 * artwork, size and body colour and shared by every shape that looks the same.
 */
export interface ArtworkParts {
  /** Every opaque slab, as closed solids in one geometry, coloured per vertex. */
  solid: BufferGeometry
  /** Opaque ink: outlines along the slabs' top edges and marks, as flat ribbons facing up. Null when there is none. */
  ink: BufferGeometry | null
  /**
   * Whatever has an opacity of its own (slabs first, then ink), coloured per vertex with alpha: draw it
   * blended, without writing depth. Null when the artwork has nothing see-through.
   */
  glass: BufferGeometry | null
  /** Height of the tallest slab above the shape's base. */
  height: number
  /** The relief the geometry was built from (footprint-local, at the shape's size). */
  relief: Relief
}

/** Ink lies this far above the slab it outlines: enough to stay clear of it, too little to see from the side. */
const INK_LIFT = 0.08
/** Slabs that would stand exactly level are stepped by this much in drawing order, so a later one covers an earlier one as in the SVG. */
const TIE_STEP = 0.15
/** A wall point this close to another slab's edge counts as lying on it. */
const COVER_TOLERANCE = 0.05
/** Entries kept per artwork beyond the ones on show (dragging a size or a colour makes one per step). */
const ART_CACHE_LIMIT = 12
/** Round joins and caps are drawn in pieces of at most this angle. */
const ROUND_STEP = Math.PI / 8

type Rgb = readonly [number, number, number]

const rgbCache = new Map<string, Rgb>()
const scratchColor = new LinearColor()

/** A hex colour as the linear values a colour attribute holds. */
function rgbOf(color: Color): Rgb {
  let rgb = rgbCache.get(color)
  if (!rgb) {
    scratchColor.set(color)
    rgb = [scratchColor.r, scratchColor.g, scratchColor.b]
    if (rgbCache.size >= 4096) rgbCache.clear()
    rgbCache.set(color, rgb)
  }
  return rgb
}

/** Collects triangles that carry their own colour and, with `alpha`, their own opacity. */
class PaintBuilder {
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly colors: number[] = []
  readonly indices: number[] = []
  private readonly alpha: boolean

  constructor(alpha: boolean) {
    this.alpha = alpha
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, color: Rgb, opacity = 1): number {
    this.positions.push(x, y, z)
    this.normals.push(nx, ny, nz)
    if (this.alpha) this.colors.push(color[0], color[1], color[2], opacity)
    else this.colors.push(color[0], color[1], color[2])
    return this.positions.length / 3 - 1
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c)
  }

  /** A triangle lying flat, wound so that it faces up (or down). Slivers with no area are dropped. */
  flat(a: number, b: number, c: number, up = true): void {
    const p = this.positions
    const ny = (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3]) - (p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2])
    if (Math.abs(ny) < 1e-12) return
    if (ny > 0 === up) this.indices.push(a, b, c)
    else this.indices.push(a, c, b)
  }

  get isEmpty(): boolean {
    return this.indices.length === 0
  }

  toGeometry(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, this.alpha ? 4 : 3))
    geometry.setIndex(this.indices)
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
  }
}

/** A ring without repeated neighbours or a repeated end point. */
function cleanRing(points: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = []
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue
    const last = out[out.length - 1]
    if (!last || Math.abs(p.x - last.x) > 1e-6 || Math.abs(p.z - last.z) > 1e-6) out.push(p)
  }
  while (out.length > 1 && Math.abs(out[0].x - out[out.length - 1].x) <= 1e-6 && Math.abs(out[0].z - out[out.length - 1].z) <= 1e-6) out.pop()
  return out
}

/** Twice the signed area of a ring in (x, z): positive when it runs clockwise as seen from above. */
function ringTurn(ring: readonly Vec2[]): number {
  let area = 0
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k]
    const b = ring[(k + 1) % ring.length]
    area += a.x * b.z - b.x * a.z
  }
  return area
}

interface SlabRegion {
  outer: Vec2[]
  holes: Vec2[][]
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

interface Slab {
  top: number
  /** Solid enough to hide what is inside it. */
  opaque: boolean
  /** Glass of an icon drawn as an outline: what stands on it with every side starts at its top, as on an opaque slab. */
  carries?: boolean
  regions: SlabRegion[]
}

function slabRegion(region: ReliefRegion): SlabRegion | null {
  const outer = cleanRing(region.outer)
  if (outer.length < 3) return null
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of outer) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minZ = Math.min(minZ, p.z)
    maxZ = Math.max(maxZ, p.z)
  }
  return { outer, holes: region.holes.map(cleanRing).filter((h) => h.length >= 3), minX, maxX, minZ, maxZ }
}

function nearRing(ring: readonly Vec2[], p: Vec2): boolean {
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k]
    const b = ring[(k + 1) % ring.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const length2 = ex * ex + ez * ez
    const t = length2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / length2)) : 0
    const dx = p.x - a.x - ex * t
    const dz = p.z - a.z - ez * t
    if (dx * dx + dz * dz <= COVER_TOLERANCE * COVER_TOLERANCE) return true
  }
  return false
}

/** True when the point is inside the region or on its edge. */
function regionCovers(region: SlabRegion, p: Vec2): boolean {
  if (p.x < region.minX - COVER_TOLERANCE || p.x > region.maxX + COVER_TOLERANCE) return false
  if (p.z < region.minZ - COVER_TOLERANCE || p.z > region.maxZ + COVER_TOLERANCE) return false
  if (nearRing(region.outer, p)) return true
  if (!pointInOutline(region.outer, p)) return false
  for (const hole of region.holes) if (pointInOutline(hole, p) && !nearRing(hole, p)) return false
  return true
}

/** Whether one region of a slab lies under the whole side from `a` to `b`, or along it: asked at a few points of the side. */
function underSide(slab: Slab, a: Vec2, b: Vec2): boolean {
  const samples = Math.max(2, Math.min(8, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6)))
  return slab.regions.some((region) => {
    for (let s = 0; s <= samples; s++) {
      const t = s / samples
      if (!regionCovers(region, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return false
    }
    return true
  })
}

/**
 * The glass under a region that carries it: lower glass of an icon drawn as an outline that every side of the
 * region runs over. A region that reaches beside such glass is not carried: it stays a closed block from the floor.
 */
function glassUnder(slabs: readonly Slab[], self: number, region: SlabRegion): ReadonlySet<Slab> {
  const top = slabs[self].top
  const rings = [region.outer, ...region.holes]
  const wholeOn = (glass: Slab): boolean => rings.every((ring) => ring.every((p, n) => underSide(glass, p, ring[(n + 1) % ring.length])))
  return new Set(slabs.filter((other, j) => j !== self && other.carries && other.top < top - 1e-6 && wholeOn(other)))
}

/**
 * The height at which the wall along one side of a slab has to start. Where the side runs inside a lower slab,
 * or along its edge, that slab already closes the surface up to its own top: a wall there would be buried, or
 * would lie in the lower slab's wall and fight it for the same pixels. The glass that carries the region of the
 * side (`glassUnder`) counts as such a slab: what is drawn on it stands on its top and is no block seen through it.
 */
function wallBase(slabs: readonly Slab[], self: number, carriedBy: ReadonlySet<Slab>, a: Vec2, b: Vec2): number {
  const top = slabs[self].top
  let base = 0
  for (let j = 0; j < slabs.length; j++) {
    const other = slabs[j]
    if (j === self || !(other.opaque || carriedBy.has(other)) || other.top <= base || other.top >= top - 1e-6) continue
    if (underSide(other, a, b)) base = other.top
  }
  return base
}

/** The walls along one ring of a slab, from wherever each side has to start up to the slab's top. */
function addWalls(out: PaintBuilder, ring: readonly Vec2[], isOuter: boolean, top: number, color: Rgb, opacity: number, baseOf: (a: Vec2, b: Vec2) => number): void {
  const n = ring.length
  // The solid is inside an outer ring and outside a hole: normals point away from it either way.
  const away = ringTurn(ring) > 0 === isOuter ? 1 : -1
  const normals: Vec2[] = []
  for (let k = 0; k < n; k++) {
    const a = ring[k]
    const b = ring[(k + 1) % n]
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    normals.push({ x: (away * (b.z - a.z)) / length, z: (away * -(b.x - a.x)) / length })
  }
  const creaseCos = Math.cos((CREASE_DEGREES * Math.PI) / 180)
  /** The normal of side `side` at ring point `k`: shared with the neighbouring side across a gentle turn. */
  const normalAt = (k: number, side: number): Vec2 => {
    const before = normals[(k + n - 1) % n]
    const after = normals[k]
    if (before.x * after.x + before.z * after.z <= creaseCos) return normals[side]
    const length = Math.hypot(before.x + after.x, before.z + after.z) || 1
    return { x: (before.x + after.x) / length, z: (before.z + after.z) / length }
  }
  for (let k = 0; k < n; k++) {
    const a = ring[k]
    const b = ring[(k + 1) % n]
    const base = baseOf(a, b)
    if (base >= top - 1e-6) continue
    const na = normalAt(k, k)
    const nb = normalAt((k + 1) % n, k)
    const a0 = out.vertex(a.x, base, a.z, na.x, 0, na.z, color, opacity)
    const a1 = out.vertex(a.x, top, a.z, na.x, 0, na.z, color, opacity)
    const b1 = out.vertex(b.x, top, b.z, nb.x, 0, nb.z, color, opacity)
    const b0 = out.vertex(b.x, base, b.z, nb.x, 0, nb.z, color, opacity)
    if (away > 0) {
      out.triangle(a0, a1, b1)
      out.triangle(a0, b1, b0)
    } else {
      out.triangle(a0, b1, a1)
      out.triangle(a0, b0, b1)
    }
  }
}

/**
 * The top face of a slab region and, with `floor`, its underside. With `run` the colour of the top runs where
 * its triangles, cut along lines of one colour, are no more than `mayRun`: each corner then bears the colour of
 * the run at its place. Gives back the triangles of a top that runs, and nought for a top of one colour.
 */
function addCaps(out: PaintBuilder, region: SlabRegion, top: number, color: Rgb, opacity: number, floor: Rgb | null, run: FillRun | undefined, mayRun: number): number {
  const contour = region.outer.map((p) => new Vector2(p.x, p.z))
  const holes = region.holes.map((hole) => hole.map((p) => new Vector2(p.x, p.z)))
  const points = [contour, ...holes].flat()
  // The rings are clean already, so the triangulator leaves them as they are and its indices are into `points`.
  const faces = ShapeUtils.triangulateShape(contour, holes)
  const upper = out.positions.length / 3
  const cut = run && runBands([region.outer, ...region.holes].flat(), faces, run, mayRun)
  if (cut) {
    cut.points.forEach((p, k) => out.vertex(p.x, top, p.z, 0, 1, 0, rgbOf(cut.colors[k]), opacity))
    for (const [a, b, c] of cut.faces) out.flat(upper + a, upper + b, upper + c, true)
  } else {
    for (const p of points) out.vertex(p.x, top, p.y, 0, 1, 0, color, opacity)
    for (const [a, b, c] of faces) out.flat(upper + a, upper + b, upper + c, true)
  }
  if (floor) {
    const lower = out.positions.length / 3
    for (const p of points) out.vertex(p.x, 0, p.y, 0, -1, 0, floor, opacity)
    for (const [a, b, c] of faces) out.flat(lower + a, lower + b, lower + c, false)
  }
  return cut ? cut.faces.length : 0
}

type StrokeJoin = ArtElement['lineJoin']
type StrokeCap = ArtElement['lineCap']

/**
 * A stroke as a flat ribbon at height `y`, facing up: `width` wide, centred on the line, with the joins and
 * caps of an SVG stroke. From above it covers exactly what the stroke covers.
 */
function addStroke(
  out: PaintBuilder,
  line: readonly Vec2[],
  closed: boolean,
  width: number,
  y: number,
  color: Rgb,
  opacity: number,
  join: StrokeJoin,
  cap: StrokeCap,
): void {
  const points = cleanRing(line)
  const n = points.length
  const h = width / 2
  if (n === 0 || !(h > 0)) return
  const put = (x: number, z: number): number => out.vertex(x, y, z, 0, 1, 0, color, opacity)
  /** A fan around `centre` from the offset (fx, fz), turning through `angle`. */
  const fan = (centre: Vec2, fx: number, fz: number, angle: number): void => {
    const steps = Math.max(1, Math.ceil(Math.abs(angle) / ROUND_STEP))
    const hub = put(centre.x, centre.z)
    let previous = put(centre.x + fx, centre.z + fz)
    for (let s = 1; s <= steps; s++) {
      const t = (angle * s) / steps
      const next = put(centre.x + fx * Math.cos(t) - fz * Math.sin(t), centre.z + fx * Math.sin(t) + fz * Math.cos(t))
      out.flat(hub, previous, next)
      previous = next
    }
  }
  if (n === 1) {
    // A line of no length is a dot, when its caps give it any size at all.
    if (cap === 'round') fan(points[0], h, 0, Math.PI * 2)
    else if (cap === 'square') {
      const p = points[0]
      const corners = [put(p.x - h, p.z - h), put(p.x + h, p.z - h), put(p.x + h, p.z + h), put(p.x - h, p.z + h)]
      out.flat(corners[0], corners[1], corners[2])
      out.flat(corners[0], corners[2], corners[3])
    }
    return
  }
  const loop = closed && n > 2
  const count = loop ? n : n - 1
  const directions: Vec2[] = []
  for (let k = 0; k < count; k++) {
    const a = points[k]
    const b = points[(k + 1) % n]
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    directions.push({ x: (b.x - a.x) / length, z: (b.z - a.z) / length })
  }
  for (let k = 0; k < count; k++) {
    const a = points[k]
    const b = points[(k + 1) % n]
    const d = directions[k]
    // Square caps make the first and last piece half a width longer.
    const back = !loop && k === 0 && cap === 'square' ? h : 0
    const ahead = !loop && k === count - 1 && cap === 'square' ? h : 0
    const sx = -d.z * h
    const sz = d.x * h
    const v0 = put(a.x - d.x * back + sx, a.z - d.z * back + sz)
    const v1 = put(a.x - d.x * back - sx, a.z - d.z * back - sz)
    const v2 = put(b.x + d.x * ahead - sx, b.z + d.z * ahead - sz)
    const v3 = put(b.x + d.x * ahead + sx, b.z + d.z * ahead + sz)
    out.flat(v0, v1, v2)
    out.flat(v0, v2, v3)
  }
  // Joins: the wedge that opens on the outside of every turn.
  for (let k = loop ? 0 : 1; k < (loop ? n : n - 1); k++) {
    const before = directions[(k + count - 1) % count]
    const after = directions[k % count]
    const cross = before.x * after.z - before.z * after.x
    const dot = before.x * after.x + before.z * after.z
    if (Math.abs(cross) < 1e-9 && dot > 0) continue
    const p = points[k]
    const side = cross > 0 ? -1 : 1
    const fx = -before.z * h * side
    const fz = before.x * h * side
    const tx = -after.z * h * side
    const tz = after.x * h * side
    if (join === 'round') {
      fan(p, fx, fz, Math.atan2(cross, dot))
      continue
    }
    const hub = put(p.x, p.z)
    const from = put(p.x + fx, p.z + fz)
    const to = put(p.x + tx, p.z + tz)
    // A mitre longer than four half-widths is cut off, as the SVG default has it.
    if (join === 'miter' && 1 + dot > 1e-6 && 2 / (1 + dot) <= 16) {
      const tip = put(p.x + (fx + tx) / (1 + dot), p.z + (fz + tz) / (1 + dot))
      out.flat(hub, from, tip)
      out.flat(hub, tip, to)
    } else out.flat(hub, from, to)
  }
  if (!loop && cap === 'round') {
    const first = directions[0]
    const last = directions[count - 1]
    fan(points[0], -first.z * h, first.x * h, Math.PI)
    fan(points[n - 1], last.z * h, -last.x * h, Math.PI)
  }
}

/** How every outline and mark of a relief is joined and capped, read off the artwork's elements. */
function strokeStyles(art: Artwork, relief: Relief): { outlines: StrokeJoin[]; marks: Array<{ join: StrokeJoin; cap: StrokeCap }> } {
  // The relief lists filled elements and stroke-only elements in drawing order, leaving out any with nothing
  // to draw. When it left none out the two line up one to one; otherwise strokes fall back to round.
  const filled = art.elements.filter((e) => e.fill !== null)
  const stroked = art.elements.filter((e) => e.fill === null && e.stroke !== null)
  return {
    outlines: relief.layers.map((_, k) => (filled.length === relief.layers.length ? filled[k].lineJoin : 'round')),
    marks: relief.marks.map((_, k) =>
      stroked.length === relief.marks.length ? { join: stroked[k].lineJoin, cap: stroked[k].lineCap } : { join: 'round', cap: 'round' },
    ),
  }
}

function buildArtwork(art: Artwork, size: Size3, fill: Color | undefined): ArtworkParts {
  const relief = buildRelief(art, size, fill)
  const styles = strokeStyles(art, relief)

  // Slabs that stand exactly level are stepped apart in drawing order.
  const level = new Map<number, number>()
  const tops = relief.layers.map((layer) => {
    const key = Math.round(layer.top * 1000)
    const earlier = level.get(key) ?? 0
    level.set(key, earlier + 1)
    return layer.top + earlier * TIE_STEP
  })
  const slabs: Slab[] = relief.layers.map((layer, k) => ({
    top: tops[k],
    opaque: layer.opacity >= 1,
    carries: layer.carries,
    regions: layer.regions.map(slabRegion).filter((r): r is SlabRegion => r !== null),
  }))

  const solid = new PaintBuilder(false)
  const ink = new PaintBuilder(false)
  const glassSlabs = new PaintBuilder(true)
  const glassInk = new PaintBuilder(true)
  // Undersides overlap wherever slabs do: one colour for all of them, so it never matters which is drawn.
  const body = relief.layers.find((layer) => layer.role === 'body') ?? relief.layers[0]
  const floor = body ? rgbOf(body.color) : null
  // The tops that run share what one picture may have of their triangles: each takes its own, in drawing order.
  let mayRun: number = RUN_LIMITS.topTriangles

  relief.layers.forEach((layer, k) => {
    const slab = slabs[k]
    const color = rgbOf(layer.color)
    const out = slab.opaque ? solid : glassSlabs
    for (const region of slab.regions) {
      mayRun -= addCaps(out, region, slab.top, color, layer.opacity, slab.opaque ? floor : null, layer.run, mayRun)
      const carriedBy = glassUnder(slabs, k, region)
      const baseOf = (a: Vec2, b: Vec2) => wallBase(slabs, k, carriedBy, a, b)
      addWalls(out, region.outer, true, slab.top, color, layer.opacity, baseOf)
      for (const hole of region.holes) addWalls(out, hole, false, slab.top, color, layer.opacity, baseOf)
    }
    if (layer.outline) {
      const line = slab.opaque ? ink : glassInk
      const stroke = rgbOf(layer.outline.color)
      for (const region of slab.regions) {
        for (const ring of [region.outer, ...region.holes]) {
          addStroke(line, ring, true, layer.outline.width, slab.top + INK_LIFT, stroke, layer.opacity, styles.outlines[k], 'butt')
        }
      }
    }
  })

  relief.marks.forEach((mark, k) => {
    // A mark lies a little above a slab's top as the relief gives it; it rides up with a slab that was stepped.
    let surface = -Infinity
    let lifted = 0
    relief.layers.forEach((layer, j) => {
      if (layer.top > mark.y + 1e-6 || layer.top < surface - 1e-6) return
      if (layer.top > surface + 1e-6) lifted = 0
      surface = layer.top
      lifted = Math.max(lifted, tops[j] - layer.top)
    })
    const out = mark.opacity >= 1 ? ink : glassInk
    const color = rgbOf(mark.color)
    for (const line of mark.lines) {
      addStroke(out, line.points, line.closed, mark.width, mark.y + lifted, color, mark.opacity, styles.marks[k].join, styles.marks[k].cap)
    }
  })

  // See-through slabs first, then see-through ink: blended in that order, ink ends up on top.
  const glass = new PaintBuilder(true)
  for (const part of [glassSlabs, glassInk]) {
    const first = glass.positions.length / 3
    glass.positions.push(...part.positions)
    glass.normals.push(...part.normals)
    glass.colors.push(...part.colors)
    for (const index of part.indices) glass.indices.push(first + index)
  }

  return {
    solid: solid.toGeometry(),
    ink: ink.isEmpty ? null : ink.toGeometry(),
    glass: glass.isEmpty ? null : glass.toGeometry(),
    height: tops.reduce((highest, top) => Math.max(highest, top), relief.height),
    relief,
  }
}

interface ArtEntry {
  parts: ArtworkParts
  /** Everything in one geometry, made when first asked for. */
  merged: BufferGeometry | null
  holds: number
}

const artCache = new WeakMap<Artwork, Map<string, ArtEntry>>()
const artEntryOf = new WeakMap<ArtworkParts, { entries: Map<string, ArtEntry>; key: string; entry: ArtEntry }>()

function disposeArtEntry(entry: ArtEntry): void {
  entry.parts.solid.dispose()
  entry.parts.ink?.dispose()
  entry.parts.glass?.dispose()
  entry.merged?.dispose()
}

/**
 * Lets the oldest entries that nobody shows go. The entry `inHand` was built this moment and is about to be
 * handed out: it stays. A release trims no further than the entry it `released`: what was asked for after
 * that one may be a view's new look, which the view holds only once it has let the old one go.
 */
function trimArtCache(entries: Map<string, ArtEntry>, { inHand, released }: { inHand?: ArtEntry; released?: ArtEntry }): void {
  for (const [key, entry] of entries) {
    if (entries.size <= ART_CACHE_LIMIT) break
    if (entry.holds === 0 && entry !== inHand) {
      entries.delete(key)
      disposeArtEntry(entry)
    }
    if (entry === released) break
  }
}

function artEntry(art: Artwork, size: Size3, fill: Color | undefined): ArtEntry {
  const rounded = roundSize(size)
  // A repainted artwork is kept with the artwork it was made from, under its paint: one trim for one picture.
  // Whether a top runs from colour to colour is said by the picture (without its runs it is another object), by
  // the fill and by the paint: each tells one entry from another.
  const paint = paintOf(art)
  const key = `${rounded.width}|${rounded.depth}|${rounded.height}|${fill?.toLowerCase() ?? ''}${paint ? `|${paint.key}` : ''}`
  const source = paint?.source ?? art
  let entries = artCache.get(source)
  if (!entries) artCache.set(source, (entries = new Map()))
  let entry = entries.get(key)
  if (entry) {
    // Re-insert so the entry counts as recently used.
    entries.delete(key)
    entries.set(key, entry)
    return entry
  }
  entry = { parts: buildArtwork(art, rounded, fill), merged: null, holds: 0 }
  artEntryOf.set(entry.parts, { entries, key, entry })
  entries.set(key, entry)
  trimArtCache(entries, { inHand: entry })
  return entry
}

/**
 * What a shape made of `art` is drawn from, at a size and with a body colour (omit `fill` to keep the
 * artwork's own). Cached per artwork object, rounded size and colour: the same arguments return the same
 * objects, so shapes that look alike share their geometry. Do not modify or dispose them.
 */
export function artworkParts(art: Artwork, size: Size3, fill?: Color): ArtworkParts {
  return artEntry(art, size, fill).parts
}

/** Keeps cached artwork parts alive while something shows them; pair with `releaseArtworkParts`. Optional, like `retainNodeParts`. */
export function retainArtworkParts(parts: ArtworkParts): void {
  const held = artEntryOf.get(parts)
  if (!held) return
  held.entry.holds++
  // A trim may have let the entry go between its making and this moment (another look of the picture was built
  // in the same render). Held, it is the map's again: its release finds it and the next asker shares it.
  if (!held.entries.has(held.key)) held.entries.set(held.key, held.entry)
}

export function releaseArtworkParts(parts: ArtworkParts): void {
  const held = artEntryOf.get(parts)
  if (!held) return
  held.entry.holds = Math.max(0, held.entry.holds - 1)
  if (held.entry.holds > 0) return
  // An entry whose place another took while the trim had let it go is no longer the map's: no trim would find it.
  if (held.entries.get(held.key) === held.entry) trimArtCache(held.entries, { released: held.entry })
  else disposeArtEntry(held.entry)
}

function mergePainted(geometries: Array<BufferGeometry | null>): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  for (const geometry of geometries) {
    if (!geometry) continue
    const first = positions.length / 3
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const color = geometry.getAttribute('color')
    for (let k = 0; k < position.count; k++) {
      positions.push(position.getX(k), position.getY(k), position.getZ(k))
      normals.push(normal.getX(k), normal.getY(k), normal.getZ(k))
      colors.push(color.getX(k), color.getY(k), color.getZ(k))
    }
    const index = geometry.getIndex()
    if (index) for (let k = 0; k < index.count; k++) indices.push(first + index.getX(k))
  }
  const merged = new BufferGeometry()
  merged.setAttribute('position', new Float32BufferAttribute(positions, 3))
  merged.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  merged.setAttribute('color', new Float32BufferAttribute(colors, 3))
  merged.setIndex(indices)
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}

type ArtNode = Pick<NodeItem, 'kind' | 'size' | 'style' | 'art' | 'artSvg'>

/**
 * A whole artwork shape as ONE geometry in the body's local frame (base at y = 0): slabs, outlines and marks
 * merged, with a `color` attribute (three components, linear) to draw with a material that has `vertexColors`
 * set. Elements with an opacity of their own are included as solid. What the GLB exporter wants.
 * Null when the shape is not made of artwork or its artwork cannot be found. Cached: clone before changing it.
 */
export function artworkGeometry(node: ArtNode): BufferGeometry | null {
  const art = node.kind === 'art' ? artworkFor(node) : null
  if (!art) return null
  const entry = artEntry(art, node.size, node.style.fill)
  entry.merged ??= mergePainted([entry.parts.solid, entry.parts.glass, entry.parts.ink])
  return entry.merged
}

/**
 * How tall a shape stands above its base: its height, or for artwork the height of its relief (the tallest
 * slab stands a few steps above `size.height`).
 */
export function nodeTopHeight(node: ArtNode): number {
  const art = node.kind === 'art' ? artworkFor(node) : null
  return art ? artEntry(art, node.size, node.style.fill).parts.height : node.size.height
}

/**
 * The outlines of a particular shape as seen from above (see `bodyOutlines`). A shape made of artwork has
 * the outline of its artwork, which only the shape knows: prefer this whenever you have the node. A box, a
 * rounded box and a zone whose style says a corner radius have it, round or cut straight.
 */
export function nodeOutlines(node: Footed): Vec2[][] {
  if (node.kind === 'art' && artworkFor(node)) return [nodeFootprint(node)]
  return bodyOutlines(node.kind, node.size.width, node.size.depth, cornerHanded(node.kind, node.size, node.style))
}

/**
 * A plain solid standing on an outline, from the ground up to `height`: closed, facing outward. For things
 * that are hit or measured rather than looked at, such as the pick target of an artwork shape. The caller owns
 * the geometry and must dispose it.
 */
export function footprintSolid(outline: readonly Vec2[], height: number): BufferGeometry {
  const top = Math.max(0.1, Number.isFinite(height) ? height : 0)
  const builders = newBuilders()
  sweep(
    builders,
    {
      contour: prepareContour(outline),
      runs: [straight('fill', [1, 0, 0], [1, 0, top])],
      caps: [bottomCap, { part: 'fill', s: 1, i: 0, y: top, up: true }],
    },
    { width: 1, depth: 1, height: top },
  )
  const geometry = builders.fill.toGeometry()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

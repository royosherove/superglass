import { carriesWhatIsDrawnOnIt } from '../look/iconMode'
import type { Color, Size3, Vec2 } from '../model/types'
import { convexHull, flattenElement, pointInRing, ringArea, toRegions } from './flatten'
import type { Point } from './flatten'
import type { ArtElement, ArtRole, Artwork } from './parse'
import { stillTheMiddle } from './run'
import type { Run } from './run'
import { opened } from './unite'

/**
 * From artwork to geometry, as plain data (no three.js): the layered relief a shape becomes in 3D, and the
 * footprint used for connector anchoring and hit-testing. Everything is in footprint-local coordinates:
 * centred on the origin, x → world X, z → world Z, scaled to the shape's size.
 */

export interface ReliefRegion {
  outer: Vec2[]
  holes: Vec2[][]
}

/** One filled element of the artwork, extruded from the shape's base up to `top`. */
export interface ReliefLayer {
  regions: ReliefRegion[]
  /** Height of the slab's top face above the shape's base. */
  top: number
  color: Color
  /**
   * How the colour of the top runs, at the size of the shape, where it does: the layer is painted in the middle
   * colour of a run along a line. `color` is then that middle, and the colour of the walls.
   */
  run?: Run
  role: ArtRole
  opacity: number
  /** The line that runs along the top edge, when the element is stroked. */
  outline: { color: Color; width: number; join: LineJoin; cap: LineCap } | null
  /** Glass that an icon drawn as an outline made of a surface: what is drawn wholly on it stands on its top. */
  carries?: true
}

export type LineJoin = 'miter' | 'round' | 'bevel'
export type LineCap = 'butt' | 'round' | 'square'

/** A stroke-only element: a fine mark lying on top of whatever it is drawn over. */
export interface ReliefMark {
  lines: Array<{ points: Vec2[]; closed: boolean }>
  /** Height above the shape's base. */
  y: number
  color: Color
  width: number
  opacity: number
  join: LineJoin
  cap: LineCap
}

export interface Relief {
  layers: ReliefLayer[]
  marks: ReliefMark[]
  /** Height of the tallest layer above the shape's base. */
  height: number
}

/** Steps of work for opening the holes that touch the edge of their shape, for one picture: beyond it a wall stands across the rest. */
const OPENING_STEPS = 50_000
/** Marks float this far above the surface they lie on, so they never z-fight with it. */
const MARK_LIFT = 0.6
/** A line is asked what it lies on every this many units along each stretch, and at most this often per stretch. */
const MARK_SAMPLE_EVERY = 6
const MARK_SAMPLES_MAX = 24

/**
 * How an artwork sits in a shape of a given size: scaled evenly until it fits, and centred. A picture is never
 * stretched: a shape that is wider or deeper than its picture's proportions simply has room to spare.
 * `width` and `depth` are the size the picture is drawn at.
 */
export function artFit(art: Artwork, width: number, depth: number): { scale: number; width: number; depth: number } {
  const scale = Math.max(1e-6, Math.min(width / art.width, depth / art.depth))
  return { scale, width: art.width * scale, depth: art.depth * scale }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

/**
 * The run of an element at the size of the shape, its two ends placed as every point of the picture is; nothing
 * where the top is one colour: another colour is painted on the element, or the run is not along a line.
 */
function runAtSize(run: Run, painted: Color, local: (p: Point) => Vec2): Run | undefined {
  if (run.kind !== 'linear' || !stillTheMiddle(painted, run)) return undefined
  const from = local({ x: run.x1, y: run.y1 })
  const to = local({ x: run.x2, y: run.y2 })
  return { kind: 'linear', x1: from.x, y1: from.z, x2: to.x, y2: to.z, stops: run.stops }
}

/**
 * Builds the relief of an artwork for a shape of the given size.
 * `bodyFill` replaces the colour of the body elements (the shape's own fill); omit it to keep the artwork's.
 *
 * Heights: every filled element is a slab standing on the shape's base. The first stands `size.height` tall
 * and each later one a step taller (or by its `data-raise`), so later elements rise out of earlier ones.
 * The steps shrink when there are many, so that a relief never towers over its own base.
 */
export function buildRelief(art: Artwork, size: Size3, bodyFill?: Color): Relief {
  const { scale } = artFit(art, size.width, size.depth)
  const stroke = scale
  const local = (p: Point): Vec2 => ({ x: (p.x - art.width / 2) * scale, z: (p.y - art.depth / 2) * scale })
  const base = Math.max(size.height, 1)

  const filled = art.elements.filter((e) => e.fill !== null)
  const { levels, step } = reliefSteps(art, base)

  const opening = { left: OPENING_STEPS }
  const layers: ReliefLayer[] = []
  /** For each layer, the position of its element in the artwork (what is drawn before what). */
  const drawnAt: number[] = []
  filled.forEach((e, i) => {
    const painted = toRegions(flattenElement(e.tag, e.geometry), e.fillRule)
    // A line round the shape runs across an open door too: there the wall stands under it.
    const regions = (e.stroke === null ? opened(painted, opening) : painted).map((r) => ({
      outer: r.outer.map(local),
      holes: r.holes.map((h) => h.map(local)),
    }))
    if (regions.length === 0) return
    const color = e.role === 'body' && bodyFill ? bodyFill : (e.fill as Color)
    const run = e.run && runAtSize(e.run, color, local)
    layers.push({
      regions,
      top: base + levels[i] * step,
      color,
      ...(run ? { run } : {}),
      role: e.role,
      opacity: e.opacity,
      outline: e.stroke ? { color: e.stroke, width: Math.max(0.5, e.strokeWidth * stroke), join: e.lineJoin, cap: e.lineCap } : null,
      ...(carriesWhatIsDrawnOnIt(e) ? { carries: true as const } : {}),
    })
    drawnAt.push(art.elements.indexOf(e))
  })

  const height = layers.reduce((h, l) => Math.max(h, l.top), base)
  /** The top of the highest slab under a point, among the elements drawn before position `before`. */
  const surfaceAt = (p: Vec2, before: number): number => {
    for (let i = layers.length - 1; i >= 0; i--) {
      if (drawnAt[i] > before) continue
      for (const r of layers[i].regions) {
        const inside =
          pointInRing(r.outer.map((q) => ({ x: q.x, y: q.z })), { x: p.x, y: p.z }) &&
          !r.holes.some((h) => pointInRing(h.map((q) => ({ x: q.x, y: q.z })), { x: p.x, y: p.z }))
        if (inside) return layers[i].top
      }
    }
    return 0
  }

  const marks: ReliefMark[] = []
  art.elements.forEach((e, position) => {
    if (e.fill !== null || e.stroke === null) return
    const lines = flattenElement(e.tag, e.geometry).map((r) => ({ points: r.points.map(local), closed: r.closed }))
    if (lines.length === 0) return
    // A mark lies on the highest surface under any of its points (a line across two levels sits on the upper
    // one), counting only what is drawn before it: an element drawn later covers the mark, as it does in the SVG.
    // Asked along each stretch as well as at its corners: a straight line whose two ends lie off the body (or
    // exactly on its edge) still runs over it, and would otherwise be stood under the slab it crosses.
    let y = 0
    for (const line of lines) {
      const n = line.points.length
      for (let i = 0; i < n; i++) {
        const a = line.points[i]
        y = Math.max(y, surfaceAt(a, position))
        const b = i + 1 < n ? line.points[i + 1] : line.closed ? line.points[0] : null
        if (!b) continue
        const steps = Math.min(MARK_SAMPLES_MAX, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / MARK_SAMPLE_EVERY))
        for (let k = 1; k < steps; k++) {
          const t = k / steps
          y = Math.max(y, surfaceAt({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, position))
        }
      }
    }
    marks.push({
      lines,
      y: y + MARK_LIFT,
      color: e.stroke,
      width: Math.max(0.5, e.strokeWidth * stroke),
      opacity: e.opacity,
      join: e.lineJoin,
      cap: e.lineCap,
    })
  })
  return { layers, marks, height }
}

/** Every filled element in drawing order with its height level: its `data-raise`, or its place among them. */
export function raisedParts(art: Artwork): Array<{ element: ArtElement; level: number }> {
  return art.elements.filter((e) => e.fill !== null).map((element, i) => ({ element, level: element.raise ?? i }))
}

/** The height level of every filled element (in drawing order) and the height of one level, for a base height. */
function reliefSteps(art: Artwork, base: number): { levels: number[]; step: number } {
  const levels = raisedParts(art).map((part) => part.level)
  const maxLevel = Math.max(0, ...levels)
  const step = maxLevel > 0 ? Math.min(clamp(base * 0.16, 2.5, 6), (Math.max(base, 8) * 0.9) / maxLevel) : 0
  return { levels, step }
}

/**
 * How tall an artwork shape stands above its base plane: the top of its tallest slab. A shape's `size.height`
 * is only the height of the first slab; this is what to use for anything that must clear the whole shape
 * (picking, framing, things placed on top). Cheap: no geometry is built.
 */
export function artStandingHeight(art: Artwork, baseHeight: number): number {
  const base = Math.max(baseHeight, 1)
  const { levels, step } = reliefSteps(art, base)
  return base + Math.max(0, ...levels) * step
}

/**
 * The footprint of an artwork at a given size: the outline of everything it draws as seen from its middle,
 * clockwise on screen. Connectors attach to it and the pointer picks by it (the hover and selection marks follow what the picture
 * paints instead: `artOutlines` in src/scene/nodes/artOutline.ts).
 *
 * It follows the picture into its dents (a connector meets a speech bubble on the bubble, not on the air beside
 * its tail) but closes gaps and holes, so a picture made of separate parts still behaves like one solid thing:
 * along every direction from the middle it reaches to the furthest thing drawn that way. When the middle of the
 * frame is not inside the picture at all, it is the convex outline of the picture.
 *
 * The result is remembered: asking again for the same artwork and size returns the same array.
 */
export function artFootprint(art: Artwork, width: number, depth: number): Vec2[] {
  let sizes = scaled.get(art)
  if (!sizes) {
    sizes = new Map()
    scaled.set(art, sizes)
  }
  const key = `${width}x${depth}`
  let outline = sizes.get(key)
  if (!outline) {
    const { scale } = artFit(art, width, depth)
    outline = unitFootprint(art).map((p) => ({ x: (p.x - art.width / 2) * scale, z: (p.y - art.depth / 2) * scale }))
    // A shape being resized asks for a new size on every pointer move: keep the few most recent.
    if (sizes.size >= SCALED_KEPT) sizes.delete(sizes.keys().next().value as string)
    sizes.set(key, outline)
  }
  return outline
}

const SCALED_KEPT = 12
const scaled = new WeakMap<Artwork, Map<string, Vec2[]>>()
const unit = new WeakMap<Artwork, Point[]>()

/** Rays cast from the middle, evenly spread; more are added at the picture's outermost points. */
const RAYS = 180
/** Points of the outline closer than this to the line between their neighbours are dropped (artwork units). */
const SIMPLIFY = 0.2

interface Segment {
  a: Point
  b: Point
  /** Half the width of the line drawn along the segment. */
  grow: number
}

/** The footprint in artwork units (x right, y down, origin at the viewBox corner). */
function unitFootprint(art: Artwork): Point[] {
  const known = unit.get(art)
  if (known) return known

  const segments: Segment[] = []
  const points: Point[] = []
  for (const e of art.elements) {
    const grow = e.stroke ? e.strokeWidth / 2 : 0
    for (const ring of flattenElement(e.tag, e.geometry)) {
      const n = ring.points.length
      for (let i = 0; i < n; i++) {
        const p = ring.points[i]
        points.push(p)
        if (grow > 0) {
          // Account for the stroke's half-width so thick outlines are inside the footprint too.
          points.push({ x: p.x - grow, y: p.y }, { x: p.x + grow, y: p.y }, { x: p.x, y: p.y - grow }, { x: p.x, y: p.y + grow })
        }
        if (i + 1 < n || ring.closed) segments.push({ a: p, b: ring.points[(i + 1) % n], grow })
      }
    }
  }
  const inFrame = (p: Point): Point => ({ x: clamp(p.x, 0, art.width), y: clamp(p.y, 0, art.depth) })
  const hull = convexHull(points)
  let outline: Point[]
  if (hull.length < 3) {
    outline = [
      { x: 0, y: 0 },
      { x: art.width, y: 0 },
      { x: art.width, y: art.depth },
      { x: 0, y: art.depth },
    ]
  } else {
    const centre = { x: art.width / 2, y: art.depth / 2 }
    outline = (pointInRing(hull, centre) ? seenFromMiddle(centre, segments, hull) : hull).map(inFrame)
    if (outline.length < 3 || Math.abs(ringArea(outline)) < 1e-6) outline = hull.map(inFrame)
  }
  unit.set(art, outline)
  return outline
}

/** Where a ray from `o` in direction (ux, uy) last crosses any of the segments (0 when it crosses none). */
function furthestCrossing(o: Point, ux: number, uy: number, segments: readonly Segment[]): number {
  let far = 0
  for (const { a, b, grow } of segments) {
    const ex = b.x - a.x
    const ey = b.y - a.y
    const denom = ux * ey - uy * ex
    if (Math.abs(denom) < 1e-12) continue
    const ax = a.x - o.x
    const ay = a.y - o.y
    const t = (ax * ey - ay * ex) / denom
    if (t <= 0) continue
    const along = (ax * uy - ay * ux) / denom
    if (along < -1e-9 || along > 1 + 1e-9) continue
    if (t + grow > far) far = t + grow
  }
  return far
}

/** The outline of a picture as seen from a point inside it: the furthest thing drawn in every direction. */
function seenFromMiddle(centre: Point, segments: readonly Segment[], hull: readonly Point[]): Point[] {
  const hullSegments: Segment[] = hull.map((a, i) => ({ a, b: hull[(i + 1) % hull.length], grow: 0 }))
  // Straight west, north, east and south are where connectors most often leave: those four points are exact
  // and always kept.
  const COMPASS: Array<[number, number]> = [[-1, 0], [0, -1], [1, 0], [0, 1]]
  const rays: Array<{ angle: number; ux: number; uy: number; exact: boolean }> = []
  for (let i = 0; i < RAYS; i++) {
    const angle = (i / RAYS) * Math.PI * 2 - Math.PI
    const quarter = (i * 4) / RAYS
    if (Number.isInteger(quarter)) rays.push({ angle, ux: COMPASS[quarter][0], uy: COMPASS[quarter][1], exact: true })
    else rays.push({ angle, ux: Math.cos(angle), uy: Math.sin(angle), exact: false })
  }
  // The outermost points (tips of antennae, corners) are where an evenly spread ray is most likely to miss.
  for (const p of hull) {
    const a = Math.atan2(p.y - centre.y, p.x - centre.x)
    for (const angle of [a - 0.012, a, a + 0.012]) rays.push({ angle, ux: Math.cos(angle), uy: Math.sin(angle), exact: false })
  }
  rays.sort((a, b) => a.angle - b.angle || Number(b.exact) - Number(a.exact))
  const out: Point[] = []
  const exact: boolean[] = []
  let last = Number.NaN
  for (const ray of rays) {
    if (ray.angle === last) continue
    last = ray.angle
    // Where nothing is drawn in this direction (between two separate parts), the convex outline closes the gap.
    const hullReach = furthestCrossing(centre, ray.ux, ray.uy, hullSegments)
    const reach = Math.min(furthestCrossing(centre, ray.ux, ray.uy, segments) || hullReach, hullReach || Infinity)
    if (reach > 0) {
      out.push({ x: centre.x + ray.ux * reach, y: centre.y + ray.uy * reach })
      exact.push(ray.exact)
    }
  }
  const tidy = simplifyRing(out, SIMPLIFY, exact)
  // Increasing angle with y down runs clockwise on screen, which is what a footprint is.
  return ringArea(tidy) < 0 ? tidy.reverse() : tidy
}

/**
 * Drops points that add nothing to a closed outline (Douglas-Peucker on the two halves of the ring).
 * Points flagged in `pinned` are always kept.
 */
export function simplifyRing(points: readonly Point[], tolerance: number, pinned: readonly boolean[] = []): Point[] {
  if (points.length <= 8) return [...points]
  const keep = new Uint8Array(points.length)
  const half = Math.floor(points.length / 2)
  keep[0] = keep[half] = 1
  pinned.forEach((flag, i) => {
    if (flag) keep[i] = 1
  })
  const walk = (from: number, to: number): void => {
    const stack: Array<[number, number]> = [[from, to]]
    while (stack.length) {
      const [i, j] = stack.pop() as [number, number]
      const a = points[i]
      const b = points[j % points.length]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const length = Math.hypot(dx, dy)
      let worst = -1
      let worstDistance = tolerance
      for (let k = i + 1; k < j; k++) {
        const p = points[k]
        const d = length < 1e-9 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs(dx * (a.y - p.y) - dy * (a.x - p.x)) / length
        if (d > worstDistance) {
          worstDistance = d
          worst = k
        }
      }
      if (worst >= 0) {
        keep[worst] = 1
        stack.push([i, worst], [worst, j])
      }
    }
  }
  // Each stretch between two kept points is tidied on its own, so a pinned point is never bridged over.
  const fixed: number[] = []
  keep.forEach((flag, i) => {
    if (flag) fixed.push(i)
  })
  fixed.forEach((from, n) => walk(from, n + 1 < fixed.length ? fixed[n + 1] : points.length))
  return points.filter((_, i) => keep[i] === 1)
}

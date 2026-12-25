import { artworkFor } from '../art/registry'
import { artFootprint } from '../art/relief'
import { rotateLocal } from '../model/geometry'
import { answersRadius, cornerHanded } from '../model/radiusWord'
import type { CornerHanded, SaysCorner, SaysRadius } from '../model/radiusWord'
import type { NodeItem, ShapeKind, Vec2 } from '../model/types'

/**
 * 2D footprint outlines for every shape kind: the single source of truth for a shape's silhouette
 * as seen from above. Used by the 3D extrusions, the outline strokes, connector anchoring,
 * hit-testing and the 2D exporters (SVG / PPTX / PDF), so they all agree.
 *
 * All outlines are closed polygons (last point not repeated) in footprint-local coordinates:
 * centred on the origin, unrotated, x → world X, z → world Z (so in the Top view / in SVG: x right, z down).
 * Points run clockwise as seen on screen in the Top view.
 */

const TAU = Math.PI * 2

function ellipsePoints(hw: number, hd: number, segments = 64): Vec2[] {
  const out: Vec2[] = []
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * TAU - Math.PI / 2 // start at north, go clockwise on screen
    out.push({ x: Math.cos(a) * hw, z: Math.sin(a) * hd })
  }
  return out
}

/** A rectangle with round corners, or, where they are `cut`, with a straight chord from where each arc would begin to where it would end. */
function roundedRectPoints(hw: number, hd: number, radius: number, cut = false): Vec2[] {
  const cornerSegments = cut ? 1 : 6
  const r = Math.max(0, Math.min(radius, hw, hd))
  if (r < 0.01) {
    return [
      { x: -hw, z: -hd },
      { x: hw, z: -hd },
      { x: hw, z: hd },
      { x: -hw, z: hd },
    ]
  }
  const out: Vec2[] = []
  // corner centres, each swept through 90° clockwise on screen: nw → ne → se → sw
  const corners: Array<[number, number, number]> = [
    [-hw + r, -hd + r, Math.PI], // nw: from west (180°) to north (270°)
    [hw - r, -hd + r, Math.PI * 1.5], // ne: north to east
    [hw - r, hd - r, 0], // se: east to south
    [-hw + r, hd - r, Math.PI / 2], // sw: south to west
  ]
  for (const [cx, cz, start] of corners) {
    for (let i = 0; i <= cornerSegments; i++) {
      const a = start + (i / cornerSegments) * (Math.PI / 2)
      out.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r })
    }
  }
  return out
}

/** Lobes of the cloud in a unit square (x, z in −1..1, z down): [cx, cz, radius]. */
const CLOUD_LOBES: Array<[number, number, number]> = [
  [-0.45, 0.35, 0.5],
  [0.0, 0.42, 0.55],
  [0.48, 0.32, 0.48],
  [-0.3, -0.3, 0.55],
  [0.25, -0.38, 0.6],
  [0.62, -0.05, 0.38],
  [-0.68, 0.02, 0.32],
]

function cloudPoints(hw: number, hd: number, segments = 120): Vec2[] {
  const out: Vec2[] = []
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * TAU - Math.PI / 2
    const ux = Math.cos(a)
    const uz = Math.sin(a)
    let far = 0.2
    for (const [cx, cz, r] of CLOUD_LOBES) {
      const b = ux * cx + uz * cz
      const disc = r * r - (cx * cx + cz * cz) + b * b
      if (disc >= 0) far = Math.max(far, b + Math.sqrt(disc))
    }
    out.push({ x: ux * far * hw, z: uz * far * hd })
  }
  return out
}

/** The size that corners handed in say: the radius, or the size of the cut. */
function cornerSize(corner: CornerHanded | undefined): number | undefined {
  return typeof corner === 'object' ? corner.size : corner
}

/**
 * Corner radius used for rounded boxes of a given footprint. `drawn` is what the shape's own style answers
 * (`cornerHanded` of model/radiusWord.ts): the kinds that answer the word take its size, at most half their short
 * side, in place of their own. With nothing handed in, and with a cut that says no size, a zone keeps its corner
 * of 14, or a fifth of its short side. Where the corners are cut it is the size of the cut.
 */
export function cornerRadius(kind: ShapeKind, width: number, depth: number, drawn?: CornerHanded): number {
  const m = Math.min(width, depth)
  const size = cornerSize(drawn)
  if (answersRadius(kind) && size !== undefined && size > 0) return Math.min(size, m / 2)
  if (kind === 'roundedBox') return Math.min(16, m * 0.28)
  if (kind === 'zone') return Math.min(14, m * 0.2)
  if (kind === 'note' || kind === 'image') return Math.min(3, m * 0.1)
  return 0
}

/**
 * How much is cut straight off each corner of a shape of this kind and size with these corners handed in. Nothing
 * where none is cut: with a radius or nothing handed in, on a kind that does not answer the word, and where the
 * corner is under a hundredth (a plain box that says no radius has nothing to cut).
 */
export function cutDrawn(kind: ShapeKind, width: number, depth: number, corner?: CornerHanded): number | undefined {
  if (typeof corner !== 'object' || !corner.cut || !answersRadius(kind)) return undefined
  const size = cornerRadius(kind, width, depth, corner)
  return size < 0.01 ? undefined : size
}

/**
 * What the key of a kept outline says of the corners handed in: nothing where none are, the radius where they
 * are round, and that they are cut, with the size, only where a cut is drawn.
 */
export function cornerKeyWord(kind: ShapeKind, width: number, depth: number, corner?: CornerHanded): string {
  const cut = cutDrawn(kind, width, depth, corner)
  if (cut !== undefined) return `cut ${cut}`
  const size = cornerSize(corner)
  return size === undefined ? '' : `${size}`
}

/** How far the top edge of a parallelogram is shifted east relative to its bottom edge. */
export function parallelogramSkew(width: number, depth: number): number {
  return Math.min(depth * 0.4, width * 0.25)
}

/** How far the flat top/bottom edges of the hexagon are inset from its left/right tips. */
export function hexagonInset(width: number, depth: number): number {
  return Math.min(width * 0.25, depth * 0.5)
}

/**
 * Closed footprint polygon for a kind at the given footprint size, in footprint-local coordinates. `drawn` is
 * what the shape's own style answers for its corners (see `cornerRadius`): round by a radius, or cut straight.
 */
export function footprintOutline(kind: ShapeKind, width: number, depth: number, drawn?: CornerHanded): Vec2[] {
  const hw = Math.max(0.5, width / 2)
  const hd = Math.max(0.5, depth / 2)
  switch (kind) {
    case 'box':
    case 'roundedBox':
    case 'zone':
    case 'note':
    case 'image':
      return roundedRectPoints(hw, hd, cornerRadius(kind, width, depth, drawn), cutDrawn(kind, width, depth, drawn) !== undefined)
    case 'diamond':
      return [
        { x: 0, z: -hd },
        { x: hw, z: 0 },
        { x: 0, z: hd },
        { x: -hw, z: 0 },
      ]
    case 'ellipse':
    case 'cylinder':
    case 'actor':
      return ellipsePoints(hw, hd)
    case 'hexagon': {
      const inset = hexagonInset(width, depth)
      return [
        { x: -hw + inset, z: -hd },
        { x: hw - inset, z: -hd },
        { x: hw, z: 0 },
        { x: hw - inset, z: hd },
        { x: -hw + inset, z: hd },
        { x: -hw, z: 0 },
      ]
    }
    case 'parallelogram': {
      const s = parallelogramSkew(width, depth)
      return [
        { x: -hw + s, z: -hd },
        { x: hw, z: -hd },
        { x: hw - s, z: hd },
        { x: -hw, z: hd },
      ]
    }
    case 'cloud':
      return cloudPoints(hw, hd)
    case 'pipe':
    case 'person':
    case 'text':
    default:
      return roundedRectPoints(hw, hd, 0)
  }
}

/**
 * A shape as far as its footprint goes. Of its style the corners alone are read (their radius, and whether they
 * are cut): a shape handed in without its style has the corners of its kind, which is all that a shape made of
 * artwork has.
 */
export type Footed = Pick<NodeItem, 'kind' | 'size' | 'art' | 'artSvg'> & { style?: SaysRadius & SaysCorner }

/**
 * The footprint outline of a particular shape, in footprint-local coordinates.
 * Prefer this over `footprintOutline(kind, …)` whenever you have the node: a shape made of artwork (kind 'art')
 * has the outline of its artwork, which only the node knows.
 */
export function nodeFootprint(node: Footed): Vec2[] {
  if (node.kind === 'art') {
    const art = artworkFor(node)
    if (art) return artFootprint(art, node.size.width, node.size.depth)
  }
  return footprintOutline(node.kind, node.size.width, node.size.depth, cornerHanded(node.kind, node.size, node.style))
}

/**
 * The outline of a shape as it stands on the stage: its footprint turned by its rotation about its centre, x to
 * the east and z to the south of the stage. The sides of a connector's end are sides of the stage (north is the
 * top of the page), so the router, the handles, the dots and the exporters ask `sideAnchor` of THIS outline: a
 * turn of the shape changes where its outline is met and never the side an end is on. For a shape that is not
 * rotated it is `footprint` itself, which a caller that keeps its own may hand in.
 */
export function standingOutline(node: NodeItem, footprint: readonly Vec2[] = nodeFootprint(node)): readonly Vec2[] {
  return node.rotation ? footprint.map((p) => rotateLocal(node, p.x, p.z)) : footprint
}

/** SVG path data (`M … L … Z`) for a closed polygon; x → x, z → y. */
export function outlineToPath(points: readonly Vec2[], precision = 2): string {
  if (points.length === 0) return ''
  const f = (n: number) => Number(n.toFixed(precision)).toString()
  return `M ${points.map((p) => `${f(p.x)} ${f(p.z)}`).join(' L ')} Z`
}

/** SVG path data for a kind's footprint, centred on the origin. */
export function footprintPath(kind: ShapeKind, width: number, depth: number): string {
  return outlineToPath(footprintOutline(kind, width, depth))
}

/**
 * The point where a ray from the footprint centre in direction (dx, dz) leaves the outline.
 * Falls back to the centre for a zero direction.
 */
export function outlineExit(outline: readonly Vec2[], dx: number, dz: number): Vec2 {
  const len = Math.hypot(dx, dz)
  if (len < 1e-9 || outline.length < 3) return { x: 0, z: 0 }
  const ux = dx / len
  const uz = dz / len
  let best = 0
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const denom = ux * ez - uz * ex
    if (Math.abs(denom) < 1e-12) continue
    // Solve t·u = a + s·e
    const t = (a.x * ez - a.z * ex) / denom
    const s = (a.x * uz - a.z * ux) / denom
    if (t > 0 && s >= -1e-9 && s <= 1 + 1e-9) best = Math.max(best, t)
  }
  return { x: ux * best, z: uz * best }
}

/** The four sides a connector can be attached to by hand (the other values of `AnchorSide` are automatic or vertical). */
export type CompassSide = 'n' | 's' | 'e' | 'w'

export function isCompassSide(side: unknown): side is CompassSide {
  return side === 'n' || side === 's' || side === 'e' || side === 'w'
}

/** An end's position along its side, held to -1 … 1 (0 for anything that is not a number). */
export function clampOffset(offset: unknown): number {
  return typeof offset === 'number' && Number.isFinite(offset) ? Math.max(-1, Math.min(1, offset)) : 0
}

interface Bounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

function outlineBounds(outline: readonly Vec2[]): Bounds {
  const b: Bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (const p of outline) {
    b.minX = Math.min(b.minX, p.x)
    b.maxX = Math.max(b.maxX, p.x)
    b.minZ = Math.min(b.minZ, p.z)
    b.maxZ = Math.max(b.maxZ, p.z)
  }
  return b
}

/** Where the line `across = at` (x for the n and s sides, z for e and w) first meets the outline coming in from `side`. */
function firstMet(outline: readonly Vec2[], side: CompassSide, at: number): Vec2 | null {
  const vertical = side === 'n' || side === 's'
  const wantSmall = side === 'n' || side === 'w'
  let best: number | null = null
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const a0 = vertical ? a.x : a.z
    const b0 = vertical ? b.x : b.z
    if ((a0 < at && b0 < at) || (a0 > at && b0 > at)) continue
    const a1 = vertical ? a.z : a.x
    const b1 = vertical ? b.z : b.x
    if (a0 === b0) {
      // An edge lying on the line itself: its end that is furthest out counts.
      for (const v of [a1, b1]) if (best === null || (wantSmall ? v < best : v > best)) best = v
      continue
    }
    const v = a1 + ((at - a0) / (b0 - a0)) * (b1 - a1)
    if (best === null || (wantSmall ? v < best : v > best)) best = v
  }
  if (best === null) return null
  return vertical ? { x: at, z: best } : { x: best, z: at }
}

/**
 * The point where a connector attaches on one side of an outline, `offset` (-1 … 1) along that side, in
 * footprint-local coordinates: the single source of truth for the router, the handles that drag an end along
 * a shape's edge, the connection dots and the exporters.
 *
 * The side runs between the outline's extremes (west to east on n and s, north to south on e and w); 0 is the
 * line through the shape's centre. The point is where a line coming straight in from that side at that
 * position first meets the outline, so on a diamond it lies on the slanted edge and on artwork on the picture.
 * With offset 0 it is the same point as `outlineExit` straight out of the centre.
 */
export function sideAnchor(outline: readonly Vec2[], side: CompassSide, offset = 0): Vec2 {
  if (outline.length < 3) return { x: 0, z: 0 }
  const o = clampOffset(offset)
  const b = outlineBounds(outline)
  const vertical = side === 'n' || side === 's'
  const lo = vertical ? b.minX : b.minZ
  const hi = vertical ? b.maxX : b.maxZ
  // From the centre line out to the extreme on that half; a hair short of the very end, where a line coming in
  // would only graze a corner.
  const reach = o >= 0 ? Math.max(0, hi) : Math.max(0, -lo)
  const at = o * reach * SIDE_REACH
  const met = firstMet(outline, side, at) ?? firstMet(outline, side, 0)
  if (met) return met
  return outlineExit(outline, side === 'e' ? 1 : side === 'w' ? -1 : 0, side === 's' ? 1 : side === 'n' ? -1 : 0)
}

/** An end at offset 1 sits this fraction of the way to the very end of its side. */
const SIDE_REACH = 0.98

export interface NearestAnchor {
  side: CompassSide
  /** -1 … 1 along that side. */
  offset: number
  /** The attachment point, in footprint-local coordinates. */
  point: Vec2
  /** How far the asked-for point is from it. */
  distance: number
}

/** The attachment point of one given side that is nearest to `p`: what `nearestAnchor` weighs for each side. */
export function anchorOnSide(outline: readonly Vec2[], side: CompassSide, p: Vec2): NearestAnchor {
  const alongSide = side === 'n' || side === 's'
  const along = alongSide ? p.x : p.z
  // The far end of that half of the side, as `sideAnchor` places it: positions along the side run evenly up to it.
  const end = sideAnchor(outline, side, along >= 0 ? 1 : -1)
  const reach = Math.abs(alongSide ? end.x : end.z)
  const offset = reach > 1e-9 ? clampOffset(along / reach) : 0
  const point = sideAnchor(outline, side, offset)
  return { side, offset, point, distance: Math.hypot(p.x - point.x, p.z - point.z) }
}

/**
 * The side, and the position along it, whose attachment point is nearest to `p` (footprint-local): what an
 * end dragged along a shape's edge snaps to. The inverse of `sideAnchor`.
 */
export function nearestAnchor(outline: readonly Vec2[], p: Vec2): NearestAnchor {
  const b = outlineBounds(outline)
  let best: NearestAnchor | null = null
  for (const side of ['n', 'e', 's', 'w'] as const) {
    const vertical = side === 'n' || side === 's'
    const along = vertical ? p.x : p.z
    const lo = vertical ? b.minX : b.minZ
    const hi = vertical ? b.maxX : b.maxZ
    const reach = (along >= 0 ? Math.max(0, hi) : Math.max(0, -lo)) * SIDE_REACH
    const offset = reach > 1e-9 ? clampOffset(along / reach) : 0
    const point = sideAnchor(outline, side, offset)
    const distance = Math.hypot(p.x - point.x, p.z - point.z)
    if (!best || distance < best.distance) best = { side, offset, point, distance }
  }
  return best as NearestAnchor
}

/** Even-odd point-in-polygon test in footprint-local coordinates. */
export function pointInOutline(outline: readonly Vec2[], p: Vec2): boolean {
  let inside = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i]
    const b = outline[j]
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

export interface PersonIcon {
  /** Head circle. */
  head: { cx: number; cz: number; r: number }
  /** Shoulders: a closed polygon (a dome with a flat base). */
  body: Vec2[]
}

/**
 * The classic "person" pictogram (head + shoulders) fitted into a footprint, in footprint-local coordinates.
 * Shared by the 3D person shape and the 2D exporters.
 */
export function personIcon(width: number, depth: number): PersonIcon {
  const hw = width / 2
  const hd = depth / 2
  const r = Math.min(hw * 0.5, depth * 0.24)
  const head = { cx: 0, cz: -hd + r, r }
  const top = head.cz + r + depth * 0.06
  const bottom = hd
  const bw = hw * 0.98
  const domeH = Math.max(1, bottom - top)
  const body: Vec2[] = []
  const segments = 24
  // dome from west base, over the top, to east base (clockwise on screen), then closed by the flat base
  for (let i = 0; i <= segments; i++) {
    const a = Math.PI + (i / segments) * Math.PI
    body.push({ x: Math.cos(a) * bw, z: bottom + Math.sin(a) * domeH })
  }
  return { head, body }
}

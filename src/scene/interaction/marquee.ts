import type { ID } from '../../model/types'

/**
 * Screen-space geometry for the marquee: which shapes and connectors a dragged rectangle catches.
 * Pure 2D maths on already-projected points, so it works the same in the 2D view and at any 3D camera angle.
 */

export interface ScreenPoint {
  x: number
  y: number
}

export interface ScreenRect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function rectFromPoints(a: ScreenPoint, b: ScreenPoint): ScreenRect {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) }
}

export function pointInRect(p: ScreenPoint, r: ScreenRect): boolean {
  return p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY
}

function cross(o: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

/**
 * Convex hull of a set of points (Andrew's monotone chain), without collinear points.
 * A shape's silhouette on screen is the hull of its projected box corners.
 */
export function convexHull(points: readonly ScreenPoint[]): ScreenPoint[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const unique = sorted.filter((p, i) => i === 0 || p.x !== sorted[i - 1].x || p.y !== sorted[i - 1].y)
  if (unique.length < 3) return unique
  const lower: ScreenPoint[] = []
  for (const p of unique) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: ScreenPoint[] = []
  for (let i = unique.length - 1; i >= 0; i--) {
    const p = unique[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return [...lower, ...upper]
}

function boundsOf(poly: readonly ScreenPoint[]): ScreenRect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of poly) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { minX, minY, maxX, maxY }
}

/** True when a convex polygon (or a lone point / segment) and a rectangle overlap or touch. */
export function polygonIntersectsRect(poly: readonly ScreenPoint[], rect: ScreenRect): boolean {
  if (poly.length === 0) return false
  const b = boundsOf(poly)
  if (b.minX > rect.maxX || b.maxX < rect.minX || b.minY > rect.maxY || b.maxY < rect.minY) return false
  if (poly.length === 1) return true
  // Separating-axis test. The rectangle's own axes are the bounds check above; what is left is each polygon edge.
  const corners: ScreenPoint[] = [
    { x: rect.minX, y: rect.minY },
    { x: rect.maxX, y: rect.minY },
    { x: rect.maxX, y: rect.maxY },
    { x: rect.minX, y: rect.maxY },
  ]
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const c = poly[(i + 1) % poly.length]
    const nx = c.y - a.y
    const ny = a.x - c.x
    if (nx === 0 && ny === 0) continue
    let polyMin = Infinity
    let polyMax = -Infinity
    for (const p of poly) {
      const d = p.x * nx + p.y * ny
      polyMin = Math.min(polyMin, d)
      polyMax = Math.max(polyMax, d)
    }
    let rectMin = Infinity
    let rectMax = -Infinity
    for (const p of corners) {
      const d = p.x * nx + p.y * ny
      rectMin = Math.min(rectMin, d)
      rectMax = Math.max(rectMax, d)
    }
    if (polyMin > rectMax || polyMax < rectMin) return false
  }
  return true
}

export function rectContainsPolygon(rect: ScreenRect, poly: readonly ScreenPoint[]): boolean {
  return poly.length > 0 && poly.every((p) => pointInRect(p, rect))
}

function distanceToSegment(p: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

/** Distance from a point to a convex polygon given by its hull; 0 when the point is inside it. */
export function distanceToPolygon(p: ScreenPoint, hull: readonly ScreenPoint[]): number {
  if (hull.length === 0) return Infinity
  if (hull.length === 1) return Math.hypot(p.x - hull[0].x, p.y - hull[0].y)
  let inside = hull.length >= 3
  let sign = 0
  let nearest = Infinity
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]
    const b = hull[(i + 1) % hull.length]
    nearest = Math.min(nearest, distanceToSegment(p, a, b))
    const side = Math.sign(cross(a, b, p))
    if (side !== 0) {
      if (sign === 0) sign = side
      else if (side !== sign) inside = false
    }
  }
  return inside ? 0 : nearest
}

/** A shape as the marquee sees it. */
export interface MarqueeShape {
  id: ID
  /** Hull of the shape's projected bounds, in the same pixel space as the marquee rectangle. */
  hull: ScreenPoint[]
  /**
   * True for containers (zones): they count only when the rectangle surrounds them completely, so that dragging
   * a marquee over the shapes inside a zone does not pick up the zone as well.
   */
  enclose: boolean
}

/** A connector as the marquee sees it: caught when its label point is inside the rectangle. */
export interface MarqueeConnector {
  id: ID
  at: ScreenPoint
}

export function marqueeHits(
  shapes: readonly MarqueeShape[],
  connectors: readonly MarqueeConnector[],
  rect: ScreenRect,
): { nodeIds: ID[]; edgeIds: ID[] } {
  const nodeIds = shapes
    .filter((s) => (s.enclose ? rectContainsPolygon(rect, s.hull) : polygonIntersectsRect(s.hull, rect)))
    .map((s) => s.id)
  const edgeIds = connectors.filter((c) => pointInRect(c.at, rect)).map((c) => c.id)
  return { nodeIds, edgeIds }
}

/** Order-insensitive comparison of two id lists (selections are sets). */
export function sameIds(a: readonly ID[], b: readonly ID[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a)
  return b.every((id) => set.has(id))
}

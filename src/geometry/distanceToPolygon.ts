interface Point {
  x: number
  y: number
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

/** Distance from a point to a convex polygon given by its hull; 0 when the point is inside it. */
export function distanceToPolygon(p: Point, hull: readonly Point[]): number {
  if (hull.length === 0) return Infinity
  if (hull.length === 1) return Math.hypot(p.x - hull[0].x, p.y - hull[0].y)
  let inside = hull.length >= 3
  let sign = 0
  let nearest = Infinity
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]
    const b = hull[(i + 1) % hull.length]
    nearest = Math.min(nearest, distanceToSegment(p, a, b))
    const side = Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x))
    if (side !== 0) {
      if (sign === 0) sign = side
      else if (side !== sign) inside = false
    }
  }
  return inside ? 0 : nearest
}

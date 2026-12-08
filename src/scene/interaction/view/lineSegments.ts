/**
 * Turns a polyline given as flat x, y, z triples into the independent segments a wide line is drawn from:
 * x1 y1 z1 x2 y2 z2 for each. `closed` adds the segment from the last point back to the first.
 */
export function segmentsOf(points: readonly number[], closed: boolean): Float32Array {
  const count = Math.floor(points.length / 3)
  const segments = Math.max(0, closed && count > 2 ? count : count - 1)
  const out = new Float32Array(segments * 6)
  for (let i = 0; i < segments; i++) {
    const a = i * 3
    const b = ((i + 1) % count) * 3
    out.set([points[a], points[a + 1], points[a + 2], points[b], points[b + 1], points[b + 2]], i * 6)
  }
  return out
}

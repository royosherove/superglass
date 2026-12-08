import type { Relief } from '../../art/relief'
import type { Vec2 } from '../../model/types'

/**
 * The outlines of what a picture paints, for the marks drawn round a hovered or selected shape made of
 * artwork: one closed loop round every separate part of it.
 *
 * The footprint of such a shape (`nodeFootprint`) is the picture as seen from its middle, with every gap
 * closed: right for anchoring connectors and for picking, but traced as a line it shoots out across empty
 * stage to anything that stands apart from the body, such as the small bubbles trailing off a thought bubble.
 * The marks follow the paint instead: the bubble gets a loop, and each small bubble its own.
 *
 * Parts of a picture overlap, touch and run into each other in every way an artist can think of, so the
 * outline is not worked out from the elements one by one: everything the picture paints (its filled elements,
 * the lines along their edges and its fine marks, each as wide as it is drawn) is laid down on a fine grid,
 * and the edge of what is covered is followed round. Holes are closed, as a footprint closes them.
 *
 * Pure: no three.js, no DOM. Remembered per relief, which is itself shared by every shape that looks the same.
 */

/** The longer side of the picture is this many grid cells: a cell is a few tenths of a unit on a picture of ordinary size. */
const GRID = 320
/** Empty cells kept round the picture, so that every outline closes. */
const MARGIN = 3
/** A part smaller than this many cells is a speck of the grid, not a part of the picture. */
const SPECK = 6
/** Points nearer than this many cells to the line between their neighbours are dropped. */
const TIDY = 0.3

const known = new WeakMap<Relief, Vec2[][]>()

/**
 * The outlines of the separate parts of a picture, in footprint-local units, each clockwise on screen like a
 * footprint, the largest first. Empty when the picture paints nothing: draw its footprint then.
 */
export function artOutlines(relief: Relief): Vec2[][] {
  let outlines = known.get(relief)
  if (!outlines) {
    outlines = traceOutlines(relief)
    known.set(relief, outlines)
  }
  return outlines
}

/**
 * The outlines of a picture when they have been traced already, and undefined when they have not: this traces
 * nothing. For whoever cannot wait the few milliseconds a picture takes (see traceAhead.ts).
 */
export function outlinesKnown(relief: Relief): Vec2[][] | undefined {
  return known.get(relief)
}

interface Stroke {
  points: readonly Vec2[]
  closed: boolean
  /** Half the width of the line. */
  reach: number
}

function traceOutlines(relief: Relief): Vec2[][] {
  const fills: Vec2[][] = []
  const strokes: Stroke[] = []
  for (const layer of relief.layers) {
    for (const region of layer.regions) {
      if (region.outer.length < 3) continue
      fills.push(region.outer)
      if (layer.outline) strokes.push({ points: region.outer, closed: true, reach: layer.outline.width / 2 })
    }
  }
  for (const mark of relief.marks) {
    for (const line of mark.lines) if (line.points.length > 0) strokes.push({ points: line.points, closed: line.closed, reach: mark.width / 2 })
  }

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  const cover = (points: readonly Vec2[], reach: number): void => {
    for (const p of points) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue
      minX = Math.min(minX, p.x - reach)
      maxX = Math.max(maxX, p.x + reach)
      minZ = Math.min(minZ, p.z - reach)
      maxZ = Math.max(maxZ, p.z + reach)
    }
  }
  for (const ring of fills) cover(ring, 0)
  for (const stroke of strokes) cover(stroke.points, stroke.reach)
  const span = Math.max(maxX - minX, maxZ - minZ)
  if (!(span > 0)) return []

  // The grid: values at its points, one cell apart, with empty points all round.
  const cell = span / GRID
  const x0 = minX - MARGIN * cell
  const z0 = minZ - MARGIN * cell
  const columns = Math.ceil((maxX - minX) / cell) + 2 * MARGIN + 1
  const rows = Math.ceil((maxZ - minZ) / cell) + 2 * MARGIN + 1
  const painted = new Uint8Array(columns * rows)

  for (const ring of fills) fillRing(painted, columns, rows, x0, z0, cell, ring)
  for (const stroke of strokes) if (stroke.reach > 0) layStroke(painted, columns, rows, x0, z0, cell, stroke)

  const outlines: Array<{ ring: Vec2[]; area: number }> = []
  for (const loop of followEdges(painted, columns, rows)) {
    const area = ringArea(loop)
    // Clockwise is the outside of a part. The other way round is a hole in one: closed, as a footprint closes it.
    if (area < SPECK) continue
    const ring = tidy(smooth(loop), TIDY).map((p) => ({ x: x0 + p.x * cell, z: z0 + p.z * cell }))
    if (ring.length >= 3) outlines.push({ ring, area })
  }
  return outlines.sort((a, b) => b.area - a.area).map((o) => o.ring)
}

/** Marks the grid points inside a closed ring. */
function fillRing(painted: Uint8Array, columns: number, rows: number, x0: number, z0: number, cell: number, ring: readonly Vec2[]): void {
  let top = Infinity
  let bottom = -Infinity
  for (const p of ring) {
    top = Math.min(top, p.z)
    bottom = Math.max(bottom, p.z)
  }
  const first = Math.max(0, Math.ceil((top - z0) / cell))
  const last = Math.min(rows - 1, Math.floor((bottom - z0) / cell))
  const crossings: number[] = []
  for (let row = first; row <= last; row++) {
    const z = z0 + row * cell
    crossings.length = 0
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k]
      const b = ring[(k + 1) % ring.length]
      if (a.z > z !== b.z > z) crossings.push(a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x))
    }
    crossings.sort((a, b) => a - b)
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil((crossings[k] - x0) / cell))
      const to = Math.min(columns - 1, Math.floor((crossings[k + 1] - x0) / cell))
      for (let column = from; column <= to; column++) painted[row * columns + column] = 1
    }
  }
}

/** Marks the grid points a line covers: those within half its width of it, round its ends and corners too. */
function layStroke(painted: Uint8Array, columns: number, rows: number, x0: number, z0: number, cell: number, stroke: Stroke): void {
  const { points, closed, reach } = stroke
  const count = points.length
  const sides = count === 1 ? 1 : closed ? count : count - 1
  for (let k = 0; k < sides; k++) {
    const a = points[k]
    const b = points[(k + 1) % count]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const along = dx * dx + dz * dz
    const fromColumn = Math.max(0, Math.ceil((Math.min(a.x, b.x) - reach - x0) / cell))
    const toColumn = Math.min(columns - 1, Math.floor((Math.max(a.x, b.x) + reach - x0) / cell))
    const fromRow = Math.max(0, Math.ceil((Math.min(a.z, b.z) - reach - z0) / cell))
    const toRow = Math.min(rows - 1, Math.floor((Math.max(a.z, b.z) + reach - z0) / cell))
    for (let row = fromRow; row <= toRow; row++) {
      const pz = z0 + row * cell - a.z
      for (let column = fromColumn; column <= toColumn; column++) {
        const px = x0 + column * cell - a.x
        const t = along > 0 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / along)) : 0
        const ox = px - dx * t
        const oz = pz - dz * t
        if (ox * ox + oz * oz <= reach * reach) painted[row * columns + column] = 1
      }
    }
  }
}

/**
 * Where the edge of what is painted crosses each square of four neighbouring grid points: from which side of
 * the square to which, as pairs of (top 0, right 1, bottom 2, left 3), with the paint on the right-hand side
 * of the way it runs, so that it goes clockwise round a part and the other way round a hole. Indexed by which
 * of the four points are painted (top-left 1, top-right 2, bottom-right 4, bottom-left 8). Two parts that
 * touch only corner to corner stay two parts.
 */
const CROSSINGS: ReadonlyArray<readonly number[]> = [
  [],
  [0, 3],
  [1, 0],
  [1, 3],
  [2, 1],
  [0, 3, 2, 1],
  [2, 0],
  [2, 3],
  [3, 2],
  [0, 2],
  [1, 0, 3, 2],
  [1, 2],
  [3, 1],
  [0, 1],
  [3, 0],
  [],
]

/** The closed lines along the edge of what is painted, in grid units, through the middles of the grid's sides. */
function followEdges(painted: Uint8Array, columns: number, rows: number): Vec2[][] {
  // A side of the grid is named by the point at its west or north end: twice that for the side going east,
  // one more for the side going south.
  const next = new Int32Array(columns * rows * 2).fill(-1)
  const sideOf = (column: number, row: number, side: number): number =>
    side === 0
      ? (row * columns + column) * 2
      : side === 1
        ? (row * columns + column + 1) * 2 + 1
        : side === 2
          ? ((row + 1) * columns + column) * 2
          : (row * columns + column) * 2 + 1
  for (let row = 0; row + 1 < rows; row++) {
    for (let column = 0; column + 1 < columns; column++) {
      const at = row * columns + column
      const which = painted[at] | (painted[at + 1] << 1) | (painted[at + columns + 1] << 2) | (painted[at + columns] << 3)
      const crossing = CROSSINGS[which]
      for (let k = 0; k < crossing.length; k += 2) next[sideOf(column, row, crossing[k])] = sideOf(column, row, crossing[k + 1])
    }
  }
  const middle = (side: number): Vec2 => {
    const point = side >> 1
    const column = point % columns
    const row = (point - column) / columns
    return side & 1 ? { x: column, z: row + 0.5 } : { x: column + 0.5, z: row }
  }
  const loops: Vec2[][] = []
  for (let start = 0; start < next.length; start++) {
    if (next[start] < 0) continue
    const loop: Vec2[] = []
    let side = start
    while (side >= 0 && next[side] >= 0) {
      loop.push(middle(side))
      const onward = next[side]
      next[side] = -1
      side = onward
    }
    if (loop.length >= 3) loops.push(loop)
  }
  return loops
}

/** Shoelace in (x, z): positive for a ring that runs clockwise on screen. */
function ringArea(ring: readonly Vec2[]): number {
  let sum = 0
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k]
    const b = ring[(k + 1) % ring.length]
    sum += a.x * b.z - b.x * a.z
  }
  return sum / 2
}

/**
 * Evens out the steps of the grid: every point becomes the weighted middle of itself and its two neighbours
 * on either side. A slanted edge comes out straight, a curve round, and a corner is rounded by about a cell.
 */
function smooth(ring: readonly Vec2[]): Vec2[] {
  const n = ring.length
  if (n < 5) return ring.slice()
  const out: Vec2[] = []
  for (let k = 0; k < n; k++) {
    const a = ring[(k + n - 2) % n]
    const b = ring[(k + n - 1) % n]
    const c = ring[k]
    const d = ring[(k + 1) % n]
    const e = ring[(k + 2) % n]
    out.push({ x: (a.x + 2 * b.x + 3 * c.x + 2 * d.x + e.x) / 9, z: (a.z + 2 * b.z + 3 * c.z + 2 * d.z + e.z) / 9 })
  }
  return out
}

/** Drops the points of a closed ring that lie within `tolerance` of the line between the points kept. */
function tidy(ring: readonly Vec2[], tolerance: number): Vec2[] {
  const n = ring.length
  if (n <= 8) return ring.slice()
  // Two points that are certainly kept: the first, and the one furthest from it.
  let far = 0
  let most = -1
  for (let k = 1; k < n; k++) {
    const d = Math.hypot(ring[k].x - ring[0].x, ring[k].z - ring[0].z)
    if (d > most) {
      most = d
      far = k
    }
  }
  const keep = new Uint8Array(n + 1)
  keep[0] = keep[far] = keep[n] = 1
  const at = (k: number): Vec2 => ring[k % n]
  const stack: Array<[number, number]> = [
    [0, far],
    [far, n],
  ]
  while (stack.length > 0) {
    const [from, to] = stack.pop() as [number, number]
    const a = at(from)
    const b = at(to)
    const dx = b.x - a.x
    const dz = b.z - a.z
    const length = Math.hypot(dx, dz)
    let worst = -1
    let worstDistance = tolerance
    for (let k = from + 1; k < to; k++) {
      const p = at(k)
      const d = length < 1e-9 ? Math.hypot(p.x - a.x, p.z - a.z) : Math.abs(dx * (a.z - p.z) - dz * (a.x - p.x)) / length
      if (d > worstDistance) {
        worstDistance = d
        worst = k
      }
    }
    if (worst >= 0) {
      keep[worst] = 1
      stack.push([from, worst], [worst, to])
    }
  }
  const out: Vec2[] = []
  for (let k = 0; k < n; k++) if (keep[k]) out.push(ring[k])
  return out
}

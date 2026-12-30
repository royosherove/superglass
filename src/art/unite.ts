/**
 * WHERE RINGS PAINT, AS RINGS THAT NEVER CROSS: whatever rings are handed in, crossing themselves and each other,
 * touching at an edge or lying on one another, what they paint by a fill rule of SVG comes back as rings that do
 * none of it. Each runs with the paint on its left where x goes right and y goes up (`ringArea` is positive for an
 * outer ring and negative for a hole).
 *
 * The corners are laid on a fine grid, the edges are cut wherever they meet, and an edge stays where the rings go
 * round one side of it so often that it is painted and round the other so that it is not.
 *
 * SAFETY. The rings may be hostile. Every edge, every cut and every edge that is held against another draws on
 * `work`, and rings with more edges or cuts than `MOST_EDGES` are not united.
 */
import { ringArea, toRegions } from './flatten'
import type { Point, Region } from './flatten'

export interface How {
  /** What is painted: where the rings go round at all, where they go round an odd number of times, or where they go round more often one way than the other. */
  rule: 'nonzero' | 'evenodd' | 'positive'
  /** How far apart the places are that a corner may have: another grid is tried where the edges do not close on the one before. */
  grids: readonly number[]
  /** A ring of a smaller area than this is left out: the rounding made it. */
  least: number
  /** Answers `APART` where the rings neither cross nor touch: they paint what they are. With `others`, a ring that meets itself alone is let be too. */
  whereTheyMeet?: true | 'others'
}

export const APART = 'apart'

/** Edges of one drawing, before they are cut and by the cuts. */
const MOST_EDGES = 6000
/** Edges held against each other, or against a point, for one step of the work of a batch. */
const HELD_A_STEP = 50
/** Steps for an edge as it is laid, and for each place where two are cut. */
const EDGE_LAID = 3
const EDGE_CUT = 6
/** Said of rings whose edges are too many, or cost more than is left: no other grid makes them fewer. */
const TOO_MANY = 'too many'

const PAINTED: Record<How['rule'], (times: number) => boolean> = {
  nonzero: (times) => times !== 0,
  evenodd: (times) => times % 2 !== 0,
  positive: (times) => times > 0,
}

/** What the rings paint, as rings; null where that is too much to work out. */
export function united(rings: readonly (readonly Point[])[], how: How & { whereTheyMeet: true | 'others' }, work: { left: number }): Point[][] | typeof APART | null
export function united(rings: readonly (readonly Point[])[], how: How, work: { left: number }): Point[][] | null
export function united(rings: readonly (readonly Point[])[], how: How, work: { left: number }): Point[][] | typeof APART | null {
  for (const grid of how.grids) {
    const found = onGrid(rings, grid, how, work)
    if (found === TOO_MANY) return null
    if (found) return found === APART ? APART : found.filter((ring) => Math.abs(ringArea(ring)) > how.least)
  }
  return null
}

/** How fine the places are that a corner of a painted shape may have where it is united, as shares of a side of the picture. */
const SHARES = [1 / 40_000, 1 / 29_000]

/** How the rings of a painted shape are united where they cross or touch: `side` is the longer side of what they are part of. */
export const asPainted = (rule: How['rule'], side: number): How & { whereTheyMeet: true } => ({
  rule,
  grids: SHARES.map((share) => side * share),
  least: (side * SHARES[0] * 8) ** 2,
  whereTheyMeet: true,
})

/**
 * The regions with each hole open that touches the edge of its shape: a door on the bottom edge of a house is then
 * a dent in the edge, and no wall stands across it. A region is as it was where no hole touches, and where uniting
 * it is more than `work` has.
 */
export function opened(regions: readonly Region[], work: { left: number }): Region[] {
  return regions.flatMap((region) => {
    if (region.holes.length === 0) return [region]
    const across = region.outer.map((p) => p.x)
    const down = region.outer.map((p) => p.y)
    const least = (all: number[]): number => all.reduce((a, b) => Math.min(a, b), Infinity)
    const most = (all: number[]): number => all.reduce((a, b) => Math.max(a, b), -Infinity)
    const side = Math.max(most(across) - least(across), most(down) - least(down))
    if (!(side > 0)) return [region]
    const rings = united([region.outer, ...region.holes], { ...asPainted('evenodd', side), whereTheyMeet: 'others' }, work)
    return rings === null || rings === APART ? [region] : toRegions(rings.map((points) => ({ points, closed: true })))
  })
}

const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y

/** An edge between two corners of the grid, and how often more it is walked from `a` to `b` than back. */
interface Edge {
  a: number
  b: number
  times: number
}

/** The edges between what is painted and what is not, as rings; null where they do not close on this grid. */
function onGrid(rings: readonly (readonly Point[])[], grid: number, { rule, whereTheyMeet }: How, work: { left: number }): Point[][] | typeof TOO_MANY | typeof APART | null {
  const corners: Point[] = []
  const numbered = new Map<string, number>()
  const numberOf = (p: Point): number => {
    const [x, y] = [Math.round(p.x / grid), Math.round(p.y / grid)]
    const key = `${x},${y}`
    const known = numbered.get(key)
    if (known !== undefined) return known
    numbered.set(key, corners.length)
    corners.push({ x: x * grid, y: y * grid })
    return corners.length - 1
  }
  /** The ring that each corner is of, and whether two rings share one. */
  const ringOf: number[] = []
  let shared = false
  const whole = rings.flatMap((ring, n) => {
    const at = ring.map(numberOf)
    for (const corner of at) {
      ringOf[corner] ??= n
      shared ||= ringOf[corner] !== n
    }
    return at.map((a, i): [number, number] => [a, at[(i + 1) % at.length]]).filter(([a, b]) => a !== b)
  })
  work.left -= whole.length * EDGE_LAID
  if (whole.length > MOST_EDGES || work.left <= 0) return TOO_MANY
  const before = corners.length
  const cut = cutWhereTheyCross(whole, corners, numberOf, grid, work, (corner) => ringOf[corner])
  if (!cut) return TOO_MANY
  const { edges, cuts, between } = cut
  // Rings that share no corner and no place have as many edges as corners.
  if (whereTheyMeet && cuts === 0 && whole.length === before) return APART
  if (whereTheyMeet === 'others' && between === 0 && !shared) return APART
  const full = (times: number): boolean => PAINTED[rule](times)
  const across = inStrips(edges, corners)
  const leaving = new Map<number, number[]>()
  let held = edges.length
  for (const edge of edges) {
    const [x, y] = leftOf(corners[edge.a], corners[edge.b], grid)
    const near = across(y)
    held += near.length
    if (held > work.left * HELD_A_STEP) break
    const left = timesRound(near, corners, x, y)
    if (full(left) === full(left - edge.times)) continue
    const [from, to] = full(left) ? [edge.a, edge.b] : [edge.b, edge.a]
    leaving.set(from, [...(leaving.get(from) ?? []), to])
  }
  work.left -= Math.ceil(held / HELD_A_STEP)
  return work.left <= 0 ? TOO_MANY : walked(leaving, corners)
}

/**
 * The stretches cut at every corner that lies on them and wherever two cross; those that are walked there and back
 * alike are gone. `between` counts the cuts of two rings with each other. Null where they are too many.
 */
function cutWhereTheyCross(stretches: ReadonlyArray<readonly [number, number]>, corners: Point[], numberOf: (p: Point) => number, grid: number, work: { left: number }, ringOf: (corner: number) => number): { edges: Edge[]; cuts: number; between: number } | null {
  // From left to right: a stretch is held against those alone that begin before it ends.
  const leftmost = ([a, b]: readonly [number, number]): number => Math.min(corners[a].x, corners[b].x)
  const whole = [...stretches].sort((one, other) => leftmost(one) - leftmost(other))
  const boxes = Float64Array.from(whole.flatMap(([at, to]) => {
    const [a, b] = [corners[at], corners[to]]
    return [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)]
  }))
  const on: number[][] = whole.map(([a, b]) => [a, b])
  let cuts = 0
  let between = 0
  let held = 0
  for (let i = 0; i < whole.length; i++) {
    const [a, b] = [corners[whole[i][0]], corners[whole[i][1]]]
    const low = boxes[4 * i + 1] - grid
    const right = boxes[4 * i + 2] + grid
    const high = boxes[4 * i + 3] + grid
    let j = i + 1
    for (; j < whole.length && boxes[4 * j] <= right; j++) {
      if (boxes[4 * j + 1] > high || boxes[4 * j + 3] < low) continue
      const [c, d] = [corners[whole[j][0]], corners[whole[j][1]]]
      const before = cuts
      const others = ringOf(whole[i][0]) !== ringOf(whole[j][0])
      for (const at of whole[j]) if (!whole[i].includes(at) && liesOn(corners[at], a, b, grid)) cuts = on[i].push(at) && cuts + 1
      for (const at of whole[i]) if (!whole[j].includes(at) && liesOn(corners[at], c, d, grid)) cuts = on[j].push(at) && cuts + 1
      if (cuts > before && others) between++
      if (cuts > before || whole[i].some((at) => whole[j].includes(at))) continue
      const meeting = crossing(a, b, c, d)
      if (!meeting) continue
      const at = numberOf(meeting)
      on[i].push(at)
      on[j].push(at)
      cuts++
      if (others) between++
    }
    held += j - i
    if (cuts > MOST_EDGES || held > work.left * HELD_A_STEP) break
  }
  work.left -= Math.ceil(held / HELD_A_STEP) + cuts * EDGE_CUT
  if (cuts > MOST_EDGES || work.left <= 0) return null
  const edges = new Map<string, Edge>()
  whole.forEach(([a, b], i) => {
    const way = minus(corners[b], corners[a])
    const inOrder = on[i].map((at) => ({ at, far: dot(minus(corners[at], corners[a]), way) })).sort((p, q) => p.far - q.far)
    inOrder.slice(1).forEach(({ at }, k) => {
      const from = inOrder[k].at
      if (from === at) return
      const [low, high] = [Math.min(from, at), Math.max(from, at)]
      const key = `${low},${high}`
      const edge = edges.get(key) ?? { a: low, b: high, times: 0 }
      edge.times += from === low ? 1 : -1
      edges.set(key, edge)
    })
  })
  return { edges: [...edges.values()].filter(({ times }) => times !== 0), cuts, between }
}

/** Whether a point lies on a stretch, as near as the grid says, and between its ends. */
function liesOn(p: Point, a: Point, b: Point, grid: number): boolean {
  const way = minus(b, a)
  const from = minus(p, a)
  const long = Math.hypot(way.x, way.y)
  const far = dot(from, way) / long
  return far > 0 && far < long && Math.abs(cross(way, from)) / long < grid * 0.75
}

/** Where two stretches cross away from their ends; null where they do not. */
function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const [one, other, between] = [minus(b, a), minus(d, c), minus(c, a)]
  const across = cross(one, other)
  if (across === 0) return null
  const [t, u] = [cross(between, other) / across, cross(between, one) / across]
  return t > 0 && t < 1 && u > 0 && u < 1 ? { x: a.x + one.x * t, y: a.y + one.y * t } : null
}

/** The point just left of the middle of a stretch. */
function leftOf(a: Point, b: Point, grid: number): [number, number] {
  const way = minus(b, a)
  const near = grid / 64 / Math.hypot(way.x, way.y)
  return [(a.x + b.x) / 2 - way.y * near, (a.y + b.y) / 2 + way.x * near]
}

/** The edges sorted into strips by their height, so that a point asks only those that pass it on one side or the other. */
function inStrips(edges: readonly Edge[], corners: readonly Point[]): (y: number) => readonly Edge[] {
  const heights = edges.flatMap(({ a, b }) => [corners[a].y, corners[b].y])
  const low = heights.reduce((least, y) => Math.min(least, y), Infinity)
  const high = heights.reduce((most, y) => Math.max(most, y), -Infinity)
  const count = Math.max(1, Math.floor(Math.sqrt(edges.length)))
  const stripOf = (y: number): number => Math.max(0, Math.min(count - 1, Math.floor(((y - low) / (high - low || 1)) * count)))
  const strips: Edge[][] = Array.from({ length: count }, () => [])
  for (const edge of edges) {
    const [one, other] = [stripOf(corners[edge.a].y), stripOf(corners[edge.b].y)]
    for (let at = Math.min(one, other); at <= Math.max(one, other); at++) strips[at].push(edge)
  }
  return (y) => strips[stripOf(y)]
}

/** How often edges go round a point: `edges` are all that pass it at its height. */
function timesRound(edges: readonly Edge[], corners: readonly Point[], x: number, y: number): number {
  let times = 0
  for (const other of edges) {
    const [p, q] = [corners[other.a], corners[other.b]]
    if (p.y > y === q.y > y || x >= p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y)) continue
    times += q.y > p.y ? other.times : -other.times
  }
  return times
}

/** The edges walked one after the other with the paint on the left, so that two rings that touch at a corner stay two; null where they do not close. */
function walked(leaving: Map<number, number[]>, corners: readonly Point[]): Point[][] | null {
  const rings: Point[][] = []
  for (const [start, first] of leaving) {
    while (first.length > 0) {
      const ring: Point[] = []
      let [from, at] = [start, first.pop() as number]
      while (at !== start) {
        ring.push(corners[from])
        const next = leaving.get(at)
        if (!next?.length) return null
        const back = minus(corners[from], corners[at])
        const turns = next.map((to) => clockwise(back, minus(corners[to], corners[at])))
        const [to] = next.splice(turns.indexOf(Math.min(...turns)), 1)
        ;[from, at] = [at, to]
      }
      ring.push(corners[from])
      rings.push(ring)
    }
  }
  return rings
}

/** The angle from one way to another, clockwise, above 0 and at most a whole turn. */
function clockwise(from: Point, to: Point): number {
  const turn = Math.atan2(-cross(from, to), dot(from, to))
  return turn > 1e-12 ? turn : turn + Math.PI * 2
}

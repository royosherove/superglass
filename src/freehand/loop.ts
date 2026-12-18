import type { Vec2 } from '../model/types'

/**
 * The numbers of a loop by hand, in units of the drawing. They stand here until the loop and the line by hand
 * are joined: then they are rows of the one table `FREEHAND` of `line.ts`, which has `amp`, `ampShare` and
 * `second` already.
 */
const LOOP = {
  /** The most a knot is pushed off the ring. */
  amp: 1.6,
  /** On a small ring the push is at most this share of its shorter side. */
  ampShare: 1 / 12,
  /** The push of the second pass, of the first. */
  second: 0.6,
  /** A knot for every so many units of (width + depth) x 2. */
  step: 40,
  knotsLeast: 8,
  knotsMost: 24,
  /** Where the second pass starts, of the ring's length past the start of the first. */
  secondStart: 0.17,
  /** How far inward the last knot is pulled more, of the push: the loop runs past its start and stays open. */
  tail: 0.8,
  /** How far the start and each knot may stand off their place along the ring, of a step. */
  slack: 0.1,
  /** The most points read of a ring; a longer one is thinned evenly. */
  points: 2048,
  /** Two lengths or areas that differ by less than this share of the ring's own are taken as equal. */
  even: 1e-9,
} as const

/** A ring made ready: clockwise on screen, no piece of no length, with the length along it up to each point. */
interface Way {
  points: readonly Vec2[]
  /** `at[i]`: the length from point 0 to point i; `at[points.length]`: once round. */
  at: Float64Array
  length: number
}

/**
 * One pass of the outline of a round shape as a hand draws it: a smooth curve through knots that stand about a
 * step apart round the ring, each pushed a little off it. The curve starts near the upper left of the ring,
 * runs once round and one step past its start, and ends just inside, so it never closes.
 *
 * `ring` is the clean outline in the shape's own frame, either way round, closed or not. `next` gives numbers
 * from 0 to under 1; a pass takes 1 + 2 x (knots + 2) of them: one for the start, then for each knot its place
 * along the ring and its push. `second` is the second pass: it starts further on and pushes less. Appends
 * knots + 1 cubics of 8 numbers (x0 z0 x1 z1 x2 z2 x3 z3) to `out`.
 *
 * A ring of under 3 points or of no area, a number that is not finite, a calm under nought: nothing is
 * appended, and the caller draws the outline exact.
 */
export function freehandLoop(ring: readonly Vec2[], next: () => number, second: boolean, calm: number, out: number[]): void {
  if (!Number.isFinite(calm) || calm < 0) return
  const points = pointsRead(ring)
  if (!points) return
  const corner = { x: Infinity, z: Infinity }
  const far = { x: -Infinity, z: -Infinity }
  for (const p of points) {
    corner.x = Math.min(corner.x, p.x)
    corner.z = Math.min(corner.z, p.z)
    far.x = Math.max(far.x, p.x)
    far.z = Math.max(far.z, p.z)
  }
  const width = toTenth(far.x - corner.x)
  const depth = toTenth(far.z - corner.z)
  if (!Number.isFinite(width + depth) || width <= 0 || depth <= 0) return
  const way = wayOf(points, width * depth)
  if (!way) return

  const knots = Math.max(LOOP.knotsLeast, Math.min(LOOP.knotsMost, Math.floor(((width + depth) * 2) / LOOP.step + 0.5)))
  const step = way.length / knots
  const push = Math.min(LOOP.amp, Math.min(width, depth) * LOOP.ampShare) * calm * (second ? LOOP.second : 1)
  const upperLeft = nearestStation(way, corner, (width * width + depth * depth) * LOOP.even)
  const start = upperLeft + (second ? way.length * LOOP.secondStart : 0) + within(next, step * LOOP.slack)

  const q: number[] = []
  for (let k = 0; k <= knots + 1; k++) {
    const station = start + k * step + within(next, step * LOOP.slack)
    placeOn(way, station, within(next, push) - (k === knots + 1 ? push * LOOP.tail : 0), q)
  }
  if (q.every(Number.isFinite)) curveThrough(q, out)
}

/** A number from minus the reach to plus the reach. */
function within(next: () => number, reach: number): number {
  return (2 * next() - 1) * reach
}

function toTenth(length: number): number {
  return Math.round(length * 10) / 10
}

/**
 * The points of a ring as they are reckoned with: at most `LOOP.points` of them, read once each, a point that
 * repeats the one before it left out. Null where under 3 are left or a number is not finite.
 */
function pointsRead(ring: readonly Vec2[]): Vec2[] | null {
  const count = ring.length
  const read = Math.min(count, LOOP.points)
  const points: Vec2[] = []
  for (let i = 0; i < read; i++) {
    const p = ring[count > read ? Math.floor((i * count) / read) : i]
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return null
    const before = points[points.length - 1]
    if (!before || before.x !== p.x || before.z !== p.z) points.push(p)
  }
  const first = points[0]
  const last = points[points.length - 1]
  if (first && last && points.length > 1 && first.x === last.x && first.z === last.z) points.pop()
  return points.length < 3 ? null : points
}

/** The ring turned clockwise on screen, with its lengths. Null where it holds no area against that of its box. */
function wayOf(points: Vec2[], boxArea: number): Way | null {
  const count = points.length
  let twiceArea = 0
  for (let i = 0; i < count; i++) {
    const a = points[i]!
    const b = points[(i + 1) % count]!
    twiceArea += a.x * b.z - b.x * a.z
  }
  if (!(Math.abs(twiceArea) > boxArea * LOOP.even)) return null
  // z grows downward on screen: a sum over nought is clockwise there
  if (twiceArea < 0) points.reverse()
  const at = new Float64Array(count + 1)
  for (let i = 0; i < count; i++) {
    const a = points[i]!
    const b = points[(i + 1) % count]!
    at[i + 1] = at[i]! + Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z))
  }
  const length = at[count]!
  return Number.isFinite(length) ? { points, at, length } : null
}

/**
 * How far along the ring the place nearest a point stands. Of two places equally near (within `even`, a
 * square of a length) the upper one on screen wins, so the answer is the same wherever the ring's list begins.
 */
function nearestStation(way: Way, to: Vec2, even: number): number {
  const { points, at } = way
  let best = { square: Infinity, z: Infinity, station: 0 }
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    const piece = at[i + 1]! - at[i]!
    // two points nearer than a number can measure: their piece holds no place of its own
    if (!(piece > 0)) continue
    const t = Math.max(0, Math.min(1, ((to.x - a.x) * (b.x - a.x) + (to.z - a.z) * (b.z - a.z)) / (piece * piece)))
    const x = a.x + (b.x - a.x) * t
    const z = a.z + (b.z - a.z) * t
    const square = (x - to.x) * (x - to.x) + (z - to.z) * (z - to.z)
    if (square < best.square - even || (square <= best.square + even && z < best.z)) best = { square, z, station: at[i]! + piece * t }
  }
  return best.station
}

/** Appends the place a station along the ring stands at, pushed along the outward normal there (x, then z). */
function placeOn(way: Way, station: number, push: number, into: number[]): void {
  const { points, at, length } = way
  const round = station - Math.floor(station / length) * length
  const s = round < length ? round : 0
  let low = 0
  let high = points.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (at[middle]! <= s) low = middle
    else high = middle - 1
  }
  const a = points[low]!
  const b = points[(low + 1) % points.length]!
  const piece = at[low + 1]! - at[low]!
  const t = (s - at[low]!) / piece
  // the ring runs clockwise on screen, so for a way (dx, dz) the outside lies toward (dz, -dx)
  into.push(a.x + (b.x - a.x) * t + ((b.z - a.z) / piece) * push, a.z + (b.z - a.z) * t - ((b.x - a.x) / piece) * push)
}

/**
 * A smooth curve through knots (x z x z ...), as one cubic between each two neighbours: its controls stand a
 * sixth of the way between the knots on either side. Beyond the first and the last knot the knot itself is read.
 */
function curveThrough(q: readonly number[], out: number[]): void {
  const last = q.length / 2 - 1
  for (let i = 0; i < last; i++) {
    const before = 2 * Math.max(i - 1, 0)
    const from = 2 * i
    const to = from + 2
    const after = 2 * Math.min(i + 2, last)
    out.push(
      q[from]!,
      q[from + 1]!,
      q[from]! + (q[to]! - q[before]!) / 6,
      q[from + 1]! + (q[to + 1]! - q[before + 1]!) / 6,
      q[to]! - (q[after]! - q[from]!) / 6,
      q[to + 1]! - (q[after + 1]! - q[from + 1]!) / 6,
      q[to]!,
      q[to + 1]!,
    )
  }
}

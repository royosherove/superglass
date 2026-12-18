import type { Vec2 } from '../model/types'
import { calmOfBox, FREEHAND } from './line'
import { wave, within } from './seed'

/**
 * The numbers that are a loop's own, in units of the drawing. Its push, its step and the count of its steps are
 * rows of the one table `FREEHAND`.
 */
const LOOP = {
  /** The most knots round a ring, those that its turns ask for too; a ring that asks for more keeps evenly spaced ones. */
  knotsMost: 48,
  /** A run of the ring without a turn is a side from this share of a step. */
  side: 0.5,
  /** The most a span between two knots turns: twice the tangent of half an angle, summed over its points. */
  turn: 1.5,
  /** A point that turns by less than this stands on a straight run. */
  straight: 1e-9,
  /** How far the curve between two knots may stand off the ring with nothing pushed; a span that stands further off gets one knot more. */
  off: 1.5,
  /** Into how many parts the curve of a span is cut to be held against the ring. */
  parts: 16,
  /** The turn that a point where the ring doubles back is reckoned at. */
  turnMost: 1e6,
  /** Where the second pass starts, of the ring's length past the start of the first. */
  secondStart: 0.17,
  /** How far inside the ring the last knot stands, of the push, at the least and at the most: the loop runs past its start and stays open, and its end is no hook. */
  tail: [0.4, 1],
  /** The loop runs on past its start to the first knot that stands this share of a step or more beyond it. */
  past: 0.5,
  /** How far the start and each knot by length may stand off their place along the ring, of a step. */
  slack: 0.1,
  /** How far the first knot of a pass may move back, and the last on, of the way to the knot that the ring has next there. */
  ends: 0.5,
  /** The most points read of a ring; a longer one is thinned evenly. */
  points: 2048,
  /** Two lengths or areas that differ by less than this share of the ring's own are taken as equal. */
  even: 1e-9,
} as const

/** A ring made ready: clockwise on screen, no piece of no length, with the length along it and its turns. */
interface Way {
  points: readonly Vec2[]
  /** `at[i]`: the length from point 0 to point i; `at[points.length]`: once round. */
  at: Float64Array
  length: number
  /** `turn[i]`: how far the ring turns at point i; over nought its own way, clockwise on screen. */
  turn: Float64Array
}

/** A straight side of the ring: a run without a turn, `LOOP.side` of a step long or more, between two points that turn. */
interface Side {
  first: number
  last: number
  length: number
  /** How far its middle stands outside the ring. */
  bow: number
}

/** A knot before it is pushed: how far along the ring it stands, and the point of the ring it stands at (-1: laid by length, between points). */
interface Knot {
  station: number
  point: number
}

/** The knots of one pass in the order the curve runs through them, and how far the ring's next knot stands behind the first and beyond the last. */
interface Pass {
  knots: Knot[]
  back: number
  ahead: number
}

/** The points of the ring in the order a pass meets them from its start. */
interface Met {
  /** The station of the start. */
  from: number
  /** Which point of the ring each is. */
  point: Int32Array
  /** How far past the start each stands. */
  gone: Float64Array
  /** `turned[j]`: the turns of the points met before the j-th, summed without their sign. */
  turned: Float64Array
  /** Two places nearer than this are one place. */
  near: number
}

/**
 * One pass of the outline of a round shape as a hand draws it: a curve through knots on the ring, each pushed a
 * little off it, that leaves and reaches every knot along the ring there. Knots stand about a step apart, and
 * where the ring turns: at each end of a side, at a dent, in the middle of a corner and wherever a span would
 * turn too far and, on a long ring, where its curve would leave the ring. So a side stays straight, a corner a
 * corner and a lobe a lobe, and a ring that is far longer than deep keeps its line on its outline. The curve starts near the upper
 * left of the ring, runs once round and on past its start, and ends just inside, so it never closes.
 *
 * `ring` is the clean outline in the shape's own frame, either way round, closed or not. `next` gives numbers
 * from 0 to under 1; a pass takes one for the start, then for each knot its place along the ring (a knot laid
 * by length alone: one at a point of the ring stays there) and its push: 1 + knots + knots laid by length.
 * `second` is the second pass: it starts further on and is pushed as far, by numbers of its own. A straight side
 * bows at its middle as a line of its length does, by the push at the most; its bow goes by the first number of
 * the pass, so a pass takes no number more for it.
 * Appends knots - 1 cubics of 8 numbers
 * (x0 z0 x1 z1 x2 z2 x3 z3) to `out`: `LOOP.knotsMost` + 1 at the most.
 *
 * A ring of under 3 points or of no area, a number that is not finite, a calm under nought: nothing is
 * appended, and the caller draws the outline exact.
 */
export function freehandLoop(ring: readonly Vec2[], next: () => number, second: boolean, calm: number, out: number[]): void {
  if (!Number.isFinite(calm) || calm < 0) return
  const read = pointsRead(ring)
  if (!read) return
  const corner = { x: Infinity, z: Infinity }
  const far = { x: -Infinity, z: -Infinity }
  for (const p of read) {
    corner.x = Math.min(corner.x, p.x)
    corner.z = Math.min(corner.z, p.z)
    far.x = Math.max(far.x, p.x)
    far.z = Math.max(far.z, p.z)
  }
  const width = toTenth(far.x - corner.x)
  const depth = toTenth(far.z - corner.z)
  if (!Number.isFinite(width + depth) || width <= 0 || depth <= 0) return
  const way = wayOf(read, width * depth)
  if (!way) return

  const asked = Math.floor(((width + depth) * 2) / FREEHAND.step + 0.5)
  const steps = Math.max(FREEHAND.knots[0], Math.min(FREEHAND.knots[1], asked))
  const step = way.length / steps
  const push = FREEHAND.amp * calmOfBox(width, depth) * calm
  const upperLeft = nearestStation(way, corner, (width * width + depth * depth) * LOOP.even)
  const sides = sidesOf(way, step)
  const pass = knotsOfPass(way, sides, upperLeft + (second ? way.length * LOOP.secondStart : 0), step, asked > FREEHAND.knots[1])
  const { knots } = pass

  const first = within(next, 1)
  bowSides(way, sides, knots[0]!.station, first, push)
  const shift = first * LOOP.slack
  const q: number[] = []
  knots.forEach((knot, k) => {
    const before = k > 0 ? knot.station - knots[k - 1]!.station : Infinity
    const after = k < knots.length - 1 ? knots[k + 1]!.station - knot.station : Infinity
    // a knot nearer than a step to a neighbour moves less and is pushed less, by that share: three knots on one corner must not jag
    const reach = Math.min(1, before / step, after / step)
    const last = k === knots.length - 1
    const moved = knot.point < 0 ? (shift + within(next, LOOP.slack)) * step * reach : 0
    // an end of a pass has no neighbour in it on one side, but the ring has a knot there: an end that moved past it would cut the ring short
    const along = k === 0 ? Math.max(moved, -LOOP.ends * pass.back) : last ? Math.min(moved, LOOP.ends * pass.ahead) : moved
    const own = last ? -push * (LOOP.tail[0] + next() * (LOOP.tail[1] - LOOP.tail[0])) : within(next, push * reach)
    const bowed = bowAt(way, sides, knot, along)
    // the two ends of a pass stand inside the ring by the push at the most, on a side that bows inward too: an end that hangs further in reads as a hook
    const off = own + bowed.off
    placeKnot(way, knot, along, k === 0 || last ? Math.max(-push, off) : off, bowed, q)
  })
  const cubics: number[] = []
  curveThrough(q, cubics)
  // laid whole or not at all: a knot or a control that no number holds leaves the outline to be drawn exact
  if (cubics.every(Number.isFinite)) for (const number of cubics) out.push(number)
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

function apart(a: Vec2, b: Vec2): number {
  return Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z))
}

/** The ring turned clockwise on screen, with its lengths and turns. Null where it holds no area against that of its box. */
function wayOf(read: Vec2[], boxArea: number): Way | null {
  let twiceArea = 0
  for (let i = 0; i < read.length; i++) {
    const a = read[i]!
    const b = read[(i + 1) % read.length]!
    twiceArea += a.x * b.z - b.x * a.z
  }
  if (!(Math.abs(twiceArea) > boxArea * LOOP.even)) return null
  // z grows downward on screen: a sum over nought is clockwise there
  if (twiceArea < 0) read.reverse()
  // two points nearer than a number can measure are one point: so no piece has the length nought
  const points: Vec2[] = []
  for (const p of read) if (points.length === 0 || apart(points[points.length - 1]!, p) > 0) points.push(p)
  while (points.length > 1 && !(apart(points[points.length - 1]!, points[0]!) > 0)) points.pop()
  const count = points.length
  if (count < 3) return null
  const at = new Float64Array(count + 1)
  for (let i = 0; i < count; i++) at[i + 1] = at[i]! + apart(points[i]!, points[(i + 1) % count]!)
  const length = at[count]!
  return Number.isFinite(length) ? { points, at, length, turn: turnsOf(points, at) } : null
}

/**
 * How far the ring turns at each point: twice the tangent of half the angle between the piece before it and the
 * piece after, reckoned from the two pieces with a root each. A small turn is its angle in radians.
 */
function turnsOf(points: readonly Vec2[], at: Float64Array): Float64Array {
  const count = points.length
  const turn = new Float64Array(count)
  for (let i = 0; i < count; i++) {
    const before = (i + count - 1) % count
    const a = points[before]!
    const b = points[i]!
    const c = points[(i + 1) % count]!
    const across = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)
    const ahead = (at[before + 1]! - at[before]!) * (at[i + 1]! - at[i]!) + (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)
    const turned = (2 * across) / ahead
    turn[i] = ahead > 0 && Math.abs(turned) < LOOP.turnMost ? turned : across < 0 ? -LOOP.turnMost : LOOP.turnMost
  }
  return turn
}

/**
 * How far along the ring the place nearest a point stands. Of two places equally near (within `even`, a
 * square of a length) the upper one on screen wins, so the answer is the same wherever the ring's list begins.
 */
function nearestStation(way: Way, to: Vec2, even: number): number {
  let best = { square: Infinity, z: Infinity, station: 0 }
  for (let i = 0; i < way.points.length; i++) {
    const { square, z, on } = nearestOnPiece(way, i, to.x, to.z)
    if (square < best.square - even || (square <= best.square + even && z < best.z)) best = { square, z, station: way.at[i]! + on }
  }
  return best.station
}

/** The place on a piece of the ring nearest a place: the square of how far off it is, how far down the screen it lies, and how far along the piece. */
function nearestOnPiece(way: Way, piece: number, toX: number, toZ: number): { square: number; z: number; on: number } {
  const a = way.points[piece]!
  const b = way.points[(piece + 1) % way.points.length]!
  const length = way.at[piece + 1]! - way.at[piece]!
  const t = Math.max(0, Math.min(1, ((toX - a.x) * (b.x - a.x) + (toZ - a.z) * (b.z - a.z)) / (length * length)))
  const x = a.x + (b.x - a.x) * t
  const z = a.z + (b.z - a.z) * t
  return { square: (x - toX) * (x - toX) + (z - toZ) * (z - toZ), z, on: length * t }
}

/** The points at which the ring turns, in its order. */
function turningPoints(way: Way): number[] {
  const turning: number[] = []
  for (let i = 0; i < way.turn.length; i++) if (Math.abs(way.turn[i]!) > LOOP.straight) turning.push(i)
  return turning
}

/** The straight sides of the ring, in its order, none bowed yet. */
function sidesOf(way: Way, step: number): Side[] {
  const { at, length } = way
  const turning = turningPoints(way)
  const sides: Side[] = []
  turning.forEach((first, k) => {
    const last = turning[(k + 1) % turning.length]!
    const run = at[last]! - at[first]! + (last > first ? 0 : length)
    if (run >= step * LOOP.side) sides.push({ first, last, length: run, bow: 0 })
  })
  return sides
}

/**
 * Gives every side its bow, outward or inward: up to `FREEHAND.bowShare` of its length, as a line bows, and up
 * to the push, so a short side stays a side. The bows go by the first number of the pass (`first`, from -1 to
 * under 1), read once more for each side in the order the pass meets them and faster for each: every side has
 * a bow of its own, anywhere between its most either way, and a first number of nought bows none.
 */
function bowSides(way: Way, sides: Side[], from: number, first: number, push: number): void {
  const met = (side: Side): number => wayOn(from, way.at[side.first]!, way.length)
  sides.sort((a, b) => met(a) - met(b))
  sides.forEach((side, k) => (side.bow = Math.min(push, side.length * FREEHAND.bowShare) * wave(first * (2 * k + 3))))
}

/** What the bow of a side does to a knot: how far outward the knot stands by it, and how far the way in and the way out of the knot lean outward, each as a slope. */
interface Bowed {
  off: number
  leanIn: number
  leanOut: number
}

/**
 * A side bows by a parabola: nought at its two corners, its bow at its middle. A knot laid by length on the side
 * stands on the parabola and has its slope; a knot at a corner stays, and its way onto the side or off it leans
 * as the parabola begins or ends there.
 */
function bowAt(way: Way, sides: readonly Side[], knot: Knot, along: number): Bowed {
  const bowed: Bowed = { off: 0, leanIn: 0, leanOut: 0 }
  for (const side of sides) {
    const slope = (4 * side.bow) / side.length
    if (knot.point >= 0) {
      if (knot.point === side.first) bowed.leanOut = slope
      if (knot.point === side.last) bowed.leanIn = -slope
      continue
    }
    const share = wayOn(way.at[side.first]!, knot.station + along, way.length) / side.length
    if (!(share > 0 && share < 1)) continue
    bowed.off = side.bow * 4 * share * (1 - share)
    bowed.leanIn = bowed.leanOut = slope * (1 - 2 * share)
  }
  return bowed
}

/**
 * The points of the ring at which a knot always stands, in the ring's order: each end of a side and each dent
 * (a point that turns the other way beside one that turns the ring's way: the cusp between two lobes).
 */
function fixedPoints(way: Way, sides: readonly Side[]): number[] {
  const { turn } = way
  const turning = turningPoints(way)
  const fixed = new Set<number>()
  for (const side of sides) fixed.add(side.first).add(side.last)
  turning.forEach((p, k) => {
    const before = turning[(k + turning.length - 1) % turning.length]!
    const after = turning[(k + 1) % turning.length]!
    if (turn[p]! < 0 && (turn[before]! > 0 || turn[after]! > 0)) fixed.add(p)
  })
  return [...fixed].sort((a, b) => a - b)
}

/** How far on a station stands from another, once round at the most. */
function wayOn(from: number, to: number, length: number): number {
  const on = to - from
  return on - Math.floor(on / length) * length
}

/**
 * The knots of one pass in the order the curve runs through them: from the start once round the ring to the
 * start again, then on through the same knots to the first that stands `LOOP.past` of a step or more beyond
 * it. Between two knots at fixed points the knots are laid by length, a step apart; a run that turns between
 * two fixed points has a knot in its middle; a span that turns too far has one more where it turns. On a long
 * ring (one whose size asks for more steps than a ring may have, so that its steps are longer than the table's)
 * a span whose curve would leave the ring has one more where it leaves it, while the pass has room for one; a
 * ring of a usual size keeps the knots it had.
 */
function knotsOfPass(way: Way, sides: readonly Side[], from: number, step: number, long: boolean): Pass {
  const { at, length } = way
  const fixed = fixedPoints(way, sides)
  // a knot that would be laid by length beside a point that turns too far for a span stands at that point: laid
  // by length there it would take the way of one piece alone and cut the corner. A pass starts at a fixed point so too.
  const fixedAt = new Set(fixed)
  const sharp: number[] = []
  for (let point = 0; point < way.turn.length; point++) if (!fixedAt.has(point) && Math.abs(way.turn[point]!) > LOOP.turn) sharp.push(point)
  const first = pointBeside(way, [...fixed, ...sharp], from, step)
  const start: Knot = first < 0 ? { station: wayOn(0, from, length), point: -1 } : { station: at[first]!, point: first }
  const met = pointsMet(way, start.station)
  const anchors = fixed.filter((point) => point !== start.point).map((point) => ({ station: start.station + wayOn(start.station, at[point]!, length), point }))
  anchors.sort((a, b) => a.station - b.station)
  anchors.push({ station: start.station + length, point: start.point })

  const round: Knot[] = [start]
  let last = start
  for (const anchor of anchors) {
    const run = anchor.station - last.station
    const arc = last.point >= 0 && anchor.point >= 0 && turnOf(met, last.station, anchor.station) > LOOP.straight
    const spans = arc ? 2 * Math.max(1, Math.floor(run / (2 * step) + 0.5)) : Math.max(1, Math.floor(run / step + 0.5))
    const left = last
    for (let j = 1; j <= spans; j++) {
      let knot = anchor
      if (j < spans) {
        knot = { station: left.station + (run * j) / spans, point: -1 }
        const beside = pointBeside(way, sharp, knot.station, step)
        const station = beside < 0 ? knot.station : start.station + wayOn(start.station, at[beside]!, length)
        if (station > last.station && station < anchor.station) knot = { station, point: beside }
      }
      knotsByTurn(met, last.station, knot.station, round)
      round.push(knot)
      last = knot
    }
  }
  if (long) knotsByStray(way, met, round, step)
  const once = round.length - 1
  const on = runsOn(round, step)
  const back = round[once]!.station - round[once - 1]!.station
  const ahead = round[on + 1]!.station - round[on]!.station
  for (let k = 1; k <= on; k++) round.push({ station: round[k]!.station + length, point: round[k]!.point })
  return { knots: thinned(round), back, ahead }
}

/** Through how many of its knots a pass runs on past its start: to the first that stands `LOOP.past` of a step or more beyond it. */
function runsOn(round: readonly Knot[], step: number): number {
  const once = round.length - 1
  for (let k = 1; k < once; k++) if (round[k]!.station - round[0]!.station >= step * LOOP.past) return k
  return Math.max(0, once - 1)
}

/** A span between two knots that follow one another: how far its curve stands off the ring with nothing pushed, as a square, and the knot that would halve that. */
interface Stray {
  square: number
  knot: Knot | null
}

const UNBOWED: Bowed = { off: 0, leanIn: 0, leanOut: 0 }

/**
 * The curve between two knots as it is with nothing pushed, held against the pieces of the ring between them at
 * `LOOP.parts` - 1 places: the place that stands off most, and the point of the ring between the two knots
 * nearest it. A span with no point of the ring inside is a straight piece and stands off by nought.
 */
function strayOf(way: Way, met: Met, from: Knot, to: Knot): Stray {
  const [first, end] = metBetween(met, from.station, to.station)
  const stray: Stray = { square: 0, knot: null }
  if (first === end) return stray
  const q: number[] = []
  placeKnot(way, from, 0, 0, UNBOWED, q)
  placeKnot(way, to, 0, 0, UNBOWED, q)
  const [x0, z0, x1, z1, x2, z2, x3, z3] = curveBetween(q, 0)
  const count = way.points.length
  let worst = { x: 0, z: 0 }
  for (let k = 1; k < LOOP.parts; k++) {
    const t = k / LOOP.parts
    const u = 1 - t
    const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3
    const z = u * u * u * z0 + 3 * u * u * t * z1 + 3 * u * t * t * z2 + t * t * t * z3
    // the pieces of the span: the one that ends at its first point, then the one that begins at each of its points
    let least = nearestOnPiece(way, (met.point[first]! + count - 1) % count, x, z).square
    for (let j = first; j < end && least > stray.square; j++) least = Math.min(least, nearestOnPiece(way, met.point[j]!, x, z).square)
    if (least > stray.square) {
      stray.square = least
      worst = { x, z }
    }
  }
  let nearest = Infinity
  for (let j = first; j < end; j++) {
    const p = way.points[met.point[j]!]!
    const square = (p.x - worst.x) * (p.x - worst.x) + (p.z - worst.z) * (p.z - worst.z)
    if (square < nearest) {
      nearest = square
      stray.knot = { station: met.from + met.gone[j]!, point: met.point[j]! }
    }
  }
  return stray
}

/**
 * Lays the knots that the curve asks for, into the knots once round: while a span stands further than `LOOP.off`
 * from the ring with nothing pushed, the span that stands off most gets a knot at the point of the ring nearest
 * the place where it does. So a long span that leaves a tip, where the ring turns at one end alone, keeps to the
 * ring. It lays no knot beyond the most a pass may have, so no knot that a turn asked for is thinned for one.
 */
function knotsByStray(way: Way, met: Met, round: Knot[], step: number): void {
  const spans: Stray[] = []
  for (let k = 0; k + 1 < round.length; k++) spans.push(strayOf(way, met, round[k]!, round[k + 1]!))
  for (;;) {
    let worst = 0
    for (let k = 1; k < spans.length; k++) if (spans[k]!.square > spans[worst]!.square) worst = k
    const knot = spans[worst]?.knot
    if (!knot || !(spans[worst]!.square > LOOP.off * LOOP.off)) return
    // a knot laid before the one at which the pass ends is run through once more
    const on = runsOn(round, step)
    if (round.length + on + (worst < on ? 2 : 1) > LOOP.knotsMost + 2) return
    round.splice(worst + 1, 0, knot)
    spans.splice(worst, 1, strayOf(way, met, round[worst]!, knot), strayOf(way, met, knot, round[worst + 2]!))
  }
}

/** The point among some of the ring's that stands nearest a station, within `LOOP.slack` of a step of it: -1 where none does. */
function pointBeside(way: Way, among: readonly number[], station: number, step: number): number {
  let beside = -1
  let nearest = step * LOOP.slack
  for (const point of among) {
    const on = wayOn(station, way.at[point]!, way.length)
    if (Math.min(on, way.length - on) < nearest) {
      nearest = Math.min(on, way.length - on)
      beside = point
    }
  }
  return beside
}

/** At most `LOOP.knotsMost` knots round and two to close and to run on: of more, evenly spaced ones are kept, the first and the last among them. */
function thinned(knots: Knot[]): Knot[] {
  const most = LOOP.knotsMost + 2
  if (knots.length <= most) return knots
  return Array.from({ length: most }, (_, i) => knots[Math.floor((i * (knots.length - 1)) / (most - 1))]!)
}

function pointsMet(way: Way, from: number): Met {
  const { at, turn, length } = way
  const count = turn.length
  let first = 0
  while (first < count && at[first]! < from) first++
  const met: Met = { from, point: new Int32Array(count), gone: new Float64Array(count), turned: new Float64Array(count + 1), near: length * LOOP.even }
  for (let j = 0; j < count; j++) {
    const i = (first + j) % count
    met.point[j] = i
    met.gone[j] = at[i]! - from + (first + j < count ? 0 : length)
    met.turned[j + 1] = met.turned[j]! + Math.abs(turn[i]!)
  }
  return met
}

/** How many of the points met stand no further past the start than a place. */
function metUpTo(met: Met, gone: number): number {
  let low = 0
  let high = met.gone.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (met.gone[middle]! <= gone) low = middle + 1
    else high = middle
  }
  return low
}

/** The first and one past the last of the points met strictly between two stations. */
function metBetween(met: Met, from: number, to: number): [number, number] {
  const first = metUpTo(met, from - met.from + met.near)
  return [first, Math.max(first, metUpTo(met, to - met.from - met.near))]
}

/** How far the ring turns between two stations, either way: the turns of the points between them, summed without their sign. */
function turnOf(met: Met, from: number, to: number): number {
  const [first, end] = metBetween(met, from, to)
  return met.turned[end]! - met.turned[first]!
}

/**
 * Appends the knots that the turn of a span asks for: where it turns by more than `LOOP.turn`, one at the point
 * at which half of that turn is reached, and so on for the two halves. So a sharp corner gets a knot of its own.
 */
function knotsByTurn(met: Met, from: number, to: number, into: Knot[]): void {
  const [first, end] = metBetween(met, from, to)
  const turn = met.turned[end]! - met.turned[first]!
  if (!(turn > LOOP.turn)) return
  let half = first
  while (met.turned[half + 1]! - met.turned[first]! < turn / 2) half++
  const knot = { station: met.from + met.gone[half]!, point: met.point[half]! }
  knotsByTurn(met, from, knot.station, into)
  into.push(knot)
  knotsByTurn(met, knot.station, to, into)
}

/** The way a piece of the ring runs, as a length of one: x, then z. */
function pieceWay(way: Way, piece: number): [number, number] {
  const a = way.points[piece]!
  const b = way.points[(piece + 1) % way.points.length]!
  const length = way.at[piece + 1]! - way.at[piece]!
  return [(b.x - a.x) / length, (b.z - a.z) / length]
}

/**
 * Appends a knot as the curve needs it: its place, pushed outward (x, z), the way the curve reaches it and the
 * way it leaves it (x, z each). A knot at a point of the ring comes in by the piece before and goes out by the
 * piece after, and is pushed along the line that halves its corner; a knot laid by length stands `along`
 * further on and has the way of its piece. Both ways lean outward as the bow of the knot's side says.
 */
function placeKnot(way: Way, knot: Knot, along: number, push: number, bowed: Bowed, into: number[]): void {
  const { points, at, length } = way
  // the ring runs clockwise on screen, so for a way (dx, dz) the outside lies toward (dz, -dx)
  if (knot.point >= 0) {
    const p = points[knot.point]!
    const [inX, inZ] = pieceWay(way, (knot.point + points.length - 1) % points.length)
    const [outX, outZ] = pieceWay(way, knot.point)
    const halves = Math.sqrt((inX + outX) * (inX + outX) + (inZ + outZ) * (inZ + outZ))
    // a point where the ring doubles back has no such line: the piece after says the outside
    const [x, z] = halves > LOOP.even ? [(inX + outX) / halves, (inZ + outZ) / halves] : [outX, outZ]
    into.push(p.x + z * push, p.z - x * push, ...leaning(inX, inZ, bowed.leanIn), ...leaning(outX, outZ, bowed.leanOut))
    return
  }
  const station = knot.station + along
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
  const [x, z] = pieceWay(way, low)
  into.push(a.x + x * (s - at[low]!) + z * push, a.z + z * (s - at[low]!) - x * push, ...leaning(x, z, bowed.leanIn), ...leaning(x, z, bowed.leanOut))
}

/** A way of length one, leaned outward by a slope: the outside of a way (x, z) lies toward (z, -x). */
function leaning(x: number, z: number, slope: number): [number, number] {
  if (slope === 0) return [x, z]
  const length = Math.sqrt(1 + slope * slope)
  return [(x + z * slope) / length, (z - x * slope) / length]
}

/**
 * The curve through the knots (six numbers each, as `placeKnot` lays them), one cubic between each two
 * neighbours: its controls stand a third of the way from knot to knot, along the ring's own way at each.
 */
function curveThrough(q: readonly number[], out: number[]): void {
  for (let i = 0; i + 6 < q.length; i += 6) out.push(...curveBetween(q, i))
}

/** The cubic from the knot that begins at `i` of such a list to the next. */
function curveBetween(q: readonly number[], i: number): [number, number, number, number, number, number, number, number] {
  const x0 = q[i]!
  const z0 = q[i + 1]!
  const x3 = q[i + 6]!
  const z3 = q[i + 7]!
  const third = Math.sqrt((x3 - x0) * (x3 - x0) + (z3 - z0) * (z3 - z0)) / 3
  return [x0, z0, x0 + q[i + 4]! * third, z0 + q[i + 5]! * third, x3 - q[i + 8]! * third, z3 - q[i + 9]! * third, x3, z3]
}

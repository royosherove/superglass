import { archAt, archHops, archMiddle, archPoints, archSpan, pointsOver } from '../../geometry/homeLoopArch'
import type { ArchHeights, ArchSpan, LoopHop, LoopTrip, PassedHeights } from '../../geometry/homeLoopArch'
import { risenAt } from '../../geometry/homeLoopRise'
import type { RisingWayBack } from '../../geometry/homeLoopRise'
import { ringPoint, ringRun, shownSpans, stretchesBetween } from '../../geometry/homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { mix } from '../../model/colors'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { Color, NodeItem, Vec2, Vec3 } from '../../model/types'
import type { HeadPlacement } from '../edges/layout'
import { arrowSize, dashPattern, headThickness } from '../edges/look'
import type { DashPattern } from '../edges/look'
import { tintOn } from '../edges/tint'
import { archedTrip } from './arched'

/** How a loop is drawn on its layer: a line along what of it is shown and two arrowheads, in world units. */
export const HOME_LOOP_LOOK = {
  /** The line's width. */
  width: 2.5,
  /** How far over the plane of its home's layer it lies: over the sheet, the grid and a zone, under connectors and the tops of shapes. */
  lift: 4,
  /** The line is straight pieces: about one for this much of its length, and of each half no fewer and no more than these. */
  pieceLength: 8,
  leastPieces: 16,
  mostPieces: 48,
  /** An arrowhead's tip stands this far past the middle of its half, so that the head lies about the middle. */
  headAhead: 8,
  /** A loop shorter than this (half its length) has no arrowheads: they would cover it. */
  leastHeadRx: 32,
  /** Where one of its trips stands up as an arch, the line is never thinner on the screen than this many pixels. */
  leastArchPx: 2,
  /**
   * A trip that stands and passes more shapes is a chain of hops, each an arch of its own. However short a hop is,
   * it is cut into at least this many pieces: twelve still read as half an ellipse, and seven such hops fit the
   * room of a loop.
   */
  leastHopPieces: 12,
} as const

/**
 * Beside its arch a loop has a shadow: one thin dashed line on the floor, the arch laid on its side. It is the
 * trip that does not stand, as the flat view draws it. Between two layers the shadow is also upright from where
 * that line meets the end to the height of the base of the end. In world units.
 */
export const HOME_LOOP_SHADOW = {
  /** The line's width. */
  width: 1.2,
  /**
   * How far the colour of its loop is mixed toward the background: near enough to the colour of its arch to be told as that loop's, and still the
   * quieter half. A colour of its own, which no floor hides as it would a see-through line.
   */
  toBackground: 0.3,
} as const

/** The house fits the dashes of a line to its length (edges/look.ts). Over this many widths it stretches them by less than a millionth of a millionth. */
const TOO_LONG_TO_STRETCH = 1e12

/**
 * The dash and the gap of a shadow for each unit of the width that it is drawn at: those of the house's dashed
 * line, which has a pattern always (a solid line has none).
 */
export const SHADOW_DASHES = dashPattern('dashed', 1, TOO_LONG_TO_STRETCH) as DashPattern

/**
 * While it plays, small arrowheads travel round a loop and show which way it runs: out along the way out, back
 * along the way back; where one trip stands up as an arch, that trip over the arch and the other on the floor beside it.
 * They carry nothing. A short loop is round sooner than a long one and its arrowheads run faster along its line
 * (`lapSecondsOf`); those of the loops of one home leave it one after another when it begins to play.
 */
export const HOME_LOOP_TRAVEL = {
  /** How many travel a loop, evenly apart on its lap. */
  travellers: 3,
  /** The seconds that a lap of a ring as long as `lapLength` takes at speed 1. */
  lapSeconds: 6,
  /** The length of the ring whose lap takes `lapSeconds`, in the diagram's units: a ring about 600 from tip to tip. */
  lapLength: 1700,
  /** The seconds of a lap grow as the length of its ring to this power: over 1, so that a longer loop is also slower along its line. */
  lapPower: 1.3,
  /** No lap takes fewer seconds than this, at any speed: quicker, the arrowheads of a short loop flicker. */
  leastLap: 1.5,
  /** No lap takes more seconds than this at speed 1: slower, the arrowheads of a long loop seem to stand. */
  mostLap: 16,
  /** A traveller's size as a share of an arrowhead that stands. */
  size: 0.6,
  /** However high the speed, the travellers go no faster than at this one. */
  mostPace: 4,
  /** The most of a frame's time that the travel takes: a frame that took longer was not watched, as the data flow and a run hold it. */
  longestFrame: 0.1,
} as const

/** What says how long the line of a loop is: its ellipse, and how it is bent where it passes more shapes than its two. */
type Measured = Pick<LaidHomeLoop, 'rx' | 'ry' | 'bend'>

/**
 * The length of the line of a loop as the flat view draws it, both halves: near enough the outline of its ellipse,
 * and of a loop that passes more shapes than its two as many times that as its line is longer for going to them
 * (`bend.longer`).
 */
export function ringLength(laid: Measured): number {
  const ellipse = 2 * Math.PI * Math.sqrt((laid.rx * laid.rx + laid.ry * laid.ry) / 2)
  return laid.bend ? ellipse * laid.bend.longer : ellipse
}

/** The straight pieces of one half of the loop. */
export function piecesOfHalf(laid: Measured): number {
  return Math.max(HOME_LOOP_LOOK.leastPieces, Math.min(HOME_LOOP_LOOK.mostPieces, Math.round(ringLength(laid) / 2 / HOME_LOOP_LOOK.pieceLength)))
}

/** The step of the angle at which a hop of a loop is cut: that of its half, or finer where the hop would have fewer pieces than `leastHopPieces`. */
export const hopStep = (laid: Measured, { from, to }: HomeLoopSpan): number => Math.min(Math.PI / piecesOfHalf(laid), (to - from) / HOME_LOOP_LOOK.leastHopPieces)

/**
 * The seconds that a lap of a loop takes at speed 1, by the length of its line alone (`ringLength`: as it lies
 * through the shapes that it passes), the same in both views. A shorter loop is round sooner and its arrowheads
 * run faster along their line. Only a line so short or so long that the least or the most holds its lap may run
 * slower along its line than a longer one.
 */
export function lapSecondsOf(laid: Measured): number {
  const { lapSeconds, lapLength, lapPower, leastLap, mostLap } = HOME_LOOP_TRAVEL
  const seconds = lapSeconds * (ringLength(laid) / lapLength) ** lapPower
  // A length that is no number takes the least, as one of no length.
  return seconds > leastLap ? Math.min(seconds, mostLap) : leastLap
}

const onPlane = (laid: LaidHomeLoop, a: number, y: number): Vec3 => {
  const point = ringPoint(laid, a)
  return { x: point.x, y, z: point.z }
}

/**
 * The stretches of a loop that are shown (`shownSpans`), at height `y`, as pairs of points, [from, to, from, to, …].
 * Each half of the loop is cut into its pieces at even steps of the angle from its tip; a stretch runs from its own
 * beginning over the cuts that lie in it to its own end.
 */
export function spanSegments(laid: LaidHomeLoop, spans: readonly HomeLoopSpan[], y: number): Vec3[] {
  const step = Math.PI / piecesOfHalf(laid)
  return spans.flatMap(({ from, to }) => {
    const points = [onPlane(laid, from, y)]
    for (let cut = Math.floor(from / step) + 1; cut * step < to; cut++) points.push(onPlane(laid, cut * step, y))
    points.push(onPlane(laid, to, y))
    return points.slice(1).flatMap((point, at) => [points[at], point])
  })
}

/** Where the way the line runs is written for the arrowhead that is being stood: a frame makes nothing. */
const running: Vec2 = { x: 0, z: 0 }

/**
 * Stands an arrowhead with its tip on the loop at the angle `a`, at height `y`, pointing the way the loop runs
 * there: the direction its point moves in as the angle grows. Returns how far the line runs there for each unit
 * of the angle.
 */
function standOnRing(head: HeadPlacement, laid: LaidHomeLoop, a: number, y: number): number {
  const { x: dx, z: dz } = ringRun(laid, a, running)
  const run = Math.hypot(dx, dz)
  const point = ringPoint(laid, a)
  head.at.x = point.x
  head.at.y = y
  head.at.z = point.z
  head.direction.x = dx / run
  head.direction.z = dz / run
  return run
}

/** An arrowhead of this length and width that lies flat, yet to be stood on a loop. */
function flatHead(length: number, width: number): HeadPlacement {
  return { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length, width, thickness: headThickness(width, 0) }
}

/** How long and how wide an arrowhead that stands on a loop is: the house's, for a line of the loop's width. */
const HEAD = arrowSize(HOME_LOOP_LOOK.width)

/** The middles of the two halves of the ring, as angles: of the way out and of the way back. */
const MIDDLE_OUT = 1.5 * Math.PI
const MIDDLE_BACK = 2.5 * Math.PI

/**
 * The angle at which the arrowhead of a half of the ring has its tip: a little past the middle of the half
 * (`middle`), so that the head lies about the middle. Null where the line is not drawn under the whole of it
 * (`shown`: the stretches of that half), and on a loop too short for arrowheads. A half that passes more shapes
 * than its two has it on its last stretch (`lastStretchHeadAngle`).
 */
function ringHeadAngle(laid: LaidHomeLoop, middle: number, shown: readonly HomeLoopSpan[]): number | null {
  if (laid.rx < HOME_LOOP_LOOK.leastHeadRx) return null
  const passed = middle === MIDDLE_OUT ? laid.bend?.out : laid.bend?.back
  if (passed && passed.length > 0) return lastStretchHeadAngle(laid, shown)
  const a = middle + HOME_LOOP_LOOK.headAhead / laid.rx
  // About the middle of a half the line runs `rx` for each unit of the angle: the head's foot is its length back.
  const foot = a - HEAD.length / laid.rx
  return shown.some((span) => span.from <= foot && a <= span.to) ? a : null
}

/** How far the line of a loop runs over a stretch of it, along a few straight pieces. */
function stretchLength(laid: LaidHomeLoop, { from, to }: HomeLoopSpan): number {
  const PIECES = 8
  let length = 0
  let before = ringPoint(laid, from)
  for (let piece = 1; piece <= PIECES; piece++) {
    const point = ringPoint(laid, from + ((to - from) * piece) / PIECES)
    length += Math.hypot(point.x - before.x, point.z - before.z)
    before = point
  }
  return length
}

/**
 * The angle at which the arrowhead of a half that passes more shapes than its two has its tip: a little past the
 * middle of its last stretch, the one that runs into the shape where the half ends, so that one arrowhead still
 * says which way the whole half runs. Where that stretch is shorter than two arrowheads it stands on the stretch
 * before; null where no stretch has the room.
 */
function lastStretchHeadAngle(laid: LaidHomeLoop, shown: readonly HomeLoopSpan[]): number | null {
  for (let at = shown.length - 1; at >= 0; at--) {
    const stretch = shown[at]
    if (stretchLength(laid, stretch) < 2 * HEAD.length) continue
    const middle = (stretch.from + stretch.to) / 2
    const { x, z } = ringRun(laid, middle, running)
    const run = Math.hypot(x, z)
    const a = middle + HOME_LOOP_LOOK.headAhead / run
    if (stretch.from <= a - HEAD.length / run && a <= stretch.to) return a
  }
  return null
}

/** An arrowhead that lies flat on the ring with its tip at this angle, at height `y`; none where the angle is null. */
function headOnRing(laid: LaidHomeLoop, a: number | null, y: number): HeadPlacement[] {
  if (a === null) return []
  const head = flatHead(HEAD.length, HEAD.width)
  standOnRing(head, laid, a, y)
  return [head]
}

/**
 * The loop's arrowheads at height `y`: one about half-way out, one about half-way back, each on the line and
 * pointing the way the loop runs there. An arrowhead stands only where the line is drawn under the whole of it;
 * none stands on a loop too short for them.
 */
export function ringHeads(laid: LaidHomeLoop, spans: { wayOut: readonly HomeLoopSpan[]; wayBack: readonly HomeLoopSpan[] }, y: number): HeadPlacement[] {
  return [...headOnRing(laid, ringHeadAngle(laid, MIDDLE_OUT, spans.wayOut), y), ...headOnRing(laid, ringHeadAngle(laid, MIDDLE_BACK, spans.wayBack), y)]
}

/** How long and how wide a traveller is: the house's arrowhead, smaller than the two that stand. */
const TRAVELLER = (() => {
  const { length, width } = arrowSize(HOME_LOOP_LOOK.width)
  return flatHead(length * HOME_LOOP_TRAVEL.size, width * HOME_LOOP_TRAVEL.size)
})()

/**
 * The least length of a traveller, in the diagram's units, where its tip is at `at`; where the way it points is
 * given, the length at which it is seen so. One that is lengthened for the eye says in `across` how long it would
 * be if it lay across the line of sight there; an answer that leaves `across` alone is that length itself.
 */
export type LeastLength = (at: Vec3, pointing?: Vec3, across?: { length: number }) => number

/** Where the least of a traveller across the line of sight is written while it is grown: 0 where none was said. */
const lying = { length: 0 }

/** Where the line of a traveller on an arch ends behind it, and the way the line runs there, which nothing reads. */
const lineEnd: Vec3 = { x: 0, y: 0, z: 0 }
const runsThere: Vec3 = { x: 0, y: 0, z: 0 }

/**
 * Grows a traveller that stands until it is as long as `least` says for its tip and the way it points, and no
 * longer than its tip is far from `end`, where its line ends behind it. So it does not lie past the end of its
 * line by more than it does at its own size. It grows wider and thicker only as far as one that lies across the
 * line of sight is long: lengthened for the eye beyond that, it grows along its way alone and stays an arrowhead.
 * Always true.
 */
function grown(head: HeadPlacement, least: LeastLength, end: Vec3): true {
  const room = Math.hypot(end.x - head.at.x, end.y - head.at.y, end.z - head.at.z)
  lying.length = 0
  const seen = least(head.at, head.direction, lying)
  const long = Math.max(head.length, Math.min(seen, room))
  const widen = Math.min(long, Math.max(head.length, lying.length || seen)) / head.length
  head.length = long
  head.width *= widen
  head.thickness *= widen
  return true
}

/**
 * Stands a traveller flat on the ring of a loop, at `place` of its lap and at height `y`, pointing the way the loop
 * runs there. False where none of the stretches `shown` is drawn under the whole of it, from its tip to its foot.
 */
function standFlat(laid: LaidHomeLoop, shown: readonly HomeLoopSpan[], place: number, y: number, head: HeadPlacement, least?: LeastLength): boolean {
  const a = Math.PI * (1 + 2 * place)
  head.thickness = TRAVELLER.thickness
  head.direction.y = 0
  // Near a tip the line runs far less for a unit of the angle than about the middle of a half: the foot is its length back by what it runs here.
  const foot = a - TRAVELLER.length / standOnRing(head, laid, a, y)
  for (const span of shown) if (span.from <= foot && a <= span.to) return !least || grown(head, least, onPlane(laid, span.from, y))
  return false
}

/**
 * Where an arch of a loop is over an angle of its ring, and the way it runs there: the one arch of a trip or one
 * of its hops, and while the view switches the line that is turning between the floor and that arch (`rising`),
 * as it stands in that frame. Returns how far the line runs there for each unit of the angle.
 */
function archedAt(laid: LaidHomeLoop, { outside, heights, rising }: DrawnHop, angle: number, at: Vec3, runs: Vec3): number {
  return rising ? risenAt(rising, angle, at, runs) : archAt(laid, outside, heights, angle, at, runs)
}

/** The hop in which an angle of the ring lies; none where the angle lies under a shape that the trip passes. */
function hopAt(hops: readonly DrawnHop[], a: number): DrawnHop | undefined {
  for (let at = 0; at < hops.length; at++) if (hops[at].outside.from <= a && a <= hops[at].outside.to) return hops[at]
  return undefined
}

/**
 * The line that the trip of a loop that stands is at a moment of the switch, over an angle of its ring: that of
 * its one arch, or of the hop in which the angle lies. None at rest, and none under a shape that the trip passes.
 */
export const risingOver = (arch: ArchedWayBack | undefined, a: number): RisingWayBack | undefined => (arch?.hops ? hopAt(arch.hops, a)?.rising : arch?.rising)

/**
 * Stands a traveller on a loop with a trip that is an arch, at `place` of its lap: the first half of a lap is the
 * way out, the second the way back. On the trip that stands its tip is on the arch, it points the way the arch
 * runs there and is as round as it is steep; it is drawn on the one stretch of the arch, over the names too.
 * Where that trip passes more shapes its tip is on the hop in which its angle lies, and it is drawn where that
 * hop is under the whole of it: it comes down onto the top of a shape at one foot, is not drawn while its angle
 * lies under that shape, and leaves from the next foot. It rests nowhere.
 * While the view switches that trip is the line that is turning (`archedAt`). On the other trip it lies on the
 * dashed line on the floor at height `y`: beside an upright arch where the flat view takes it (`standFlat`),
 * under an arch that winds where the arch stands, pointing the other way. It is drawn where that line is drawn.
 * False where the line is not there for the whole of it.
 */
function standByArch(laid: LaidHomeLoop, arch: ArchedWayBack, place: number, y: number, head: HeadPlacement, least?: LeastLength): boolean {
  const { outside, heights, floor, hops } = arch
  const over = outside.wayOut ? place < 0.5 : place >= 0.5
  if (!over && !outside.winds) return standFlat(laid, floor, place, y, head, least)
  // Under an arch that winds it goes against the angle, from where the arch lands to where it leaves; over the arch it goes with it.
  const a = Math.PI * (over ? 1 + 2 * place : 3 - 2 * place)
  if (over) {
    const on = hops ? hopAt(hops, a) : arch
    if (!on) return false
    const run = archedAt(laid, on, a, head.at, head.direction)
    head.thickness = headThickness(TRAVELLER.width, Math.abs(head.direction.y))
    if (a - TRAVELLER.length / run < on.outside.from || on.outside.to < a) return false
    if (!least) return true
    archedAt(laid, on, on.outside.from, lineEnd, runsThere)
    return grown(head, least, lineEnd)
  }
  const run = archAt(laid, outside, heights, a, head.at, head.direction)
  const level = Math.hypot(head.direction.x, head.direction.z)
  head.at.y = y
  head.direction.x /= -level
  head.direction.y = 0
  head.direction.z /= -level
  head.thickness = TRAVELLER.thickness
  const foot = a + TRAVELLER.length / (run * level)
  for (const span of floor) {
    if (a < span.from || span.to < foot) continue
    if (!least) return true
    archAt(laid, outside, heights, span.to, lineEnd, runsThere)
    lineEnd.y = y
    return grown(head, least, lineEnd)
  }
  return false
}

/**
 * The arrowhead that travels a loop, at `place` of its lap: 0 is the home's tip, a half the end's, and 1 the
 * home's tip again; between them the way out and then the way back. Its tip is on the line at height `y` and it
 * points the way the loop runs there. It is written into `head`, so that a frame makes nothing. False where the
 * line is not drawn under the whole of it, from its tip to its foot (`shown`: the stretches of both halves), and
 * on a loop too short for arrowheads: what `head` holds then is not drawn. A loop with a trip that stands up as an
 * arch (`arch`) is travelled on its dashed line and over the arch (`standByArch`); one whose arch is not drawn
 * (`arch.away`) on the stretches `shown`, which lie on the floor. With `least` it is grown to the length
 * that `least` says, as far as its line reaches behind its tip (`grown`); without, it is its own size.
 */
export function travellerAt(laid: LaidHomeLoop, shown: readonly HomeLoopSpan[], place: number, y: number, head: HeadPlacement, arch?: ArchedWayBack, least?: LeastLength): boolean {
  if (laid.rx < HOME_LOOP_LOOK.leastHeadRx) return false
  head.length = TRAVELLER.length
  head.width = TRAVELLER.width
  return arch && !arch.away ? standByArch(laid, arch, place, y, head, least) : standFlat(laid, shown, place, y, head, least)
}

/**
 * All that is drawn of one loop: the straight pieces of its line as pairs of points, its arrowheads, and the colour
 * of both. With them what travels on it reads: the stretches of both its halves that are shown, and its height.
 */
export interface DrawnHomeLoop {
  segments: Vec3[]
  heads: HeadPlacement[]
  color: Color
  shown: HomeLoopSpan[]
  height: number
  /** Where one of its trips stands up as an arch: its dashed line on the floor and its upright pieces. A loop that lies flat has none. */
  shadow?: LoopShadow
  /** Where one of its trips stands up as an arch and comes out from under its shapes: what travels on it reads. */
  arch?: ArchedWayBack
}

/** A hop of a drawn loop: its stretch and its heights (`LoopHop`) and, while the view switches between the flat view and the 3D view, the line that it is in that frame. At rest it has none. */
export interface DrawnHop extends LoopHop {
  rising?: RisingWayBack
}

/**
 * The trip of a loop that stands up as an arch, the way back or the way out (`outside.wayOut`): its one stretch
 * outside both shapes, the heights of the arch, and the stretches of its dashed line on the floor, as angles of
 * its ring: beside an upright arch the other trip as the flat view draws it, under an arch that winds round its
 * pair the trip that stands. The one place for that line: what draws it, the arrowhead at its end, what travels
 * on it and whoever looks for it read these stretches of the ring.
 */
export interface ArchedWayBack {
  outside: ArchSpan
  heights: ArchHeights
  floor: readonly HomeLoopSpan[]
  /** While the view switches between the flat view and the 3D view: the line that the trip is in that frame. At rest it has none. */
  rising?: RisingWayBack
  /**
   * Where the trip passes shapes that are shown: its hops, one arch from each shape to the next, in the order the
   * loop runs. `outside` then runs from the foot that the first hop leaves to the foot on which the last lands,
   * and each hop keeps the line that it is while the view switches. A trip that passes none has no such field.
   */
  hops?: readonly DrawnHop[]
  /** The loop hides the trip that stands: the arch is not drawn, nothing travels over it and nothing of it turns in a switch. */
  away?: true
}

/** The shadow of a loop: the straight pieces of its one dashed line as pairs of points, and their colour. */
export interface LoopShadow {
  pieces: Vec3[]
  color: Color
}

/** The stretches of the two halves of a loop: of its way out and of its way back. */
type Halves = Record<LoopTrip, readonly HomeLoopSpan[]>

/**
 * The stretches of the two halves of a loop that are drawn where it hides a trip (`hidden`): none of that half.
 * Where the other half has no stretch to draw, both halves as they are: something of every loop is drawn.
 */
function unhidden(spans: Halves, hidden: HomeLoopTrip | undefined): Halves {
  if (hidden === undefined) return spans
  const kept: Halves = hidden === 'out' ? { wayOut: [], wayBack: spans.wayBack } : { wayOut: spans.wayOut, wayBack: [] }
  return kept.wayOut.length + kept.wayBack.length > 0 ? kept : spans
}

/**
 * What is drawn of a laid loop between its two shapes: its line outside them, less the gaps at their names, and
 * its arrowheads, a little over the plane of its home's layer, which lies at `level`; in its own colour as a
 * diagram of this background shows it. A loop that is drawn out to a place has no shape at its end (`end` is null).
 * Of a trip that the loop hides (`hidden`) nothing is drawn (`unhidden`).
 */
export function drawnHomeLoop(laid: LaidHomeLoop, home: NodeItem, end: NodeItem | null, color: Color, background: Color, level: number, hidden?: HomeLoopTrip): DrawnHomeLoop {
  const y = level + HOME_LOOP_LOOK.lift
  const spans = unhidden(shownSpans(laid, home, end), hidden)
  const shown = [...spans.wayOut, ...spans.wayBack]
  return { segments: spanSegments(laid, shown, y), heads: ringHeads(laid, spans, y), color: tintOn(color, background), shown, height: y }
}

/**
 * An arrowhead with its tip on the last point of a piece, pointing along it: where an arch comes down on the
 * shape that it lands on. It is as round as it is steep. None on a loop too short for arrowheads, and none
 * without a piece or on one of no length.
 */
function headAtEndOf(laid: LaidHomeLoop, [from, at]: readonly Vec3[]): HeadPlacement[] {
  if (laid.rx < HOME_LOOP_LOOK.leastHeadRx || !at) return []
  const run = Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z)
  if (run === 0) return []
  const { length, width } = arrowSize(HOME_LOOP_LOOK.width)
  const direction = { x: (at.x - from.x) / run, y: (at.y - from.y) / run, z: (at.z - from.z) / run }
  return [{ kind: 'arrow', at, direction, length, width, thickness: headThickness(width, Math.abs(direction.y)) }]
}

/**
 * The angle at which the arrowhead at the end of the dashed line beside an upright arch has its tip: where the
 * last of the stretches `floor` ends, at the shape that the dashed trip runs into. Null on a loop too short for
 * arrowheads, and where that stretch reaches less far than the arrowhead is long.
 */
function intoEndAngle(laid: LaidHomeLoop, floor: readonly HomeLoopSpan[]): number | null {
  const last = floor.at(-1)
  if (laid.rx < HOME_LOOP_LOOK.leastHeadRx || !last) return null
  const [begins, ends] = [ringPoint(laid, last.from), ringPoint(laid, last.to)]
  return Math.hypot(ends.x - begins.x, ends.z - begins.z) < HEAD.length ? null : last.to
}

/**
 * An arrowhead of a loop through the switch between the views: the angle of the ring at which its tip is in the
 * flat view (`lying`) and in the 3D view (`standing`); null where that view has none.
 */
export interface HeadSlide {
  lying: number | null
  standing: number | null
}

/** The two arrowheads of a loop through the switch: the one on the trip that lies on the floor, and the one on the trip that rises into the arch. */
export interface SwitchHeads {
  lies: HeadSlide
  rises: HeadSlide
}

/**
 * Where the two arrowheads of a laid loop are in each view, for the trip that stands in the 3D view (`trip`).
 * Beside an upright arch the one on the other trip goes from about the middle of that half to the end of the
 * dashed line, and the one on the trip that stands from about its middle to where the arch lands. Under an arch
 * that winds, and on a loop with no arch (`arch` is not given), the other trip keeps its arrowhead where it is.
 * A trip that the loop hides (`hidden`) has no arrowhead in either view.
 */
export function switchHeads(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, arch: ArchedWayBack | undefined, trip: LoopTrip, hidden?: HomeLoopTrip): SwitchHeads {
  const spans = unhidden(shownSpans(laid, home, end), hidden)
  const out = ringHeadAngle(laid, MIDDLE_OUT, spans.wayOut)
  const back = ringHeadAngle(laid, MIDDLE_BACK, spans.wayBack)
  const [stays, risen] = trip === 'wayOut' ? [back, out] : [out, back]
  return {
    lies: { lying: stays, standing: arch && !arch.outside.winds ? intoEndAngle(laid, arch.floor) : stays },
    rises: { lying: risen, standing: arch && !arch.away && laid.rx >= HOME_LOOP_LOOK.leastHeadRx ? arch.outside.to : null },
  }
}

/** The angle of the ring at which the tip of an arrowhead is at a moment of the switch (`flat`), on its way from where the flat view has it to where the 3D view has it; null where neither view has it. */
export const slideAngle = ({ lying, standing }: HeadSlide, flat: number): number | null => (lying === null ? standing : standing === null ? lying : flat * lying + (1 - flat) * standing)

/**
 * Stands an arrowhead of a loop for a moment of the switch between the views (`flat`: 1 in the flat view, 0 in
 * the 3D view). Its tip goes along its line from where the flat view has it to where the 3D view has it; one that
 * only one of the two views has grows from nothing toward that view. On the trip that lies it is flat on the ring at
 * height `y`. On the trip that rises (`rising`) its tip is on the line as it stands in that moment, it points the way
 * the line runs there and is as round as it is steep. It is written into `head`: nothing is made. False where
 * neither view has it.
 */
export function headAtSwitch(laid: LaidHomeLoop, slide: HeadSlide, flat: number, y: number, head: HeadPlacement, rising?: RisingWayBack): boolean {
  const { lying, standing } = slide
  const a = slideAngle(slide, flat)
  if (a === null) return false
  const share = lying === null ? 1 - flat : standing === null ? flat : 1
  head.length = HEAD.length * share
  head.width = HEAD.width * share
  if (rising) risenAt(rising, a, head.at, head.direction)
  else {
    head.direction.y = 0
    standOnRing(head, laid, a, y)
  }
  head.thickness = headThickness(HEAD.width, Math.abs(head.direction.y)) * share
  return true
}

/**
 * The arrowhead at the end of the dashed line beside an upright arch, at height `y`: its tip where the last of the
 * stretches `floor` ends, flat and pointing the way the ring runs there (`intoEndAngle`).
 */
function headIntoEnd(laid: LaidHomeLoop, floor: readonly HomeLoopSpan[], y: number): HeadPlacement[] {
  return headOnRing(laid, intoEndAngle(laid, floor), y)
}

/**
 * The upright piece from where the line on the floor meets a shape of another layer than its own (`reaches`) to
 * the height of the base of that shape: it says which shape the loop reaches. None where nothing of the loop is
 * drawn on the floor there.
 */
const uprightTo = (reaches: Vec3 | undefined, base: number): Vec3[] => (reaches ? [reaches, { x: reaches.x, y: base, z: reaches.z }] : [])

/**
 * The upright pieces at the shapes that the trip on the floor passes and that stand on another layer than the
 * home of the loop: one at each place where the dashed line (`lies`, at height `y`) is cut at the outline of
 * such a shape, as at an end on another layer. None where the line is not cut there: it ends under a name.
 * `out`: the trip out stands, so the trip back lies.
 */
function uprightsToPassed(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, lies: readonly HomeLoopSpan[], y: number, out: boolean, passed: PassedHeights | undefined): Vec3[] {
  const shapes = out ? laid.bend?.back : laid.bend?.out
  if (!passed || !shapes || shapes.length === 0) return []
  const feet = out ? passed.back : passed.out
  const baseOf = (shape: NodeItem): number | undefined => {
    const foot = feet[shapes.indexOf(shape)]
    return foot && foot.on.floor !== passed.home.floor ? foot.base : undefined
  }
  const cutAt = (side: 'from' | 'to', a: number, base: number | undefined): Vec3[] => (base !== undefined && lies.some((span) => span[side] === a) ? uprightTo(onPlane(laid, a, y), base) : [])
  return stretchesBetween(laid, home, end, !out).flatMap(({ from, to, leaves, lands }) => [...cutAt('from', from, baseOf(leaves)), ...cutAt('to', to, baseOf(lands))])
}

/**
 * What the 3D view draws of a laid loop between its two shapes. One trip (`trip`: the one that the stage is told,
 * where none is handed) stands up as an arch between the tops of its two shapes, in an upright plane through its
 * two feet (geometry/homeLoopArch.ts), with its arrowhead where it lands: the way out from its home to its end,
 * the way back from its end to its home. Beside the arch lies its shadow on the floor, in the colour of the loop
 * mixed toward the background: the arch laid on its side. A loop that stands so is its arch and that line alone:
 * the line is the other trip where the flat view draws it, dashed, with an arrowhead at its end.
 * Where its shapes stand on one layer nothing else is drawn of it; between two layers one upright piece
 * stands from where the dashed line meets the end to the height of the base of the end, and at a shape of
 * another layer that the dashed line passes one stands at each side of it (`uprightsToPassed`). An arch that winds round
 * a pair that stand over each other keeps the other trip as the flat view draws it and has the trip that stands
 * as its shadow, under it, with one upright piece from its middle down to the floor; a loop whose arch never
 * comes out from under its shapes has no arch and keeps the other trip.
 * Where the trip that stands passes shapes that are shown it is a chain of hops (geometry/homeLoopArch.ts,
 * `archHops`): it comes down on the top of each such shape at the near outline and rises again from the far one,
 * nothing is drawn across the top of the shape, and the one arrowhead stands where the last hop lands. The trip
 * that lies is drawn as beside the one arch. `passed`: what the hops stand on and rise by, of a loop that passes
 * shown shapes (`passedHeights`).
 * Of a trip that the loop hides (`hidden`) nothing is drawn. Hidden with the trip that stands: its arch or hops,
 * the arrowhead where it lands and, of an arch that winds, the dashed line under it with its upright piece. Hidden
 * with the trip that lies: its line, its arrowhead and its upright pieces. A trip is left out only where the other
 * has a line to draw: something of every loop is drawn.
 */
export function archedHomeLoop(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, color: Color, background: Color, level: number, heights: ArchHeights, trip: LoopTrip = archedTrip(), passed?: PassedHeights, hidden?: HomeLoopTrip): DrawnHomeLoop {
  const y = level + HOME_LOOP_LOOK.lift
  const spans = shownSpans(laid, home, end)
  const out = trip === 'wayOut'
  const [stands, lain] = out ? [spans.wayOut, spans.wayBack] : [spans.wayBack, spans.wayOut]
  const hops = archHops(laid, home, end, heights, passed, trip)
  const hopping = hops.length > 0
  // The lines that stand: the one arch of the trip, or each of its hops, from foot to foot.
  const lines = hopping ? hops.map((hop) => pointsOver(laid, hop.outside, hop.heights, hopStep(laid, hop.outside))) : [archPoints(laid, home, end, heights, Math.PI / piecesOfHalf(laid), trip)]
  const tint = tintOn(color, background)
  const outside: ArchSpan | null = hopping ? { from: hops[0].outside.from, to: hops[hops.length - 1].outside.to, ...(out && { wayOut: true as const }) } : archSpan(laid, home, end, trip)
  const upright = outside !== null && !outside.winds
  const standing: HomeLoopTrip = out ? 'out' : 'back'
  // A hidden trip is left out only where the other has a line to draw: the arch where the trip that lies shows, the trip that lies where the arch comes out.
  const away = hidden === standing && lain.length > 0
  const lies = hidden !== undefined && hidden !== standing && outside !== null ? [] : lain
  const lying = spanSegments(laid, lies, y)
  const floor = upright ? lies : outside && !away ? stands : []
  const dashed = upright ? lying : spanSegments(laid, floor, y)
  const middle = dashed.length > 0 && !upright ? archMiddle(laid, home, end, heights, trip) : null
  // The way out ends at the end of the loop, and the way back begins there.
  const atEnd = out ? lying[0] : lying.at(-1)
  return {
    segments: [...(upright ? [] : lying), ...(away ? [] : lines.flatMap((line) => line.slice(1).flatMap((point, at) => [line[at], point])))],
    heads: [...(upright ? headIntoEnd(laid, floor, y) : ringHeads(laid, out ? { wayOut: [], wayBack: lies } : { wayOut: lies, wayBack: [] }, y)), ...(away ? [] : headAtEndOf(laid, lines[lines.length - 1].slice(-2)))],
    color: tint,
    shown: away ? lies : [...spans.wayOut, ...spans.wayBack],
    height: y,
    shadow: {
      pieces: [
        ...dashed,
        ...(middle ? [middle, { x: middle.x, y, z: middle.z }] : []),
        ...(home.layerId === end.layerId ? [] : uprightTo(atEnd, heights.endBase)),
        ...uprightsToPassed(laid, home, end, lies, y, out, passed),
      ],
      color: mix(tint, background, HOME_LOOP_SHADOW.toBackground),
    },
    ...(outside && { arch: { outside, heights, floor, ...(hopping && { hops }), ...(away && { away }) } }),
  }
}

import { archAt, archMiddle, archPoints, archSpan } from '../../geometry/homeLoopArch'
import type { ArchHeights, ArchSpan } from '../../geometry/homeLoopArch'
import { ringPoint, shownSpans } from '../../geometry/homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { mix } from '../../model/colors'
import type { Color, NodeItem, Vec3 } from '../../model/types'
import type { HeadPlacement } from '../edges/layout'
import { arrowSize, dashPattern, headThickness } from '../edges/look'
import type { DashPattern } from '../edges/look'
import { tintOn } from '../edges/tint'

/** How a loop is drawn on its layer: a line along what of its ellipse is shown and two arrowheads, in world units. */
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
  /** Where its way back stands up as an arch, the line is never thinner on the screen than this many pixels. */
  leastArchPx: 2,
} as const

/**
 * Beside its arch a loop has a shadow: one thin dashed line on the floor, the arch laid on its side. It is the way
 * out as the flat view draws it, from the home to the end. Between two layers the shadow is also upright from the
 * middle of the arch to the floor and from where that line ends to the height of the base of the end. In world units.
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
 * along the way back; where the way back stands up as an arch, out on the floor beside the arch and back over it.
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

/** The length of the ring of a loop as the flat view draws it, both halves: near enough the outline of its ellipse. */
export function ringLength(laid: Pick<LaidHomeLoop, 'rx' | 'ry'>): number {
  return 2 * Math.PI * Math.sqrt((laid.rx * laid.rx + laid.ry * laid.ry) / 2)
}

/** The straight pieces of one half of the loop. */
export function piecesOfHalf(laid: Pick<LaidHomeLoop, 'rx' | 'ry'>): number {
  return Math.max(HOME_LOOP_LOOK.leastPieces, Math.min(HOME_LOOP_LOOK.mostPieces, Math.round(ringLength(laid) / 2 / HOME_LOOP_LOOK.pieceLength)))
}

/**
 * The seconds that a lap of a loop takes at speed 1, by the length of its ring alone, the same in both views. A
 * shorter loop is round sooner and its arrowheads run faster along their line. Only a ring so short or so long
 * that the least or the most holds its lap may run slower along its line than a longer one.
 */
export function lapSecondsOf(laid: Pick<LaidHomeLoop, 'rx' | 'ry'>): number {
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

/**
 * Stands an arrowhead with its tip on the loop at the angle `a`, at height `y`, pointing the way the loop runs
 * there: the direction its point moves in as the angle grows. Returns how far the line runs there for each unit
 * of the angle.
 */
function standOnRing(head: HeadPlacement, laid: LaidHomeLoop, a: number, y: number): number {
  const dx = -laid.along.x * laid.rx * Math.sin(a) + laid.across.x * laid.ry * Math.cos(a)
  const dz = -laid.along.z * laid.rx * Math.sin(a) + laid.across.z * laid.ry * Math.cos(a)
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

/**
 * The loop's arrowheads at height `y`: one about half-way out, one about half-way back, each on the line and
 * pointing the way the loop runs there. An arrowhead stands only where the line is drawn under the whole of it;
 * none stands on a loop too short for them.
 */
export function ringHeads(laid: LaidHomeLoop, spans: { wayOut: readonly HomeLoopSpan[]; wayBack: readonly HomeLoopSpan[] }, y: number): HeadPlacement[] {
  if (laid.rx < HOME_LOOP_LOOK.leastHeadRx) return []
  const size = arrowSize(HOME_LOOP_LOOK.width)
  return [
    { middle: 1.5 * Math.PI, shown: spans.wayOut },
    { middle: 2.5 * Math.PI, shown: spans.wayBack },
  ].flatMap(({ middle, shown }): HeadPlacement[] => {
    const a = middle + HOME_LOOP_LOOK.headAhead / laid.rx
    // About the middle of a half the line runs `rx` for each unit of the angle: the head's foot is its length back.
    const foot = a - size.length / laid.rx
    if (!shown.some((span) => span.from <= foot && a <= span.to)) return []
    const head = flatHead(size.length, size.width)
    standOnRing(head, laid, a, y)
    return [head]
  })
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
 * Stands a traveller on a loop whose way back is an arch, at `place` of its lap. Out, from the home to the end, it
 * lies on the dashed line on the floor at height `y`: beside an upright arch where the flat view takes it out
 * (`standFlat`), under an arch that winds where the arch stands, pointing at the end. It is drawn where that
 * line is drawn. Back, its tip is on the arch, it points the way the arch runs there and is as round as it is
 * steep; it is drawn on the one stretch of the arch, over the names too. False where the line is not there for
 * the whole of it.
 */
function standByArch(laid: LaidHomeLoop, { outside, heights, floor }: ArchedWayBack, place: number, y: number, head: HeadPlacement, least?: LeastLength): boolean {
  const back = place >= 0.5
  if (!back && !outside.winds) return standFlat(laid, floor, place, y, head, least)
  // Out it goes against the angle, from the home's tip to the end's; back it goes with it.
  const a = Math.PI * (back ? 1 + 2 * place : 3 - 2 * place)
  const run = archAt(laid, outside, heights, a, head.at, head.direction)
  if (back) {
    head.thickness = headThickness(TRAVELLER.width, Math.abs(head.direction.y))
    if (a - TRAVELLER.length / run < outside.from || outside.to < a) return false
    if (!least) return true
    archAt(laid, outside, heights, outside.from, lineEnd, runsThere)
    return grown(head, least, lineEnd)
  }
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
 * on a loop too short for arrowheads: what `head` holds then is not drawn. A loop whose way back stands up as an
 * arch (`arch`) is travelled on its dashed line and over the arch (`standByArch`). With `least` it is grown to the length
 * that `least` says, as far as its line reaches behind its tip (`grown`); without, it is its own size.
 */
export function travellerAt(laid: LaidHomeLoop, shown: readonly HomeLoopSpan[], place: number, y: number, head: HeadPlacement, arch?: ArchedWayBack, least?: LeastLength): boolean {
  if (laid.rx < HOME_LOOP_LOOK.leastHeadRx) return false
  head.length = TRAVELLER.length
  head.width = TRAVELLER.width
  return arch ? standByArch(laid, arch, place, y, head, least) : standFlat(laid, shown, place, y, head, least)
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
  /** Where its way back stands up as an arch: its dashed line on the floor and its upright pieces. A loop that lies flat has none. */
  shadow?: LoopShadow
  /** Where its way back stands up as an arch and comes out from under its shapes: what travels on it reads. */
  arch?: ArchedWayBack
}

/**
 * The way back of a loop that stands up as an arch: its one stretch outside both shapes, the heights of the arch,
 * and the stretches of its dashed line on the floor, as angles of its ring: beside an upright arch its way out as
 * the flat view draws it, under an arch that winds round its pair its way back. The one place for that line: what
 * draws it, the arrowhead at its end, what travels on it and whoever looks for it read these stretches of the ring.
 */
export interface ArchedWayBack {
  outside: ArchSpan
  heights: ArchHeights
  floor: readonly HomeLoopSpan[]
}

/** The shadow of a loop: the straight pieces of its one dashed line as pairs of points, and their colour. */
export interface LoopShadow {
  pieces: Vec3[]
  color: Color
}

/**
 * What is drawn of a laid loop between its two shapes: its line outside them, less the gaps at their names, and
 * its arrowheads, a little over the plane of its home's layer, which lies at `level`; in its own colour as a
 * diagram of this background shows it. A loop that is drawn out to a place has no shape at its end (`end` is null).
 */
export function drawnHomeLoop(laid: LaidHomeLoop, home: NodeItem, end: NodeItem | null, color: Color, background: Color, level: number): DrawnHomeLoop {
  const y = level + HOME_LOOP_LOOK.lift
  const spans = shownSpans(laid, home, end)
  const shown = [...spans.wayOut, ...spans.wayBack]
  return { segments: spanSegments(laid, shown, y), heads: ringHeads(laid, spans, y), color: tintOn(color, background), shown, height: y }
}

/**
 * An arrowhead with its tip on the last point of a piece, pointing along it: where an arch comes down on the
 * home. It is as round as it is steep. None on a loop too short for arrowheads, and none without a piece or on
 * one of no length.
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
 * The arrowhead at the end of the dashed line beside an upright arch, at height `y`: its tip where the last of the
 * stretches `floor` ends, at the end of the loop, flat and pointing the way the ring runs there. None on a loop
 * too short for arrowheads, and none where that stretch reaches less far than the arrowhead is long.
 */
function headIntoEnd(laid: LaidHomeLoop, floor: readonly HomeLoopSpan[], y: number): HeadPlacement[] {
  const last = floor.at(-1)
  if (laid.rx < HOME_LOOP_LOOK.leastHeadRx || !last) return []
  const { length, width } = arrowSize(HOME_LOOP_LOOK.width)
  const [begins, ends] = [ringPoint(laid, last.from), ringPoint(laid, last.to)]
  if (Math.hypot(ends.x - begins.x, ends.z - begins.z) < length) return []
  const head = flatHead(length, width)
  standOnRing(head, laid, last.to, y)
  return [head]
}

/**
 * Between two layers, the upright piece from where the loop is drawn out to on the floor (`reaches`) to the height
 * of the base of the end: it says which shape the loop reaches. None on one layer, and none where nothing of the
 * loop is drawn out on the floor.
 */
function uprightToEnd(home: NodeItem, end: NodeItem, reaches: Vec3 | undefined, endBase: number): Vec3[] {
  if (!reaches || home.layerId === end.layerId) return []
  return [reaches, { x: reaches.x, y: endBase, z: reaches.z }]
}

/**
 * What the 3D view draws of a laid loop between its two shapes. Its way back stands up as an arch from the top
 * of its end to the top of its home, in an upright plane through its two feet (geometry/homeLoopArch.ts), with
 * its arrowhead where it lands. Beside the arch lies its shadow on the floor, in the colour of the loop mixed
 * toward the background: the arch laid on its side. A loop that stands so is its arch and that line alone: the
 * line is its way out where the flat view draws it, dashed, with an arrowhead at its end on the side of the end.
 * Where its two shapes stand on one layer nothing else is drawn of it; between two layers one upright piece
 * stands from the middle of the arch down to the floor. An arch that winds round a pair that stand over each
 * other keeps its way out as the flat view draws it and has its way back as its shadow, under it; a loop whose
 * way back never comes out from under its shapes has no arch and keeps its way out.
 */
export function archedHomeLoop(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, color: Color, background: Color, level: number, heights: ArchHeights): DrawnHomeLoop {
  const y = level + HOME_LOOP_LOOK.lift
  const spans = shownSpans(laid, home, end)
  const arch = archPoints(laid, home, end, heights, Math.PI / piecesOfHalf(laid))
  const tint = tintOn(color, background)
  const outside = archSpan(laid, home, end)
  const upright = outside !== null && !outside.winds
  const wayOut = spanSegments(laid, spans.wayOut, y)
  const floor = upright ? spans.wayOut : outside ? spans.wayBack : []
  const dashed = upright ? wayOut : spanSegments(laid, floor, y)
  const middle = dashed.length > 0 && !(upright && home.layerId === end.layerId) ? archMiddle(laid, home, end, heights) : null
  return {
    segments: [...(upright ? [] : wayOut), ...arch.slice(1).flatMap((point, at) => [arch[at], point])],
    heads: [...(upright ? headIntoEnd(laid, floor, y) : ringHeads(laid, { wayOut: spans.wayOut, wayBack: [] }, y)), ...headAtEndOf(laid, arch.slice(-2))],
    color: tint,
    shown: [...spans.wayOut, ...spans.wayBack],
    height: y,
    shadow: {
      pieces: [...dashed, ...(middle ? [middle, { x: middle.x, y, z: middle.z }] : []), ...uprightToEnd(home, end, wayOut.at(-1), heights.endBase)],
      color: mix(tint, background, HOME_LOOP_SHADOW.toBackground),
    },
    ...(outside && { arch: { outside, heights, floor } }),
  }
}

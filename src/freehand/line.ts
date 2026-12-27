import type { Vec2 } from '../model/types'
import { chance, seedOf, within, type Next } from './seed'

/**
 * Every number of the look of a line drawn by hand, in units of the drawing. Who wants another look changes a
 * number here and nowhere else.
 */
export const FREEHAND = {
  /** The most an end, a control point or a knot is pushed by chance: the one push of the pen. */
  amp: 2.56,
  /** On a short line the push is at most this share of its length. */
  ampShare: 1 / 12,
  /** Up to this length the push is whole; beyond it the push falls with the root of `full / length`. */
  full: 160,
  /** The least share of its push that a long line keeps. */
  gainLeast: 0.4,
  /** The bow of a line, as a share of its length. */
  bowShare: 0.016,
  /** The most a line bows, whatever its length: as far as the pen is pushed, and as far as a straight side of a loop may bow. */
  bowMost: 2.56,
  /** Where the two control points stand along the line, as shares of its length. */
  at: [0.35, 0.7],
  /** How far a control point may stand from its share along the line. */
  atWithin: 0.08,
  /** The line of a shape stands off the body by this share of the shorter side of the shape at the most: a small shape is drawn calmer. */
  offShare: 1 / 10,
  /** How many pushes a line stands off its clean ring at the most: its bow and its push together. */
  offPushes: 2,
  /** How far a side runs past its corner, as the least and the most share of its push. */
  over: [0.1, 0.6],
  /** A ring of this many points at the most is drawn side by side; a ring of more is a loop. */
  sides: 12,
  /** A loop has a step for every so many units of the way round its box. */
  step: 40,
  /** The fewest and the most steps round a loop that its size asks for; where its ring turns it has more knots. */
  knots: [8, 24],
  /** A connector has a knot for every so many units of its way. */
  runStep: 100,
  /** The most a connector is pushed off its route: a dot of a run, 18 wide, covers both passes of its line. */
  runAmp: 3,
  /** The most the second pass of a connector stands off the first, as a share of `runAmp`: one line gone over twice, never two lines. */
  runApart: 1 / 2,
  /** How often the wave turns that reads the number of a knot once more, for how far the second pass stands off there. */
  runApartTurns: 7,
  /** The longest piece of a connector's line. */
  runPiece: 100 / 6,
  /** The push of a connector is nought at the two ends of its way and whole this far from them. */
  runRise: 12,
  /** The degrees by which each stroke of an open arrowhead turns off its line, with their sine and cosine. */
  headTurn: 26,
  headSine: 0.4384,
  headCosine: 0.8988,
  /** The share of its push that a stroke of an open arrowhead keeps. */
  headCalm: 0.5,
  /** The straight pieces that a cubic is cut into. */
  pieces: 6,
  /** A sign of a name stands off its base line, up or down, by this share of the size of its text at the most. */
  penOff: 0.014,
  /** A sign of a name leans to either side: at one size over its base line it stands this share of the size aside at the most. */
  penLean: 0.02,
  /** A point of a stroke of a sign is pushed by this share of the size of its text at the most, across and up together. */
  penPush: 0.012,
} as const

/** How a line is drawn. */
export interface LineLook {
  /** One stroke, or a second stroke over it, pushed as far by numbers of its own. */
  passes: 1 | 2
  /** The share of its push that the line keeps, from 0 to 1; 1 where it is not said. */
  calm?: number
  /** Whether the line runs past its two ends, as a side runs past its corners; a free stroke does not. */
  over?: boolean
  /** The share of its push and of its bow that the line keeps because its shape is small (`calmOfBox`); 1 where it is not said. */
  small?: number
}

/** A clean line from A to B with what is the same in every pass over it. */
interface Clean {
  ax: number
  az: number
  bx: number
  bz: number
  /** The unit direction along the line; across it is (-alongZ, alongX). */
  alongX: number
  alongZ: number
  /** How far the middle of the line stands to one side, with its sign. */
  bow: number
  over: boolean
}

/** The share of its push that a line of a length keeps: all of it up to `full`, less beyond, never under `gainLeast`. */
function gain(length: number): number {
  return length <= FREEHAND.full ? 1 : Math.max(FREEHAND.gainLeast, Math.sqrt(FREEHAND.full / length))
}

/**
 * The share of its push that the line of a shape keeps, by the box of its ring: all of it while the line then
 * stands off the body by no more than `offShare` of the shorter side, and less by that share on a smaller box.
 * The one rule by which a small shape is drawn calmer, for sides and for a loop alike.
 */
export function calmOfBox(width: number, depth: number): number {
  const share = (Math.min(width, depth) * FREEHAND.offShare) / (FREEHAND.amp * FREEHAND.offPushes)
  return Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0
}

/** How far a line runs past one of its ends. It takes its number where the line does not run past, so that a free stroke and a side take the same numbers. */
function runPast(next: Next, push: number, over: boolean): number {
  const share = FREEHAND.over[0] + next() * (FREEHAND.over[1] - FREEHAND.over[0])
  return over ? push * share : 0
}

/** One pass over a clean line: eight numbers taken, one cubic appended. */
function stroke(next: Next, line: Clean, push: number, out: number[]): void {
  const { ax, az, bx, bz, alongX, alongZ, bow } = line
  const startAcross = within(next, push / 2)
  const startPast = runPast(next, push, line.over)
  const firstAlong = FREEHAND.at[0] + within(next, FREEHAND.atWithin)
  const firstAcross = bow + within(next, push)
  const secondAlong = FREEHAND.at[1] + within(next, FREEHAND.atWithin)
  const secondAcross = bow + within(next, push)
  const endAcross = within(next, push / 2)
  const endPast = runPast(next, push, line.over)
  out.push(
    ax - alongX * startPast - alongZ * startAcross,
    az - alongZ * startPast + alongX * startAcross,
    ax + (bx - ax) * firstAlong - alongZ * firstAcross,
    az + (bz - az) * firstAlong + alongX * firstAcross,
    ax + (bx - ax) * secondAlong - alongZ * secondAcross,
    az + (bz - az) * secondAlong + alongX * secondAcross,
    bx + alongX * endPast - alongZ * endAcross,
    bz + alongZ * endPast + alongX * endAcross,
  )
}

/**
 * The line from A to B as a hand draws it: its ends wander, its middle bows to one side, and a second pass goes
 * over it. Appends a cubic of 8 numbers a pass (x0 z0 x1 z1 x2 z2 x3 z3), the first pass first. It takes one
 * number for the side of the bow and eight a pass, whatever the length, so the first pass of two is the line
 * of one pass. A length of nought or a number that is not finite appends nothing and takes no number.
 */
export function freehandLine(next: Next, ax: number, az: number, bx: number, bz: number, look: LineLook, out: number[]): void {
  const length = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az))
  const calm = look.calm ?? 1
  if (!Number.isFinite(length) || length === 0 || !Number.isFinite(calm)) return
  const small = look.small ?? 1
  const push = Math.min(FREEHAND.amp, length * FREEHAND.ampShare) * gain(length) * Math.min(1, Math.max(0, calm)) * small
  const side = next() >= 0.5 ? 1 : -1
  const line: Clean = { ax, az, bx, bz, alongX: (bx - ax) / length, alongZ: (bz - az) / length, bow: side * Math.min(length * FREEHAND.bowShare, FREEHAND.bowMost) * small, over: look.over === true }
  stroke(next, line, push, out)
  if (look.passes === 2) stroke(next, line, push, out)
}

/** Numbers a cubic: x0 z0 x1 z1 x2 z2 x3 z3. */
export const CUBIC = 8

/**
 * The sides of a ring as a hand draws them: each side is a line of its own that runs past its corners, by the
 * generator of `seedText` and its number in the ring, so that a side keeps its line whatever the others do.
 * Appends the first pass of every side, then the second pass of every side. A small ring is drawn calmer, by
 * its box (`calmOfBox`). A ring of under 3 points, of more points than `FREEHAND.sides`, or with a number that
 * is not finite appends nothing.
 */
export function freehandSides(seedText: string, ring: readonly Vec2[], passes: 1 | 2, calm: number, out: number[]): void {
  if (ring.length < 3 || ring.length > FREEHAND.sides || !ring.every((point) => Number.isFinite(point.x) && Number.isFinite(point.z))) return
  const xs = ring.map((point) => point.x)
  const zs = ring.map((point) => point.z)
  const look: LineLook = { passes, calm, over: true, small: calmOfBox(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) }
  const side: number[] = []
  const secondPasses: number[] = []
  ring.forEach((from, k) => {
    const to = ring[(k + 1) % ring.length]
    side.length = 0
    freehandLine(chance(seedOf(`${seedText}|${k}`)), from.x, from.z, to.x, to.z, look, side)
    out.push(...side.slice(0, CUBIC))
    secondPasses.push(...side.slice(CUBIC))
  })
  out.push(...secondPasses)
}

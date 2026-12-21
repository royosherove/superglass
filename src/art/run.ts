import { rgb } from '../model/cssColour'
import type { Paint } from '../model/cssColour'
import type { Color } from '../model/types'
import type { Box } from './flatten'

/**
 * How a fill runs from one colour to the next (a gradient), and the one place that answers for it: its bounds,
 * its colour at the middle and at a point, the key by which two runs that are alike are one, its SVG text, and
 * whether a colour painted over it is still its own.
 */

/** One colour of a run and where along the run it stands: 0 at its start, 1 at its end. */
export interface RunStop {
  offset: number
  color: Color
}

/** A run along a line from one point to another, or outward from the centre of a circle, in the picture's own units. */
export type Run =
  | { kind: 'linear'; x1: number; y1: number; x2: number; y2: number; stops: readonly RunStop[] }
  | { kind: 'radial'; cx: number; cy: number; r: number; stops: readonly RunStop[] }

export const RUN_LIMITS = {
  /** A run of fewer stops is one colour. */
  minStops: 2,
  /** A stop after these is not kept. */
  maxStops: 8,
  /** Decimals that a number of a run is kept to. */
  decimals: 3,
  /** A number of a run lies within this of nought, either way. */
  reach: 10_000,
  /** Bands of one colour across a run where it is drawn in triangles. */
  bands: 12,
  /** Cuts across the top of one shape at the most. */
  cuts: 20,
  /** Triangles of all the tops of one picture that run, at the most: a top that would pass it is one colour. */
  topTriangles: 48_000,
} as const

const BLACK: Color = '#000000'

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * A colour written as `#rgb` or `#rrggbb`, as six digits in lower case; null where the text is neither. It stands
 * here, with no import of the model's defaults, because those read their pictures through the artwork parser.
 */
export function sixDigits(text: string): Color | null {
  const hex = text.trim().toLowerCase()
  if (!HEX.test(hex)) return null
  return hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex
}

/** The place along a run that its one flat colour is taken from. */
const MIDDLE = 0.5

/** A stop as a reader of gradients holds it: opaque where it says no opacity. */
interface StopRead extends RunStop {
  alpha?: number
}

/**
 * The colour of a list of stops at a place along them: the first stop where it stands at or past the place,
 * the last where every stop stands before it, else between the two around the place.
 */
function atPlace(stops: readonly StopRead[], place: number): Paint {
  if (stops.length === 0) return { color: BLACK, alpha: 1 }
  const after = stops.findIndex((s) => s.offset >= place)
  if (after <= 0) {
    const only = after === 0 ? stops[0] : stops[stops.length - 1]
    return { color: only.color, alpha: only.alpha ?? 1 }
  }
  const a = stops[after - 1]
  const b = stops[after]
  const t = b.offset > a.offset ? (place - a.offset) / (b.offset - a.offset) : 0
  const channel = (i: number) => {
    const from = Number.parseInt(a.color.slice(i, i + 2), 16)
    const to = Number.parseInt(b.color.slice(i, i + 2), 16)
    return from + (to - from) * t
  }
  const from = a.alpha ?? 1
  return rgb(channel(1), channel(3), channel(5), from + ((b.alpha ?? 1) - from) * t)
}

/**
 * The colour of a list of stops at the middle of their run. The stops are taken as they stand: colours of six
 * digits, each place at or behind the one before.
 */
export function middleOfStops(stops: readonly StopRead[]): Paint {
  return atPlace(stops, MIDDLE)
}

/** A number of a run as it is kept: within reach, to three decimals; nought where it is no number. */
function kept(n: number): number {
  const scale = 10 ** RUN_LIMITS.decimals
  const held = Math.min(RUN_LIMITS.reach, Math.max(-RUN_LIMITS.reach, n))
  // `|| 0` turns what is no number, and a nought with a minus, into nought.
  return Math.round(held * scale) / scale || 0
}

/**
 * The stops of a run as they are kept: no more than a run may hold, each colour as six lower-case digits (black
 * where it is no `#rgb` or `#rrggbb`), each place within the run and at or behind the one before.
 */
function stopsOf(run: Run): RunStop[] {
  let last = 0
  return run.stops.slice(0, RUN_LIMITS.maxStops).map((stop) => {
    last = Math.min(1, Math.max(last, kept(stop.offset)))
    return { offset: last, color: sixDigits(stop.color) ?? BLACK }
  })
}

/**
 * A run as it is kept and written: every number within reach and to three decimals, its stops as they are kept.
 * A reader that holds a run so holds what the writer's text reads back as.
 */
export function keptRun(run: Run): Run {
  const stops = stopsOf(run)
  return run.kind === 'linear'
    ? { kind: 'linear', x1: kept(run.x1), y1: kept(run.y1), x2: kept(run.x2), y2: kept(run.y2), stops }
    : { kind: 'radial', cx: kept(run.cx), cy: kept(run.cy), r: kept(run.r), stops }
}

type Linear = Extract<Run, { kind: 'linear' }>

/**
 * A linear run that is said in the box of an element, its ends as fractions of the box, as a run in the
 * picture's own units; null where the box has no width or no height, or where an end is no number within reach.
 *
 * The lines of one colour stretch with the box. So in a box that is not square a slanted run does not end at
 * its second point moved: it starts at the first point moved and ends where the line square to the stretched
 * lines of one colour meets the line of the last colour.
 */
export function runInBox(said: Omit<Linear, 'kind'>, box: Box): Linear | null {
  if (!(box.width > 0) || !(box.height > 0)) return null
  const x1 = box.x + said.x1 * box.width
  const y1 = box.y + said.y1 * box.height
  // The box by its longer side, so that neither a huge nor a tiny box takes a product out of what a number holds.
  const size = Math.max(box.width, box.height)
  const wide = box.width / size
  const high = box.height / size
  const dx = said.x2 - said.x1
  const dy = said.y2 - said.y1
  // Square to the stretched lines of one colour: the direction that the run takes in the picture.
  const across = dx * high
  const down = dy * wide
  const along = Math.hypot(dx, dy)
  const square = Math.hypot(across, down)
  const far = square === 0 ? 0 : ((size * wide * high * along) / square) * (along / square)
  const x2 = x1 + across * far
  const y2 = y1 + down * far
  return [x1, y1, x2, y2].every((end) => Math.abs(end) <= RUN_LIMITS.reach) ? { kind: 'linear', x1, y1, x2, y2, stops: said.stops } : null
}

/** How far along a run a point lies, 0 to 1. A line of no length and a circle of no radius are the middle everywhere. */
function placeOf(run: Run, x: number, y: number): number {
  if (run.kind === 'radial') return run.r > 0 ? Math.min(1, Math.hypot(x - run.cx, y - run.cy) / run.r) : MIDDLE
  const dx = run.x2 - run.x1
  const dy = run.y2 - run.y1
  const length = dx * dx + dy * dy
  return length > 0 ? Math.min(1, Math.max(0, ((x - run.x1) * dx + (y - run.y1) * dy) / length)) : MIDDLE
}

/** The one flat colour that stands for a run wherever it cannot be drawn: its colour at the middle. */
export function middleOf(run: Run): Color {
  return atPlace(stopsOf(run), MIDDLE).color
}

/** The colour of a run at a point of the picture, in the picture's own units. */
export function colourAt(run: Run, x: number, y: number): Color {
  return atPlace(stopsOf(run), placeOf(run, x, y)).color
}

/** A run in SVG's words: the element's name, then everything after the name of the run. */
function said(run: Run): { tag: string; rest: string } {
  const stops = stopsOf(run)
    .map((stop) => `<stop offset="${stop.offset}" stop-color="${stop.color}"/>`)
    .join('')
  return run.kind === 'linear'
    ? { tag: 'linearGradient', rest: `x1="${kept(run.x1)}" y1="${kept(run.y1)}" x2="${kept(run.x2)}" y2="${kept(run.y2)}">${stops}` }
    : { tag: 'radialGradient', rest: `cx="${kept(run.cx)}" cy="${kept(run.cy)}" r="${kept(run.r)}">${stops}` }
}

/** The key of a run: two runs that would be written alike have one key. */
export function runKey(run: Run): string {
  const { tag, rest } = said(run)
  return `${tag} ${rest}`
}

/** The id that a gradient may lie under: lower-case letters, digits and dashes, a letter first. */
const ID = /^[a-z][a-z0-9-]*$/

/**
 * A run as an SVG gradient under `id`, in the picture's own units: for a file that holds several pictures and
 * makes its own ids. Every value in it is a number written here, a colour of six digits or that id, and an id
 * that is anything but lower-case letters, digits and dashes after a first letter is refused: nothing of the
 * text that a run was read from is carried.
 */
export function runSvgUnder(run: Run, id: string): string {
  if (!ID.test(id)) throw new Error('The id of a gradient is lower-case letters, digits and dashes, a letter first.')
  const { tag, rest } = said(run)
  return `<${tag} id="${id}" gradientUnits="userSpaceOnUse" ${rest}</${tag}>`
}

/** A run as an SVG gradient named `g<n>`, as a picture that stands alone names its runs (`runSvgUnder`). */
export function runSvg(run: Run, n: number): string {
  return runSvgUnder(run, `g${Number.isSafeInteger(n) && n >= 1 ? n : 1}`)
}

/** Whether two colours are written alike, in upper or lower case. */
export function sameColour(a: Color, b: Color): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/**
 * Whether the colour painted on an element is still the middle of its run. Where it is not (a colour of the
 * person's, a mark colour, one ink), the element is painted in that one colour.
 */
export function stillTheMiddle(painted: Color, run: Run): boolean {
  return sameColour(painted, middleOf(run))
}

/**
 * A run along a line as a painter of triangles cuts it: how far along the run a point lies, not held between its
 * ends (0 on the line across its start, 1 on the line across its end), and the places of its stops as they are
 * kept. Null where such a painter has one colour to paint: a line of no length, and a run outward from a circle.
 */
export function runAcross(run: Run): { along: (x: number, y: number) => number; stops: readonly number[] } | null {
  if (run.kind !== 'linear') return null
  const dx = run.x2 - run.x1
  const dy = run.y2 - run.y1
  const length = dx * dx + dy * dy
  if (!Number.isFinite(length) || length <= 0) return null
  return { along: (x, y) => ((x - run.x1) * dx + (y - run.y1) * dy) / length, stops: stopsOf(run).map((stop) => stop.offset) }
}

/**
 * A FILL THAT RUNS FROM ONE COLOUR INTO ANOTHER: three flat words on the style of a shape or a zone, each
 * optional and never written empty. `fillFrom` and `fillTo` are the colours where the fill starts and where it
 * ends; `fillDirection` is one word, and the usual direction, downward, is said by no word. `style.fill` stays
 * the one colour of the shape and is the MIDDLE of the run: whatever reads a fill reads it as ever, and the run
 * is drawn only while the fill still is that middle. This file is the one place that reads the three words:
 * their names, the directions, the run that a shape draws, and the hands that lay a run and take it off.
 */

import { middleOf, sixDigits, stillTheMiddle } from '../art/run'
import type { Run, RunStop } from '../art/run'
import { isDark, mix } from './colors'
import { wearsPicture } from './pictureFill'
import type { Color, NodeItem, NodeStyle, ShapeKind } from './types'

/** The three words of a fill that runs, as a file writes them on a style. */
export const FILL_RUN_WORDS = { from: 'fillFrom', to: 'fillTo', direction: 'fillDirection' } as const

/** The ways a fill runs, as the flat view shows the shape unturned: toward the lower side, the right, the upper side, the left. */
export const FILL_DIRECTIONS = ['down', 'right', 'up', 'left'] as const

export type FillDirection = (typeof FILL_DIRECTIONS)[number]

/** The direction that no word says: a file never writes it. */
export const FILL_DIRECTION_USUAL: FillDirection = 'down'

type Ends = Pick<Extract<Run, { kind: 'linear' }>, 'x1' | 'y1' | 'x2' | 'y2'>

/**
 * Where each direction starts and ends, in shares of the box of the seat: x from its left side to its right, y
 * from its upper side to its lower as the flat view shows the shape unturned. `down` starts at the middle of the
 * upper side, `right` at the middle of the left side, `up` at the middle of the lower side, `left` at the middle
 * of the right side; each ends at the middle of the side across.
 */
const ENDS: Readonly<Record<FillDirection, Ends>> = {
  down: { x1: 0.5, y1: 0, x2: 0.5, y2: 1 },
  right: { x1: 0, y1: 0.5, x2: 1, y2: 0.5 },
  up: { x1: 0.5, y1: 1, x2: 0.5, y2: 0 },
  left: { x1: 1, y1: 0.5, x2: 0, y2: 0.5 },
}

/**
 * The run that a seat draws: its direction as one of the four, its two ends in shares of the box of the seat
 * (what `runInBox` of ../art/run turns into units), and its two colours, each as six digits in lower case.
 */
export interface RunInSeat extends Ends {
  direction: FillDirection
  stops: readonly [RunStop, RunStop]
}

/** The direction that a word says: one of the four, found among them alone; the usual one for no word and for a word that this build does not know. */
function directionOf(word: unknown): FillDirection {
  return FILL_DIRECTIONS.find((direction) => direction === word) ?? FILL_DIRECTION_USUAL
}

/** A colour as six digits in lower case, or null for anything that is no `#rgb` or `#rrggbb`. */
function hex(value: unknown): Color | null {
  return typeof value === 'string' ? sixDigits(value) : null
}

/** A run of two colours in a direction. */
function runOf(from: Color, to: Color, direction: FillDirection): RunInSeat {
  return { direction, ...ENDS[direction], stops: [{ offset: 0, color: from }, { offset: 1, color: to }] }
}

/** The one colour that stands for a run of two colours wherever it is not drawn. */
function middle(run: RunInSeat): Color {
  return middleOf({ kind: 'linear', ...run })
}

/** Whether a shape of this kind draws the run that its style says: what wears a picture runs. Any other kind keeps the words and shows the middle. */
function drawsRun(kind: ShapeKind): boolean {
  // A zone keeps the words and shows its one colour until its floor is drawn running: the piece that draws it takes this line away.
  if (kind === 'zone') return false
  return wearsPicture(kind)
}

/**
 * THE ONE QUESTION of every painter and every teller: the run that this shape draws. Nothing where an end is
 * missing or is no colour, where the kind draws no run, and where the fill is no longer the middle of the two
 * ends (a look, a step of a story, a colour chosen on purpose wrote another): the shape then shows its fill.
 */
export function shapeFillRun(shape: Pick<NodeItem, 'kind' | 'style'>): RunInSeat | undefined {
  const { fill, fillFrom, fillTo, fillDirection } = shape.style
  const from = hex(fillFrom)
  const to = hex(fillTo)
  if (from === null || to === null || !drawsRun(shape.kind)) return undefined
  const run = runOf(from, to, directionOf(fillDirection))
  return stillTheMiddle(hex(fill) ?? fill, { kind: 'linear', ...run }) ? run : undefined
}

/** What a hand says of the run that it lays: both colours, and the direction where it changes. */
export interface FillRunSaid {
  from: Color
  to: Color
  /** Absent: the direction that the style says stays. */
  direction?: FillDirection
}

/**
 * THE ONE WRITER: the style with a run laid on it. Both ends are kept as they are written and the fill becomes
 * their middle, so the shape draws the run from that moment. The usual direction takes the word off. The same
 * style back where an end is no `#rgb` or `#rrggbb`.
 */
export function withFillRun(style: NodeStyle, { from, to, direction }: FillRunSaid): NodeStyle {
  const first = hex(from)
  const last = hex(to)
  if (first === null || last === null) return style
  const next: NodeStyle = { ...style, fill: middle(runOf(first, last, FILL_DIRECTION_USUAL)), fillFrom: from.trim(), fillTo: to.trim() }
  if (direction === FILL_DIRECTION_USUAL) delete next.fillDirection
  else if (direction !== undefined) next.fillDirection = direction
  return next
}

/**
 * THE ONE REMOVER: the style of a shape with the three words taken off. Where the shape draws its run, the fill
 * is the first colour again, as it was written: a run laid on one colour and taken off is that colour. Where it
 * draws none (see `shapeFillRun`), the fill that is shown stays. The same style back where no word stands.
 */
export function withoutFillRun(shape: Pick<NodeItem, 'kind' | 'style'>): NodeStyle {
  const { style } = shape
  const { fillFrom } = style
  if (fillFrom === undefined && style.fillTo === undefined && style.fillDirection === undefined) return style
  const next = { ...style }
  if (fillFrom !== undefined && shapeFillRun(shape) !== undefined) next.fill = fillFrom
  delete next.fillFrom
  delete next.fillTo
  delete next.fillDirection
  return next
}

const WHITE: Color = '#ffffff'
const BLACK: Color = '#000000'

/** How far the second colour of a first press stands from the fill: toward white on a dark fill, toward black on a light one. */
const SHADE = { lighter: 0.45, darker: 0.3 } as const

/**
 * The colour that a first press lays as the end of a run that starts at this fill: lighter on a dark fill,
 * darker on a light one, and never the fill itself. The fill back where it is no `#rgb` or `#rrggbb`.
 */
export function fillRunShade(fill: Color): Color {
  const colour = hex(fill)
  if (colour === null) return fill
  return isDark(colour) ? mix(colour, WHITE, SHADE.lighter) : mix(colour, BLACK, SHADE.darker)
}

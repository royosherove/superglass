/**
 * A FILL THAT RUNS FROM ONE COLOUR INTO ANOTHER: three flat words on the style of a shape or a zone, each
 * optional and never written empty. `fillFrom` and `fillTo` are the colours where the fill starts and where it
 * ends; `fillDirection` is one word, and the usual direction, downward, is said by no word. `style.fill` stays
 * the one colour of the shape and is the MIDDLE of the run: whatever reads a fill reads it as ever, and the run
 * is drawn only while the fill still is that middle. This file is the one place that reads the three words:
 * their names, the directions, the run that a shape draws, and the hands that lay a run and take it off.
 *
 * THE CANVAS runs by the same rule under names of its own on the settings: `backgroundFrom`, `backgroundTo` and
 * `backgroundDirection`, with `background` as the middle. One reading serves both seats.
 */

import { middleOf, sixDigits, stillTheMiddle } from '../art/run'
import type { Run, RunStop } from '../art/run'
import { isDark, mix } from './colors'
import { wearsPicture } from './pictureFill'
import type { Color, DocSettings, NodeItem, NodeStyle, ShapeKind } from './types'

/** The three words of a fill that runs, as a file writes them on a style. */
export const FILL_RUN_WORDS = { from: 'fillFrom', to: 'fillTo', direction: 'fillDirection' } as const

/** The three words of a canvas that runs, as a file writes them on the settings. */
export const CANVAS_RUN_WORDS = { from: 'backgroundFrom', to: 'backgroundTo', direction: 'backgroundDirection' } as const

/** The names that a seat gives the one colour it shows and the three words of its run. */
interface SeatWords {
  readonly colour: string
  readonly from: string
  readonly to: string
  readonly direction: string
}

const STYLE_WORDS: SeatWords = { colour: 'fill', ...FILL_RUN_WORDS }
const CANVAS_WORDS: SeatWords = { colour: 'background', ...CANVAS_RUN_WORDS }

/** A style or the settings as whatever stands under each name: one built in memory may hold anything. */
type Said = Readonly<Record<string, unknown>>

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

/** Whether a word is one of the four directions: found among them alone, never as a key of an object. */
function isFillDirection(word: unknown): word is FillDirection {
  return FILL_DIRECTIONS.some((direction) => direction === word)
}

/** The direction that a word says: one of the four; the usual one for no word and for a word that this build does not know. */
function directionOf(word: unknown): FillDirection {
  return isFillDirection(word) ? word : FILL_DIRECTION_USUAL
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

/**
 * The run that a seat says under its names: two ends that are colours, in the direction of its word, while the
 * one colour of the seat still is their middle. Nothing where that colour is no text.
 */
function runSaid(seat: object, words: SeatWords): RunInSeat | undefined {
  const said = seat as Said
  const from = hex(said[words.from])
  const to = hex(said[words.to])
  const colour = said[words.colour]
  if (from === null || to === null || typeof colour !== 'string') return undefined
  const run = runOf(from, to, directionOf(said[words.direction]))
  return stillTheMiddle(hex(colour) ?? colour, { kind: 'linear', ...run }) ? run : undefined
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
  return drawsRun(shape.kind) ? runSaid(shape.style, STYLE_WORDS) : undefined
}

/** What the settings say of the canvas: its colour and the three words of its run. */
export type CanvasSaid = Pick<DocSettings, 'background' | 'backgroundFrom' | 'backgroundTo' | 'backgroundDirection'>

/**
 * THE QUESTION OF THE CANVAS: the run that the canvas of these settings draws, in the box of the window as the
 * run of a shape is in the box of its seat. Nothing where an end is missing or is no colour, and where the
 * background is no longer the middle of the two ends (the ground of a look, a colour chosen since): the canvas
 * then shows its background. A canvas that wears a picture is answered its run all the same.
 */
export function canvasRun(settings: CanvasSaid): RunInSeat | undefined {
  return runSaid(settings, CANVAS_WORDS)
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
 * style back where an end is no `#rgb` or `#rrggbb`, and where a direction is handed that is none of the four.
 */
export function withFillRun(style: NodeStyle, said: FillRunSaid): NodeStyle {
  return withRun(style, STYLE_WORDS, said)
}

/**
 * THE WRITER OF THE CANVAS: the settings with a run laid on the canvas, by the rule of `withFillRun`: both ends
 * as they are written, the background their middle, one of the four directions or the word that stands. The
 * same settings back where an end is no colour or the direction is none of the four.
 */
export function withCanvasRun(settings: DocSettings, said: FillRunSaid): DocSettings {
  return withRun(settings, CANVAS_WORDS, said)
}

/** A seat with a run laid under its names; the seat itself where the run cannot be laid. */
function withRun<Seat extends object>(seat: Seat, words: SeatWords, { from, to, direction }: FillRunSaid): Seat {
  const first = hex(from)
  const last = hex(to)
  if (first === null || last === null) return seat
  if (direction !== undefined && !isFillDirection(direction)) return seat
  const next: Record<string, unknown> = { ...seat, [words.colour]: middle(runOf(first, last, FILL_DIRECTION_USUAL)), [words.from]: from.trim(), [words.to]: to.trim() }
  if (direction === FILL_DIRECTION_USUAL) delete next[words.direction]
  else if (direction !== undefined) next[words.direction] = direction
  return next as Seat
}

/**
 * THE ONE REMOVER: the style of a shape with the three words taken off. Where the shape draws its run, the fill
 * is the first colour again, as it was written: a run laid on one colour and taken off is that colour. Where it
 * draws none (see `shapeFillRun`), the fill that is shown stays. The same style back where no word stands.
 */
export function withoutFillRun(shape: Pick<NodeItem, 'kind' | 'style'>): NodeStyle {
  return withoutRun(shape.style, STYLE_WORDS, shapeFillRun(shape) !== undefined)
}

/**
 * THE REMOVER OF THE CANVAS: the settings with the three words taken off, by the rule of `withoutFillRun`. Where
 * the canvas draws its run, the background is the first colour again, as it was written; where it draws none
 * (see `canvasRun`), the background that is shown stays. The same settings back where no word stands.
 */
export function withoutCanvasRun(settings: DocSettings): DocSettings {
  return withoutRun(settings, CANVAS_WORDS, canvasRun(settings) !== undefined)
}

/** A seat with the three words of its run taken off, and its one colour the first end again where the seat draws that run. */
function withoutRun<Seat extends object>(seat: Seat, words: SeatWords, draws: boolean): Seat {
  const said = seat as Said
  const from = said[words.from]
  if (from === undefined && said[words.to] === undefined && said[words.direction] === undefined) return seat
  const next: Record<string, unknown> = { ...said }
  if (draws) next[words.colour] = from
  delete next[words.from]
  delete next[words.to]
  delete next[words.direction]
  return next as Seat
}

/** The three words of a run as the style of a shape or a zone holds them. */
export type ShapeFillRunWords = Pick<NodeStyle, 'fillFrom' | 'fillTo' | 'fillDirection'>

/**
 * The three words of a style that came from outside (the text of a copy), read as a file reads them: both ends
 * `#rgb` or `#rrggbb` with the spaces round them taken off, or neither word, and the direction only beside both
 * ends and only as `right`, `up` or `left`. The usual direction lays no word, and neither does any other word:
 * this build draws both downward. Whether the fill still is the middle of the two ends is not asked.
 */
export function readShapeFillRunWords(style: { fillFrom?: unknown; fillTo?: unknown; fillDirection?: unknown }): ShapeFillRunWords {
  const { fillFrom, fillTo, fillDirection } = style
  if (typeof fillFrom !== 'string' || typeof fillTo !== 'string' || hex(fillFrom) === null || hex(fillTo) === null) return {}
  const ends = { fillFrom: fillFrom.trim(), fillTo: fillTo.trim() }
  return isFillDirection(fillDirection) && fillDirection !== FILL_DIRECTION_USUAL ? { ...ends, fillDirection } : ends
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

/** What a colour chosen on purpose leaves of the style of a shape. */
export interface FillChosen {
  /** The whole new style; the style of the shape itself where the choice changes nothing. */
  style: NodeStyle
  /** Whether the words of a run went off the style. */
  runTakenOff: boolean
}

/** Whether two colours are one: `#rgb`, `#rrggbb`, in upper or lower case. */
function oneColour(a: Color, b: Color): boolean {
  return (hex(a) ?? a) === (hex(b) ?? b)
}

/** Whether a patch says of a style only what stands in it already, each word under its own name. */
function saysWhatStands(style: object, patch: object): boolean {
  const stands = style as Said
  return Object.entries(patch).every(([word, value]) => Object.hasOwn(stands, word) && stands[word] === value)
}

/**
 * THE CHOICE OF ONE COLOUR: the style of a shape with the patch laid that a hand of purpose gives it (a colour
 * of the palette, a colour field). Where the patch says a fill, the three words of a run go off with it: a
 * colour chosen on purpose is one colour. A patch that says no fill leaves the words. So does one that says the
 * very fill that stands on a shape that draws no run: under a look that turned the fill, the colour that is
 * shown, chosen again, changes nothing, and the run comes back with the fill.
 */
export function withFillChosen(shape: Pick<NodeItem, 'kind' | 'style'>, patch: Partial<NodeStyle>): FillChosen {
  const { style } = shape
  const laid: NodeStyle = saysWhatStands(style, patch) ? style : { ...style, ...patch }
  const { fill } = patch
  const keepsWords = fill === undefined || (shapeFillRun(shape) === undefined && oneColour(fill, style.fill))
  const next = keepsWords ? laid : withoutRun(laid, STYLE_WORDS, false)
  return { style: next, runTakenOff: next !== laid }
}

import { serializeArtwork } from '../art/parse'
import type { ArtElement } from '../art/parse'
import { INK_DARK, isHexColor, parseHex, toHex } from '../model/colors'
import { meaningOf, meaningReads } from '../model/lineMeaning'
import { lineStylesInUse } from '../model/lineStylesInUse'
import type { LineStyleInUse } from '../model/lineStylesInUse'
import type { ArrowHead, Color, DashStyle } from '../model/types'
import { show } from './fields'

/**
 * The rows of a legend of connectors: for each style of connector that a diagram uses, the words that say
 * it, the line that says it to a reader who sees no picture, and a small picture of it.
 *
 * Every word here is the app's own. Of what a style holds, a row says a word of a closed list, a count, or a
 * value as any value is shown: short, on one line and in letters alone. A picture holds numbers of this file
 * and a colour in six digits; no text of a style is ever joined into one.
 */

/** The two ends of a connector as a row names them to the table of meanings. A sample is drawn with its start on the left. */
const START = 'start'
const END = 'end'

/** Every dash and every head: what a style holds beside them is drawn and said as a solid line and as no head. */
const DASHES: Record<DashStyle, true> = { solid: true, dashed: true, dotted: true }
const HEADS: Record<ArrowHead, true> = { none: true, arrow: true, dot: true, bar: true }

function dashOf(value: unknown): DashStyle {
  return typeof value === 'string' && Object.hasOwn(DASHES, value) ? (value as DashStyle) : 'solid'
}

function headOf(value: unknown): ArrowHead {
  return typeof value === 'string' && Object.hasOwn(HEADS, value) ? (value as ArrowHead) : 'none'
}

function glows(style: LineStyleInUse): boolean {
  return typeof style.glow === 'number' && style.glow > 0
}

/**
 * The dash and the heads of a style in plain words, then that it glows. The words for a dash and for the heads
 * are those that the outline of a drawing notes beside a connector (./outline.ts): it says nothing of a solid
 * line with no head at its start and an arrow at its end, which reads "solid" here.
 */
function lookWords(style: LineStyleInUse): string[] {
  const dash = dashOf(style.dash)
  const start = headOf(style.arrowStart)
  const end = headOf(style.arrowEnd)
  const words: string[] = dash === 'solid' ? [] : [dash]
  if (start === 'none' && end === 'none') words.push('no arrowheads')
  else if (start === 'arrow' && end === 'arrow') words.push('arrows both ways')
  else if (start === end) words.push(`${start} at both ends`)
  else {
    if (start !== 'none') words.push(`${start} at its start`)
    if (end !== 'arrow') words.push(`${end} at its end`)
  }
  if (words.length === 0) words.push('solid')
  if (glows(style)) words.push('glows')
  return words
}

/**
 * The words of a row: what the style means where its connectors say so, by the one table of meanings, else its
 * dash and its heads; then how many connectors wear it. Never its colour or its width: the sample shows them,
 * so two styles that differ in those alone read the same words.
 */
export function legendWords(style: LineStyleInUse): string {
  const means = meaningOf(style)
  const what = means ? meaningReads(means, START, END) : lookWords(style).join(', ')
  return `${what} (${style.count.toLocaleString('en-US')} ${style.count === 1 ? 'connector' : 'connectors'})`
}

/** A colour as a line says it: bare where it is `auto` or # with three or six digits and nothing round them, else as any value is shown (as ./outline.ts says one). */
function colour(value: unknown): string {
  return typeof value === 'string' && (value === 'auto' || (isHexColor(value) && value === value.trim())) ? value : show(value)
}

/** A width as a line says it: to two decimals where it is a finite number, else as any value is shown (as ./outline.ts says one). */
function amount(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(Math.round(value * 100) / 100) : show(value)
}

/**
 * The line of a row for a reader who sees no sample: the words of the row, then what the sample would show. That
 * is the colour and the width of the style, how strongly it glows where it does, and, where the words of the
 * row are a meaning, its dash and its heads: two styles of one meaning do not read alike.
 */
export function legendLineSaid(style: LineStyleInUse): string {
  const look = meaningOf(style) ? `, ${lookWords(style).join(', ')}` : ''
  const glow = glows(style) ? `, glow ${amount(style.glow)}` : ''
  return `${legendWords(style)}${look}, colour ${colour(style.color)}, width ${amount(style.width)}${glow}`
}

/** The one size of every sample, as the footprint of a shape, and where its line runs: from left to right through the middle. */
export const LEGEND_SAMPLE = { width: 64, depth: 16 } as const
const LEFT = 6
const RIGHT = 58
const MIDDLE = LEGEND_SAMPLE.depth / 2

/** The narrowest and the widest stroke of a sample, and the stroke of a style whose width is no number. */
const NARROWEST = 1
const WIDEST = 5
const USUAL_WIDTH = 2.5

/**
 * A broken line by the width of its stroke, as a connector is drawn: a dash about `DASH_LONG` widths long with a
 * gap of `DASH_GAP` of its length after it, a round dot as wide as the line every `DOTS_APART` widths at the
 * most. Both are fitted so that the line begins and ends on a stroke.
 */
const DASH_LONG = 3.2
const DASH_GAP = 0.75
const DOTS_APART = 2.2

/** How far an arrow reaches back from its tip and to each side, how far a bar reaches to each side, and the least radius of a dot. */
const ARROW = { back: 5, side: 4 }
const BAR_SIDE = 5
const DOT_LEAST = 3

/** A number as a picture writes it: three decimals at the most. */
const written = (value: number): string => String(Number(value.toFixed(3)))

function strokeWidth(width: unknown): number {
  if (typeof width !== 'number' || Number.isNaN(width)) return USUAL_WIDTH
  return Number(Math.max(NARROWEST, Math.min(WIDEST, width)).toFixed(3))
}

/** The ink of a sample: the colour of the style where that is a hex colour, else the dark ink, to be turned to the ink that reads on the canvas. */
function inkOf(color: unknown): { stroke: Color; onCanvas: boolean } {
  return typeof color === 'string' && isHexColor(color) ? { stroke: toHex(parseHex(color)), onCanvas: false } : { stroke: INK_DARK, onCanvas: true }
}

/**
 * The sample of a style: a small picture in the artwork format (../art/parse.ts), drawn from the style alone and
 * written by the writer of the format. The line runs from left to right, its start on the left, as wide as
 * the style within a bound; a dashed line is short strokes and a dotted one round dots; an arrow, a dot or a
 * bar stands at the end that wears it. A glow is not drawn.
 *
 * Every element is a stroke with no fill, a dot too (a small circle under a stroke as wide as itself), so that
 * the picture has no body for a shape to paint. Where the colour is `auto`, or anything that is no hex colour,
 * each stroke is marked as a line on the canvas: a painter draws it in the ink that reads there.
 */
export function legendSample(style: LineStyleInUse): string {
  const ink = inkOf(style.color)
  const width = strokeWidth(style.width)
  const element = (tag: ArtElement['tag'], geometry: Record<string, number | string>, strokeWidthOf = width, lineCap: ArtElement['lineCap'] = 'butt'): ArtElement => ({
    tag,
    geometry: Object.fromEntries(Object.entries(geometry).map(([name, value]) => [name, typeof value === 'number' ? written(value) : value])),
    fill: null,
    stroke: ink.stroke,
    strokeWidth: strokeWidthOf,
    lineCap,
    lineJoin: 'round',
    fillRule: 'nonzero',
    opacity: 1,
    role: 'detail',
    raise: null,
    ...(ink.onCanvas ? { line: 'canvas' as const } : {}),
  })
  const stroke = (from: number, to: number): ArtElement => element('line', { x1: from, y1: MIDDLE, x2: to, y2: MIDDLE })
  const dash = dashOf(style.dash)
  const elements: ArtElement[] = []
  const length = RIGHT - LEFT
  if (dash === 'solid') elements.push(stroke(LEFT, RIGHT))
  else if (dash === 'dashed') {
    const dashes = Math.max(2, Math.round((length / (DASH_LONG * width) + DASH_GAP) / (1 + DASH_GAP)))
    const long = length / (dashes * (1 + DASH_GAP) - DASH_GAP)
    for (let at = 0; at < dashes; at++) elements.push(stroke(LEFT + at * long * (1 + DASH_GAP), LEFT + at * long * (1 + DASH_GAP) + long))
  } else {
    // A dot is a small circle under a stroke as wide as itself: a disc, drawn by a stroke alone.
    const gaps = Math.ceil(length / (DOTS_APART * width))
    for (let at = 0; at <= gaps; at++) elements.push(element('circle', { cx: LEFT + (at * length) / gaps, cy: MIDDLE, r: width / 4 }, Number((width / 2).toFixed(3))))
  }
  // A head at `tip`, which the line reaches from the side that `back` points to: 1 for the start, -1 for the end.
  const head = (worn: ArrowHead, tip: number, back: 1 | -1): void => {
    if (worn === 'arrow') {
      const wing = written(tip + back * ARROW.back)
      elements.push(element('polyline', { points: `${wing} ${written(MIDDLE - ARROW.side)} ${written(tip)} ${written(MIDDLE)} ${wing} ${written(MIDDLE + ARROW.side)}` }, width, 'round'))
    } else if (worn === 'dot') {
      const radius = Math.max(DOT_LEAST, width / 2 + 1.5)
      elements.push(element('circle', { cx: tip, cy: MIDDLE, r: radius / 2 }, Number(radius.toFixed(3))))
    } else if (worn === 'bar') {
      elements.push(element('line', { x1: tip, y1: MIDDLE - BAR_SIDE, x2: tip, y2: MIDDLE + BAR_SIDE }))
    }
  }
  head(headOf(style.arrowStart), LEFT, 1)
  head(headOf(style.arrowEnd), RIGHT, -1)
  return serializeArtwork({ ...LEGEND_SAMPLE, elements, bodyFill: ink.stroke, label: 'below' })
}

/** The most rows of a legend. */
export const LEGEND_ROWS_MOST = 30

/** A row of a legend: one style of connector that the diagram uses. */
export interface LineLegendRow {
  /** What the style means or how it looks, then how many connectors wear it. */
  words: string
  /** The words, then what the sample shows, for a reader who sees no sample. */
  said: string
  /** The sample, as text in the artwork format. */
  sample: string
  /** How many connectors wear the style. */
  count: number
}

export interface LineLegend {
  rows: LineLegendRow[]
  /** How many styles in use have no row: those past the most worn `LEGEND_ROWS_MOST`. */
  unlisted: number
}

/**
 * The rows of a legend of the connectors of one diagram: a row for each style in use, the most worn first, as
 * `lineStylesInUse` lists them and counts them, read once. A diagram in which no connector wears a style has no
 * row and nothing unlisted. Nothing that is handed is changed.
 */
export function lineLegendRows(diagram: Parameters<typeof lineStylesInUse>[0]): LineLegend {
  const styles = lineStylesInUse(diagram)
  const rows = styles.slice(0, LEGEND_ROWS_MOST).map((style) => ({ words: legendWords(style), said: legendLineSaid(style), sample: legendSample(style), count: style.count }))
  return { rows, unlisted: styles.length - rows.length }
}

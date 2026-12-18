import type { Tone } from '../../model/factory'
import { FORM_GRID, FORMS, PLATE_RADIUS } from '../../cornerMark/forms'
import type { FormName } from '../../cornerMark/forms'
import { TONE_COLORS } from '../../model/factory'
import { INK_DARK, INK_LIGHT, inkFor } from '../../model/colors'
import type { Color, MarkForm } from '../../model/types'
import { formData } from '../../ui/states/rows'
import { DIAMOND_REACH, GLYPH_HALF, TRIANGLE_HALF_BASE, TRIANGLE_MIDDLE_DOWN } from '../../workMark/forms'
import { strokeGlyph } from './itemMeshes'
import { beginPaint, plateFont } from './plate'
import type { Plate } from './plate'
import { CALLOUT_TAIL, wrapText } from './plateLayout'
import type { Tail } from './plateLayout'
import { CAPTION_CHARS, captionHeight, captionLines, captionMetrics } from './stageText'
import { drawSign } from './waitPaint'

/**
 * What is painted on the plates: a callout, the caption, the legend. Each painter sizes its plate to what it
 * paints and does nothing when the plate already shows exactly that. (What a shape wears, its line and its
 * mark, is painted by `badgePaint.ts`.)
 */

/* ------------------------------------------------------------------ callouts */

export interface CalloutSpec {
  title?: string
  text: string
  tone: Tone
  /** The side the tail is on; null for a card with none. */
  tail: Tail | null
  /** Where along that side the tail is, 0 to 1 from its left or upper end; the middle when absent. */
  tailAt?: number
  background: Color
  /** Canvas pixels for one pixel of the stage. */
  resolution: number
  /** The most lines the words may take. */
  lines: number
  /** The most rows the title may take; one when absent. */
  titleLines?: number
}

/** A plate's title is 12 px on screen and its words 11 px; the plate is 240 px wide at the most (6.4). */
const CALLOUT_TITLE_FONT = 12
const CALLOUT_TITLE_LINE = 16
const CALLOUT_FONT = 11
const CALLOUT_LINE = 15
const CALLOUT_PAD_X = 10
const CALLOUT_PAD_Y = 7
export const CALLOUT_WIDEST = 240
const CALLOUT_STRIPE = 3

/** The size of a callout's plate without its tail, once painted: `paintCallout` returns it. */
export interface CalloutSize {
  width: number
  height: number
}

/**
 * Paints a callout: a title, its words and a stripe in its tone, with a tail on one side. The canvas has room
 * for a tail on every side, so the plate's own box is `CALLOUT_TAIL` in from each edge of the quad.
 */
export function paintCallout(plate: Plate, spec: CalloutSpec): CalloutSize {
  const context = plate.canvas.getContext('2d')
  const tailAt = spec.tailAt ?? 0.5
  const key = `callout|${spec.title ?? ''}|${spec.text}|${spec.tone}|${spec.tail ?? ''}|${Math.round(tailAt * 400)}|${spec.background}|${spec.resolution}|${spec.lines}|${spec.titleLines ?? 1}`
  const size = plate.uniforms.size.value
  if (plate.painted === key || !context) return { width: size.x - CALLOUT_TAIL * 2, height: size.y - CALLOUT_TAIL * 2 }
  context.setTransform(1, 0, 0, 1, 0, 0)
  const stripe = spec.tone === 'plain' ? 0 : CALLOUT_STRIPE
  // The whole plate is 240 px at the most: its words have that less its padding and its stripe.
  const room = CALLOUT_WIDEST - CALLOUT_PAD_X * 2 - stripe
  context.font = plateFont(500, CALLOUT_FONT)
  const lines = wrapText(spec.text, room, (text) => context.measureText(text).width, spec.lines)
  let wide = 0
  for (const line of lines) wide = Math.max(wide, context.measureText(line).width)
  // A title takes one row, and where the card asks for it a second one in place of an ellipsis (so that
  // "Inside: CI pipeline waits for the other parts, 11 min so far" keeps its words).
  const title = spec.title?.trim() ?? ''
  let titles: string[] = []
  if (title !== '') {
    context.font = plateFont(700, CALLOUT_TITLE_FONT)
    titles = wrapText(title, room, (text) => context.measureText(text).width, Math.max(1, spec.titleLines ?? 1))
    for (const one of titles) wide = Math.max(wide, context.measureText(one).width)
  }
  const width = Math.min(CALLOUT_WIDEST, Math.ceil(wide + CALLOUT_PAD_X * 2 + stripe))
  const height = Math.max(CALLOUT_LINE, lines.length * CALLOUT_LINE + titles.length * CALLOUT_TITLE_LINE) + CALLOUT_PAD_Y * 2
  const paint = beginPaint(plate, width + CALLOUT_TAIL * 2, height + CALLOUT_TAIL * 2, spec.resolution)
  if (!paint) return { width, height }
  plate.painted = key

  const chip = inkFor(spec.background)
  const ink = spec.background
  const left = CALLOUT_TAIL
  const top = CALLOUT_TAIL
  paint.fillStyle = chip
  paint.beginPath()
  paint.roundRect(left, top, width, height, 7)
  paint.fill()
  if (spec.tail) {
    const half = CALLOUT_TAIL * 0.9
    // The tail's tip: in the middle of its side, or moved along it to stay on the pin (a plate held in the frame).
    const tipX = left + width * tailAt
    const tipY = top + height * tailAt
    paint.beginPath()
    if (spec.tail === 'down') {
      paint.moveTo(tipX - half, top + height - 0.5)
      paint.lineTo(tipX, top + height + CALLOUT_TAIL)
      paint.lineTo(tipX + half, top + height - 0.5)
    } else if (spec.tail === 'up') {
      paint.moveTo(tipX - half, top + 0.5)
      paint.lineTo(tipX, top - CALLOUT_TAIL)
      paint.lineTo(tipX + half, top + 0.5)
    } else if (spec.tail === 'left') {
      paint.moveTo(left + 0.5, tipY - half)
      paint.lineTo(left - CALLOUT_TAIL, tipY)
      paint.lineTo(left + 0.5, tipY + half)
    } else {
      paint.moveTo(left + width - 0.5, tipY - half)
      paint.lineTo(left + width + CALLOUT_TAIL, tipY)
      paint.lineTo(left + width - 0.5, tipY + half)
    }
    paint.closePath()
    paint.fill()
  }
  if (stripe > 0) {
    paint.save()
    paint.beginPath()
    paint.roundRect(left, top, width, height, 7)
    paint.clip()
    paint.fillStyle = TONE_COLORS[spec.tone]
    paint.fillRect(left, top, stripe + 1, height)
    paint.restore()
  }
  paint.fillStyle = ink
  paint.textAlign = 'left'
  paint.textBaseline = 'alphabetic'
  let row = top + CALLOUT_PAD_Y
  const x = left + stripe + CALLOUT_PAD_X
  if (titles.length > 0) {
    paint.font = plateFont(700, CALLOUT_TITLE_FONT)
    for (const one of titles) {
      paint.fillText(one, x, row + CALLOUT_TITLE_LINE - 4)
      row += CALLOUT_TITLE_LINE
    }
  }
  paint.font = plateFont(500, CALLOUT_FONT)
  for (const line of lines) {
    paint.fillText(line, x, row + CALLOUT_LINE - 4)
    row += CALLOUT_LINE
  }
  return { width, height }
}

/**
 * Paints the line that leads from a callout to its pin when the plate could not stand beside it: one flat
 * colour, the plate's own. Whoever places it gives it its length.
 */
export function paintLeader(plate: Plate, background: Color): void {
  const key = `leader|${background}`
  if (plate.painted === key) return
  const paint = beginPaint(plate, 4, 4, 1)
  if (!paint) return
  plate.painted = key
  // The whole canvas, so that the stretched quad picks up no see-through rim.
  paint.setTransform(1, 0, 0, 1, 0, 0)
  paint.fillStyle = inkFor(background)
  paint.fillRect(0, 0, plate.canvas.width, plate.canvas.height)
}

/* ------------------------------------------------------------------- caption */

export interface CaptionSpec {
  title?: string
  text: string
  /** The widest the caption may be, in pixels of the stage: the frame less its sides. */
  maxWidth: number
  /** The height of the frame it is drawn in, in pixels of the stage: its words are a share of it. */
  stageHeight: number
  resolution: number
  /** For an audience: everything a third larger (`CAPTION_LARGE`). */
  large?: boolean
  /** The colour of the stripe along its left edge; absent or plain: none. */
  tone?: Tone
}

export { CAPTION_LARGE } from './stageText'

/** The caption's panel: dark, as subtitles are, on a light diagram and on a dark one alike. */
const PANEL = 'rgba(14, 16, 22, 0.9)'
/** The panel's colour with nothing seen through it: what is knocked out of a filled sign in the legend. */
const PANEL_SOLID = '#0e1016'
const PANEL_EDGE = 'rgba(255, 255, 255, 0.18)'
const PANEL_INK = '#ffffff'
const PANEL_MUTED = 'rgba(255, 255, 255, 0.7)'

/**
 * Paints the caption: one short paragraph on a dark panel, as subtitles are, so that it reads on a light
 * diagram and on a dark one alike. Its words are 2.1% of the stage's height (between 14 and 40 px), its title
 * eight tenths of that, three lines of 64 characters at the most; its tone is a stripe along its left edge, as
 * a callout's is. Answers the size it painted, in pixels of the stage.
 */
export function paintCaption(plate: Plate, spec: CaptionSpec): CalloutSize {
  const tone = spec.tone && spec.tone !== 'plain' ? spec.tone : null
  const metrics = captionMetrics(spec.stageHeight, spec.large === true)
  const key = `caption|${spec.title ?? ''}|${spec.text}|${Math.round(spec.maxWidth)}|${spec.resolution}|${metrics.font.toFixed(2)}|${tone ?? ''}`
  const size = plate.uniforms.size.value
  if (plate.painted === key) return { width: size.x, height: size.y }
  const context = plate.canvas.getContext('2d')
  if (!context) return { width: 0, height: 0 }
  context.setTransform(1, 0, 0, 1, 0, 0)
  const stripe = tone ? metrics.stripe : 0
  const room = Math.max(120, spec.maxWidth - metrics.padX * 2 - stripe)
  context.font = plateFont(500, metrics.font)
  const lines = captionLines(spec.text, room, (text) => context.measureText(text).width)
  let wide = 0
  for (const line of lines) wide = Math.max(wide, context.measureText(line).width)
  let title = spec.title?.trim() ?? ''
  if (title !== '') {
    context.font = plateFont(700, metrics.titleFont)
    title = wrapText(title, room, (text) => (text.length > CAPTION_CHARS ? Number.POSITIVE_INFINITY : context.measureText(text).width), 1)[0] ?? ''
    wide = Math.max(wide, context.measureText(title).width)
  }
  const width = Math.ceil(wide + metrics.padX * 2 + stripe)
  const height = captionHeight(metrics, lines.length, title !== '')
  const paint = beginPaint(plate, width, height, spec.resolution)
  if (!paint) return { width, height }
  plate.painted = key
  paint.fillStyle = PANEL
  paint.beginPath()
  paint.roundRect(0, 0, width, height, metrics.corner)
  paint.fill()
  if (tone) {
    // Its tone: the left edge alone, inside the panel's rounded corners.
    paint.save()
    paint.beginPath()
    paint.roundRect(0, 0, width, height, metrics.corner)
    paint.clip()
    paint.fillStyle = TONE_COLORS[tone]
    paint.fillRect(0, 0, stripe, height)
    paint.restore()
  }
  paint.strokeStyle = PANEL_EDGE
  paint.lineWidth = 1
  paint.beginPath()
  paint.roundRect(0.5, 0.5, width - 1, height - 1, Math.max(0, metrics.corner - 0.5))
  paint.stroke()
  paint.textAlign = 'center'
  paint.textBaseline = 'alphabetic'
  // The words are centred in what the stripe leaves.
  const middle = stripe + (width - stripe) / 2
  let row = metrics.padY
  if (title !== '') {
    paint.font = plateFont(700, metrics.titleFont)
    paint.fillStyle = PANEL_MUTED
    paint.fillText(title, middle, row + metrics.titleLine - metrics.titleFont * 0.42)
    row += metrics.titleLine
  }
  paint.font = plateFont(500, metrics.font)
  paint.fillStyle = PANEL_INK
  for (const line of lines) {
    paint.fillText(line, middle, row + metrics.line - metrics.font * 0.4)
    row += metrics.line
  }
  return { width, height }
}

/* -------------------------------------------------------------------- legend */

export interface LegendSpec {
  /** "Shapes show: Who does the work": printed when the lens has groups. */
  title: string
  /** One line each: a swatch in its colour (a ring where it has none), its name, how many. `lit` false: stepped back. */
  groups: ReadonlyArray<{ name: string; color: Color | null; count: number; lit?: boolean }>
  /**
   * The kinds of work of the run: each a small tile in its colour with its glyph, and its name. After them the
   * marks that work of the run carries, each in the `form` its mark gives a tile (none: the tile every kind has).
   */
  kinds: ReadonlyArray<{ name: string; color: Color; glyph: string; form?: MarkForm }>
  /**
   * The block of what work waits for (ai-factory-toc.md, T2.5), under the kinds: the signs it lists with their
   * words (those that have been on the stage in this run), drawn as the stage draws them; each glyph that is on the stage with its word; how many signs and
   * ties are shown, when some are left out; and the sentence only the plate has, the cause in words. Absent or null: no
   * block (no run in the picture).
   */
  waits?: LegendWaitsSpec | null
  /**
   * The key to the marks of the states, the last block: it stands at the foot of the plate, so that it keeps
   * its place in a clip while the blocks of the run above it come and go. Absent or null: no block.
   */
  states?: LegendStatesSpec | null
  /**
   * The plate is never smaller than this, and what it says of a run stands at its top: while a clip of a run that
   * plays is recorded it keeps the size it has had (`PlateHold` of plateLayout.ts), and what has gone leaves its
   * rows blank. Absent or null: as large as what it says.
   */
  least?: { width: number; height: number } | null
  resolution: number
}

/** The legend's block of what work waits for, as the plate paints it (`legendWaits` of the shell's legendContent.ts makes it). */
export interface LegendWaitsSpec {
  /** The first line: of "waits (blocked)", "holds work up (blocking)" and "waits for" those that are listed, each with its sample. */
  signs: ReadonlyArray<{ sign: 'waits' | 'holds' | 'tie'; name: string; also: string | null; glyph: string | null }>
  /** Each glyph that is on the stage with its word: "closed", "every place taken". */
  causes: ReadonlyArray<{ glyph: string; word: string }>
  /**
   * What is left out, in one line as whoever makes the block says it: "5 of 14 ties shown", "24 of 31 signs
   * shown", or both (ai-factory-toc.md, T2.7). Null when nothing is left out.
   */
  shown: string | null
  /** "Reviewers sets the pace: 403 wait, closed until Mon 09:00."; null while nothing waits. Never folded away. */
  says: string | null
}

/** The legend's key to the marks of the states, as the plate paints it: what the card of the stage shows (src/ui/states). */
export interface LegendStatesSpec {
  /** The name of the block: its first line. */
  title: string
  /** One line each: the mark that a shape with this state wears (none: no mark), the word and how many shapes have it. */
  rows: ReadonlyArray<{ form: FormName | undefined; word: string; count: number }>
  /** "and 4 more": the states that have no row. Null when every state has one. */
  more: string | null
}

/** The words beside a sample of the first line: the chapter's, and the other word for it in brackets. */
export function legendSignWords(sign: { name: string; also: string | null }): string {
  return sign.also ? `${sign.name} (${sign.also})` : sign.name
}

/** The legend plate is 240 px wide at the most and its words are 11 px (6.4). */
export const LEGEND_WIDEST = 240
const LEGEND_FONT = 11
const LEGEND_LINE = 17
const LEGEND_PAD_X = 10
const LEGEND_PAD_Y = 8
const LEGEND_SWATCH = 8
const LEGEND_TILE = 13
const LEGEND_GAP = 6
/** Between two kinds on one row, and around the rule between the groups and the kinds. */
const LEGEND_BETWEEN = 12
const LEGEND_RULE = 6
/** A group that is stepped back because another is lit alone. */
const LEGEND_STEPPED_BACK = 0.45
/** The samples of the signs: a disc this wide, and the piece of a tie beside "waits for". */
const LEGEND_SIGN = 13
const LEGEND_TIE = 24
/** The glyph of a cause, beside its word. */
const LEGEND_GLYPH = 12
/** The mark of a state beside its word: as small as a shape ever wears it. */
const LEGEND_MARK = 14
/**
 * The sentence takes this many lines at the most; it is never left out. The stage's longest is two sentences,
 * the cause and where a shape that is not on the stage is ("Monthly budget has spent its whole budget of $500:
 * Mail agent starts no more work. On the hidden layer Systems of record."): four lines of a plate; six leave
 * room, so that none of it ends in an ellipsis.
 */
const LEGEND_SENTENCE_LINES = 6

/**
 * The outline of a tile of the legend whose box begins at x, y: the tile every kind of work has, or the form a
 * mark gives its tile, as the stage draws it (workMark/forms.ts: the diamond and the triangle reach past the box).
 */
function traceTile(paint: CanvasRenderingContext2D, form: MarkForm | undefined, x: number, y: number): void {
  const half = LEGEND_TILE / 2
  const cx = x + half
  const cy = y + half
  paint.beginPath()
  switch (form) {
    case 'dot':
      paint.arc(cx, cy, half, 0, Math.PI * 2)
      break
    case 'diamond': {
      const reach = DIAMOND_REACH * half
      paint.moveTo(cx, cy - reach)
      paint.lineTo(cx + reach, cy)
      paint.lineTo(cx, cy + reach)
      paint.lineTo(cx - reach, cy)
      paint.closePath()
      break
    }
    case 'triangle': {
      const base = TRIANGLE_HALF_BASE * half
      paint.moveTo(cx, y)
      paint.lineTo(cx + base, y + LEGEND_TILE)
      paint.lineTo(cx - base, y + LEGEND_TILE)
      paint.closePath()
      break
    }
    default:
      paint.roundRect(x, y, LEGEND_TILE, LEGEND_TILE, 3)
  }
}

/** How far inside its tile's box the glyph begins: 2 px on the tile every kind has, and as far as keeps it inside a mark's form. */
function glyphInset(form: MarkForm | undefined): number {
  return form === undefined ? 2 : (LEGEND_TILE / 2) * (1 - GLYPH_HALF[form])
}

/** How far under the tile's middle the glyph is printed: on a triangle, at the triangle's own middle. */
function glyphDown(form: MarkForm | undefined): number {
  return form === 'triangle' ? (LEGEND_TILE / 2) * TRIANGLE_MIDDLE_DOWN : 0
}

/** A sample of a sign as the stage draws it, its left edge at `x`, centred on `cy`. */
function paintSignSample(paint: CanvasRenderingContext2D, sign: LegendWaitsSpec['signs'][number], x: number, cy: number): void {
  paint.save()
  paint.lineCap = 'round'
  paint.lineJoin = 'round'
  if (sign.sign === 'tie') {
    // Three chevrons that point at what holds the work up, and the bar across the end.
    const half = 3.5
    const dash = 4
    const gap = 3
    const trail = 2.8
    paint.fillStyle = PANEL_INK
    for (let i = 0; i < 3; i++) {
      const from = x + i * (dash + gap)
      paint.beginPath()
      paint.moveTo(from, cy - half)
      paint.lineTo(from + dash, cy - half)
      paint.lineTo(from + dash + trail, cy)
      paint.lineTo(from + dash, cy + half)
      paint.lineTo(from, cy + half)
      paint.lineTo(from + trail, cy)
      paint.closePath()
      paint.fill()
    }
    paint.fillRect(x + LEGEND_TIE - 2, cy - half - 2, 2, half * 2 + 4)
    paint.restore()
    return
  }
  // The two discs are the stage's own drawing of a sign (waitPaint.ts), on the panel in place of the diagram:
  // filled with the glyph knocked out of it, or a dotted rim round the glyph.
  drawSign(
    paint,
    x + LEGEND_SIGN / 2,
    cy,
    { pixels: LEGEND_SIGN, disc: sign.sign === 'holds' ? 'filled' : 'dotted', glyph: sign.glyph, lock: false, rim: false, never: false },
    { ink: PANEL_INK, paper: PANEL_SOLID },
  )
  paint.restore()
}

/** The mark of a state as a shape wears it, its left edge at `x`, centred on `cy`: the light plate and its form in ink. */
function paintStateMark(paint: CanvasRenderingContext2D, form: FormName, x: number, cy: number): void {
  paint.save()
  paint.translate(x, cy - LEGEND_MARK / 2)
  paint.scale(LEGEND_MARK / FORM_GRID, LEGEND_MARK / FORM_GRID)
  paint.fillStyle = INK_LIGHT
  paint.beginPath()
  paint.arc(FORM_GRID / 2, FORM_GRID / 2, PLATE_RADIUS, 0, Math.PI * 2)
  paint.fill()
  paint.fillStyle = INK_DARK
  paint.fill(new Path2D(formData(FORMS[form])))
  paint.restore()
}

/**
 * Paints the legend of a picture (docs/design/ai-factory-spec.md, 2.7 and 6.5): the lens's name and a line for
 * each of its groups when it has groups, under a rule the kinds of work of the run, and under another the block
 * of what work waits for (ai-factory-toc.md, T2.5), with the sentence only the plate has; at its foot, under a
 * rule of its own, the key to the marks of the states. The same dark panel as the caption, which it stands
 * beside in a picture. Answers the size it painted, in pixels of the stage; nothing to paint (no groups, no
 * kinds and no block) is a size of nothing.
 */
export function paintLegend(plate: Plate, spec: LegendSpec): CalloutSize {
  const groups = spec.groups
  const kinds = spec.kinds
  const waits = spec.waits ?? null
  const states = spec.states ?? null
  if (groups.length === 0 && kinds.length === 0 && !waits && !states) return { width: 0, height: 0 }
  const waitsKey = waits
    ? `${waits.signs.map((sign) => `${sign.sign}:${sign.name}:${sign.also ?? ''}:${sign.glyph ?? ''}`).join(',')}|${waits.causes.map((cause) => `${cause.glyph}:${cause.word}`).join(',')}|${waits.shown ?? ''}|${waits.says ?? ''}`
    : '-'
  const statesKey = states ? `${states.title}:${states.rows.map((row) => `${row.form ?? ''}:${row.word}:${row.count}`).join(',')}:${states.more ?? ''}` : '-'
  const key = `legend|${spec.title}|${groups.map((group) => `${group.name}:${group.color ?? ''}:${group.count}:${group.lit === false ? 0 : 1}`).join(',')}|${kinds
    .map((kind) => `${kind.name}:${kind.color}:${kind.glyph}:${kind.form ?? ''}`)
    .join(',')}|${waitsKey}|${statesKey}|${spec.least ? `${spec.least.width}x${spec.least.height}` : ''}|${spec.resolution}`
  const size = plate.uniforms.size.value
  if (plate.painted === key) return { width: size.x, height: size.y }
  const context = plate.canvas.getContext('2d')
  if (!context) return { width: 0, height: 0 }
  context.setTransform(1, 0, 0, 1, 0, 0)
  const room = LEGEND_WIDEST - LEGEND_PAD_X * 2
  const measure = (text: string): number => context.measureText(text).width
  const fitted = (text: string, wide: number): string => wrapText(text, wide, measure, 1)[0] ?? ''

  // The groups: the title, then a swatch, a name and a count on each line.
  let wide = 0
  let title = ''
  const rows: Array<{ name: string; count: string; color: Color | null; lit: boolean }> = []
  if (groups.length > 0) {
    context.font = plateFont(700, LEGEND_FONT)
    title = fitted(spec.title, room)
    wide = Math.max(wide, measure(title))
    for (const group of groups) {
      context.font = plateFont(700, LEGEND_FONT)
      const count = String(group.count)
      const countWide = measure(count)
      context.font = plateFont(500, LEGEND_FONT)
      const name = fitted(group.name, room - LEGEND_SWATCH - LEGEND_GAP * 2 - countWide)
      wide = Math.max(wide, LEGEND_SWATCH + LEGEND_GAP + measure(name) + LEGEND_GAP + countWide)
      rows.push({ name, count, color: group.color, lit: group.lit !== false })
    }
  }
  // The kinds: tiles with their names, one after the other, on as many rows as it takes.
  context.font = plateFont(500, LEGEND_FONT)
  const placed: Array<{ name: string; color: Color; glyph: string; form?: MarkForm; x: number; row: number }> = []
  let x = 0
  let kindRows = 0
  for (const kind of kinds) {
    const name = fitted(kind.name, room - LEGEND_TILE - LEGEND_GAP)
    const taken = LEGEND_TILE + LEGEND_GAP + measure(name)
    if (kindRows === 0) kindRows = 1
    else if (x + LEGEND_BETWEEN + taken > room) {
      kindRows++
      x = 0
    } else x += LEGEND_BETWEEN
    placed.push({ name, color: kind.color, glyph: kind.glyph, form: kind.form, x, row: kindRows - 1 })
    x += taken
    wide = Math.max(wide, x)
  }
  const rule = rows.length > 0 && kindRows > 0
  // What work waits for: the signs that are listed with their words, then each glyph on the stage with its word, one after
  // the other on as many rows as it takes; how many ties are shown; and the sentence, which is never left out.
  const flow = <T,>(items: readonly T[], taken: (item: T) => number): { at: Array<{ item: T; x: number; row: number }>; rows: number } => {
    const at: Array<{ item: T; x: number; row: number }> = []
    let across = 0
    let count = 0
    for (const item of items) {
      const needs = taken(item)
      if (count === 0) count = 1
      else if (across + LEGEND_BETWEEN + needs > room) {
        count++
        across = 0
      } else across += LEGEND_BETWEEN
      at.push({ item, x: across, row: count - 1 })
      across += needs
      wide = Math.max(wide, across)
    }
    return { at, rows: count }
  }
  context.font = plateFont(500, LEGEND_FONT)
  const signs = flow(
    (waits?.signs ?? []).map((sign) => {
      const sample = sign.sign === 'tie' ? LEGEND_TIE : LEGEND_SIGN
      return { sign, sample, words: fitted(legendSignWords(sign), room - sample - LEGEND_GAP) }
    }),
    (one) => one.sample + LEGEND_GAP + measure(one.words),
  )
  const causes = flow(
    (waits?.causes ?? []).map((cause) => ({ glyph: cause.glyph, word: fitted(cause.word, room - LEGEND_GLYPH - LEGEND_GAP) })),
    (one) => LEGEND_GLYPH + LEGEND_GAP + measure(one.word),
  )
  const shown = waits?.shown ? fitted(waits.shown, room) : ''
  if (shown !== '') wide = Math.max(wide, measure(shown))
  const says = waits?.says ? wrapText(waits.says, room, measure, LEGEND_SENTENCE_LINES) : []
  for (const line of says) wide = Math.max(wide, measure(line))
  // A sentence that wraps takes the whole measure, as a paragraph does: the plate is then its widest whatever the
  // figures of the sentence are, and its right edge does not follow them from drawing to drawing while a run plays.
  if (says.length > 1) wide = Math.max(wide, room)
  const waitRows = signs.rows + causes.rows + (shown !== '' ? 1 : 0) + says.length
  const waitRule = waitRows > 0 && (rows.length > 0 || kindRows > 0)
  // The states: the name of the block, then a mark, a word and a count on each line, and the line of those that have none.
  const stateRows: Array<{ form: FormName | undefined; word: string; count: string }> = []
  let statesTitle = ''
  let statesMore = ''
  if (states) {
    context.font = plateFont(700, LEGEND_FONT)
    statesTitle = fitted(states.title, room)
    wide = Math.max(wide, measure(statesTitle))
    for (const row of states.rows) {
      context.font = plateFont(700, LEGEND_FONT)
      const count = String(row.count)
      const countWide = measure(count)
      context.font = plateFont(500, LEGEND_FONT)
      const word = fitted(row.word, room - LEGEND_MARK - LEGEND_GAP * 2 - countWide)
      wide = Math.max(wide, LEGEND_MARK + LEGEND_GAP + measure(word) + LEGEND_GAP + countWide)
      stateRows.push({ form: row.form, word, count })
    }
    context.font = plateFont(500, LEGEND_FONT)
    statesMore = states.more ? fitted(states.more, room) : ''
    wide = Math.max(wide, measure(statesMore))
  }
  const statesLines = states ? 1 + stateRows.length + (statesMore !== '' ? 1 : 0) : 0
  const statesRule = statesLines > 0 && (rows.length > 0 || kindRows > 0 || waitRows > 0)
  const least = spec.least ?? null
  const width = Math.min(LEGEND_WIDEST, Math.max(Math.ceil(wide + LEGEND_PAD_X * 2), least ? Math.ceil(least.width) : 0))
  const height = Math.max(
    LEGEND_PAD_Y * 2 +
      (rows.length > 0 ? (rows.length + 1) * LEGEND_LINE : 0) +
      (rule ? LEGEND_RULE * 2 + 1 : 0) +
      kindRows * LEGEND_LINE +
      (waitRule ? LEGEND_RULE * 2 + 1 : 0) +
      waitRows * LEGEND_LINE +
      (statesRule ? LEGEND_RULE * 2 + 1 : 0) +
      statesLines * LEGEND_LINE,
    least ? Math.ceil(least.height) : 0,
  )
  const paint = beginPaint(plate, width, height, spec.resolution)
  if (!paint) return { width, height }
  plate.painted = key

  paint.fillStyle = PANEL
  paint.beginPath()
  paint.roundRect(0, 0, width, height, 8)
  paint.fill()
  paint.strokeStyle = PANEL_EDGE
  paint.lineWidth = 1
  paint.beginPath()
  paint.roundRect(0.5, 0.5, width - 1, height - 1, 7.5)
  paint.stroke()
  paint.textBaseline = 'alphabetic'
  const left = LEGEND_PAD_X
  const right = width - LEGEND_PAD_X
  const baseline = LEGEND_LINE - 5
  let top = LEGEND_PAD_Y
  if (rows.length > 0) {
    paint.textAlign = 'left'
    paint.font = plateFont(700, LEGEND_FONT)
    paint.fillStyle = PANEL_INK
    paint.fillText(title, left, top + baseline)
    top += LEGEND_LINE
    for (const row of rows) {
      paint.globalAlpha = row.lit ? 1 : LEGEND_STEPPED_BACK
      const cx = left + LEGEND_SWATCH / 2
      const cy = top + LEGEND_LINE / 2
      paint.beginPath()
      if (row.color) {
        paint.fillStyle = row.color
        paint.arc(cx, cy, LEGEND_SWATCH / 2, 0, Math.PI * 2)
        paint.fill()
      } else {
        // A group with no ring on the stage: a hollow swatch.
        paint.strokeStyle = PANEL_MUTED
        paint.lineWidth = 1.2
        paint.arc(cx, cy, LEGEND_SWATCH / 2 - 0.6, 0, Math.PI * 2)
        paint.stroke()
      }
      paint.textAlign = 'left'
      paint.font = plateFont(500, LEGEND_FONT)
      paint.fillStyle = PANEL_INK
      paint.fillText(row.name, left + LEGEND_SWATCH + LEGEND_GAP, top + baseline)
      paint.textAlign = 'right'
      paint.font = plateFont(700, LEGEND_FONT)
      paint.fillStyle = PANEL_MUTED
      paint.fillText(row.count, right, top + baseline)
      top += LEGEND_LINE
    }
    paint.globalAlpha = 1
  }
  if (rule) {
    top += LEGEND_RULE
    paint.fillStyle = PANEL_EDGE
    paint.fillRect(left, top, width - LEGEND_PAD_X * 2, 1)
    top += 1 + LEGEND_RULE
  }
  for (const kind of placed) {
    const tileX = left + kind.x
    const tileY = top + kind.row * LEGEND_LINE + (LEGEND_LINE - LEGEND_TILE) / 2
    paint.fillStyle = kind.color
    traceTile(paint, kind.form, tileX, tileY)
    paint.fill()
    // Its glyph, as the tile of that kind carries it on the stage: stroked on a 24-unit grid.
    paint.save()
    const inset = glyphInset(kind.form)
    paint.translate(tileX + inset, tileY + inset + glyphDown(kind.form))
    paint.scale((LEGEND_TILE - inset * 2) / 24, (LEGEND_TILE - inset * 2) / 24)
    paint.strokeStyle = inkFor(kind.color)
    paint.lineWidth = 2.6
    paint.lineCap = 'round'
    paint.lineJoin = 'round'
    strokeGlyph(paint, kind.glyph)
    paint.restore()
    paint.textAlign = 'left'
    paint.font = plateFont(500, LEGEND_FONT)
    paint.fillStyle = PANEL_INK
    paint.fillText(kind.name, tileX + LEGEND_TILE + LEGEND_GAP, top + kind.row * LEGEND_LINE + baseline)
  }
  top += kindRows * LEGEND_LINE
  if (waitRule) {
    top += LEGEND_RULE
    paint.fillStyle = PANEL_EDGE
    paint.fillRect(left, top, width - LEGEND_PAD_X * 2, 1)
    top += 1 + LEGEND_RULE
  }
  paint.textAlign = 'left'
  paint.font = plateFont(500, LEGEND_FONT)
  for (const { item, x: across, row } of signs.at) {
    paintSignSample(paint, item.sign, left + across, top + row * LEGEND_LINE + LEGEND_LINE / 2)
    paint.fillStyle = PANEL_INK
    paint.fillText(item.words, left + across + item.sample + LEGEND_GAP, top + row * LEGEND_LINE + baseline)
  }
  top += signs.rows * LEGEND_LINE
  for (const { item, x: across, row } of causes.at) {
    // The glyph as the sign wears it, stroked in the panel's ink on a 24-unit grid.
    paint.save()
    paint.translate(left + across, top + row * LEGEND_LINE + (LEGEND_LINE - LEGEND_GLYPH) / 2)
    paint.scale(LEGEND_GLYPH / 24, LEGEND_GLYPH / 24)
    paint.strokeStyle = PANEL_INK
    paint.lineWidth = 2.2
    paint.lineCap = 'round'
    paint.lineJoin = 'round'
    strokeGlyph(paint, item.glyph)
    paint.restore()
    paint.fillStyle = PANEL_MUTED
    paint.fillText(item.word, left + across + LEGEND_GLYPH + LEGEND_GAP, top + row * LEGEND_LINE + baseline)
  }
  top += causes.rows * LEGEND_LINE
  if (shown !== '') {
    paint.fillStyle = PANEL_MUTED
    paint.fillText(shown, left, top + baseline)
    top += LEGEND_LINE
  }
  paint.fillStyle = PANEL_INK
  for (const line of says) {
    paint.fillText(line, left, top + baseline)
    top += LEGEND_LINE
  }
  if (statesLines === 0) return { width, height }
  // From the foot of the plate upwards: where the plate keeps a size larger than what it says, the blank is above this block.
  top = height - LEGEND_PAD_Y - statesLines * LEGEND_LINE
  if (statesRule) {
    paint.fillStyle = PANEL_EDGE
    paint.fillRect(left, top - LEGEND_RULE - 1, width - LEGEND_PAD_X * 2, 1)
  }
  paint.font = plateFont(700, LEGEND_FONT)
  paint.fillStyle = PANEL_INK
  paint.fillText(statesTitle, left, top + baseline)
  top += LEGEND_LINE
  for (const row of stateRows) {
    if (row.form) paintStateMark(paint, row.form, left, top + LEGEND_LINE / 2)
    paint.textAlign = 'left'
    paint.font = plateFont(500, LEGEND_FONT)
    paint.fillStyle = PANEL_INK
    paint.fillText(row.word, left + LEGEND_MARK + LEGEND_GAP, top + baseline)
    paint.textAlign = 'right'
    paint.font = plateFont(700, LEGEND_FONT)
    paint.fillStyle = PANEL_MUTED
    paint.fillText(row.count, right, top + baseline)
    top += LEGEND_LINE
  }
  if (statesMore !== '') {
    paint.textAlign = 'left'
    paint.font = plateFont(500, LEGEND_FONT)
    paint.fillStyle = PANEL_MUTED
    paint.fillText(statesMore, left, top + baseline)
  }
  return { width, height }
}

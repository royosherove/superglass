import { edgeTextColors, hoverColor, inkFor, mix, resolveEdgeColor, selectionColor } from '../../model/colors'
import { DEFAULT_EDGE_STYLE } from '../../model/defaults'
import { TONE_COLORS } from '../../model/factory'
import { meaningOf } from '../../model/lineMeaning'
import type { Color, DashStyle, EdgeItem } from '../../model/types'
import { tintOn } from './tint'

/**
 * How a connector looks: its colours in each editor state and the sizes of everything that is derived from
 * its line width. Pure numbers and colours; the components only draw what this says.
 */

/** Opacity of connectors that are out of focus (the same figure the shapes use). Blended, see fade.ts. */
export const DIMMED_OPACITY = 0.22

/**
 * Opacity in the 3D view of a connector of another diagram that is drawn as a ghost (`EdgeMesh`'s `ghost`). Seen
 * from above such a connector is as faint as one out of focus. On a sheet that would leave it dimmer than the
 * sheet's own grid, so there it is this strong: enough to be found, still far from a connector of the diagram.
 */
export const GHOST_IN_3D = 0.4

/**
 * Connector labels: world units. The one table of the plate under the text of a line (its padding, its corners,
 * its line height), read by the stage, the 3D model and the flat exports (export/flat/build.ts). The size of the
 * text is the connector's own or its drawing's (`connectorTextSize` of model/textSize.ts).
 */
export const EDGE_LABEL = {
  lineHeight: 1.2,
  /** Room between the text and the edge of its plate. */
  padX: 4,
  padY: 1.5,
  cornerRadius: 3,
  /**
   * How solid the plate is in a flat export (SVG, PDF, PowerPoint): a tenth of what lies under it shows through.
   * The line of its own connector stops at the plate there as on the stage, which draws the plate solid.
   */
  flatOpacity: 0.9,
} as const

/** Lines never get thinner on screen than this many pixels, so a zoomed-out diagram keeps its connectors. */
export const MIN_LINE_PX = 1.15
/** In AI factory a line thinner than the usual one may be drawn under that, but never under this many pixels. */
export const THIN_LINE_PX = 0.7
/** Arrowheads never get shorter on screen than this many pixels. */
export const MIN_HEAD_PX = 5
/**
 * An arrowhead by hand is its two strokes from this many pixels of length on the screen. Shorter, the strokes
 * run into one blot, and the solid head is drawn over them, as for every other line.
 */
export const OPEN_HEAD_PX = 7

/**
 * The least width a line of `width` (world units) is drawn at, in pixels of the screen.
 *
 * In Basic that is `MIN_LINE_PX` for every line, as it always was. In AI factory (`keepShare`) the width of a
 * line is what tells a call from a hand-off (docs/design/ai-factory-core.md 2.4: a call is "solid, thinner"),
 * and a drawing of fifty shapes opens at a zoom where both are under the least width: one line, and nothing
 * left to tell them apart. So there a line thinner than the usual one (`DEFAULT_EDGE_STYLE.width`, a
 * hand-off's) keeps its share of the least width: the thinner of the two is drawn thinner at every zoom, down
 * to `THIN_LINE_PX`, which still draws. A line of the usual width or heavier is held to what it always was.
 *
 * `width` is the connector's own (`ownWidth`), not the heavier one of its mark: a call that is selected is
 * still a call, and stays thinner than a hand-off, selected or not.
 */
export function leastLinePx(width: number, keepShare: boolean): number {
  const share = width / DEFAULT_EDGE_STYLE.width
  if (!keepShare || !(share < 1)) return MIN_LINE_PX
  return Math.max(THIN_LINE_PX, MIN_LINE_PX * share)
}

/** The width of a connector's own line, in world units: what it is drawn at when it is not selected. */
export function ownWidth(edge: EdgeItem): number {
  return Math.max(0.1, edge.style.width)
}

export interface EdgeState {
  selected: boolean
  hovered: boolean
}

export interface EdgeLook {
  /** Colour of the line and its arrowheads. */
  line: Color
  /** Colour of the label text. */
  label: Color
  /** Width the line is drawn at, in world units. */
  width: number
}

/**
 * Colours and width for a connector in a given state.
 *
 * The opacity of a connector's style is applied by mixing its colour toward the background rather than by
 * blending. A connector is made of pieces that overlap (the pieces of the line at every bend, the line
 * inside its arrowhead), and blended overlaps show up as dark beads; mixed colours give the same picture on
 * the stage with none of that. Being out of focus or a ghost is another matter: then the connector must not
 * hide what is behind it, and it is blended (fade.ts), with its pieces kept from overlapping.
 */
export function edgeLook(edge: EdgeItem, background: Color, state: EdgeState): EdgeLook {
  const base = resolveEdgeColor(edge, background)
  const opacity = Math.max(0, Math.min(1, edge.style.opacity))
  const faded = (color: Color) => (opacity >= 1 ? color : mix(background, color, opacity))
  const width = ownWidth(edge)
  const label = edgeTextColors(edge, background).text
  if (state.selected) {
    return { line: selectionColor(background), label, width: width + Math.max(1, width * 0.4) }
  }
  if (state.hovered) return { line: hoverColor(background), label, width }
  return { line: faded(base), label, width }
}

export interface HeadSize {
  /** From the tip back along the line. */
  length: number
  /** Across the line, on the layer plane. */
  width: number
  /** Up and down. An arrowhead is a flattened cone: it reads as a triangle from above and still has body from the side. */
  thickness: number
}

const FLATTENING = 0.42

/**
 * Size of an arrowhead for a line width. Not proportional: a hairline still gets a head that reads, and a
 * heavy line does not get a spearhead.
 */
export function arrowSize(lineWidth: number): HeadSize {
  const length = Math.max(11, 7 + 3.2 * lineWidth)
  const width = length * 0.88
  return { length, width, thickness: width * FLATTENING }
}

/** How thick an arrowhead is for the way it points: flat when it lies on a layer, round when it stands on end. */
export function headThickness(width: number, verticality: number): number {
  const v = Math.max(0, Math.min(1, verticality))
  return width * (FLATTENING + (1 - FLATTENING) * v)
}

/** Radius of the dot that ends a line of this width. */
export function dotRadius(lineWidth: number): number {
  return Math.max(3.5, 1.6 * lineWidth)
}

export interface DashPattern {
  dash: number
  gap: number
  /** Dots rather than dashes: `dash` is the diameter of a dot. */
  round: boolean
}

/**
 * The dash pattern for a line of `length`, stretched a little so the line begins and ends on a whole dash
 * (a line that stops in a gap looks cut off from its arrowhead). Null for a solid line.
 */
export function dashPattern(style: DashStyle, lineWidth: number, length: number): DashPattern | null {
  if (style === 'solid') return null
  const round = style === 'dotted'
  // Dots are a little heavier than the line they stand in for, so a dotted connector carries the same weight.
  const dash = round ? lineWidth * 1.3 : lineWidth * 4
  const gap = round ? lineWidth * 2 : lineWidth * 3
  if (!(length > dash)) return { dash: Math.max(length, 1e-3), gap, round }
  const count = Math.max(2, Math.round((length + gap) / (dash + gap)))
  if (round) {
    // Dots keep their size (they must stay round): only the spacing gives.
    return { dash, gap: (length - count * dash) / (count - 1), round }
  }
  const fit = length / (count * dash + (count - 1) * gap)
  return { dash: dash * fit, gap: gap * fit, round }
}

/** Dots are never closer together than this many widths of the line, centre to centre. */
const DOT_SPACING = 1.6
/** A dot never fills more than this share of the room between it and the next one. */
const DOT_FILL = 0.8

/**
 * The dash and the gap a dashed line is drawn with right now. `resting` is the width the line has on the
 * screen at rest (never less than a pixel or so, see `MIN_LINE_PX`); `shown` is the width it is drawn at this
 * frame, which is more while work lights it up (glow.ts).
 *
 * Dashes are as they were laid out. Dots are as wide as the line and keep their distance as the line grows
 * with the view; a line that glows makes its dots heavier where they stand and does not move them, so they
 * are spaced by the resting width and grow only as far as their room allows.
 */
export function drawnDashes(pattern: DashPattern, resting: number, shown: number): { dash: number; gap: number } {
  if (!pattern.round) return { dash: pattern.dash, gap: pattern.gap }
  const spacing = Math.max(pattern.dash + pattern.gap, resting * DOT_SPACING)
  const dot = Math.min(shown, spacing * DOT_FILL)
  return { dash: dot, gap: spacing - dot }
}

/** Width the line is drawn at for a dash style: dots are drawn as a wider line cut into discs. */
export function strokeWidth(style: DashStyle, width: number): number {
  return style === 'dotted' ? width * 1.3 : width
}

/* ------------------------------------------------------------------ a connector drawn as two lines */

/**
 * A connector that means trust is drawn as two lines side by side with the page seen between them, in its own
 * colour, dash and strength, with its arrowhead at the shape that is trusted. It is one line of the stage whose
 * middle the material leaves out (lineMaterial.ts, correction 8), so it is one connector under the pointer, in a
 * selection and in a bundle. Zoomed out, the pair keeps a width on the screen at which two lines read as two;
 * zoomed far out it is one line as every other. THE ONE table of its numbers.
 */
export const TWO_LINES = {
  /** Each of the two lines, as a share of the connector's width: never thinner than `leastLine` (world units). */
  line: 0.5,
  leastLine: 1.1,
  /** The gap between them, as a share of the connector's width: never narrower than `leastGap` (world units). */
  gap: 0.8,
  leastGap: 2,
  /** The whole pair is never narrower on the screen than this many pixels: narrower, two lines read as one band… */
  heldPx: 4.2,
  /** …down to this zoom (1 is a pixel of the screen for a unit of the drawing)… */
  heldDownTo: 1 / 3,
  /** …and under this zoom it is one line. Between the two the gap closes, so nothing jumps while a person zooms. */
  oneUnder: 1 / 4,
} as const

/** A pair of lines, in world units: how wide the whole of it is, and how much of that is the gap in its middle. */
export interface TwoLines {
  whole: number
  gap: number
}

/**
 * Whether a connector is drawn as two lines, and then how wide the pair is where its one line would be `width`
 * wide: null for one line. The word alone decides, whatever role or look the connector stores beside it.
 */
export function twoLines(edge: Pick<EdgeItem, 'means'>, width: number): TwoLines | null {
  if (meaningOf(edge) !== 'trusts') return null
  const gap = Math.max(TWO_LINES.leastGap, TWO_LINES.gap * width)
  return { whole: gap + 2 * Math.max(TWO_LINES.leastLine, TWO_LINES.line * width), gap }
}

/**
 * What a pair is drawn as right now: the width of the whole line, and the share of that width its gap takes.
 * `one` is the width the connector has on this frame as one line (never under its least on the screen) and
 * `pixel` what a pixel of the screen measures in the world at the line.
 */
export function twoLinesNow(pair: TwoLines, one: number, pixel: number): { width: number; gap: number } {
  const { heldPx, heldDownTo, oneUnder } = TWO_LINES
  const open = Math.max(0, Math.min(1, (1 / pixel - oneUnder) / (heldDownTo - oneUnder)))
  const whole = Math.max(pair.whole, heldPx * pixel)
  return { width: one + (whole - one) * open, gap: (open * pair.gap) / pair.whole }
}

/* ------------------------------------------------------------------ the tie of what work waits for */

/**
 * A tie (ai-factory-toc.md T2.2, and what the pictures settled there): along a connector on the way from work
 * that waits to what holds it up, a line of its own under the connector and under the halo of its glow, in the
 * diagram's ink, in dashes that are chevrons pointing at what holds the work up and travelling there, with a bar
 * across its end there, or a dot when somebody is at work on what the work waits for. Its sizes are pixels of
 * the screen, the same at every zoom.
 */

/** A tie is this wide on the screen, in pixels… */
export const TIE_PX = 10
/** …and always this many pixels wider, either side, than the halo of the connector's glow at its height. */
export const TIE_PAST_HALO_PX = 1
/** A dash of a tie and the gap after it, as shares of the tie's width: 9 px and 7 px on a tie of 10. */
export const TIE_DASH = 0.9
export const TIE_GAP = 0.7
/**
 * How far the arms of a chevron trail behind its tip, for each unit they stand off the middle of the tie: at
 * 0.8 a dash of a 10 px tie is an arrowhead whose two arms end 4 px behind its point.
 */
export const TIE_SLANT = 0.8
/** The bar across the end of a tie, as shares of the tie's width: 19 px across and 4 px along on a tie of 10. */
export const TIE_BAR = { across: 1.9, along: 0.4 } as const
/** The dot at the end of a tie, across, as a share of the tie's width: 11 px on a tie of 10. */
export const TIE_DOT = 1.1
/**
 * The arrowhead a tie ends in against its bar, in the tie's own ink, as shares of the
 * tie's width: 16 px across at its back and 12 px along on a tie of 10, its point touching the bar. Wider than
 * the tie and narrower than the bar: it reads as an arrow that has come to a stop.
 */
export const TIE_HEAD = { across: 1.6, along: 1.2 } as const
/**
 * The least stretch of a tie that reads as one, as a share of its width: one whole chevron with the reach of its
 * arms, 13 px on a tie of 10. A stub's head is that long, and a last leg is drawn as a leg only where it has
 * that much beside the mark at its end.
 */
export const TIE_CHEVRON = TIE_DASH + TIE_SLANT / 2

/**
 * What the mark at the end of a tie takes of its last leg, in pixels, on a tie drawn `wide` pixels wide: how
 * long it is along the leg (`along`: the arrowhead and the bar; the dot), how much of that, from where the mark
 * begins, is the arrowhead (`head`; the whole of a dot), and the least the leg is long on the stage to be drawn
 * as a leg (`least`: the mark and one whole chevron). A leg shorter than that showed as a blot of chevron tips
 * that nobody could read: it is not drawn, and the mark stands at the shape's edge.
 */
export function tieEndRoom(end: 'bar' | 'dot', wide: number): { along: number; head: number; least: number } {
  const along = (end === 'bar' ? TIE_HEAD.along + TIE_BAR.along : TIE_DOT) * wide
  return { along, head: (end === 'bar' ? TIE_HEAD.along : TIE_DOT) * wide, least: along + TIE_CHEVRON * wide }
}

/**
 * The width a tie is drawn at, in world units: `TIE_PX` pixels of the screen (`pixel` is what one of them
 * measures in the world at the connector), and never less than `halo`, the width of the halo of the connector's
 * glow at its height, with a pixel to spare either side: the halo is drawn on the tie and never past it.
 */
export function tieWidth(halo: number, pixel: number): number {
  const least = TIE_PX * pixel
  const past = (halo > 0 ? halo : 0) + 2 * TIE_PAST_HALO_PX * pixel
  return Math.max(least, past)
}

/** What the line of a tie is drawn with on a frame: the fat line's own numbers, in world units. */
export interface TieDashes {
  dash: number
  gap: number
  /** Where the pattern begins along the line: it moves on as the dashes travel. */
  offset: number
  /** The slant of the chevrons (`setChevrons`): positive, they point at the end of the line; negative, at its start. */
  slant: number
}

/**
 * The dashes of a tie of `width` whose blocker is at the `toward` end of its connector, when they have
 * travelled `travel` dashes: chevrons that point at that end, moved on toward it by the part of `travel` after
 * the point (a whole dash further on is the same picture). The line runs from the connector's source to its
 * target; a travel that is not a number stands still.
 */
export function tieDashes(width: number, toward: 'from' | 'to', travel: number): TieDashes {
  const dash = width * TIE_DASH
  const gap = width * TIE_GAP
  const whole = Number.isFinite(travel) ? travel : 0
  const moved = (whole - Math.floor(whole)) * (dash + gap)
  // A pattern that begins `offset` further back is seen `offset` further on.
  return toward === 'to' ? { dash, gap, offset: -moved, slant: TIE_SLANT } : { dash, gap, offset: moved, slant: -TIE_SLANT }
}

/**
 * The colour of a tie on a diagram of this background: its ink, and for a wait that never ends in this run the
 * tone "bad", deepened toward ink on a light diagram as the colour of a lens is (tint.ts).
 */
export function tieInk(background: Color, never: boolean): Color {
  return never ? tintOn(TONE_COLORS.bad, background) : inkFor(background)
}

/** Size of a label's text block at a size of text, before the text renderer has measured it. */
export function estimateLabel(text: string, fontSize: number): { width: number; height: number } {
  const lines = text.split('\n')
  const longest = Math.max(1, ...lines.map((line) => line.length))
  return {
    width: longest * fontSize * 0.46,
    height: lines.length * fontSize * EDGE_LABEL.lineHeight,
  }
}

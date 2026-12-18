import { contrast, inkFor, mix } from './colors'
import { SANKEY_EDGE_TOWARD_INK, SANKEY_PUSH, SANKEY_READS, SANKEY_THEMES, sankeyStyleOf, sankeyThemeDrawn } from './sankeyStyle'
import type { SankeyStyle } from './sankeyStyle'
import type { Color } from './types'

/**
 * The colours that a bar of a Sankey and the bands that take its colour are drawn in, from the fill that the
 * bar stores, the colour theme and the canvas. Nothing here writes a colour: the fill stays as it is stored,
 * and a fill in any spelling (or one that is no colour: a mid grey) goes through the same rule.
 *
 * Each colour is made to read as what it is: a bar as a line, a pale bar and a band as a wash, the edge as a
 * line, the words as words (`SANKEY_READS`). A colour that falls short goes toward the ink of the canvas in
 * even steps and stops at the first step that reads.
 */
export interface SankeyColours {
  /** The faces of the bar. */
  bar: Color
  /** A band, before it is thinned by the strength of its style. */
  band: Color
  /** The line round a pale bar and along a band whose style has one. */
  edge: Color
  /** The words beside the bar. */
  words: Color
}

export interface SankeyColoursAsked {
  /** The word of the colour theme as the file says it. */
  theme?: unknown
  /** The word of the style as the file says it. */
  style?: unknown
  /** The fill that the bar stores. */
  fill: string
  /** The background of the drawing. */
  canvas: string
}

/** A band as it is seen on the canvas: 1 hides the canvas, 0 is the canvas. */
export function bandSeen(band: string, canvas: string, strength: number): Color {
  return mix(canvas, band, strength)
}

/** The first of the even steps from a colour to the ink that reads; the ink where none does. */
function pushed(colour: string, ink: Color, reads: (at: Color) => boolean): Color {
  for (let step = 0; step < SANKEY_PUSH.steps; step++) {
    const at = mix(colour, ink, step / SANKEY_PUSH.steps)
    if (reads(at)) return at
  }
  return ink
}

/** The colours as drawn under a theme of the table and the knobs of a style. */
export function sankeyColoursOf(theme: unknown, style: Pick<SankeyStyle, 'bandStrength' | 'bandFrom' | 'edge'>, fill: string, canvas: string): SankeyColours {
  const ink = inkFor(canvas)
  const table = SANKEY_THEMES.get(sankeyThemeDrawn(theme))
  const against = (least: number) => (at: Color) => contrast(at, canvas) >= least
  const hue = table?.pale ? mix(canvas, fill, table.hueLeft ?? 1) : fill
  return {
    bar: pushed(hue, ink, against(table?.pale ? SANKEY_READS.wash : SANKEY_READS.bar)),
    band: pushed(style.bandFrom === 'ink' ? ink : hue, ink, (at) => contrast(bandSeen(at, canvas, style.bandStrength), canvas) >= SANKEY_READS.wash),
    edge: style.edge === 'ink' ? ink : pushed(mix(fill, ink, SANKEY_EDGE_TOWARD_INK), ink, against(SANKEY_READS.bar)),
    words: ink,
  }
}

/** The colours as drawn for the words of a file: a word that is not known is drawn as the usual one. */
export function sankeyColours({ theme, style, fill, canvas }: SankeyColoursAsked): SankeyColours {
  return sankeyColoursOf(theme, sankeyStyleOf(style), fill, canvas)
}

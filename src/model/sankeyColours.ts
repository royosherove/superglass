import { contrast, inkFor, isDark, isHexColor, mix, parseHex, toHex } from './colors'
import { swatch } from './defaults'
import { nextHue, SANKEY_EDGE_TOWARD_INK, SANKEY_HUES, SANKEY_ON_DARK, SANKEY_PUSH, SANKEY_READS, SANKEY_THEMES, sankeyStyleOf, sankeyThemeDrawn } from './sankeyStyle'
import type { SankeyStyle, SankeyThemeWord } from './sankeyStyle'
import type { Color } from './types'

/**
 * The colours that a bar of a Sankey and the bands that take its colour are drawn in, from the fill that the
 * bar stores, the colour theme and the canvas. Nothing here writes a colour: the fill stays as it is stored,
 * and a fill in any spelling (or one that is no colour: a mid grey) goes through the same rule.
 *
 * Each colour is made to read as what it is: a bar as a line, a pale bar and a band as a wash, the edge as a
 * line, the words as words (`SANKEY_READS`). A colour that falls short goes toward the ink of the canvas in
 * even steps and stops at the first step that reads.
 *
 * A BAND IS SEEN THROUGH ITS STRENGTH OVER THE CANVAS. On a light canvas that makes a pale wash of its hue. On
 * a dark canvas it would make the hue dark and tint it with the canvas, so there a band is drawn stronger
 * (`bandStrengthOn`) and in its hue less the share of the canvas that shows through: as seen it is the hue of
 * its bar, a little darker, and nothing of the canvas.
 */
export interface SankeyColours {
  /** The faces of the bar. */
  bar: Color
  /** A band, before it is thinned by the strength at which it is drawn on the canvas (`bandStrengthOn`). */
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

/** Whether a band keeps a hue against this canvas: a dark canvas, and a band that is not drawn in the ink. */
function keepsHue(style: Pick<SankeyStyle, 'bandFrom'>, canvas: string): boolean {
  return isDark(canvas) && style.bandFrom !== 'ink'
}

/** How strong a band is drawn on a canvas: as its style says, and stronger where its hue needs it on a dark canvas. */
export function bandStrengthOn(style: Pick<SankeyStyle, 'bandStrength' | 'bandFrom'>, canvas: string): number {
  return keepsHue(style, canvas) ? Math.max(style.bandStrength, SANKEY_ON_DARK.strength) : style.bandStrength
}

/**
 * The colour that, drawn at a strength over the canvas, is seen as that share of a hue and nothing of the
 * canvas: the hue less what shows through of the canvas. Where the canvas shows more of a colour than the hue
 * has, none of that colour is drawn.
 */
function clearOfCanvas(hue: string, canvas: string, strength: number): Color {
  const through = (1 - strength) / strength
  const from = parseHex(hue)
  const under = parseHex(canvas)
  return toHex({ r: from.r - under.r * through, g: from.g - under.g * through, b: from.b - under.b * through })
}

/** The first of the even steps from a colour to the ink that reads; the ink where none does. */
export function pushed(colour: string, ink: Color, reads: (at: Color) => boolean): Color {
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
  const strength = bandStrengthOn(style, canvas)
  const drawn = (band: Color): Color => (keepsHue(style, canvas) ? clearOfCanvas(band, canvas, strength) : band)
  return {
    bar: pushed(hue, ink, against(table?.pale ? SANKEY_READS.wash : SANKEY_READS.bar)),
    band: drawn(pushed(style.bandFrom === 'ink' ? ink : hue, ink, (at) => contrast(bandSeen(drawn(at), canvas, strength), canvas) >= SANKEY_READS.wash)),
    edge: style.edge === 'ink' ? ink : pushed(mix(fill, ink, SANKEY_EDGE_TOWARD_INK), ink, against(SANKEY_READS.bar)),
    words: ink,
  }
}

/** The colours as drawn for the words of a file: a word that is not known is drawn as the usual one. */
export function sankeyColours({ theme, style, fill, canvas }: SankeyColoursAsked): SankeyColours {
  return sankeyColoursOf(theme, sankeyStyleOf(style), fill, canvas)
}

/* ------------------------------------------------------------------ what choosing a theme writes */

/** What choosing a colour theme writes into the bars of a Sankey. */
export interface ThemeDealt {
  /** The fill of each bar, in the order handed in: the very fill where the theme writes none. */
  fills: string[]
  /** How many of the fills that it replaced were colours of a person's own. */
  own: number
}

/** The fills that a theme deals by itself: the one swatch that every bar wears when it is chosen, or the hues of new bars. */
function dealtBy(theme: SankeyThemeWord): readonly Color[] {
  const deals = SANKEY_THEMES.get(theme)?.deals
  return deals ? [swatch(Object.values(deals)[0])] : SANKEY_HUES
}

/** A fill in the one spelling in which the swatches are written; what is no colour stays as it is. */
const spelled = (fill: string): string => (isHexColor(fill) ? toHex(parseHex(fill)) : fill)

/**
 * The fills of the bars of a Sankey, in the order made, after its theme changed from one word to another.
 * Fills are written only where the two themes deal other colours: between the drawing colours and Pastel
 * every bar keeps its fill. A theme with a swatch of its own gives it to every bar; the themes that wear the
 * hues deal them anew, bar after bar.
 *
 * A fill that was replaced is a colour of a person's own where the theme that stood did not deal it by
 * itself. A hue that a person picked by hand reads as a dealt one and is not counted.
 */
export function themeDealt(from: unknown, to: unknown, fills: readonly string[]): ThemeDealt {
  const was = dealtBy(sankeyThemeDrawn(from))
  const now = dealtBy(sankeyThemeDrawn(to))
  if (was.join() === now.join()) return { fills: [...fills], own: 0 }
  const dealt: Color[] = []
  for (let bar = 0; bar < fills.length; bar++) dealt.push(now.length === 1 ? now[0] : nextHue(dealt))
  return { fills: dealt, own: fills.filter((fill, bar) => spelled(fill) !== dealt[bar] && !was.includes(spelled(fill) as Color)).length }
}

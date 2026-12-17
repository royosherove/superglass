import { labelOnBackground, parseHex } from '../model/colors'
import type { EdgeStyle, NodeStyle } from '../model/types'
import type { Shape } from './shapes'
import type { Style } from './style'

/**
 * A colour of the ink of a page: black, white or a grey. Drawn on the canvas itself it is left to the app, which
 * draws ink that reads on its canvas, dark or light: the black of a white page is not read on a dark one.
 */
function isInk(colour: string): boolean {
  const { r, g, b } = parseHex(colour)
  return r === g && g === b
}

/**
 * THE LOOK THAT A SHAPE KEEPS OF ITS FILE, over what its kind has of itself. A shape of the catalogue keeps its
 * own look. The fill is kept. The colour of the words goes with what they are drawn on: on the face of a shape it
 * is kept only where the fill is kept too, else the app draws ink that reads on the fill; on the canvas (free
 * words, the name of a zone) it is kept unless it is a colour of ink. The line is kept likewise, and a shape that
 * says it has none has none.
 */
export function shapeLook({ kind, concept, cell: { style } }: Shape): Partial<NodeStyle> {
  if (concept) return {}
  const onCanvas = labelOnBackground({ kind })
  const look: Partial<NodeStyle> = {}
  if (style.fill && kind !== 'text') look.fill = style.fill
  if (style.noLine) look.strokeWidth = 0
  else if (style.line && !(onCanvas && isInk(style.line))) look.stroke = style.line
  if (style.ink && (onCanvas ? !isInk(style.ink) : style.fill !== '')) look.textColor = style.ink
  if (style.bold !== undefined) look.bold = style.bold
  if (style.italic !== undefined) look.italic = style.italic
  if (style.textSize) look.fontSize = style.textSize
  return look
}

/** THE LOOK THAT A CONNECTOR KEEPS OF ITS FILE: its heads, a dashed line, and its colour unless that is a colour of ink. */
export function connectorLook(style: Style): Partial<EdgeStyle> {
  const look: Partial<EdgeStyle> = { arrowStart: style.arrowStart, arrowEnd: style.arrowEnd }
  if (style.dashed) look.dash = 'dashed'
  if (style.line && !isInk(style.line)) look.color = style.line
  return look
}

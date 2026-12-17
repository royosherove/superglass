import { READS } from '../look/palette'
import { contrast, labelOnBackground, parseHex } from '../model/colors'
import { DEFAULT_SETTINGS } from '../model/defaults'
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

/** The canvas that a diagram of a file opens on: what its free words and its connectors are read against. */
const CANVAS = DEFAULT_SETTINGS.background

/** A colour is read on what it is drawn on, by the contrast that the app asks of words, or of a line. */
const reads = (colour: string, on: string, as: 'words' | 'line'): boolean => contrast(colour, on) >= READS[as]

/** A colour of the file as it is kept. `unseen`: the file names one that a person could not read where it would be drawn, so the app draws its ink there. */
interface Kept {
  colour: string
  unseen: boolean
}

const NOT_KEPT: Kept = { colour: '', unseen: false }

/**
 * The colour of the words of a shape, which goes with what they are drawn on. On the face of a shape it is kept
 * only where the fill is kept too and it is read on that fill. On the canvas (free words, the name of a zone) it
 * is kept unless it is a colour of ink, where it is read on the canvas.
 */
function wordsOf({ kind, concept, cell: { style } }: Shape): Kept {
  const onCanvas = labelOnBackground({ kind })
  if (concept || !style.ink || (onCanvas ? isInk(style.ink) : !style.fill)) return NOT_KEPT
  const seen = reads(style.ink, onCanvas ? CANVAS : style.fill, 'words')
  return { colour: seen ? style.ink : '', unseen: !seen }
}

/** The colour of a connector: kept unless it is a colour of ink, where it is read on the canvas as a line, and as words where the connector has a label. */
function lineOf(style: Style, labelled: boolean): Kept {
  if (!style.line || isInk(style.line)) return NOT_KEPT
  const seen = reads(style.line, CANVAS, labelled ? 'words' : 'line')
  return { colour: seen ? style.line : '', unseen: !seen }
}

/** A shape whose words the file draws in a colour that a person could not read on what they stand on: counted, and drawn in the app's ink. */
export const wordsUnseen = (shape: Shape): boolean => wordsOf(shape).unseen

/** A connector that the file draws in a colour that a person could not read on the canvas: counted, and drawn in the app's ink. */
export const lineUnseen = (style: Style, labelled: boolean): boolean => lineOf(style, labelled).unseen

/**
 * THE LOOK THAT A SHAPE KEEPS OF ITS FILE, over what its kind has of itself. A shape of the catalogue keeps its
 * own look. The fill is kept, and the colour of the words where `wordsOf` keeps it: else the app draws ink that
 * reads there. The line is kept unless it is a colour of ink on the canvas, and a shape that says it has none has
 * none.
 */
export function shapeLook(shape: Shape): Partial<NodeStyle> {
  const { kind, concept, cell: { style } } = shape
  if (concept) return {}
  const onCanvas = labelOnBackground({ kind })
  const look: Partial<NodeStyle> = {}
  if (style.fill && kind !== 'text') look.fill = style.fill
  if (style.noLine) look.strokeWidth = 0
  else if (style.line && !(onCanvas && isInk(style.line))) look.stroke = style.line
  const words = wordsOf(shape).colour
  if (words) look.textColor = words
  if (style.bold !== undefined) look.bold = style.bold
  if (style.italic !== undefined) look.italic = style.italic
  if (style.textSize) look.fontSize = style.textSize
  return look
}

/** THE LOOK THAT A CONNECTOR KEEPS OF ITS FILE: its heads, a dashed line, and its colour where `lineOf` keeps it. `labelled`: it has a label. */
export function connectorLook(style: Style, labelled: boolean): Partial<EdgeStyle> {
  const look: Partial<EdgeStyle> = { arrowStart: style.arrowStart, arrowEnd: style.arrowEnd }
  if (style.dashed) look.dash = 'dashed'
  const line = lineOf(style, labelled).colour
  if (line) look.color = line
  return look
}

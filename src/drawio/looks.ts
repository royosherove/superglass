import { READS } from '../look/palette'
import { contrast, labelOnBackground, parseHex } from '../model/colors'
import { DEFAULT_EDGE_STYLE, DEFAULT_SETTINGS } from '../model/defaults'
import type { EdgeRouting, EdgeStyle, NodeStyle } from '../model/types'
import type { Cell } from './read'
import type { Shape } from './shapes'
import type { Style } from './style'
import { drawnDashed, fillChosen, readSoftly } from './threat'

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

/** A zone that its file draws as a dashed line with nothing in it: a frame around what stands there. */
export const isFrame = ({ kind, cell: { style } }: Shape): boolean => kind === 'zone' && style.dashed && style.noFill

/**
 * A shape keeps the fill and the line of its file. A shape of the catalogue has the catalogue's instead, but for a
 * plain shape that was read as one of the pack Threat modelling: a frame, which has no fill, keeps its line, and
 * any other keeps both where a person chose its fill.
 */
function coloursKept(shape: Shape): boolean {
  const { concept, cell: { style } } = shape
  if (!concept) return true
  return readSoftly(concept) && (isFrame(shape) || fillChosen(style.fill))
}

/**
 * The colour of the words of a shape, which goes with what they are drawn on. On the face of a shape it is kept
 * only where the fill is kept too and it is read on that fill. On the canvas (free words, the name of a zone) it
 * is kept unless it is a colour of ink, where it is read on the canvas. A shape of the catalogue has the
 * catalogue's, but for a plain shape that was read as one of the pack Threat modelling.
 */
function wordsOf(shape: Shape): Kept {
  const { kind, concept, cell: { style } } = shape
  const onCanvas = labelOnBackground({ kind })
  if ((concept && !readSoftly(concept)) || !style.ink || (onCanvas ? isInk(style.ink) : !(style.fill && coloursKept(shape)))) return NOT_KEPT
  const seen = reads(style.ink, onCanvas ? CANVAS : style.fill, 'words')
  return { colour: seen ? style.ink : '', unseen: !seen }
}

/**
 * The colour of a connector: that of its body where the file draws it filled and its fill is kept, else that of
 * its line, which is the rim of a filled one. Each is kept unless it is a colour of ink, where it is read on the
 * canvas as a line, and as words where the words of its label wear it. A connector has one colour. `unseen`: none
 * is kept, and one that the file names does not read.
 */
function lineOf(style: Style, wornByWords: boolean): Kept {
  let unseen = false
  for (const said of [style.filledLine ? style.fill : '', style.line]) {
    if (!said || isInk(said)) continue
    if (reads(said, CANVAS, wornByWords ? 'words' : 'line')) return { colour: said, unseen: false }
    unseen = true
  }
  return { colour: '', unseen }
}

/** The colours that the label of a connector keeps of its file. `unseen`: the file names one that is not kept and that a person would miss. */
interface LabelKept {
  words: string
  plate: string
  unseen: boolean
}

const PLAIN_LABEL: LabelKept = { words: '', plate: '', unseen: false }

/**
 * The colours of a label that is the value of its connector. Its plate is kept where it has a hue: a black, a
 * white or a grey one is the page of the file, and the app draws the plate in the colour of its own page. The
 * colour of its words is kept where it is read on what they stand on: on a kept plate against that plate, else on
 * the canvas as free words are, where a colour of ink is left to the app. `unseen`: the words are named in a colour
 * that does not read there, or the plate in a form that is not taken.
 */
function ownLabelOf(style: Style): LabelKept {
  const plate = style.plate && !isInk(style.plate) ? style.plate : ''
  if (!style.ink || (!plate && isInk(style.ink))) return { words: '', plate, unseen: style.plateCut }
  const seen = reads(style.ink, plate || CANVAS, 'words')
  return { words: seen ? style.ink : '', plate, unseen: !seen || style.plateCut }
}

/**
 * THE COLOURS THAT A CONNECTOR KEEPS OF ITS FILE, of its line and of its label: one reckoning, which its look and
 * its count both ask. `label`: the label that it opens with, which is its own value or else the words of a cell
 * that stands on it. Such a cell keeps no colour, and neither does a connector with no label. The words of a label
 * wear the colour of the line unless they keep a colour or a plate of their own.
 */
function coloursOf({ style, value }: Cell, label: string): { line: Kept; label: LabelKept } {
  const own = value === '' ? PLAIN_LABEL : ownLabelOf(style)
  return { line: lineOf(style, label !== '' && !own.words && !own.plate), label: own }
}

/** A shape whose words the file draws in a colour that a person could not read on what they stand on: counted, and drawn in the app's ink. */
export const wordsUnseen = (shape: Shape): boolean => wordsOf(shape).unseen

/** A shape whose file draws its line dashed and which is drawn with a whole line: counted. A zone keeps its dashes, and the pack draws those of a boundary line itself. */
export const dashUnseen = ({ kind, concept, cell: { style } }: Shape): boolean => style.dashed && kind !== 'zone' && !drawnDashed(concept)

/** The size at which a file draws words that say none: a text that is drawn as a small box is made for words of this size. */
export const SIZE_OF_A_FILE = 12

/** How strong the floor of a frame is: that of a zone which is drawn as its line alone. */
const FLOOR_OF_A_FRAME = 0.05

/** A connector whose file names a colour of its line or of its label that is not kept: one that a person could not read where it would be drawn, or a plate in a form that is not taken. Counted once, and drawn in the app's colours. */
export function coloursUnseen(cell: Cell, label: string): boolean {
  const kept = coloursOf(cell, label)
  return kept.line.unseen || kept.label.unseen
}

/**
 * THE LOOK THAT A SHAPE KEEPS OF ITS FILE, over what its kind has of itself. A shape of the catalogue keeps its
 * own look, but for a plain shape that was read as one of the pack Threat modelling: it keeps how its words are
 * written, and its colours where `coloursKept` says so. The fill is kept, and the colour of the words where
 * `wordsOf` keeps it: else the app draws ink that reads there. The line is kept unless it is a colour of ink on the canvas, and a shape that says it has none has
 * none. A zone keeps the dashes of its line. The stage draws a zone in one colour, that of its fill: a frame has
 * the colour of its line, where that is kept, on a floor that is seen through. The words of a text that is drawn
 * as a small box have the size of the file where it says none.
 */
export function shapeLook(shape: Shape): Partial<NodeStyle> {
  const { kind, concept, cell: { style } } = shape
  if (concept && !readSoftly(concept)) return {}
  const onCanvas = labelOnBackground({ kind })
  const look: Partial<NodeStyle> = {}
  if (coloursKept(shape)) {
    if (style.fill && kind !== 'text') look.fill = style.fill
    if (style.noLine) look.strokeWidth = 0
    else if (style.line && !(onCanvas && isInk(style.line))) look.stroke = style.line
  }
  if (style.dashed && kind === 'zone') look.dash = 'dashed'
  if (isFrame(shape)) {
    look.opacity = FLOOR_OF_A_FRAME
    if (look.stroke) look.fill = look.stroke
  }
  const words = wordsOf(shape).colour
  if (words) look.textColor = words
  if (style.bold !== undefined) look.bold = style.bold
  if (style.italic !== undefined) look.italic = style.italic
  if (style.textSize) look.fontSize = style.textSize
  else if (style.outline === 'text' && kind === 'box') look.fontSize = SIZE_OF_A_FILE
  return look
}

/**
 * THE LOOK THAT A CONNECTOR KEEPS OF ITS FILE: its heads, a dashed line, the colours of its line and of its label
 * where `coloursOf` keeps them, how see-through it is, and its width where that is wider than the line of the
 * app: the usual line of a file is thinner than ours, so a thinner one is drawn as ours, as a connector that says
 * no width is. `label`: the label that it opens with.
 */
export function connectorLook(cell: Cell, label: string): Partial<EdgeStyle> {
  const { style } = cell
  const look: Partial<EdgeStyle> = { arrowStart: style.arrowStart, arrowEnd: style.arrowEnd }
  if (style.dashed) look.dash = 'dashed'
  const kept = coloursOf(cell, label)
  if (kept.line.colour) look.color = kept.line.colour
  if (kept.label.words) look.textColor = kept.label.words
  if (kept.label.plate) look.textBackground = kept.label.plate
  if (style.lineWidth > DEFAULT_EDGE_STYLE.width) look.width = style.lineWidth
  if (style.solid !== undefined) look.opacity = style.solid
  return look
}

/** THE ROUTE THAT A CONNECTOR KEEPS OF ITS FILE: a curve where the file draws one. Else none is said, and it is the route of a new connector. */
export const connectorRoute = (style: Style): EdgeRouting | undefined => (style.curved ? 'curved' : undefined)

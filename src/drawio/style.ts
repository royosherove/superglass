import { isHexColor } from '../model/colors'
import { TEXT_SIZE_FIELD } from '../model/textSize'
import type { ArrowHead, ShapeKind } from '../model/types'
import { DRAWIO_LIMITS, LOOKS_NOT_CARRIED } from './limits'
import { ourShapeOf } from './ours'

/**
 * What a style says of the outline of a shape: a kind of shape that a diagram has, a plain box, or what a diagram
 * draws as a plain box in its place.
 */
export type Outline = 'plain' | 'picture' | 'icon' | 'group' | 'other' | Exclude<ShapeKind, 'box' | 'roundedBox'>

/** What is read of a cell's style. */
export interface Style {
  outline: Outline
  /** A plain outline with rounded corners. */
  rounded: boolean
  /** The label is HTML. */
  html: boolean
  /** The heads of a connector at its start and at its end. */
  arrowStart: ArrowHead
  arrowEnd: ArrowHead
  /** Its line is dashed, which a connector carries and a shape does not. */
  dashed: boolean
  /**
   * The colours of its fill, of its line and of its words, each where the style names one in the form that a
   * diagram takes (`isHexColor`): else empty.
   */
  fill: string
  line: string
  ink: string
  /** It says that there is no line around it. */
  noLine: boolean
  /** Its words are bold, or slanted, where the style says which: else undefined. */
  bold?: boolean
  italic?: boolean
  /** The size of its words where the style says one that is kept, from the smallest that is read well to the largest of the app's field: else 0. */
  textSize: number
  /** It sets a look that is not carried and that a person would miss, or names a colour or a size of words that is not taken. */
  looksNotCarried: boolean
  /** It says `locked=1`, which is asked of a layer alone. */
  locked: boolean
  /** It says that the shape has no fill and no line around it: of a plain outline only its words show. */
  bare: boolean
  /** The id of our own shape of the service of a cloud that its icon names: empty where it names none that we have. */
  ours: string
}

/** The heads of a connector where the file names none: none at its start, and at its end an arrow, which a diagram draws as its own. */
export const NO_STYLE: Style = {
  outline: 'plain',
  rounded: false,
  html: false,
  arrowStart: 'none',
  arrowEnd: 'arrow',
  dashed: false,
  fill: '',
  line: '',
  ink: '',
  noLine: false,
  textSize: 0,
  looksNotCarried: false,
  locked: false,
  bare: false,
  ours: '',
}

/** The values by which a style says that a look is off. */
const OFF = ['', '0', 'none']

/** The value by which a style says that a shape has no fill, or no line around it. */
const NONE = 'none'

/** The values by which a style names no colour of its own: the colour is then the one that the app draws. */
const NO_COLOUR = ['', NONE, 'default']

/** The heads of a connector that a diagram has, by the names that a style gives them. Any other is drawn as an arrow and counted. */
const HEADS: ReadonlyMap<string, ArrowHead> = new Map<string, ArrowHead>([
  [NONE, 'none'],
  ['classic', 'arrow'],
  ['classicThin', 'arrow'],
  ['block', 'arrow'],
  ['blockThin', 'arrow'],
  ['open', 'arrow'],
  ['openThin', 'arrow'],
  ['oval', 'dot'],
])

/** A number as a size of words is read: decimal digits, with one point and digits after it at the most. No sign, no exponent, no other base. */
const PLAIN_NUMBER = /^\d+(\.\d+)?$/

/** The bits of `fontStyle`. */
const BOLD = 1
const ITALIC = 2

const ICON_SET = 'mxgraph.'

/** The keys by which a style names the icon of a service, where its shape is the frame that such icons share. */
const ICON_KEYS = ['resIcon', 'prIcon'] as const

/**
 * The outlines that a diagram has a shape for, by the name that a style gives each. A map, since a name is a word
 * of the file.
 */
const OUTLINES: ReadonlyMap<string, Outline> = new Map<string, Outline>([
  ['', 'plain'],
  ['rect', 'plain'],
  ['rectangle', 'plain'],
  ['process', 'plain'],
  ['mxgraph.flowchart.process', 'plain'],
  ['ellipse', 'ellipse'],
  ['doubleEllipse', 'ellipse'],
  ['mxgraph.flowchart.start_1', 'ellipse'],
  ['mxgraph.flowchart.start_2', 'ellipse'],
  ['rhombus', 'diamond'],
  ['mxgraph.flowchart.decision', 'diamond'],
  ['hexagon', 'hexagon'],
  ['parallelogram', 'parallelogram'],
  ['cylinder', 'cylinder'],
  ['cylinder3', 'cylinder'],
  ['datastore', 'cylinder'],
  ['mxgraph.flowchart.database', 'cylinder'],
  ['cloud', 'cloud'],
  ['umlActor', 'person'],
  ['actor', 'person'],
  ['note', 'note'],
  ['text', 'text'],
  ['swimlane', 'zone'],
  ['group', 'group'],
])

function outlineOf(name: string, picture: boolean): Outline {
  if (picture || name === 'image') return 'picture'
  return OUTLINES.get(name) ?? (name.startsWith(ICON_SET) ? 'icon' : 'other')
}

/**
 * A style, which is words and `key=value` pairs between semicolons. The outline is what `shape` names, or else the
 * first word. Of a picture nothing but that it is one is read. `whole` false: the text was cut or lost a reference,
 * and is read up to its last whole key; no colour and no size of words of it is kept, since a value that lost a
 * reference reads as its two halves joined.
 */
export function styleOf(text: string, whole: boolean): Style {
  const style = { ...NO_STYLE }
  let word = ''
  let shape = ''
  let picture = false
  let icon = ''
  let noFill = false
  /** A colour in the form that a diagram takes; else none, and counted where the style names one in another form. */
  const colour = (value: string): string => {
    if (!whole) return ''
    if (isHexColor(value)) return value
    if (!NO_COLOUR.includes(value)) style.looksNotCarried = true
    return ''
  }
  /** The head that a style names; the usual of that end where it names one with no word; an arrow, counted, where a diagram has no such head. */
  const head = (value: string, usual: ArrowHead): ArrowHead => {
    if (value === '') return usual
    const known = HEADS.get(value)
    if (!known) style.looksNotCarried = true
    return known ?? 'arrow'
  }
  /** A size of words that is kept, written as plain decimal digits; else none, and counted where the style says one. */
  const size = (value: string): number => {
    if (!whole) return 0
    const said = PLAIN_NUMBER.test(value) ? Number(value) : Number.NaN
    if (value.length <= DRAWIO_LIMITS.numberCharacters && said >= DRAWIO_LIMITS.leastTextSize && said <= TEXT_SIZE_FIELD.most) return said
    if (value) style.looksNotCarried = true
    return 0
  }
  for (const entry of (whole ? text : text.slice(0, text.lastIndexOf(';') + 1)).split(';')) {
    const cut = entry.indexOf('=')
    const key = (cut < 0 ? entry : entry.slice(0, cut)).trim()
    const value = cut < 0 ? '' : entry.slice(cut + 1).trim()
    if (cut < 0) word ||= key
    else if (key === 'shape') shape = value
    else if (key === 'image') picture = true
    else if ((ICON_KEYS as readonly string[]).includes(key)) icon ||= value
    else if (key === 'rounded') style.rounded = value === '1'
    else if (key === 'html') style.html = value === '1'
    else if (key === 'locked') style.locked = value === '1'
    else if (key === 'dashed') style.dashed = value === '1'
    else if (key === 'fillColor') {
      style.fill = colour(value)
      noFill = value === NONE
    } else if (key === 'strokeColor') {
      style.line = colour(value)
      style.noLine = value === NONE
    } else if (key === 'fontColor') style.ink = colour(value)
    else if (key === 'fontStyle') {
      const bits = /^\d{1,2}$/.test(value) ? Number(value) : 0
      style.bold = (bits & BOLD) !== 0
      style.italic = (bits & ITALIC) !== 0
    } else if (key === 'fontSize') style.textSize = size(value)
    else if (key === 'endArrow') style.arrowEnd = head(value, NO_STYLE.arrowEnd)
    else if (key === 'startArrow') style.arrowStart = head(value, NO_STYLE.arrowStart)
    else if ((LOOKS_NOT_CARRIED as readonly string[]).includes(key) && !OFF.includes(value)) style.looksNotCarried = true
  }
  style.outline = outlineOf(shape || word, picture)
  style.bare = noFill && style.noLine
  if (style.outline === 'icon') style.ours = ourShapeOf(icon) ?? ourShapeOf(shape) ?? ''
  return style
}

import { isHexColor } from '../model/colors'
import { TEXT_SIZE_FIELD } from '../model/textSize'
import type { ArrowHead, ShapeKind } from '../model/types'
import { DRAWIO_LIMITS, LOOKS_NOT_CARRIED } from './limits'
import { iconShapeOf } from './ours'
import { NORTH, softShapeOf, threatShapeOf } from './threat'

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
   * diagram takes (`isHexColor`): else empty. A fill that the style says as the colour of its line is that of its
   * line, and empty where the style names no line: the app then draws its own.
   */
  fill: string
  line: string
  ink: string
  /**
   * The colour of the plate under its label (`labelBackgroundColor`) where the style names one in that form: else
   * empty. It is read for the label of a connector alone.
   */
  plate: string
  /** It names a plate in a form that is not taken: counted with a connector that has a label of its own, and with nothing else. */
  plateCut: boolean
  /** It says that there is no fill in it. */
  noFill: boolean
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
  /** Its left side, its right side, its top or its bottom is not drawn, which an outline of sides that are each drawn or not says. */
  openLeft: boolean
  openRight: boolean
  openTop: boolean
  openBottom: boolean
  /** It lays what stands on it in a stack, one under another, as the rows of a table. */
  stacked: boolean
  /**
   * It is a loose piece of a pipe, by a whole style that names no picture: a stretch, which is an outline of sides
   * with one pair of opposite sides off and the other pair drawn, or a bend, which is a part of a ring. Whether it
   * stands on its own is asked of its page (`piecesOf`).
   */
  piece: boolean
  /**
   * The id of the shape of the catalogue that it names: our own shape of the service of a cloud by its icon, or the
   * shape of the pack Threat modelling that a whole style is a sure sign of (`threat.ts`). Empty where it names none
   * that we have.
   */
  ours: string
  /**
   * The id of the shape of the pack Threat modelling that the name of its outline is a soft sign of, where a whole
   * style names a plain ellipse, a double ellipse or a plain rectangle: read on a page that is a threat model
   * (`soft.ts`). Else empty.
   */
  soft: string
  /** The degrees that `rotation` turns it by, clockwise, where it says a quarter turn: 0, 90, 180 or 270. A turn that is no quarter is 0, and counted. */
  rotated: number
  /** The degrees that `direction` turns its outline by, clockwise, inside the box of the file: 0 where it points east or says no way. */
  pointing: number
  /** The width of its line where the style says one in plain digits, over nought and up to the widest that a connector has: else 0. */
  lineWidth: number
  /** How solid it is drawn, from the least that is seen up to 1, where the style says how see-through it is: else undefined. */
  solid?: number
  /** It says a width of its line, or how see-through it is, that is not kept as it is said. */
  lineCut: boolean
  /** It says that its line is a curve, which a connector carries. The route that a style names says none: a file draws each with straight pieces unless it says a curve too. */
  curved: boolean
  /** It is a line that is drawn as a body in its fill, with its line as the rim. */
  filledLine: boolean
  /**
   * How far down the side of its shape a connector leaves the one (`exitY`) and meets the other (`entryY`): a
   * share of the height, from 0 at the top to 1 at the foot, where the style says one in plain digits: else
   * undefined. Read where the ends of connectors are put in their order along a shape, and nowhere else.
   */
  leaves?: number
  meets?: number
  /** It says where an end stands on its shape in a way that is not taken: counted where that is read. */
  standCut: boolean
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
  plate: '',
  plateCut: false,
  noFill: false,
  noLine: false,
  textSize: 0,
  looksNotCarried: false,
  locked: false,
  bare: false,
  openLeft: false,
  openRight: false,
  openTop: false,
  openBottom: false,
  stacked: false,
  piece: false,
  ours: '',
  soft: '',
  rotated: 0,
  pointing: 0,
  lineWidth: 0,
  lineCut: false,
  curved: false,
  filledLine: false,
  standCut: false,
}

/** The values by which a style says that a look is off. */
const OFF = ['', '0', 'none']

/** The value by which a style says that a shape has no fill, or no line around it. */
const NONE = 'none'

/** The values by which a style names no colour of its own: the colour is then the one that the app draws. */
const NO_COLOUR = ['', NONE, 'default']

/** The value by which a style says that the fill of a shape is the colour of its line. */
const AS_ITS_LINE = 'strokeColor'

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

/** A number as a style says one: decimal digits, with one point and digits after it at the most. No sign, no exponent, no other base. */
const PLAIN_NUMBER = /^\d+(\.\d+)?$/

/** The number that a value says in plain digits, within the characters of a number that are read: else no number. */
const plainNumberOf = (value: string): number => (value.length <= DRAWIO_LIMITS.numberCharacters && PLAIN_NUMBER.test(value) ? Number(value) : Number.NaN)

/** The widest line that is read, which is the widest that a diagram holds of a connector. */
const WIDEST_LINE = 100

/** How see-through a style says a line is: parts of a hundred that are solid. */
const WHOLLY_SOLID = 100

/** The least solid that a line is drawn: what a file hides more could not be found on the stage. */
const LEAST_SOLID = 0.2

/** The shape that names a line drawn as a body in its fill. */
const FILLED_LINE = 'filledEdge'

/** Writes into a style what it keeps of the width of its line and of how see-through it is, as each is said last. */
function keepLine(style: Style, width: string, opacity: string): void {
  const wide = plainNumberOf(width)
  const share = plainNumberOf(opacity) / WHOLLY_SOLID
  const seen = share <= 1
  if (wide > 0) style.lineWidth = Math.min(wide, WIDEST_LINE)
  if (seen) style.solid = Math.max(Math.round(share * 100) / 100, LEAST_SOLID)
  style.lineCut = (width !== '' && !(wide > 0 && wide <= WIDEST_LINE)) || (opacity !== '' && !(seen && share >= LEAST_SOLID))
}

/** Writes into a style where the ends of a connector stand on their shapes, as each is said last. */
function keepStand(style: Style, leaves: string, meets: string): void {
  const share = (value: string): number | undefined => {
    const said = plainNumberOf(value)
    return said <= 1 ? said : undefined
  }
  style.leaves = share(leaves)
  style.meets = share(meets)
  style.standCut = (leaves !== '' && style.leaves === undefined) || (meets !== '' && style.meets === undefined)
}

/** The bits of `fontStyle`. */
const BOLD = 1
const ITALIC = 2

const QUARTER_TURN = 90
const FULL_TURN = 360

/** A turn as it is read: whole degrees of three digits at the most, either way. No exponent and no other base, and a longer number turns nothing. */
const TURN = /^-?\d{1,3}(\.0+)?$/

/** The degrees of a turn within one full turn where it is a quarter turn: else undefined. */
function quarterOf(value: string): number | undefined {
  const degrees = TURN.test(value) ? Number(value) : Number.NaN
  return degrees % QUARTER_TURN === 0 ? ((degrees % FULL_TURN) + FULL_TURN) % FULL_TURN : undefined
}

/** The turn of an outline that points each way, clockwise from east, the way that a style means where it names none. */
const WAYS: ReadonlyMap<string, number> = new Map([
  ['south', QUARTER_TURN],
  ['west', 2 * QUARTER_TURN],
  ['north', NORTH],
])

const ICON_SET = 'mxgraph.'

/** The keys by which a style names the icon of a service, where its shape is the frame that such icons share. */
const ICON_KEYS = ['resIcon', 'prIcon'] as const

/** The frame that names its icon with no set before the name (`prIcon=compute_engine`), and the set that the name is of. */
const BARE = { frame: 'mxgraph.gcp2.hexIcon', key: 'prIcon', set: 'mxgraph.gcp2.' }

/** The outline of a style that is a picture and nothing else. */
const PICTURE = 'image'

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

/** The outline of sides that are each drawn or not, and the part of a ring, as a style names them. */
const SIDES = 'partialRectangle'
const PART_OF_RING = 'mxgraph.basic.partConcEllipse'

/** An outline of this name is a loose piece of a pipe: a part of a ring, or sides of which exactly one pair that lie opposite is off. */
function pieceOf(name: string, { openLeft, openRight, openTop, openBottom }: Style): boolean {
  if (name === PART_OF_RING) return true
  return name === SIDES && openLeft === openRight && openTop === openBottom && openLeft !== openTop
}

function outlineOf(name: string, picture: boolean): Outline {
  if (picture || name === PICTURE) return 'picture'
  return OUTLINES.get(name) ?? (name.startsWith(ICON_SET) ? 'icon' : 'other')
}

/**
 * A style, which is words and `key=value` pairs between semicolons. The outline is what `shape` names, or else the
 * first word. Of a picture its path alone is read, as the name of an icon, and no picture is opened. `whole` false:
 * the text was cut or lost a reference, and is read up to its last whole key; no colour, no size of words, no turn, no width of its line and no see-through of it is kept, since a value that
 * lost a reference reads as its two halves joined. Of a key that is written twice the last holds.
 */
export function styleOf(text: string, whole: boolean): Style {
  const style = { ...NO_STYLE }
  let word = ''
  let shape = ''
  let picture = false
  let path = ''
  let icon = ''
  /** The name of an icon that a key says with no point in it, and so with no set. */
  let bare = ''
  let rotation = ''
  let lineWidth = ''
  let opacity = ''
  let leaves = ''
  let meets = ''
  let fillAsLine = false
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
    const said = plainNumberOf(value)
    if (said >= DRAWIO_LIMITS.leastTextSize && said <= TEXT_SIZE_FIELD.most) return said
    if (value) style.looksNotCarried = true
    return 0
  }
  for (const entry of (whole ? text : text.slice(0, text.lastIndexOf(';') + 1)).split(';')) {
    const cut = entry.indexOf('=')
    const key = (cut < 0 ? entry : entry.slice(0, cut)).trim()
    const value = cut < 0 ? '' : entry.slice(cut + 1).trim()
    if (cut < 0) word ||= key
    else if (key === 'shape') shape = value
    else if (key === PICTURE) {
      picture = true
      path = value
    } else if ((ICON_KEYS as readonly string[]).includes(key)) {
      icon ||= value
      if (key === BARE.key && !value.includes('.')) bare ||= value
    }
    else if (key === 'rounded') style.rounded = value === '1'
    else if (key === 'html') style.html = value === '1'
    else if (key === 'locked') style.locked = value === '1'
    else if (key === 'dashed') style.dashed = value === '1'
    else if (key === 'curved') style.curved = value === '1'
    else if (key === 'left') style.openLeft = value === '0'
    else if (key === 'right') style.openRight = value === '0'
    else if (key === 'top') style.openTop = value === '0'
    else if (key === 'bottom') style.openBottom = value === '0'
    else if (key === 'childLayout') style.stacked = value === 'stackLayout'
    else if (key === 'strokeWidth') lineWidth = value
    else if (key === 'opacity') opacity = value
    else if (key === 'exitY') leaves = value
    else if (key === 'entryY') meets = value
    else if (key === 'fillColor') {
      fillAsLine = value === AS_ITS_LINE
      style.fill = fillAsLine ? '' : colour(value)
      style.noFill = value === NONE
    } else if (key === 'strokeColor') {
      style.line = colour(value)
      style.noLine = value === NONE
    } else if (key === 'fontColor') style.ink = colour(value)
    else if (key === 'labelBackgroundColor') {
      style.plate = whole && isHexColor(value) ? value : ''
      style.plateCut = whole && !style.plate && !NO_COLOUR.includes(value)
    }
    else if (key === 'fontStyle') {
      const bits = /^\d{1,2}$/.test(value) ? Number(value) : 0
      style.bold = (bits & BOLD) !== 0
      style.italic = (bits & ITALIC) !== 0
    } else if (key === 'fontSize') style.textSize = size(value)
    else if (key === 'endArrow') style.arrowEnd = head(value, NO_STYLE.arrowEnd)
    else if (key === 'startArrow') style.arrowStart = head(value, NO_STYLE.arrowStart)
    else if (key === 'rotation') rotation = value
    else if (key === 'direction') style.pointing = (whole && WAYS.get(value)) || 0
    else if ((LOOKS_NOT_CARRIED as readonly string[]).includes(key) && !OFF.includes(value)) style.looksNotCarried = true
  }
  const quarter = whole ? quarterOf(rotation) : undefined
  if (quarter !== undefined) style.rotated = quarter
  else if (!OFF.includes(rotation)) style.looksNotCarried = true
  // None of them is kept of a style that is not whole.
  if (whole && (lineWidth || opacity)) keepLine(style, lineWidth, opacity)
  if (whole && (leaves || meets)) keepStand(style, leaves, meets)
  style.filledLine = shape === FILLED_LINE
  style.outline = outlineOf(shape || word, picture)
  // The line may be said after the fill, so a fill that is said as its line is answered here: none where the style says no line, the line where it is kept, and the fill of the app where no line is named.
  if (fillAsLine) {
    style.noFill = style.noLine
    style.fill = style.line
  }
  style.bare = style.noFill && style.noLine
  // A style that names a picture is drawn as its picture, whatever its other words say: it is no sign.
  if (whole && !picture) {
    style.ours = threatShapeOf(shape || word, style)
    style.soft = softShapeOf(shape || word)
    style.piece = pieceOf(shape || word, style)
  }
  // The icon of a service that a style names by a key is that service, whatever sign its outline is: else the sign, else the icon that the outline names.
  if (style.outline === 'icon') {
    const word = shape === BARE.frame && icon === bare ? BARE.set + bare : icon
    style.ours = iconShapeOf({ word }) ?? (style.ours || iconShapeOf({ word: shape }) || '')
  }
  // A picture and nothing else, by a whole style, may be the icon of a service: a box that wears a picture stays a box.
  if (whole && (shape || word) === PICTURE) style.ours = iconShapeOf({ path }) ?? ''
  return style
}

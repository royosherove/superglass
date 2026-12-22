import { markOf } from '../art/mark'
import type { ArtMark } from '../art/mark'
import type { Artwork } from '../art/parse'
import { artworkFor, hasOfficialArt } from '../art/registry'
import { inkFor, labelOnBackground } from './colors'
import { newShapeFill } from './defaults'
import type { AutoColor, Color, NodeItem, NodeStyle } from './types'

/**
 * A shape's two colours: THE ONE RULE of which field of its style is its background and which its text.
 * BACKGROUND is what fills the shape; TEXT is what is written or drawn ON it: its name where the name stands on
 * it, the mark on a pre-made icon (a maker's official icon among them). The name UNDER a shape is neither. Whatever lets a person choose one of the
 * two (a bar, a panel, a command) writes the patches of this file and no field by itself.
 */

/** Why a shape has no background to choose: it is a text with no body. */
type NoBackground = 'text'

/** A field of a shape's style that the row "Text" writes. */
type TextField = 'textColor' | 'markColor'

export interface ColourParts {
  /** The field a background is written to, or why there is none. */
  background: { field: 'fill' } | { field: null; reason: NoBackground }
  /** The fields a text colour is written to; none where nothing is written or drawn on the shape. */
  text: readonly TextField[]
  /** True where the name stands under the shape and so is no part of its text. */
  nameApart: boolean
}

type Shape = Pick<NodeItem, 'kind' | 'art' | 'artSvg' | 'concept' | 'style'>

function hasMark(node: Shape): boolean {
  // A shape that asks for its icon in one colour or as an outline has the ink of that picture to choose (src/look/iconMode.ts).
  return node.style.iconMode !== undefined || markOf(node, artworkFor(node)) !== null
}

/**
 * Whether something is drawn ON the shape's picture for a text colour to paint. A mark may be a ground alone:
 * "Notation"'s Agent is a face plate with no sign, which takes a background whole and has nothing to take a
 * text colour. A maker's picture has its sign also while its file has not come.
 */
function hasSign(node: Shape): boolean {
  if (node.style.iconMode !== undefined) return true
  const mark = markOf(node, artworkFor(node))
  return mark !== null && (mark.elements.length > 0 || hasOfficialArt(node))
}

/** A zone's title stands in its corner and a text is its own words: neither is a name under a shape. */
function nameIsUnder(node: Shape): boolean {
  return node.kind !== 'text' && node.kind !== 'zone' && labelOnBackground(node)
}

/**
 * A drawn shape made from a concept becomes a picture in another shape theme: it takes a mark's colour beside
 * its own, unseen, so that a pair chosen on a box arrives on its tile as a pair.
 */
function becomesAPicture(node: Shape): boolean {
  return node.kind !== 'art' && node.concept !== undefined
}

export function colourParts(node: Shape): ColourParts {
  if (node.kind === 'text') return { background: { field: null, reason: 'text' }, text: ['textColor'], nameApart: false }
  const nameApart = nameIsUnder(node)
  const text: TextField[] = []
  if (!nameApart) text.push('textColor')
  if (hasSign(node)) text.push('markColor')
  return { background: { field: 'fill' }, text, nameApart }
}

/**
 * What choosing a background writes, or null where the shape has none. A shape with a mark that has no mark
 * colour yet takes the automatic one beside its fill: an orange tile never stands in its old green line.
 */
export function backgroundPatch(node: Shape, colour: Color): Partial<NodeStyle> | null {
  if (colourParts(node).background.field === null) return null
  const givesMark = node.style.markColor === undefined && (hasMark(node) || becomesAPicture(node))
  return givesMark ? { fill: colour, markColor: 'auto' } : { fill: colour }
}

/**
 * The colour a shape's background is drawn in: its fill. But a maker's official picture is drawn in its maker's
 * colours until it has a mark colour, whatever its fill says (a stored drawing stays as it was): its square's.
 */
export function drawnFill(node: Shape): Color {
  if (node.style.markColor !== undefined || node.style.iconMode !== undefined || !hasOfficialArt(node)) return node.style.fill
  return artworkFor(node)?.bodyFill ?? node.style.fill
}

/**
 * What choosing the colour of a shape's mark writes, or null for a shape with nothing drawn on it. The first mark colour
 * of a maker's picture is written with the background the picture is DRAWN in, so that nothing changes but
 * what was chosen.
 */
export function markPatch(node: Shape, colour: AutoColor): Partial<NodeStyle> | null {
  if (!hasSign(node)) return null
  const drawn = drawnFill(node)
  return drawn.toLowerCase() === node.style.fill.toLowerCase() ? { markColor: colour } : { fill: drawn, markColor: colour }
}

/** What choosing a text colour writes, or null where nothing is written or drawn on the shape. */
export function textPatch(node: Shape, colour: AutoColor): Partial<NodeStyle> | null {
  const fields = colourParts(node).text
  if (fields.length === 0) return null
  const patch: Partial<NodeStyle> = { ...markPatch(node, colour) }
  if (fields.includes('textColor')) patch.textColor = colour
  if (becomesAPicture(node)) patch.markColor = colour
  return patch
}

/**
 * The fill a shape's picture was drawn in, or null for a shape that is no picture or whose picture has no body
 * of a colour (a figure of lines a person brought in).
 */
function fillAsDrawn(node: Shape): Color | null {
  const artwork = node.kind === 'art' ? artworkFor(node) : null
  if (!artwork) return null
  return hasOfficialArt(node) || artwork.elements.some((e) => e.role === 'body' && e.fill) ? newShapeFill(node) : null
}

/**
 * What gives a picture back the colours it was drawn in, its background and its mark alike, or null for a
 * shape that is no picture. ONE answer for every pre-made icon: its maker's own (AWS's square), any other
 * (Slack's purple), a picture a person brought in.
 */
export function asDrawn(node: Shape): Partial<NodeStyle> | null {
  const fill = fillAsDrawn(node)
  if (fill !== null) return { fill, markColor: undefined }
  return hasMark(node) ? { markColor: undefined } : null
}

/** Whether a picture wears a colour a person chose in place of one it was drawn in: its mark's or its background's. */
export function isRepainted(node: Shape): boolean {
  const back = asDrawn(node)
  if (back === null) return false
  return node.style.markColor !== undefined || (back.fill !== undefined && back.fill.toLowerCase() !== drawnFill(node).toLowerCase())
}

/** Whether "Default" and "As drawn" are one answer for the shape: it is a picture with a body of a colour. */
function comesAsDrawn(node: Shape): boolean {
  return asDrawn(node)?.fill !== undefined
}

/**
 * What the choice "Default" of a background writes, or null where the shape has none: the shape wears the
 * colour a new shape of its kind comes in (`newShapeFill`), laid by the rule of a chosen background. A picture
 * gets the colours it was drawn in, its mark's too: for a picture "Default" and "As drawn" are ONE answer.
 */
export function defaultFillPatch(node: Shape): Partial<NodeStyle> | null {
  return comesAsDrawn(node) ? asDrawn(node) : backgroundPatch(node, newShapeFill(node))
}

/** Whether the shape wears the background a new shape of its kind comes in: "Default" would change nothing. */
export function wearsDefaultFill(node: Shape): boolean {
  if (comesAsDrawn(node)) return !isRepainted(node)
  return node.style.fill.toLowerCase() === newShapeFill(node).toLowerCase()
}

/**
 * The colour "automatic" gives a mark on a shape of this fill: the ink that reads on it, by the names' rule,
 * so that a box's name and a tile's mark on one fill are one ink.
 */
export function autoMarkColor(style: Pick<NodeStyle, 'fill'>): Color {
  return inkFor(style.fill)
}

/** The colour a mark is drawn in on a shape of this style: the chosen one, or with none chosen the picture's own. */
export function markColorIn(style: NodeStyle, mark: ArtMark): Color {
  const { markColor } = style
  if (markColor === undefined) return mark.colour
  return markColor === 'auto' ? autoMarkColor(style) : markColor
}

/** The colour a shape's mark is drawn in (`markColorIn`), or null for a shape with no mark. */
export function resolveMarkColor(node: Shape, artwork: Artwork | null): Color | null {
  const mark = markOf(node, artwork)
  return mark && markColorIn(node.style, mark)
}

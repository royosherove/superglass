import type { Color, NodeItem } from '../model/types'
import { flattenElement } from './flatten'
import type { ArtElement, Artwork } from './parse'
import { hasOfficialArt } from './registry'

/**
 * The mark of a picture: what is drawn ON its body (a star on a tile, a robot's eyes), and what of the picture
 * it is drawn on. A shape's text colour paints it (./painted.ts); which shapes have one is asked here alone.
 */
export interface ArtMark {
  /** The elements of the mark, as the artwork holds them, back to front. None where the picture is a ground with no sign on it. */
  elements: readonly ArtElement[]
  /** The one colour the file draws them in. */
  colour: Color
  /** The plates: the filled parts beside the body that a part of the mark is drawn on (a face, a screen). */
  plates: readonly ArtElement[]
  /** The elements of the mark that stand on a plate; the others stand on the ground. */
  onPlate: ReadonlySet<ArtElement>
  /** What the mark and its plates stand on, which takes the shape's background: a tile's body, a maker's square. */
  ground: readonly ArtElement[]
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** The box of an element's geometry, without the width of its line; null for one that draws no point. */
function boxOf(element: ArtElement): Box | null {
  const points = flattenElement(element.tag, element.geometry).flatMap((ring) => ring.points)
  if (points.length === 0) return null
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
}

function holds(outer: Box, inner: Box): boolean {
  return outer.left <= inner.left && outer.top <= inner.top && outer.right >= inner.right && outer.bottom >= inner.bottom
}

/** Every colour a list of elements is drawn in, fills and lines together. */
function coloursOf(elements: readonly ArtElement[]): Set<Color> {
  const colours = new Set<Color>()
  for (const e of elements) {
    if (e.fill) colours.add(e.fill)
    if (e.stroke) colours.add(e.stroke)
  }
  return colours
}

/**
 * What an element of the mark is drawn ON: the LAST filled part of the picture, the mark apart, that is drawn
 * before it and whose box holds its box; null where none does. A chip's pins lie UNDER its body: their box
 * holds the mark's too, and the body, drawn over them, is what the mark stands on.
 */
function groundOf(artwork: Artwork, element: ArtElement): ArtElement | null {
  const box = boxOf(element)
  if (!box) return null
  const drawnBefore = artwork.elements.slice(0, artwork.elements.indexOf(element))
  const under = (part: ArtElement): boolean => {
    if (part.role === 'detail' || part.role === 'mark' || !part.fill) return false
    const partBox = boxOf(part)
    return partBox !== null && holds(partBox, box)
  }
  return drawnBefore.findLast(under) ?? null
}

/**
 * A mark of these elements on a picture with a body, or null where there is none of either. A plate is a
 * filled `accent` that an element of the mark is drawn on (`groundOf`): a robot's face is one; a figure's head
 * (beside the mark, not under it) and a chip's pins (under the body the mark stands on) are none. The ground is
 * the body with whatever of no role is not the mark's (the inner line of a tile).
 */
function markOn(artwork: Artwork, elements: readonly ArtElement[]): ArtMark | null {
  const [colour] = coloursOf(elements)
  if (colour === undefined || !artwork.elements.some((e) => e.role === 'body')) return null

  const plates = new Set<ArtElement>()
  const onPlate = new Set<ArtElement>()
  for (const element of elements) {
    const ground = groundOf(artwork, element)
    if (ground?.role !== 'accent') continue
    onPlate.add(element)
    plates.add(ground)
  }
  const inMark = new Set(elements)
  const ground = artwork.elements.filter((e) => e.role === 'body' || (e.role === 'detail' && !inMark.has(e)))
  return { elements, colour, plates: artwork.elements.filter((e) => plates.has(e)), onPlate, ground }
}

/** The mark a picture SAYS it has: its elements marked data-role="mark" (a tile made at run time marks its glyph: ./tile.ts). */
function markSaid(artwork: Artwork): ArtMark | null {
  return markOn(artwork, artwork.elements.filter((e) => e.role === 'mark'))
}

/** How far from its part's edge a part's own line lies, at the most: the pack draws it 2 units wide, inside the edge. */
const RIM = 2

/**
 * Whether an element is the line of the part drawn right before it. The edge of a see-through body or of a
 * plate is drawn apart from its part, with no fill, along the part's own box: it is of its part, never of the mark.
 */
function isRim(artwork: Artwork, element: ArtElement): boolean {
  const part = artwork.elements[artwork.elements.indexOf(element) - 1]
  if (element.fill || !part?.fill || part.role === 'detail' || part.role === 'mark') return false
  const [line, edge] = [boxOf(element), boxOf(part)]
  if (!line || !edge) return false
  return (['left', 'top', 'right', 'bottom'] as const).every((side) => Math.abs(line[side] - edge[side]) <= RIM)
}

/**
 * The mark a picture has by its file: every element of no role but the lines of its parts (`isRim`), where
 * they are drawn in ONE colour. It holds for "Icon tiles" (191 of 193 pictures) and for a picture a person
 * brought in, and is asked of no other pack: the same test finds a highlight or a shade line there.
 */
function markByFile(artwork: Artwork): ArtMark | null {
  const elements = artwork.elements.filter((e) => e.role === 'detail' && !isRim(artwork, e))
  return coloursOf(elements).size === 1 ? markOn(artwork, elements) : null
}

/** The sign of a maker's picture whose file has not come yet (its square is handed out alone): every one is white. */
const SIGN_TO_COME: Color = '#ffffff'

/**
 * The mark of a maker's official picture: the square it begins with is its ground and everything drawn after
 * it its sign. The picture is handed out with no roles (./official/loader.ts: a fill alone never paints it),
 * so its order says which is which.
 */
function markOfMakers(artwork: Artwork): ArtMark {
  const [square, ...sign] = artwork.elements
  const [colour = SIGN_TO_COME] = coloursOf(sign)
  return { elements: sign, colour, plates: [], onPlate: new Set(), ground: [square] }
}

type MarkRule = (artwork: Artwork) => ArtMark | null

/** A rule that is asked once for each artwork. */
function kept(rule: MarkRule): MarkRule {
  const marks = new WeakMap<Artwork, ArtMark | null>()
  return (artwork) => {
    let mark = marks.get(artwork)
    if (mark === undefined) marks.set(artwork, (mark = rule(artwork)))
    return mark
  }
}

/**
 * The mark of a picture whose theme draws every sign in one fixed ink: the elements of no role in that ink. THE
 * WHOLE TILE IS ITS GROUND, everything that is not the sign: the theme kept a shape's fill to a rim or a band
 * for the sign's contrast, which a mark colour of a person's own answers. A PICTURE WITH NO SIGN ("Notation"'s
 * Agent, Conversation and Person: a rim and a face plate) has a mark of no elements: with a mark colour its
 * whole tile takes the background as its neighbours' do, and no text colour is offered for it.
 */
function markByInk(ink: Color): MarkRule {
  const inThatInk = (e: ArtElement): boolean => [e.fill, e.stroke].every((colour) => colour === null || colour === ink)
  return (artwork) => {
    const elements = artwork.elements.filter((e) => e.role === 'detail' && inThatInk(e))
    if (!artwork.elements.some((e) => e.role === 'body')) return null
    const sign = new Set(elements)
    return { elements, colour: ink, plates: [], onPlate: new Set(), ground: artwork.elements.filter((e) => !sign.has(e)) }
  }
}

const byFile = kept(markByFile)
const makersMark = kept(markOfMakers)
const saidMark = kept(markSaid)

/**
 * The rule of each shape theme whose pictures have a mark, by the theme's id (an artwork's id is
 * "<theme>/<concept>"; the registry's own name for 'tiles', `TILES_THEME`, is not exported). The three
 * generated themes by the ink their grammar gives the sign. "Pictograms", "Silhouettes" and "Factory floor"
 * have no row: nothing in their pictures is a sign apart from the picture.
 */
const RULES: Readonly<Record<string, MarkRule>> = {
  tiles: byFile,
  notation: kept(markByInk('#ffffff')), // scripts/themes/notation.mjs:87, `WHITE`
  slate: kept(markByInk('#ffffff')), // builtin/slate/GRAMMAR.md:150, "White line, never filled"
  schematic: kept(markByInk('#10233f')), // builtin/schematic/GRAMMAR.md:111, "Ink (sign)"
}

/**
 * The mark of a shape's picture, or null where it has none that a person may colour: a shape that is no
 * picture, a picture with no body, a picture of a set from outside or of a shape theme with no rule here that
 * does not say its mark itself. What a picture SAYS comes first; a picture a person brought in is asked by its
 * file, as an Icon tile is. A MAKER'S OFFICIAL PICTURE HAS ONE: it is drawn in its maker's colours until a
 * person gives it a mark colour (./painted.ts) and may then be drawn
 * in one colour, as this project decided (builtin/aws/official/NOTICE.md).
 */
export function markOf(node: Pick<NodeItem, 'kind' | 'art' | 'artSvg'>, artwork: Artwork | null): ArtMark | null {
  if (node.kind !== 'art' || !artwork) return null
  if (hasOfficialArt(node)) return makersMark(artwork)
  const said = saidMark(artwork)
  if (said || node.artSvg) return said ?? byFile(artwork)
  const theme = node.art?.slice(0, Math.max(0, node.art.indexOf('/'))) ?? ''
  return Object.hasOwn(RULES, theme) ? RULES[theme](artwork) : null
}

/**
 * HOW ROUND THE CORNERS OF A BOX ARE: one word on the style of a shape, `radius`, a number in world units. It
 * is optional and never written as 0. Every shape keeps the word; a box, a rounded box and a zone answer it. The word
 * is held as it was written: a shape that is made smaller keeps it, and what is drawn is asked anew. This file
 * is the one place that reads the word: its bounds, the kinds that answer, the radius that a shape draws, the
 * reader of a style that came from outside, and the hands that lay the word and take it off. A second word,
 * `corner`, says whether those corners are cut straight: it is read, laid and taken off here too, beside the
 * radius that sizes it.
 */

import type { ShapeKind } from './types'

/** The least and the most that a style may say as its radius: over the least, up to half of the widest side that a shape may have. */
export const RADIUS_BOUNDS = { least: 0, most: 50_000 } as const

/** A style as far as its radius goes. */
export interface SaysRadius {
  radius?: number
}

/** The kinds whose corners follow the word. */
const ANSWERS: readonly ShapeKind[] = ['box', 'roundedBox', 'zone']

/** Whether the corners of a shape of this kind follow the word. */
export function answersRadius(kind: ShapeKind): boolean {
  return ANSWERS.includes(kind)
}

/** A number that can be a length: finite and over 0. */
function isLength(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

/** The word within its bounds, or nothing where the value is no length. */
function held(value: unknown): number | undefined {
  return isLength(value) ? Math.min(value, RADIUS_BOUNDS.most) : undefined
}

/**
 * THE RADIUS THAT A SHAPE DRAWS at its corners: the word of its style within the bounds, and never more than
 * half of the shorter of its width and depth. Nothing where the kind does not answer, where the style says no
 * usable word or where the size is no size: the corners are then as the kind has them. The kind and the size are
 * taken as they are handed in, so a caller that shows a shape as another kind or size asks with those.
 */
export function radiusDrawn(kind: ShapeKind, size: { width: number; depth: number } | undefined, style: SaysRadius | undefined): number | undefined {
  if (!answersRadius(kind)) return undefined
  const word = held(style?.radius)
  const width: unknown = size?.width
  const depth: unknown = size?.depth
  if (word === undefined || !isLength(width) || !isLength(depth)) return undefined
  // Half of the least side that a number can say is nothing: no corner is then round.
  const drawn = Math.min(word, width / 2, depth / 2)
  return isLength(drawn) ? drawn : undefined
}

/**
 * The word of a style that came from outside (the text of a copy): a number over 0, limited to the most a style
 * may say, or no word. A text, a truth value and anything else that is no number lay no word.
 */
export function readRadiusWord(style: { radius?: unknown }): SaysRadius {
  const radius = held(style.radius)
  return radius === undefined ? {} : { radius }
}

/** The style without the word; the style itself where it says none. */
export function withoutRadius<Style extends SaysRadius>(style: Style): Style {
  if (!('radius' in style)) return style
  const { radius: _taken, ...rest } = style
  return rest as Style
}

/**
 * The style with the word laid within its bounds; the style itself where it says that already. Laying 0,
 * nothing or what is no length takes the word off.
 */
export function withRadius<Style extends SaysRadius>(style: Style, radius: number | undefined): Style {
  const word = held(radius)
  if (word === undefined) return withoutRadius(style)
  return style.radius === word ? style : { ...style, radius: word }
}

/** The one word for the corners of a shape that this build knows: they are cut straight. */
export const CUT_CORNER = 'cut'

/**
 * A style as far as the form of its corners goes. `cut`: the corners are cut straight where they would be round,
 * all four, by the size that `radius` says. Absent: round. Another word is kept as written and drawn round.
 * Every shape keeps the word; a box, a rounded box and a zone answer it.
 */
export interface SaysCorner {
  corner?: string
}

/** The corners of a shape as it draws them. */
export interface CornerDrawn {
  /** How much: what `radiusDrawn` answers. Nothing where the corners are cut and no radius is answered. */
  size: number | undefined
  /** Cut straight, or round. */
  cut: boolean
}

/**
 * THE CORNERS THAT A SHAPE DRAWS: the radius that it draws, and cut only where its style says the one word to the
 * letter. Nothing where the kind does not answer, and nothing where the corners are round and no radius is
 * answered: they are then as the kind has them.
 */
export function cornerDrawn(kind: ShapeKind, size: { width: number; depth: number } | undefined, style: (SaysRadius & SaysCorner) | undefined): CornerDrawn | undefined {
  if (!answersRadius(kind)) return undefined
  const cut = style?.corner === CUT_CORNER
  const drawn = radiusDrawn(kind, size, style)
  return drawn === undefined && !cut ? undefined : { size: drawn, cut }
}

/** What the builders of an outline take for the corners of a shape: a radius where they are round, the pair where they are cut. */
export type CornerHanded = number | CornerDrawn

/** As many cuts are kept, each by its size; past it the one asked longest ago goes. */
const CUTS_KEPT = 512
const cuts = new Map<number | undefined, CornerDrawn>()

/**
 * Corners cut by this size (nothing: by the corner that the kind has by itself). One size answers one object, so
 * that a shape which is drawn again hands on the value of its last drawing and nothing that depends on it is made anew.
 */
export function cutCorner(size: number | undefined): CornerDrawn {
  const kept = cuts.get(size)
  cuts.delete(size)
  const cut = kept ?? Object.freeze({ size, cut: true })
  cuts.set(size, cut)
  if (cuts.size > CUTS_KEPT) cuts.delete(cuts.keys().next().value)
  return cut
}

/**
 * THE CORNERS OF A SHAPE AS ITS OUTLINE IS BUILT: what `cornerDrawn` answers, in the form that the builders take.
 * The radius as a number where the corners are round, the kept pair where they are cut, nothing where they are
 * as the kind has them.
 */
export function cornerHanded(kind: ShapeKind, size: { width: number; depth: number } | undefined, style: (SaysRadius & SaysCorner) | undefined): CornerHanded | undefined {
  const drawn = cornerDrawn(kind, size, style)
  return drawn?.cut ? cutCorner(drawn.size) : drawn?.size
}

/** The style without the word for its corners; the style itself where it says none. */
export function withoutCorner<Style extends SaysCorner>(style: Style): Style {
  if (!('corner' in style)) return style
  const { corner: _taken, ...rest } = style
  return rest as Style
}

/**
 * The style with its corners cut; the style itself where it says that already. Laying nothing, or anything but
 * the one word that this build knows, takes the word off.
 */
export function withCorner<Style extends SaysCorner>(style: Style, corner: string | undefined): Style {
  if (corner !== CUT_CORNER) return withoutCorner(style)
  return style.corner === CUT_CORNER ? style : { ...style, corner: CUT_CORNER }
}

/**
 * The style with round corners as a hand asks for them: the word that cuts them goes off. The style itself
 * where it says no such word: a word that this build does not draw is drawn round already and stays as written.
 */
export function withRoundCorner<Style extends SaysCorner>(style: Style): Style {
  return style.corner === CUT_CORNER ? withoutCorner(style) : style
}

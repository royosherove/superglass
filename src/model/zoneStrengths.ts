/**
 * THE STRENGTHS OF A ZONE: three optional numbers on the style of a shape, each from 0 to 1, that say how strong
 * the parts of a zone are drawn. Every shape keeps them; a zone answers them. `fillOpacity` says how strong the
 * floor is, in the place of `opacity`: 0 is no floor. `strokeOpacity` is a share of the strength that the frame
 * of the zone has without the word (its wall, its line, its dashes, dots or brackets, and the tab under its
 * title): 1 is that frame, 0 is no frame. `labelOpacity` is a share of the strength of its title. A share and
 * never a second strength: no word draws a part stronger than a zone without the word draws it. A nought is a
 * word: it is kept and written. This file is the one place that reads the three, and its hand the one that a
 * person lays each of them with.
 */

import type { NodeStyle, ShapeKind } from './types'

/** The least and the most that each of the three words says: a reader holds a number outside to them. */
export const ZONE_STRENGTH_BOUNDS = { least: 0, most: 1 } as const

/** The three words, in the order in which a file writes them: the order of their names. */
export const ZONE_STRENGTH_WORDS = ['fillOpacity', 'labelOpacity', 'strokeOpacity'] as const satisfies readonly (keyof NodeStyle)[]

/** The words that a person sets by hand, each with the part of a zone that it draws: the floor, the frame, then the title. */
export const ZONE_STRENGTHS_SET = [
  { word: 'fillOpacity', part: 'floor' },
  { word: 'strokeOpacity', part: 'frame' },
  { word: 'labelOpacity', part: 'title' },
] as const satisfies ReadonlyArray<{ word: (typeof ZONE_STRENGTH_WORDS)[number]; part: keyof ZoneStrengths }>

/** The words that an operation takes, each with the part of a zone that it draws: the list of the hand, under the name that the operations read. */
export const ZONE_STRENGTHS_TAKEN = ZONE_STRENGTHS_SET

/** A strength as an operation writes it: a number inside the bounds, a minus nought as the nought that a file gives back. Anything else is none. */
export function zoneStrengthSent(sent: unknown): number | undefined {
  return typeof sent === 'number' && sent >= ZONE_STRENGTH_BOUNDS.least && sent <= ZONE_STRENGTH_BOUNDS.most ? sent + 0 : undefined
}

/** A word that a hand sets. */
export type ZoneStrengthSet = (typeof ZONE_STRENGTHS_SET)[number]['word']

/**
 * THE HAND THAT LAYS A STRENGTH, OR TAKES IT OFF: the style with that word at the number that was handed, held
 * to the bounds, a minus nought as the nought. A nought is a word and is kept. Nothing handed takes the word off
 * and leaves no key behind. What is no finite number lays nothing. The style itself where nothing changes.
 */
export function withZoneStrength<Style extends Pick<NodeStyle, ZoneStrengthSet>>(style: Style, word: ZoneStrengthSet, strength: number | undefined): Style {
  if (strength === undefined) {
    if (!(word in style)) return style
    const { [word]: _taken, ...rest } = style
    return rest as Style
  }
  if (typeof strength !== 'number' || !Number.isFinite(strength)) return style
  const held = Math.min(Math.max(strength, ZONE_STRENGTH_BOUNDS.least), ZONE_STRENGTH_BOUNDS.most) + 0
  return Object.is(style[word], held) ? style : { ...style, [word]: held }
}

/** A style as far as the strengths of a zone go. */
export type SaysZoneStrengths = Pick<NodeStyle, 'opacity' | (typeof ZONE_STRENGTH_WORDS)[number]>

/** How strong a shape draws its floor, and the shares of their strength at which it draws its frame and its title. */
export interface ZoneStrengths {
  /** The strength of the floor: what the fill is drawn with, in the place of the `opacity` of the style. */
  floor: number
  /** The share of its strength at which everything that stands round the zone is drawn. */
  frame: number
  /** The share of its strength at which the title of the zone is drawn. */
  title: number
}

/**
 * THE STRENGTHS THAT A SHAPE DRAWS. A zone: its floor as `fillOpacity` says, else as its `opacity` does, and the
 * shares that `strokeOpacity` and `labelOpacity` say, else the whole. Every other kind, whose style is not read:
 * its opacity, and the whole twice.
 */
export function zoneStrengths(kind: ShapeKind, style: SaysZoneStrengths): ZoneStrengths {
  if (kind !== 'zone') return { floor: style.opacity, frame: 1, title: 1 }
  return { floor: style.fillOpacity ?? style.opacity, frame: style.strokeOpacity ?? 1, title: style.labelOpacity ?? 1 }
}

/**
 * THE SHARE AT WHICH A SHAPE DRAWS ITS TITLE, for a writer that reads the style as memory holds it: the share of
 * `zoneStrengths` held to the bounds, and the whole where the style holds what is no finite number.
 */
export function titleShareDrawn(kind: ShapeKind, style: SaysZoneStrengths): number {
  const { title } = zoneStrengths(kind, style)
  return Number.isFinite(title) ? Math.min(Math.max(title, ZONE_STRENGTH_BOUNDS.least), ZONE_STRENGTH_BOUNDS.most) : 1
}

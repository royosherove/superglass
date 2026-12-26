/**
 * THE WORDS OF A ZONE: optional short words on the style of a shape that say how a zone is drawn. Every shape
 * keeps them; a zone answers them. One is `frame`: `brackets` draws four corner brackets in the
 * place of the wall and of the dashes. Brackets are solid: a hand or an operation that lays the word alone takes
 * `dash` off, one that lays a dash alone takes the word off, an operation that says both keeps both (as a file
 * may), and a style that says both draws brackets. This file is the one place
 * that reads the word: the table of the words, the frame that a zone draws, and the hands that lay it and take
 * it off. The other is `titleAs`: `tab` lays the title of a zone on a plate in its corner; `titleOnTab` reads it
 * and `withTitleAs` lays it and takes it off. It moves no other word of the style.
 */

import type { ShapeDash, ShapeKind } from './types'

/**
 * The words, each with the one value that this build draws and the word that a hand takes for "take it off".
 * The off word is never written into a file: a style without the word says it.
 */
export const ZONE_WORDS = {
  frame: { drawn: 'brackets', off: 'whole' },
  titleAs: { drawn: 'tab', off: 'corner' },
} as const

/** The frame of four corner brackets, as a style says it. */
export const BRACKETS = ZONE_WORDS.frame.drawn

/** The title of a zone on a tab, as a style says it. */
export const TAB = ZONE_WORDS.titleAs.drawn

/**
 * WHETHER A ZONE LAYS ITS TITLE ON A TAB: where its style says that word to the letter. Another word under
 * `titleAs` is kept as written and lays the title in the corner, as no word does. Never for another kind, whose
 * style is not read.
 */
export function titleOnTab(kind: ShapeKind, style: { titleAs?: string } | undefined): boolean {
  return kind === 'zone' && style?.titleAs === TAB
}

/** A style as far as the title of a zone goes. */
export interface SaysTitleAs {
  titleAs?: string
}

/**
 * The style with the title on a tab; the style itself where it says that already. Laying the off word, nothing,
 * or anything but the one word that this build draws takes the word off, whatever it was.
 */
export function withTitleAs<Style extends SaysTitleAs>(style: Style, titleAs: string | undefined): Style {
  if (titleAs === TAB) return style.titleAs === TAB ? style : { ...style, titleAs: TAB }
  if (!('titleAs' in style)) return style
  const { titleAs: _taken, ...rest } = style
  return rest as Style
}

/** A style as far as the frame of a zone goes. */
export interface SaysFrame {
  frame?: string
  dash?: ShapeDash
}

/** What a zone draws in the place of its wall: its dashes, its dots or its corner brackets. */
export type ZoneFrame = ShapeDash | typeof BRACKETS

/**
 * THE FRAME THAT A ZONE DRAWS in the place of its wall: brackets where its style says that word to the letter,
 * else its dash, else nothing: the wall of the kind. Another word under `frame` is kept as written and draws
 * nothing. Nothing for every other kind, whose style is not read.
 */
export function zoneFrame(kind: ShapeKind, style: SaysFrame | undefined): ZoneFrame | undefined {
  if (kind !== 'zone') return undefined
  return style?.frame === BRACKETS ? BRACKETS : style?.dash
}

/** The style without the word for the frame; the style itself where it says none. */
export function withoutFrame<Style extends SaysFrame>(style: Style): Style {
  if (!('frame' in style)) return style
  const { frame: _taken, ...rest } = style
  return rest as Style
}

/**
 * The style with brackets as its frame and no dash; the style itself where it says that already. Laying the off
 * word, nothing, or anything but the one word that this build draws takes the word off and leaves the dash.
 */
export function withFrame<Style extends SaysFrame>(style: Style, frame: string | undefined): Style {
  if (frame !== BRACKETS) return withoutFrame(style)
  if (style.frame === BRACKETS && !('dash' in style)) return style
  const { dash: _taken, ...rest } = style
  return { ...rest, frame: BRACKETS } as Style
}

/**
 * The style with that dash and no word for the frame; with no dash handed, with neither. The style itself where
 * it says that already.
 */
export function withZoneDash<Style extends SaysFrame>(style: Style, dash: ShapeDash | undefined): Style {
  const whole = withoutFrame(style)
  if (dash !== undefined) return whole.dash === dash ? whole : { ...whole, dash }
  if (!('dash' in whole)) return whole
  const { dash: _taken, ...rest } = whole
  return rest as Style
}

/**
 * THE STYLE AS ONE WRITER LEAVES IT who says a dash, the word of the frame, or both in one go, each under its
 * key: a key with nothing under it takes that word off, a key that is not there says nothing. Brackets alone
 * take the dash off and a dash alone takes the brackets off, as the two hands above do; brackets with a dash
 * are both kept as said, as a file may say both.
 */
export function withFrameSaid<Style extends SaysFrame>(style: Style, said: SaysFrame): Style {
  if (!('dash' in said)) return 'frame' in said ? withFrame(style, said.frame) : style
  const dashed = withZoneDash(style, said.dash)
  return said.frame === BRACKETS ? { ...dashed, frame: BRACKETS } : dashed
}

import { madeAutomatic } from './palette'
import type { Look, LookAsked, LookCount } from './palette'

/** What an operation answers of the monospace font, of the way an icon is drawn and of the look of a whole drawing. Each sentence is ONE line of a batch, and counts its shapes. */

/** The id of the shape theme that suits a dark canvas: what a look names for the shapes that it leaves to their theme. */
export const SUITS_A_DARK_CANVAS = 'slate'

const noun = (shapes: number): string => (shapes === 1 ? 'shape' : 'shapes')

/** For shapes that are no text and no note and were given a font. */
export function fontNotSetSays(shapes: number): string {
  return `"font" is drawn on a text shape and a note: it was not set on ${shapes} other ${noun(shapes)}.`
}

/** What both sentences of a way to draw an icon begin with: the shapes that are not drawn as an icon, counted. */
const iconModeNotSetOn = (shapes: number): string =>
  `"iconMode" is for a shape that is drawn as an icon (a tile of the shape theme, a maker's picture, a picture of its own): it was not set on ${shapes} other ${noun(shapes)}`

/** For shapes that are not drawn as an icon and were given a way to draw one. */
export function iconModeNotSetSays(shapes: number): string {
  return `${iconModeNotSetOn(shapes)}.`
}

/** For such shapes that had a way before (a file's own, or one from when they were icons): it went with the one they were given. */
export function iconModeTakenOffSays(shapes: number): string {
  return `${iconModeNotSetOn(shapes)}, and the icon mode ${shapes === 1 ? 'that shape' : 'those shapes'} had was taken off.`
}

/**
 * For words in the font that are wider than their shape: the first such shape as the operation names it, with
 * the width that holds its words, and the rest counted.
 */
export function fontWrapsSays(first: string, width: number, shapes: number): string {
  const rest = shapes === 1 ? '' : ` So are the words of ${shapes - 1} more ${noun(shapes - 1)}.`
  return `The monospace words of ${first} are wider than the shape, so a line wraps and its columns no longer line up: a width of ${width} holds them ("size": { "width": ${width} }).${rest}`
}

/** The shapes that a look leaves to a shape theme while another theme would suit the look; none where the theme of the drawing suits already. */
export const leftToTheme = (count: LookCount, shapeTheme: string): number => (shapeTheme === SUITS_A_DARK_CANVAS ? 0 : count.themeDrawn)

type Figure = [count: number, one: string, many?: string]

const counted = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

/**
 * For new shapes that came in the look of their drawing. `stands`: the drawing is in that look when the batch
 * ends, so the way back is true and is said.
 */
export function cameInLookSays(look: Look, shapes: number, stands: boolean): string {
  const back = shapes === 1 ? 'it back as it was made' : 'them back as they were made'
  return `${counted(shapes, 'new shape')} came in the ${look} look.${stands ? ` "palette": "none" gives ${back}.` : ''}`
}

/** The figures that are not nought, each with its noun. */
const figured = (figures: Figure[]): string[] => figures.filter(([figure]) => figure > 0).map(([figure, one, many]) => counted(figure, one, many))

/** "a", "a and b", "a, b and c". */
const listed = (parts: string[]): string => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0])

/** What `none` brings back, as every page says it after the word `none` (./pagesSay.test.ts). */
export const NONE_BRINGS_BACK = 'brings back every colour that the look turned and nobody changed since'

/** What `none` answers: what came back, each with its figure. */
function lookOffSays(count: LookCount, canvas: boolean): string {
  const back = [
    ...(canvas ? ['the canvas'] : []),
    ...figured([
      [count.fills, 'fill'],
      [count.lines, 'line'],
      [count.inks, 'connector colour'],
      [count.words, 'text colour'],
      [count.washes, 'zone wash', 'zone washes'],
    ]),
  ]
  return back.length === 0 ? 'The drawing is in no look already: nothing came back.' : `The drawing is in no look now: ${listed(back)} came back.`
}

/**
 * What setSettings answers of a look, in figures and fixed words alone: what turned (or with `none` came back),
 * the colours of a person's own that became automatic, the shapes left to a shape theme with the theme that
 * suits a dark canvas, and the shapes in a fill of their own.
 * @param canvas true where the canvas colour turned
 * @param toTheme `leftToTheme` of the count
 */
export function lookLaidSays(look: LookAsked, count: LookCount, canvas: boolean, toTheme: number): string {
  if (look === 'none') return lookOffSays(count, canvas)
  const parts = [
    ...(canvas ? ['the canvas'] : []),
    ...figured([
      [count.fills, 'fill'],
      [count.lines, 'line'],
      [count.inks, 'connector colour'],
      [count.words, 'text colour'],
      [count.washes, 'zone wash', 'zone washes'],
    ]),
  ]
  const turned = parts.length === 0 ? `The drawing is in the ${look} look already: nothing turned.` : `The drawing is in the ${look} look: ${listed(parts)} turned.`
  const gone = madeAutomatic(count)
  const which = listed(figured([[count.ownLines, 'line'], [count.ownInks, 'connector colour'], [count.words, 'text colour']]))
  const automatic = gone > 0 ? ` ${counted(gone, 'colour')} of your own became automatic (${which}).` : ''
  const drawn = toTheme === 1 ? '1 shape is drawn by its shape theme and keeps' : `${toTheme} shapes are drawn by their shape theme and keep`
  const theme = toTheme > 0 ? ` ${drawn} its colours: the shape theme "${SUITS_A_DARK_CANVAS}" suits a dark canvas (setSettings "shapeTheme": "${SUITS_A_DARK_CANVAS}").` : ''
  const own = count.own > 0 ? ` ${count.own === 1 ? '1 shape keeps' : `${count.own} shapes keep`} a fill that is no stock colour.` : ''
  return `${turned}${automatic}${theme}${own}`
}

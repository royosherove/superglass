/** What an operation answers of the monospace font and of the way an icon is drawn. Each sentence is ONE line of a batch, and counts its shapes. */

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

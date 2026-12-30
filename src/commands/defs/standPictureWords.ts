/**
 * The words of the two commands that stand the SVG picture of a shape up as a solid body and lay it flat
 * (./standPicture.ts): their ids, their titles, why they are greyed and what is said after a press. This file
 * imports nothing, so that the menu and the options of a shape read the same words.
 */

export const STAND_UP = 'shape.standUp'
export const LAY_FLAT = 'shape.layFlat'

export const STAND_WORDS = {
  up: { title: 'Stand it up in 3D', hint: 'The SVG picture of the shape as a solid body', keywords: 'logo solid extrude' },
  flat: { title: 'Lay it flat', hint: 'The standing picture as a flat drawing', keywords: 'solid' },
} as const

/** Why a row is greyed, beside what the selection's own lock says. */
export const STANDS_NOT = {
  none: 'Select one shape with an SVG picture first',
  readyMade: 'The picture of a ready-made shape belongs to its icon set',
  empty: 'Its picture draws nothing that can stand in 3D',
  noFigure: 'Select one shape whose picture stands in 3D first',
} as const

const sentence = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`

/**
 * What the reader of a picture says, for a person: the reader speaks to whoever sends an operation, and ends some
 * sentences with a field to send in its place.
 */
export function forAPerson(said: string): string {
  return said
    .replace(/, or send it as "artSvg".*$/, '.')
    .replace(/ For the whole figure: "style".*$/, '')
}

/** What is said once a picture stands. `flat`: the person looks at the flat view, and `view` is the key of the 3D view; `undo` is the key of Undo. Each key in its brackets, as this machine writes it. */
export function standsNow(leftOut: readonly string[], { flat, view, undo }: { flat: boolean; view: string; undo: string }): string {
  const stands = flat ? `It stands in the 3D view now${view}.` : 'It stands in 3D now.'
  return [stands, `Undo${undo} lays it flat again.`, ...leftOut.map((said) => sentence(forAPerson(said)))].join(' ')
}

export const cannotStand = (problem: string): string => `It cannot stand in 3D: ${forAPerson(problem)}`
/** Said in the place of a reader's sentence that counts the work of a whole batch. */
export const TOO_MUCH_TO_STAND = 'it has too many outlines and points. Simplify it in a drawing tool.'

export const liesFlatNow = (undo: string): string => `It lies flat now. Undo${undo} stands it up again.`
export const NOT_TURNED = 'Nothing changed: the picture could not be drawn this way.'

import type { Swatch } from '../model/defaults'
import type { Color, MarkForm } from '../model/types'
import type { Travels } from './words'

/**
 * The colours a mark is offered first, and the ones "Give every source its own colour" hands out, in this
 * order. The app had no list of colours that a person who does not see red and green apart can tell from each
 * other, so this is one: Okabe and Ito's set (2008), made for that, without its yellow, which is lost on a light
 * canvas. Each is told from every canvas colour the app offers, at 2 to 1 at the least (colours.test.ts).
 *
 * The order is the order they are handed out in. The app shows what is selected and the step in hand in its
 * accent: amber on a dark diagram, blue on a light one. A marked tile must not be taken for either, so the
 * two colours that are their neighbours, blue and orange, come last. Pink and green come first: they differ
 * most from each other, so a drawing with two sources shows them furthest apart.
 */
export const MARK_COLOURS: readonly Swatch[] = [
  { id: 'pink', name: 'Pink', color: '#cc79a7' },
  { id: 'green', name: 'Green', color: '#009e73' },
  { id: 'sky', name: 'Sky blue', color: '#56b4e9' },
  { id: 'brick', name: 'Brick red', color: '#d55e00' },
  { id: 'blue', name: 'Blue', color: '#0072b2' },
  { id: 'orange', name: 'Orange', color: '#e69f00' },
]

/**
 * What one mark is told from another by: its colour, and where what travels is a tile (AI factory's work) the
 * tile's form too. A dot (Basic's data) has no form, so there a colour is all. Absent `form`: the usual tile.
 */
export interface Look {
  color: Color
  form?: MarkForm
}

/**
 * The forms in the order "Give every source its own colour" hands them out once every colour is taken: the
 * one that differs most from the usual tile first, the round dot, its nearest, last.
 */
export const FORMS_APART: readonly MarkForm[] = ['diamond', 'triangle', 'dot']

/** True when two marks look the same to a person who follows what travels: one colour, and for tiles one form. */
export function sameLook(a: Look, b: Look, travels: Travels): boolean {
  return a.color.toLowerCase() === b.color.toLowerCase() && (travels === 'data' || a.form === b.form)
}

/**
 * The look for one more mark beside those in use: the first colour of the list that no mark has yet; once each
 * has one, for tiles a colour taken again in a form of its own (`FORMS_APART`), so that no two marks look the
 * same while a pair of a colour and a form is left; and once none is left, the look the fewest have.
 */
export function nextLook(used: readonly Look[], travels: Travels): Look {
  const forms: ReadonlyArray<MarkForm | undefined> = travels === 'work' ? [undefined, ...FORMS_APART] : [undefined]
  const looks = forms.flatMap((form) => MARK_COLOURS.map(({ color }): Look => (form === undefined ? { color } : { color, form })))
  const times = (look: Look): number => used.filter((one) => sameLook(one, look, travels)).length
  return looks.reduce((best, look) => (times(look) < times(best) ? look : best))
}

/**
 * The colour for one more mark where a person chooses the rest of it: the first of the list that no mark has
 * yet, and once each has one, the one the fewest have.
 */
export function nextColour(used: readonly Color[]): Color {
  const looks = used.map((color): Look => ({ color }))
  return nextLook(looks, 'data').color
}

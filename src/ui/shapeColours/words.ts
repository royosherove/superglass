import type { Pair, Row, RowState } from './pair'

/**
 * Every word of a shape's two colours: the chip on the bar over a selection, its chooser's rows, the commands,
 * and what the Design panel says of the same things. One place, so that all of them and their tests say the same.
 */

/** What the chip is called, before the pair it shows ("Background and text colours: Orange, White"). */
export const CHIP = 'Background and text colours'

/** A row of the chooser by its word: what of a shape the colours under it paint. */
export const ROW_WORDS: Record<Row, string> = {
  background: 'Background',
  text: 'Text',
  nameUnder: 'Name under the shape',
}

/** The small words under "Text": what it paints for the selected shapes. */
export const TEXT_PAINTS: Record<NonNullable<RowState['paints']>, string> = {
  name: 'The name on the shape',
  words: 'The words',
  mark: 'The mark on the shape',
}

/** Why "Background" rests, by the rule's reason. */
export const RESTS: Record<NonNullable<Pair['resting']>, string> = { text: 'A text has no body.' }

/** Why "Text" rests: nothing is written on a selected shape and none draws a mark of one colour (a figure, an image, Person and Traces of "Icon tiles"). */
export const NO_TEXT = 'Nothing is written here and no mark is drawn. The name stands under the shape.'

/** The first choice of a background's palette, and what it gives, said at rest. */
export const DEFAULT = 'Default'
export const DEFAULT_SAYS = 'The colour a new shape of this kind has'

/** The button that gives a picture the colours it was drawn in. */
export const AS_DRAWN = 'As drawn'

/** What "As drawn" will do, by whose colours come back. */
export function asDrawnSays(makers: boolean): string {
  return makers ? 'Give this icon back the colours AWS drew it in' : 'Give this picture back the colours it was drawn in'
}

/**
 * Said over a maker's official icon, at the chooser's foot and in the Design panel: the icon takes a person's
 * colours, and how its maker's come back.
 */
export function makersIconSays(count: number): string {
  const back = `“${AS_DRAWN}” then gives AWS's colours back.`
  return count === 1 ? `This is AWS's own icon. It takes your colours; ${back}` : `These are AWS's own icons. They take your colours; ${back}`
}

/** Said once at the chooser's foot where the bar has quick fills: the quick way to the text's colour. */
export const SHIFT_SAYS = 'Shift and a colour on the bar: the text'

/** A colour that is no colour of the palette's, as the chip and the commands say it. */
export const AUTO = 'Auto'
export const MIXED_WORD = 'Mixed'
export const NONE = 'none'

/** The commands "Text colour: White": their title, what they are found by, and why they rest. */
export const textTitle = (colour: string): string => `Text colour: ${colour}`
export const TEXT_KEYWORDS = 'text colour color ink letter name mark font'
/** Why they rest over shapes that have nothing written or drawn on them. */
export const NOTHING_WRITTEN = 'Nothing is written on this shape. Its name stands under it: the chip on the bar colours it.'

/** The command that opens the chooser over the selection: its title, what it is found by, and why it rests. */
export const CHOOSER_TITLE = `${CHIP}…`
export const CHOOSER_KEYWORDS = 'background text colour color fill shape ink mark name palette chooser recolour recolor paint pair both'
export const BAR_HIDDEN = 'The bar over the selection is hidden'

/** The command that does by keys what the chooser's “As drawn” does: its title, what it is found by, and why it rests. */
export const AS_DRAWN_TITLE = 'Colours as drawn'
export const AS_DRAWN_KEYWORDS = 'colors picture icon mark'
export const NO_ICON = 'No selected shape is an icon: only an icon has colours it was drawn in'
export const ALREADY_AS_DRAWN = 'Every selected icon is in the colours it was drawn in'

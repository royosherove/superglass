import { optionsSet } from './blockOptions.ts'
import type { BlockOptions } from './blockOptions.ts'

/**
 * The height that the text of a block asks, told by a look at the two ends of the text: so many letters at
 * its head and as many at its foot, and never a letter between. The text is not parsed, so whoever must know
 * the height before the text is read (the page that keeps the room of a diagram) asks here, and what it costs
 * to answer is the same for a short text and for the longest.
 *
 * A height is answered where the option stands as a member of the object itself, in plain digits: at the foot
 * as the last member, where the maker of a block writes it, or as the last but one before a view; at the head
 * as the first member, or as the second after a view. The spaces and line breaks that JSON allows may stand
 * between the marks. Where both ends say a height the foot holds, as the later of two keys does for whoever
 * parses the text. The number is answered only where the option takes it (./blockOptions.ts).
 *
 * In a text that a reader of JSON reads, a member found so is a member of the object itself and nothing
 * inside the diagram: the last mark of the text closes the object, a quotation mark inside a text stands
 * behind a backslash, and each pattern asks its quotation marks behind a comma, a colon, a brace or a blank.
 * A height that is written any other way is not seen here (a number with a point or an exponent, a key
 * written with an escape, another member between the option and its end of the text, more blanks than the
 * look reads): such a block is as one that asks no height.
 */

/**
 * How many letters of a text are looked at, at its head and again at its foot. A height and a view are 27
 * marks where nothing stands between them: the rest is room for the blanks of a block that was written by
 * hand, on lines of its own and deep in a page.
 */
export const ENDS_READ = 128

const HEIGHT = 'height' satisfies keyof BlockOptions
const VIEW = 'view' satisfies keyof BlockOptions

/** The spaces and line breaks that JSON allows between two marks. */
const BLANKS = '[ \\t\\n\\r]*'

/** The marks of a pattern in their order, with the blanks that may stand between each two. */
const marksOf = (...marks: string[]): string => marks.join(BLANKS)

/** The option as a member: its key, and a whole number in plain digits as JSON writes one. */
const HEIGHT_SAID = marksOf(`"${HEIGHT}"`, ':', '(0|[1-9][0-9]*)')

/** A view as a member: its key, and a text that holds no quotation mark and no backslash. */
const VIEW_SAID = marksOf(`"${VIEW}"`, ':', '"[^"\\\\]*"')

/** At the foot of a text: the last member of the object, or the last but one before a view. */
const AT_THE_FOOT = [marksOf(',', HEIGHT_SAID, '\\}', '$'), marksOf(',', HEIGHT_SAID, ',', VIEW_SAID, '\\}', '$')].map((marks) => new RegExp(marks))

/** At the head of a text: the first member of the object, or the second after a view, and the mark that ends its number. */
const AT_THE_HEAD = [marksOf('^', '\\{', HEIGHT_SAID, '[,}]'), marksOf('^', '\\{', VIEW_SAID, ',', HEIGHT_SAID, '[,}]')].map((marks) => new RegExp(marks))

/** The digits of the height that one end of a text says, by the first pattern that finds one. */
function digitsSaid(end: string, patterns: readonly RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const found = pattern.exec(end)
    if (found) return found[1]
  }
  return undefined
}

/** The height that the text of a block asks, where its two ends say one that the option takes. */
export function heightAtTheEnds(text: string): number | undefined {
  const digits = digitsSaid(text.slice(-ENDS_READ), AT_THE_FOOT) ?? digitsSaid(text.slice(0, ENDS_READ), AT_THE_HEAD)
  return digits === undefined ? undefined : optionsSet({ [HEIGHT]: Number(digits) })[HEIGHT]
}

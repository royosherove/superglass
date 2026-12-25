/** The values that the rows of the corners of a shape walk: one table for the rows of the model, of a file and of a copy. */

const mark = (code: number): string => String.fromCodePoint(code)

/** Short plain words that a file may say and that this build does not draw. */
export const LATER_WORDS: readonly string[] = ['Cut', 'CUT', 'notch-2', 'k'.repeat(40)]

/** What is no word for the corners of a shape, each by its name, as the text of a file or of a copy may hold it. */
export const NO_CORNER_WORDS: [what: string, value: unknown][] = [
  ['a word of 41 letters', 'k'.repeat(41)],
  ['an empty text', ''],
  ['a blank before the word', ' cut'],
  ['a blank behind the word', 'cut '],
  ['a line break inside the word', `cu${mark(10)}t`],
  ['a mark that turns the reading order inside the word', `cu${mark(0x202e)}t`],
  ['a number', 7],
  ['yes', true],
  ['a list', ['cut']],
  ['a record', { cut: true }],
  ['the name __proto__', '__proto__'],
  ['the name constructor', 'constructor'],
  ['the name toString', 'toString'],
]

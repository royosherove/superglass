/** The values that the rows of the frame of a zone walk: one table for the rows of the model, of a file and of a copy. */

const mark = (code: number): string => String.fromCodePoint(code)

/** Short plain words that a file may say under `frame` and that this build does not draw. */
export const NEWER_FRAMES: readonly string[] = ['Brackets', 'BRACKETS', 'posts-4', 'q'.repeat(40)]

/** What is no word for the frame of a zone, each by its name, as the text of a file or of a copy may hold it. */
export const NO_FRAME_WORDS: [what: string, value: unknown][] = [
  ['a word of 41 letters', 'q'.repeat(41)],
  ['an empty text', ''],
  ['two words with a blank between them', 'corner posts'],
  ['a line break inside the word', `brack${mark(10)}ets`],
  ['a mark that turns the reading order inside the word', `brack${mark(0x202e)}ets`],
  ['a number', 4],
  ['yes', true],
  ['a list', ['brackets']],
  ['a record', { brackets: true }],
  ['the name __proto__', '__proto__'],
  ['the name constructor', 'constructor'],
  ['the name toString', 'toString'],
]

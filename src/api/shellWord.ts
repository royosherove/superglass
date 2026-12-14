/**
 * One word of a line that a person copies into a shell, and whether a text can be a path at all. The page and
 * the command line both read these: cli/pathSaid.ts and cli/host/shellWord.ts hand them on by the same names.
 *
 * Pure: nothing of the window and nothing of Node.
 */

import { showLines } from './fields'

/** The longest path that a system takes (Linux; the others take less). */
export const LONGEST_PATH = 4096

/** Whether a text can be a path: no longer than a system takes, on one line, with no mark that a message writes out. */
export function isPath(written: string): boolean {
  return written.length <= LONGEST_PATH && !/[\n\t]/.test(written) && showLines(written) === written
}

/**
 * What a word of a line to copy may hold on Windows, as the inside of a character class: the letters and
 * digits of plain ASCII, the underscore, the dot, the slash, the colon, the backslash and the hyphen. The
 * command prompt, PowerShell, a `.cmd` file and the reader of a program's arguments each hand such a word on
 * as it is written, with quotes around it or without. This is the whole list: a word with any other
 * character, a letter of another script too, is not said in a line there.
 */
const MAY_STAND_ON_WINDOWS = String.raw`A-Za-z0-9_./:\\-`

/** What a word holds that stands bare in a line: on Windows a backslash too, which its paths are made of. */
const BARE = { unix: /^[\w./:-]+$/, windows: new RegExp(`^[${MAY_STAND_ON_WINDOWS}]+$`) }

/** What a word holds that stands between double quotes on Windows: the same and a blank. */
const BETWEEN_DOUBLE_QUOTES = new RegExp(`^[ ${MAY_STAND_ON_WINDOWS}]+$`)

/**
 * The backslashes that stand bare only: one that ends the word, which a reader of arguments takes together
 * with the closing quote, and one before another, which a shell that came from Unix takes as a pair for one.
 */
const BACKSLASH_FOR_A_BARE_WORD = /\\(?:\\|$)/

/**
 * A folder or a file as a shell takes it for one word that it leaves as written: bare where nothing in it
 * means anything to a shell, else in single quotes (in double quotes on Windows, whose shell knows no single ones).
 * On Unix a single quote and a backslash stand outside the quotes, each behind a backslash of its own: so a
 * shell reads back the word that was written, also where it ends with a backslash. A word with a tilde is
 * never bare there: a shell puts a home folder where a tilde begins a word.
 * A name that can be no path (`isPath`: it holds a line break, a tab, a control or a mark that no person sees) is
 * not handed on: its line break would forge a line and a terminal would obey the rest. `place` stands in the
 * line then, and says what belongs there (`PLACE` of cli/host/shellWord.ts). On Windows `place` stands for every name that holds more
 * than `MAY_STAND_ON_WINDOWS` and a blank, for an empty one, and for one with a blank and a backslash of
 * `BACKSLASH_FOR_A_BARE_WORD`: the line holds a word only where each way of typing it gives the program the
 * name. A name that is spelled as `place` is never bare: where the bare word stands in a line, it is the place.
 */
export function quoted(word: string, windows: boolean, place: string): string {
  if (word !== place && (windows ? BARE.windows : BARE.unix).test(word)) return word
  if (!isPath(word)) return place
  if (windows) return BETWEEN_DOUBLE_QUOTES.test(word) && !BACKSLASH_FOR_A_BARE_WORD.test(word) ? `"${word}"` : place
  return word === '' ? "''" : word.replace(/[^'\\]+|['\\]/g, (part) => (part === "'" || part === '\\' ? `\\${part}` : `'${part}'`))
}

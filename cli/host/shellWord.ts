import { isPath } from '../pathSaid'

/** What a word holds that stands bare in a line: on Windows a backslash and a tilde too, which its paths are made of. */
const BARE = { unix: /^[\w./:-]+$/, windows: /^[\w./~:\\-]+$/ }

/**
 * A folder or a file as a shell takes it for one word that it leaves as written: bare where nothing in it
 * means anything to a shell, else in single quotes (in double quotes on Windows, whose shell knows no single ones).
 * On Unix a single quote and a backslash stand outside the quotes, each behind a backslash of its own: so a
 * shell reads back the word that was written, also where it ends with a backslash. A word with a tilde is
 * never bare there: a shell puts a home folder where a tilde begins a word.
 * A name that can be no path (`isPath`: it holds a line break, a tab, a control or a mark that no person sees) is
 * not handed on: its line break would forge a line and a terminal would obey the rest. `place` stands in the
 * line then, and says what belongs there.
 */
export function quoted(word: string, windows: boolean, place: string): string {
  if ((windows ? BARE.windows : BARE.unix).test(word)) return word
  if (!isPath(word)) return place
  if (windows) return `"${word}"`
  return word === '' ? "''" : word.replace(/[^'\\]+|['\\]/g, (part) => (part === "'" || part === '\\' ? `\\${part}` : `'${part}'`))
}

import { isPath } from '../pathSaid'

/**
 * A folder or a file as a shell takes it for one word that it leaves as written: bare where nothing in it
 * means anything to a shell, else in single quotes (in double quotes on Windows, whose shell knows no single ones).
 * A name that can be no path (`isPath`: it holds a line break, a tab, a control or a mark that no person sees) is
 * not handed on: its line break would forge a line and a terminal would obey the rest. `place` stands in the
 * line then, and says what belongs there.
 */
export function quoted(word: string, windows: boolean, place: string): string {
  if (/^[\w./~:\\-]+$/.test(word)) return word
  if (!isPath(word)) return place
  return windows ? `"${word}"` : `'${word.replaceAll("'", "'\\''")}'`
}

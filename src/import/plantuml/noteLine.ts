import { wordFrom } from './everyBlock'
import { afterBlanks } from './link'

/**
 * The first line and the end line of a note, for every kind of diagram: the one place that says how a note begins
 * and where a note of several lines ends. Its words are read in capitals and in small letters alike; a name is
 * never changed.
 */

/** The words that begin a note. */
const NOTE_WORDS: ReadonlySet<string> = new Set(['note', 'hnote', 'rnote'])
/** The words that follow the word of a note: where the note stands, or `as` before the name that it goes by. */
const HEAD_WORDS: ReadonlySet<string> = new Set(['left', 'right', 'top', 'bottom', 'over', 'across', 'on', 'as'])
/** The most letters of a word of a note's first line: no longer word is looked at. */
const LONGEST_WORD = 6
/** `as` between two blanks, each way that its letters are written. */
const AS_WRITTEN = [' as ', ' As ', ' aS ', ' AS ']

/**
 * The word that stands at `at`, in small letters however it is written, with a blank, the sign `stop` or the end of
 * the line after it. Empty where no word stands there, or one that is longer than any word of a note.
 */
export function wordInSmall(line: string, at: number, stop = ''): string {
  const word = wordFrom(line.slice(at, at + LONGEST_WORD + 1).toLowerCase(), 0)
  const end = at + word.length
  return word.length <= LONGEST_WORD && (end === line.length || afterBlanks(line, end) > end || line[end] === stop) ? word : ''
}

/** Whether what follows the word of a note begins as a note does: with a word of its first line, which the colon before its words may follow at once, or with words in quotes and `as` after them. */
function beginsHead(rest: string): boolean {
  if (HEAD_WORDS.has(wordInSmall(rest, 0, ':'))) return true
  const close = rest.startsWith('"') ? rest.indexOf('"', 1) : -1
  return close > 0 && wordInSmall(rest, afterBlanks(rest, close + 1)) === 'as'
}

/**
 * What a line says after the word of a note that it begins with; undefined where the line begins no note. In small
 * letters the word alone tells a note. Written any other way the line is a note only where it goes on as one, so
 * that a shape or a participant with the name Note stays a name.
 */
export function noteSays(line: string): string | undefined {
  const word = wordInSmall(line, 0)
  if (!NOTE_WORDS.has(word)) return undefined
  const rest = line.slice(word.length).trim()
  return line.startsWith(word) || beginsHead(rest) ? rest : undefined
}

/** The name that a note goes by: what stands after the last `as` of its first line. Undefined where the line holds none. */
export function nameOfNote(rest: string): string | undefined {
  const padded = ` ${rest}`
  const as = Math.max(...AS_WRITTEN.map((written) => padded.lastIndexOf(written)))
  return as < 0 ? undefined : rest.slice(as + 3).trim()
}

/** Whether a line ends a note of several lines: `end`, then a word of a note, with blanks and tabs between the two or none, in capitals or in small letters. More words on the line: no end. */
export function endsNote(line: string): boolean {
  const said = line.toLowerCase()
  return said.startsWith('end') && NOTE_WORDS.has(said.slice(afterBlanks(said, 'end'.length)))
}

import { cleanerOf } from '../model/line'
import { showLines } from './fields'

/** The most of one line of what an agent did that a person is shown, in UTF-16 units. The bound is of the text: written out, a mark takes six. */
const LONGEST = 120

/** How much of a longer line is kept from its start. The rest of the bound, less the ellipsis, is kept from its end: a path ends with its file's name. */
const FROM_START = 40

/** A mark as `showLines` writes it out: a backslash, the letter u and four digits. */
const WRITTEN = /^\\u[0-9a-f]{4}$/
const WRITTEN_UNITS = 6

/** Where a mark that is written out begins and ends, if a cut of `text` at `at` would leave it in two. */
function writtenAcross(text: string, at: number): [from: number, to: number] | undefined {
  for (let from = Math.max(0, at - WRITTEN_UNITS + 1); from < at; from += 1) {
    const to = from + WRITTEN_UNITS
    if (WRITTEN.test(text.slice(from, to))) return [from, to]
  }
  return undefined
}

/**
 * The first `most` units of a text at the most, with nothing in two at the cut: a mark that is written out and
 * that the cut would halve is left out whole, and half of a pair is dropped.
 */
export function wholeStart(text: string, most: number): string {
  return text.slice(0, writtenAcross(text, most)?.[0] ?? most).replace(/[\ud800-\udbff]$/u, '')
}

/** The last `most` units of a text at the most, with nothing in two at the cut, as `wholeStart` leaves its end. */
function wholeEnd(text: string, most: number): string {
  const at = text.length - most
  return text.slice(writtenAcross(text, at)?.[1] ?? at).replace(/^[\udc00-\udfff]/u, '')
}

/** A line cut to its bound in the middle, with nothing in two at either edge of the cut. */
function cutInTheMiddle(line: string): string {
  return line.length <= LONGEST ? line : `${wholeStart(line, FROM_START)}…${wholeEnd(line, LONGEST - FROM_START - 1)}`
}

/** Every run of white space as one blank, a line break and the braille blank among them: one walk over a text that may be as long as all that an agent wrote. */
const withOneBlank = cleanerOf({ blanks: /[\s\u2800]/ })

/**
 * One line of what an agent did, as a terminal or the page shows it. It is a stranger's text: every run of white
 * space, a line break and the braille blank among them, becomes one blank; a line over its bound is cut; and every
 * mark that a terminal obeys, that turns the order of a line or that no person sees is written out (`showLines`).
 */
export function tailLine(text: string): string {
  return showLines(cutInTheMiddle(withOneBlank(text).trim()))
}

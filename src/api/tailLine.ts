import { cleanerOf } from '../model/line'
import { showLines } from './fields'

/** The most of one line of what an agent did that a person is shown, in UTF-16 units. The bound is of the text: written out, a mark takes six. */
const LONGEST = 120

/** How much of a longer line is kept from its start. The rest of the bound, less the ellipsis, is kept from its end: a path ends with its file's name. */
const FROM_START = 40

/** A line cut to its bound in the middle. Half of a pair that the cut leaves at either edge is dropped. */
function cutInTheMiddle(line: string): string {
  if (line.length <= LONGEST) return line
  const start = line.slice(0, FROM_START).replace(/[\ud800-\udbff]$/u, '')
  const end = line.slice(FROM_START + 1 - LONGEST).replace(/^[\udc00-\udfff]/u, '')
  return `${start}…${end}`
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

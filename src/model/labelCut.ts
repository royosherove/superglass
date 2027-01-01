import { lettersOf } from './letters'

/**
 * How much of a label a sentence says back. A leaf that asks for the letters of a text and for nothing else, so that
 * whatever makes a sentence with a name of a drawing in it (an answer to an agent, a sentence of a run) cuts the
 * name the same way.
 */

/** The most of a label that a sentence says back, in UTF-16 units. */
export const IN_A_SENTENCE = 48

/** The units that the first of these parts of a text take together, as many parts as `most` units have room for. */
function unitsOfWhole(parts: Iterable<string>, most: number): number {
  let units = 0
  for (const part of parts) {
    if (units + part.length > most) break
    units += part.length
  }
  return units
}

/**
 * Words that a drawing holds as a sentence says them back: on one line, in `most` units (48 where none is given), and cut
 * before the letter that does not fit whole, as a person sees letters (`lettersOf`). A first letter that is longer than
 * that, one with a column of marks laid on it, is cut between two of its characters.
 */
export function shortLabel(text: string, most = IN_A_SENTENCE): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= most) return flat
  // Where a letter ends is told by the character after it, which is two units at the most: no more of a long text is read.
  const head = flat.slice(0, most + 2)
  return `${head.slice(0, unitsOfWhole(lettersOf(head), most) || unitsOfWhole(head, most))}…`
}

/**
 * How much of a label a sentence says back. A leaf that imports nothing, so that whatever makes a sentence with
 * a name of a drawing in it (an answer to an agent, a sentence of a run) cuts the name the same way.
 */

/** The most of a label that a sentence says back, in UTF-16 units. */
export const IN_A_SENTENCE = 48

/** Words that a drawing holds as a sentence says them back: on one line, cut after `most` units (48 where none is given). */
export function shortLabel(text: string, most = IN_A_SENTENCE): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > most ? `${flat.slice(0, most)}…` : flat
}

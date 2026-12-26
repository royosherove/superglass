import { cutTo } from '../../model/line'

/**
 * A sentence within `most` characters. One that is cut says so by its last character, wherever it is cut: on the
 * server that makes it, and on the page that shows it.
 */
export function boundedTo(sentence: string, most: number): string {
  return sentence.length > most ? `${cutTo(sentence, most - 1)}…` : sentence
}

/** What a person reads of an icon set: what became of the words of its pictures first, where they held some, then what the set holds. */
export const setSaid = (holds: string, words?: string): string => (words ? `${words} ${holds}` : holds)

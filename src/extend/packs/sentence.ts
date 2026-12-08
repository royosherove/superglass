import { cutTo } from '../../model/line'

/**
 * A sentence within `most` characters. One that is cut says so by its last character, wherever it is cut: on the
 * server that makes it, and on the page that shows it.
 */
export function boundedTo(sentence: string, most: number): string {
  return sentence.length > most ? `${cutTo(sentence, most - 1)}…` : sentence
}

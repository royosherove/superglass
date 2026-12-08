/*
 * What an address counts in a memory of the page that is bound by bytes. The page's memory holds one byte for each
 * letter of a text, and two for each where the text holds a letter past Latin-1: an address is megabytes long, so
 * every table that keeps addresses under such a bound reads their count here, and counts alike.
 */

/** True for a text that holds a letter past Latin-1: the page's memory holds two bytes for each letter of such a text, and one for each letter of another. */
function holdsALetterPastLatin1(text: string): boolean {
  for (let at = 0; at < text.length; at += 1) if (text.charCodeAt(at) > 0xff) return true
  return false
}

/**
 * What an address counts: its length, twice where the page's memory holds two bytes for each of its letters. It
 * is read to its first letter past Latin-1, so whole where it has none: whoever keeps an address keeps its count.
 */
export const countedOf = (address: string): number => (holdsALetterPastLatin1(address) ? 2 : 1) * address.length

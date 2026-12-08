/**
 * How a search of the catalogue reads the text that it is handed: how long a search may be, its words, and the
 * vendor's words, which say whose a service is. A leaf: the catalogue's searches and the search of AWS's
 * resource icons read a text alike, and neither imports the other for it.
 */

/** The longest search that is read, in letters: a search is a few words, or a resource type's name (67 letters at the most). */
export const LONGEST_SEARCH = 200

/** Whether a search is longer than is read: counted in UTF-16 units, as it was written. */
export function isTooLongToSearch(search: string): boolean {
  return search.length > LONGEST_SEARCH
}

/** The words "Amazon" and "AWS" say whose a service is, not which one it is: no AWS concept is found by them. */
const VENDOR_WORDS: ReadonlySet<string> = new Set(['amazon', 'aws'])

/** The words of a search as they are looked for: lower case, a hyphen kept within a word. */
export function wordsOf(query: string): string[] {
  return query.toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean)
}

/** The words that one of AWS's is looked for by: an id that was typed ("aws-lambda") is read by its words, and the vendor's are passed over. */
export function askedOfAws(words: readonly string[]): string[] {
  return words.flatMap((word) => word.split('-')).filter((word) => word !== '' && !VENDOR_WORDS.has(word))
}

/** A text as it is compared whole: lower case, without "Amazon" and "AWS" wherever they stand, one space between its words. */
export function wholeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b(amazon|aws)\b(['’]s)?/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(' ')
}

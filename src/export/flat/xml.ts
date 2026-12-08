/** Escaping for the XML the exporters write by hand (SVG) or hand to a library as text (PowerPoint). */

/**
 * A character that XML 1.0 cannot carry: a control character other than a tab and the two line breaks, the two
 * code points that are no characters, and half of a surrogate pair without its other half. Written without the
 * flag `u`: the engine then reads a text of one byte a letter (a picture's address) five times as quickly.
 */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what XML cannot carry
const NOT_XML = /[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g

/** What the writer of an attribute changes in a value: a mark that it escapes, a tab or a line end, and what XML cannot carry. */
const CHANGED_IN_AN_ATTRIBUTE = new RegExp(`[&<>"\\t\\n\\r]|${NOT_XML.source}`)

/** True for a value that `escapeAttribute` writes to the letter: told by one scan, where the escape itself reads a value six times. */
export const writtenToTheLetter = (value: string): boolean => !CHANGED_IN_AN_ATTRIBUTE.test(value)

/**
 * Removes characters that would make an XML document ill-formed however they were escaped. One scan by the
 * engine, which gives a text that holds none back as it is: a picture's address is megabytes long.
 */
export function xmlSafe(text: string): string {
  return text.replace(NOT_XML, '')
}

/** Text content: `&`, `<` and `>` escaped. */
export function escapeText(text: string): string {
  return xmlSafe(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** A double-quoted attribute value. Line breaks become spaces, as attributes are single-line here. */
export function escapeAttribute(text: string): string {
  return escapeText(text).replace(/"/g, '&quot;').replace(/[\r\n\t]+/g, ' ')
}

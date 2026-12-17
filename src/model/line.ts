/**
 * The text of a file, made safe to keep and to say: what every reader of words it did not write does first. A
 * leaf that imports nothing, so that a reader the model itself calls as it loads (a pack's small file, a shape's
 * file) uses these without the model coming along.
 */

/**
 * Characters with no place in diagram text. They are invisible at best, a terminal obeys some of them, and
 * XML-based exports (PPTX, SVG) are corrupted by them: the controls other than tab and line feed (those before
 * the space, DEL and those after it, but for the one that ends a line), and the two non-characters XML forbids.
 */
// oxlint-disable-next-line no-control-regex -- matching control characters is the point
const UNSAFE_TEXT = /[\u0000-\u0008\u000b-\u001f\u007f-\u0084\u0086-\u009f\ufffe\uffff]/g

/** The ends of a line that are written as a line feed: a carriage return, with its line feed or alone, and the next-line control. */
const LINE_ENDS = /\r\n?|\u0085/g

/**
 * Text as a file keeps it, before it is measured: line breaks written one way, the characters with no place in
 * diagram text taken out, and for a single line (`name`, `line`) every run of line breaks and tabs made one
 * space. Exported so that whatever lets a person type keeps what it writes inside what a file keeps: text that
 * comes back from here unchanged is never "repaired" on the way in (its length is the caller's to hold).
 */
export function cleanText(value: string, mode: 'label' | 'name' | 'line'): string {
  const out = value.replace(LINE_ENDS, '\n').replace(UNSAFE_TEXT, '')
  return mode === 'label' ? out : out.replace(/[\n\t]+/g, ' ')
}

/**
 * The marks that turn the direction of the text after them: taken out, so that a sentence with a name in it is
 * safe as one text. The embeddings and the overrides (U+202A to U+202E), the isolates (U+2066 to U+2069), and
 * the three single marks: left to right (U+200E), right to left (U+200F) and Arabic letter (U+061C).
 */
const mark = (code: number): string => String.fromCharCode(code)
const DIRECTION_MARKS = new RegExp(`[${mark(0x202a)}-${mark(0x202e)}${mark(0x2066)}-${mark(0x2069)}${mark(0x200e)}${mark(0x200f)}${mark(0x061c)}]`, 'g')

/** The two separators that end a line and a paragraph without a line feed (U+2028, U+2029). */
const SEPARATORS = new RegExp(`[${mark(0x2028)}${mark(0x2029)}]`, 'g')

/** A text of a file with each separator of lines or of paragraphs written as the line break that it is. */
export const withLineBreaks = (raw: string): string => raw.replace(SEPARATORS, '\n')

/**
 * A text of a file as one line: cleaned as the validator cleans a line, a separator of lines or of paragraphs
 * read as a line break, the direction marks taken out, trimmed.
 */
export function oneLine(raw: string): string {
  return cleanText(withLineBreaks(raw), 'line').replace(DIRECTION_MARKS, '').trim()
}

/** A text cut at a whole letter so that it is `bytes` bytes at the most as UTF-8. */
export function cutToBytes(text: string, bytes: number): string {
  const encoder = new TextEncoder()
  if (encoder.encode(text).length <= bytes) return text
  let cut = ''
  let used = 0
  for (const letter of text) {
    used += encoder.encode(letter).length
    if (used > bytes) break
    cut += letter
  }
  return cut
}

/** A text cut to `limit` characters in all, with no half of a pair of surrogates at its end. */
export function cutTo(text: string, limit: number): string {
  if (text.length <= limit) return text
  let head = text.slice(0, Math.max(0, limit))
  const last = head.charCodeAt(head.length - 1)
  if (last >= 0xd800 && last <= 0xdbff) head = head.slice(0, -1)
  return head
}

/** Words for a place between curly quotation marks: a curly mark among them becomes the single one, so that they cannot close the place. */
export function insideCurlyMarks(words: string): string {
  return words.replaceAll('“', '‘').replaceAll('”', '’')
}

/** The text of a JSON file as its JSON: a file saved with a byte order mark is the same file. Throws where it is no JSON. */
export function jsonOf(text: string): unknown {
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
}

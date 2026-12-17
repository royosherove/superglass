/**
 * The text of a file, made safe to keep and to say: what every reader of words it did not write does first. A
 * leaf that imports nothing, so that a reader the model itself calls as it loads (a pack's small file, a shape's
 * file) uses these without the model coming along.
 */

/**
 * Characters with no place in diagram text. They are invisible at best, a terminal obeys some of them, and
 * XML-based exports (PPTX, SVG) are corrupted by them: the controls other than tab and line feed (those before
 * the space, DEL and those after it, but for the one that ends a line), and the two non-characters XML forbids.
 *
 * With them go the marks that nobody sees and that no name of a thing is written with: the word joiner and the
 * unseen signs of mathematics (U+2060 to U+2064), the format marks that the standard withdrew (U+206A to
 * U+206F) and the byte order mark inside a text (U+FEFF).
 * What a person writes with stays: the two joiners (U+200C, U+200D), the selectors of a letter's variant
 * (U+FE00 to U+FE0F, U+E0100 to U+E01EF), the Mongolian vowel separator (U+180E) and the blank of braille (U+2800).
 */
// oxlint-disable-next-line no-control-regex -- matching control characters is the point
const UNSAFE_TEXT = /[\u0000-\u0008\u000b-\u001f\u007f-\u0084\u0086-\u009f\u2060-\u2064\u206a-\u206f\ufeff\ufffe\uffff]/g

/**
 * The tag block (U+E0000 to U+E007F): a second, unseen copy of the plain letters, in which a whole sentence fits
 * a name. Each mark is two units, the first always U+DB40 and the second U+DC00 to U+DC7F, so a run of firsts
 * and the run of seconds after it go together: no two halves are left to meet as a mark once what stood between
 * them is gone. A run is taken at its first unit alone (the look behind): a run with no second half after it is
 * walked once and never again from each unit inside it, so the work stays in step with the length of the text.
 *
 * Three signs are written with it and stay, by their exact letters alone: the flags of England, Scotland and
 * Wales, each the black flag (U+1F3F4), the tag letters of its region and the mark that ends them (U+E007F).
 */
const tagOf = (letter: string): string => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))
const FLAGS = ['gbeng', 'gbsct', 'gbwls'].map((region) => `${String.fromCodePoint(0x1f3f4)}${Array.from(region, tagOf).join('')}${String.fromCodePoint(0xe007f)}`)
const TAG_MARKS = new RegExp(`(${FLAGS.join('|')})|(?<!\\udb40)\\udb40+[\\udc00-\\udc7f]+`, 'g')

/**
 * A text without the marks of the tag block, the three flags kept: asked by every cleaner, so that the block is
 * written in one place. What stays of a match is named as its first group and not answered by a function: a
 * call for every run costs memory in step with the runs, which a text as long as a file may be does not have.
 */
export const withoutTagMarks = (text: string): string => text.replace(TAG_MARKS, '$1')

/** The ends of a line that are written as a line feed: a carriage return, with its line feed or alone, and the next-line control. */
const LINE_ENDS = /\r\n?|\u0085/g

/**
 * Text as a file keeps it, before it is measured: line breaks written one way, the characters with no place in
 * diagram text and the marks of the tag block taken out, and for a single line (`name`, `line`) every run of
 * line breaks and tabs made one space. Exported so that whatever lets a person type keeps what it writes inside what a file keeps: text that
 * comes back from here unchanged is never "repaired" on the way in (its length is the caller's to hold).
 */
export function cleanText(value: string, mode: 'label' | 'name' | 'line'): string {
  const out = withoutTagMarks(value.replace(LINE_ENDS, '\n').replace(UNSAFE_TEXT, ''))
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
 * read as a line break, the direction marks taken out (and the tag marks once more: two halves may meet where a
 * direction mark stood), trimmed.
 */
export function oneLine(raw: string): string {
  return withoutTagMarks(cleanText(withLineBreaks(raw), 'line').replace(DIRECTION_MARKS, '')).trim()
}

/**
 * Where a cut at `at` falls: at `at`, or at the start of the flag that it would cut in two. One of the three flags
 * is one letter to a person, and a part of it would leave tag letters at the end of the text.
 */
function wholeFlagsTo(text: string, at: number): number {
  for (const flag of FLAGS) {
    for (let start = Math.max(0, at - flag.length + 1); start < at; start += 1) if (text.startsWith(flag, start)) return start
  }
  return at
}

/** A text cut at a whole letter so that it is `bytes` bytes at the most as UTF-8: a flag written with the tag block is one letter. */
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
  return cut.slice(0, wholeFlagsTo(text, cut.length))
}

/** A text cut to `limit` characters in all, with no half of a pair of surrogates and no part of a flag written with the tag block at its end. */
export function cutTo(text: string, limit: number): string {
  if (text.length <= limit) return text
  let head = text.slice(0, wholeFlagsTo(text, Math.max(0, limit)))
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

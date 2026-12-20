/**
 * What a label of a file of another format keeps of the signs that draw nothing: asked by every reader before
 * the label is cleaned as every text of a diagram is. The app lays the direction of a label itself, so a label
 * reads as its letters are. A drawing of the app's own file is not read here: what a person typed stays.
 *
 * A leaf that imports nothing.
 */

type Run = readonly [first: number, last: number]

/**
 * The class, by its code points. `gone` and `halves`: taken out wherever they stand. `lineEnds`: each is
 * written as the line feed that it is. `breaks` and `joiners` stay by a rule and go elsewhere: a break between
 * two letters of a script that writes its words without blanks, a joiner in a word of a script that is written
 * with it and between two picture signs that it makes one.
 * The controls, the word joiner, the byte order mark and the tag letters are taken out by the cleaning of every
 * text, after this. The signs of the same kind that a script draws or that its words need stay: the number and
 * abbreviation signs of Arabic, Syriac and Kaithi, the Mongolian vowel separator, the joiners of hieroglyphs.
 */
export const LABEL_SIGNS = {
  gone: [
    [0x00ad, 0x00ad], // the soft hyphen
    [0x061c, 0x061c], // the Arabic letter mark
    [0x200e, 0x200f], // the marks of left to right and of right to left
    [0x202a, 0x202e], // the embeddings and the overrides of direction
    [0x2066, 0x2069], // the isolates of direction
    [0xfff9, 0xfffb], // the anchors of a note between lines
    [0x1bca0, 0x1bca3], // the format signs of shorthand
    [0x1d173, 0x1d17a], // the format signs of music
  ],
  halves: [
    [0xd800, 0xdfff], // half of a pair, where the other half is not beside it
  ],
  lineEnds: [
    [0x2028, 0x2029], // the separators of lines and of paragraphs
  ],
  breaks: [
    [0x200b, 0x200b], // the space of no width: where a line may break
  ],
  joiners: [
    [0x200c, 0x200d], // the non-joiner and the joiner of no width
  ],
} as const satisfies Record<string, readonly Run[]>

const JOINER = String.fromCodePoint(0x200d)
const LINE_FEED = '\n'

const written = (code: number): string => `\\u{${code.toString(16)}}`
const oneOf = (runs: readonly Run[]): string => `[${runs.map(([first, last]) => `${written(first)}-${written(last)}`).join('')}]`

const ALWAYS_READ: readonly Run[] = [...LABEL_SIGNS.gone, ...LABEL_SIGNS.halves, ...LABEL_SIGNS.lineEnds]
const BY_A_RULE: readonly Run[] = [...LABEL_SIGNS.breaks, ...LABEL_SIGNS.joiners]

const EVERY_SIGN = new RegExp(oneOf([...ALWAYS_READ, ...BY_A_RULE]), 'u')
const EVERY_SIGN_ALWAYS_READ = new RegExp(oneOf(ALWAYS_READ), 'gu')
const EVERY_RUN_BY_A_RULE = new RegExp(`${oneOf(BY_A_RULE)}+`, 'gu')
const ENDS_A_LINE = new RegExp(oneOf(LABEL_SIGNS.lineEnds), 'u')
const BREAKS = new RegExp(oneOf(LABEL_SIGNS.breaks), 'u')

/**
 * A letter or a mark of a script whose words are written with the joiners: the scripts that join their
 * letters, and those that write a conjunct after a virama or stack one letter under another.
 */
const OF_A_JOINED_SCRIPT =
  /^(?=[\p{L}\p{M}])[\p{scx=Arabic}\p{scx=Syriac}\p{scx=Nko}\p{scx=Mongolian}\p{scx=Phags_Pa}\p{scx=Mandaic}\p{scx=Adlam}\p{scx=Hanifi_Rohingya}\p{scx=Devanagari}\p{scx=Bengali}\p{scx=Gurmukhi}\p{scx=Gujarati}\p{scx=Oriya}\p{scx=Tamil}\p{scx=Telugu}\p{scx=Kannada}\p{scx=Malayalam}\p{scx=Sinhala}\p{scx=Myanmar}\p{scx=Khmer}\p{scx=Javanese}\p{scx=Tibetan}]$/u

/** A letter or a mark of a script that writes its words without blanks between them and breaks its lines where a space of no width stands. */
const WRITTEN_WITHOUT_BLANKS = /^(?=[\p{L}\p{M}])[\p{scx=Thai}\p{scx=Lao}\p{scx=Khmer}\p{scx=Myanmar}]$/u

/** Where a word begins or ends: the edge of the text, a blank, a digit or a mark of punctuation. A sign that the cleaning after takes is none of them. */
const EDGE_OF_A_WORD = /^(?:[\p{Zs}\t\n\r\p{N}\p{P}]|$)/u

/** Two picture signs that the joiner makes one: a picture, with its skin tone or its selector, and the picture after it. */
const PICTURE_BEFORE = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|[\ufe0e\ufe0f])$/u
const PICTURE_AFTER = /^\p{Extended_Pictographic}$/u

const FIRST_HALF = 0xd800
const SECOND_HALF = 0xdc00
const HALF_BITS = 0xfc00

/** The sign that ends right before a place: both units of a pair; nothing at the start of the text. */
function signBefore(text: string, at: number): string {
  const pair = (text.charCodeAt(at - 1) & HALF_BITS) === SECOND_HALF && (text.charCodeAt(at - 2) & HALF_BITS) === FIRST_HALF
  return text.slice(Math.max(0, at - (pair ? 2 : 1)), at)
}

/** The sign that begins at a place: nothing at the end of the text. */
function signAt(text: string, at: number): string {
  const code = text.codePointAt(at)
  return code === undefined ? '' : String.fromCodePoint(code)
}

/**
 * Whether a joiner stays between the signs on its two sides: inside a word of a joined script, at the edge of
 * such a word (where it shows a letter in the form that it has inside a word), and between two picture signs.
 */
function joinerStays(joiner: string, before: string, after: string): boolean {
  const [joinedBefore, joinedAfter] = [OF_A_JOINED_SCRIPT.test(before), OF_A_JOINED_SCRIPT.test(after)]
  if (joinedBefore && (joinedAfter || EDGE_OF_A_WORD.test(after))) return true
  if (joinedAfter && EDGE_OF_A_WORD.test(before)) return true
  return joiner === JOINER && PICTURE_BEFORE.test(before) && PICTURE_AFTER.test(after)
}

/** Whether a sign that stays by a rule stays between the signs on its two sides. */
function staysBetween(sign: string, before: string, after: string): boolean {
  if (BREAKS.test(sign)) return WRITTEN_WITHOUT_BLANKS.test(before) && WRITTEN_WITHOUT_BLANKS.test(after)
  return joinerStays(sign, before, after)
}

/**
 * The words of a label of a file of another format with the signs of the class read: see `LABEL_SIGNS`. A text
 * that holds none of them is answered as it is, by one search. The signs that are always read go first; a sign
 * that stays by a rule is then judged by the signs that stand beside it, and stays alone: a run of two and
 * more of them goes whole. So a text that is read twice is as it was read once.
 */
export function labelSigns(text: string): string {
  if (text.search(EVERY_SIGN) < 0) return text
  const read = text.replace(EVERY_SIGN_ALWAYS_READ, (sign: string) => (ENDS_A_LINE.test(sign) ? LINE_FEED : ''))
  return read.replace(EVERY_RUN_BY_A_RULE, (run: string, at: number) => (run.length === 1 && staysBetween(run, signBefore(read, at), signAt(read, at + 1)) ? run : ''))
}

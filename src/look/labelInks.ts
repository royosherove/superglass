import { contrast, isDark, parseHex } from '../model/colors'
import type { Color, NodeStyle } from '../model/types'

/**
 * The inks of a label: which run of its words wears which colour. The style of a shape says a short word under
 * `inks`. The word `shell` colours a label as the lines of a shell: a command in the colour of the text with its
 * sign in an accent ink, an answer in a soft ink. The word `code` colours each comment, each quoted text and
 * each number of a label, by one walk over its letters that knows no language. No colour is stored: every ink
 * comes from the tables here, by the ground that the words lie on. A painter asks `labelInks` and learns runs
 * of colour alone, so another rule can feed the same painters.
 */

/** The word under `inks` that colours a label as the lines of a shell. */
export const SHELL_INKS = 'shell'

/** The word under `inks` that colours the comments, the quoted texts and the numbers of a label. */
export const CODE_INKS = 'code'

/** The words under `inks` that this build draws. Any other short word is kept as written and drawn in one ink. */
export const INKS_DRAWN: readonly string[] = [SHELL_INKS, CODE_INKS]

/** The most runs of colour in one label. A label that would need more is drawn in one ink, whole. */
export const INK_RUNS_MOST = 400

/** One run of a label in one colour: from the character at `start` of the drawn text to the next run, line breaks counted. */
export interface InkRun {
  start: number
  colour: Color
}

/** The two inks beside the colour of the text: a soft one for an answer and an accent for the sign of a prompt. */
interface ShellInks {
  soft: Color
  accent: Color
}

/** Grey answers and a green sign, for a dark ground and for a pale one. */
const SHELL_TABLE: Readonly<Record<'dark' | 'pale', ShellInks>> = {
  dark: { soft: '#a4aebb', accent: '#6ee7a0' },
  pale: { soft: '#566170', accent: '#12703f' },
}

/** The least contrast against its ground at which an ink of the table is used. */
const INK_READS = 3

/** Which column of a table of inks a ground reads. */
const columnOf = (ground: Color): 'dark' | 'pale' => (isDark(ground) ? 'dark' : 'pale')

/** An ink of a table on this ground: itself where it reads there, else the colour of the text. */
const inkOn = (ink: Color, ground: Color, text: Color): Color => (contrast(ink, ground) >= INK_READS ? ink : text)

/**
 * The two inks on this ground. On a ground of the middle, where an ink of the table would be lost, that ink is
 * the colour of the text: the words read before they differ.
 */
export function shellInksOn(ground: Color, text: Color): ShellInks {
  const { soft, accent } = SHELL_TABLE[columnOf(ground)]
  return { soft: inkOn(soft, ground, text), accent: inkOn(accent, ground, text) }
}

/** The three inks of code beside the colour of the text. */
interface CodeInks {
  comment: Color
  quoted: Color
  number: Color
}

/** An amber number, for a dark ground and for a pale one. */
const NUMBER_INK: Readonly<Record<'dark' | 'pale', Color>> = { dark: '#f2b56b', pale: '#8a4a06' }

/**
 * The three inks of code on this ground: a comment in the soft ink of a shell, a quoted text in its accent, a
 * number in an ink of its own. Each is the colour of the text where it would be lost on the ground.
 */
export function codeInksOn(ground: Color, text: Color): CodeInks {
  const { soft, accent } = shellInksOn(ground, text)
  return { comment: soft, quoted: accent, number: inkOn(NUMBER_INK[columnOf(ground)], ground, text) }
}

/**
 * The rule of a shell: the first line and every line that begins with the sign is a command, in the colour of
 * the text, its sign in the accent ink; every other line is an answer in the soft ink. With no sign said, the
 * first line alone is a command. A new run starts only where the colour changes. Nothing where the label would
 * need more runs than one label may have.
 */
function shellRuns(text: string, sign: string | undefined, inks: ShellInks & { text: Color }): InkRun[] | undefined {
  const runs: InkRun[] = []
  const lay = (start: number, colour: Color) => {
    if (runs.at(-1)?.colour !== colour) runs.push({ start, colour })
  }
  let start = 0
  for (const [index, line] of text.split('\n').entries()) {
    if (sign && line.startsWith(sign)) {
      lay(start, inks.accent)
      lay(start + sign.length, inks.text)
    } else lay(start, index === 0 ? inks.text : inks.soft)
    if (runs.length > INK_RUNS_MOST) return undefined
    start += line.length + 1
  }
  return runs
}

const NO_LETTER = -1
const TAB = 9
const LINE_BREAK = 10
const RETURN = 13
const BLANK = 32
const EXCLAMATION = 33
const DOUBLE_QUOTE = 34
const HASH = 35
const SINGLE_QUOTE = 39
const STAR = 42
const POINT = 46
const SLASH = 47
const ZERO = 48
const COLON = 58
const BACKSLASH = 92
const UNDERSCORE = 95
const BACKQUOTE = 96

const isBlank = (letter: number): boolean => letter === BLANK || letter === TAB
const isSpace = (letter: number): boolean => isBlank(letter) || letter === LINE_BREAK || letter === RETURN
const isDigit = (letter: number): boolean => letter >= ZERO && letter <= 57
const isHexDigit = (letter: number): boolean => isDigit(letter) || (letter >= 65 && letter <= 70) || (letter >= 97 && letter <= 102)
const isX = (letter: number): boolean => letter === 88 || letter === 120
/** A letter of a word. Every letter above ASCII counts as one: where the rule doubts, it colours nothing. */
const isWordLetter = (letter: number): boolean => (letter >= 65 && letter <= 90) || (letter >= 97 && letter <= 122) || letter > 127
const isQuote = (letter: number): boolean => letter === DOUBLE_QUOTE || letter === SINGLE_QUOTE || letter === BACKQUOTE
const endsLine = (letter: number): boolean => letter === LINE_BREAK || letter === NO_LETTER

/** Reads the letter at a place of a label, as its code unit; `NO_LETTER` behind the last. */
type LetterAt = (index: number) => number

/** Where the line that holds `from` ends: behind its line break, or at the end of the label. */
function behindLine(at: LetterAt, from: number): number {
  let index = from
  while (!endsLine(at(index))) index += 1
  return at(index) === NO_LETTER ? index : index + 1
}

/** What stands for the end of a comment that opened with a slash and a star where nothing closes it. */
const UNCLOSED = -1

/** Where a comment that opened with a slash and a star ends: behind the next star and slash from `from`; `UNCLOSED` where the label holds none. */
function behindBlockComment(at: LetterAt, from: number): number {
  let afterStar = false
  for (let index = from; ; index += 1) {
    const letter = at(index)
    if (letter === NO_LETTER) return UNCLOSED
    if (afterStar && letter === SLASH) return index + 1
    afterStar = letter === STAR
  }
}

/**
 * Where the comment that starts with this letter ends, if one starts here. Two slashes, or a hash sign that has
 * a blank or the head of its line before it and a blank, an exclamation mark or the end of its line behind it,
 * run to the end of the line; a slash and a star run to the next star and slash, over lines, and are `UNCLOSED`
 * where the label holds none. With `blockCloses` false a slash and a star are not looked at.
 */
function behindComment(at: LetterAt, index: number, letter: number, before: number, blockCloses: boolean): number | undefined {
  if (letter === SLASH) {
    const next = at(index + 1)
    if (next === SLASH) return behindLine(at, index + 2)
    if (next === STAR && blockCloses) return behindBlockComment(at, index + 2)
  }
  if (letter === HASH && (isBlank(before) || endsLine(before))) {
    const next = at(index + 1)
    if (isBlank(next) || next === EXCLAMATION || endsLine(next)) return behindLine(at, index + 1)
  }
  return undefined
}

/**
 * The quoted text that this quote opens: it closes behind the next quote of its kind on the same line, the
 * letter behind a backslash passed over. Where the line holds no such quote nothing closes, and `behind` is
 * where that line ends.
 */
function quotedFrom(at: LetterAt, index: number, quote: number): { closes: boolean; behind: number } {
  for (let place = index + 1; ; place += 1) {
    const letter = at(place)
    if (endsLine(letter)) return { closes: false, behind: place }
    if (letter === quote) return { closes: true, behind: place + 1 }
    if (letter === BACKSLASH) {
      place += 1
      if (endsLine(at(place))) return { closes: false, behind: place }
    }
  }
}

/** Where the number that starts with this digit ends: behind its digits and the points that stand between two of them, or behind a zero, an x and their hex digits. */
function behindNumber(at: LetterAt, index: number, digit: number): number {
  let place = index + 1
  let letter = at(place)
  if (digit === ZERO && isX(letter)) {
    if (!isHexDigit(at(place + 1))) return place
    place += 2
    while (isHexDigit(at(place))) place += 1
    return place
  }
  for (;;) {
    if (isDigit(letter)) place += 1
    else if (letter === POINT && isDigit(at(place + 1))) place += 2
    else return place
    letter = at(place)
  }
}

/**
 * The rule of code, which knows no language: one walk from the first letter to the last. A comment, a quoted
 * text and a number each wear one ink and everything else the colour of the text; inside a comment and inside a
 * quoted text nothing else is looked for. Where the rule doubts it colours nothing: slashes behind a colon are
 * an address, a slash and a star that nothing closes are a path, a single quote behind a letter or a digit is
 * the mark inside a word, a quote with no partner on its line opens nothing, a digit behind a letter, a digit,
 * an underscore or a hash sign starts no number.
 * Blanks between two stretches start no run, and a new run starts only where the colour changes. Nothing where
 * the label would need more runs than one label may have: the walk ends there. `letterAt` is the door that the
 * walk reads every letter through.
 */
export function codeRuns(text: string, inks: CodeInks & { text: Color }, letterAt: LetterAt = (index) => text.charCodeAt(index)): InkRun[] | undefined {
  const runs: InkRun[] = []
  const at: LetterAt = (index) => (index < text.length ? letterAt(index) : NO_LETTER)
  const lay = (start: number, colour: Color) => {
    if (runs.at(-1)?.colour !== colour) runs.push({ start, colour })
  }
  /** By kind of quote, where the line ends on which one found no partner: each later one of that line finds none either. */
  const partnerless = new Map<number, number>()
  /** False once a slash and a star found nothing that closes them: no later pair of the label finds it either. */
  let blockCloses = true
  /** The letter before the one of the walk. A slash behind a colon counts as that colon, and a comment as a line break. */
  let before = NO_LETTER
  /** The stretch of an ink that starts at this letter, if one does: where it ends, its colour, and what stands for it before the next letter. */
  const stretchAt = (index: number, letter: number): [behind: number, colour: Color, last: number] | undefined => {
    if (before === COLON && letter === SLASH) return undefined
    const comment = behindComment(at, index, letter, before, blockCloses)
    if (comment === UNCLOSED) blockCloses = false
    else if (comment !== undefined) return [comment, inks.comment, LINE_BREAK]
    if (isQuote(letter)) {
      if (index < (partnerless.get(letter) ?? 0) || (letter === SINGLE_QUOTE && (isWordLetter(before) || isDigit(before)))) return undefined
      const { closes, behind } = quotedFrom(at, index, letter)
      if (closes) return [behind, inks.quoted, letter]
      partnerless.set(letter, behind)
      return undefined
    }
    if (isDigit(letter) && !isWordLetter(before) && !isDigit(before) && before !== UNDERSCORE && before !== HASH) return [behindNumber(at, index, letter), inks.number, ZERO]
    return undefined
  }
  /** Where the last stretch of an ink ended, and whether a letter in the colour of the text was passed since. */
  let inked = 0
  let wordsSince = false
  let index = 0
  while (index < text.length) {
    const letter = at(index)
    const found = stretchAt(index, letter)
    if (found === undefined) {
      if (!isSpace(letter)) wordsSince = true
      if (before !== COLON || letter !== SLASH) before = letter
      index += 1
      continue
    }
    const [behind, colour, last] = found
    if (wordsSince) lay(inked, inks.text)
    lay(wordsSince ? index : inked, colour)
    if (runs.length > INK_RUNS_MOST) return undefined
    wordsSince = false
    before = last
    inked = index = behind
  }
  if (wordsSince || runs.length === 0) lay(inked, inks.text)
  return runs.length > INK_RUNS_MOST ? undefined : runs
}

/**
 * The runs of colour of a label: `text` is its words as they are drawn, `color` the colour of its text and
 * `ground` the colour that the words lie on. Nothing where the style says no word that this build draws: the
 * label is one ink, as it is where it would need too many runs.
 */
export function labelInks(text: string, style: Pick<NodeStyle, 'inks' | 'prompt'>, color: Color, ground: Color): readonly InkRun[] | undefined {
  if (style.inks === SHELL_INKS) return shellRuns(text, style.prompt, { text: color, ...shellInksOn(ground, color) })
  if (style.inks === CODE_INKS) return codeRuns(text, { text: color, ...codeInksOn(ground, color) })
  return undefined
}

/** One channel of a colour, 0 to 255, as the byte of its linear value. */
function linearByte(byte: number): number {
  const share = byte / 255
  return Math.round(255 * (share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4))
}

/**
 * The runs as the renderer of the text takes them: a number of three bytes under the index where each run
 * starts. The renderer hands those bytes to its shader in the place of the colour of the material, which is
 * linear by then, so each channel goes as its linear value: the colour that is drawn is then the colour asked.
 */
export function asColorRanges(runs: readonly InkRun[]): Record<number, number> {
  return Object.fromEntries(
    runs.map(({ start, colour }) => {
      const { r, g, b } = parseHex(colour)
      return [start, (linearByte(r) << 16) | (linearByte(g) << 8) | linearByte(b)]
    }),
  )
}

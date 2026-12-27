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
 * them is gone. A run is read once, from its first unit: a run with no second half after it stays, and the work
 * is in step with the length of the text.
 *
 * Three signs are written with it and stay, by their exact letters alone: the flags of England, Scotland and
 * Wales, each the black flag (U+1F3F4), the tag letters of its region and the mark that ends them (U+E007F).
 */
const tagOf = (letter: string): string => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))
const FLAGS = ['gbeng', 'gbsct', 'gbwls'].map((region) => `${String.fromCodePoint(0x1f3f4)}${Array.from(region, tagOf).join('')}${String.fromCodePoint(0xe007f)}`)

/** The ends of a line that are written as a line feed: a carriage return, with its line feed or alone, and the next-line control. */
const LINE_ENDS = /\r\n?|\u0085/g

/**
 * The marks that turn the direction of the text after them: taken out, so that a sentence with a name in it is
 * safe as one text. The embeddings and the overrides (U+202A to U+202E), the isolates (U+2066 to U+2069), and
 * the three single marks: left to right (U+200E), right to left (U+200F) and Arabic letter (U+061C).
 */
const mark = (code: number): string => String.fromCharCode(code)
const DIRECTION_MARKS = new RegExp(`[${mark(0x202a)}-${mark(0x202e)}${mark(0x2066)}-${mark(0x2069)}${mark(0x200e)}${mark(0x200f)}${mark(0x061c)}]`, 'g')

/** The two separators that end a line and a paragraph without a line feed (U+2028, U+2029). */
const SEPARATORS = new RegExp(`[${mark(0x2028)}${mark(0x2029)}]`, 'g')

/**
 * What a cleaning does with a text: which units go, which are written as a line feed, and whether the tag block
 * goes and a run of line breaks and tabs becomes one space. For words that are read as a sentence: which units
 * are each a space, a run of them one space (`blanks`), and whether a run of them that holds a line feed is
 * one line feed (`lineFeedsStay`: else a line feed is what `blanks` says of it). A unit that ends a line is a
 * line end, whatever `blanks` says of it. `loneHalves`: half of a pair of surrogates goes where its other half
 * is not the unit beside it, the units that go left out; the first half of a tag mark with no second is one.
 *
 * Each expression is asked of one unit at a time, and of a whole text by its source alone. So each is single
 * units with `|` between them (a class in brackets, an escape, a letter that means itself) and has no flag but
 * `g`; `lineEnds` alone may say a carriage return with its line feed (`\r\n?`), and says a carriage return in
 * no other unit. `cleanerOf` refuses any other.
 */
export interface Cleaning {
  readonly dropped?: RegExp
  readonly lineEnds?: RegExp
  readonly tagBlock?: boolean
  readonly oneBlank?: boolean
  readonly blanks?: RegExp
  readonly lineFeedsStay?: boolean
  readonly loneHalves?: boolean
}

const KEPT = 0
const DROPPED = 1
const LINE_END = 2
const RETURN = 3
const TAG_FIRST = 4
const TAG_SECOND = 5
const FLAG_START = 6
const BLANK = 7
const FEED_IN_BLANKS = 8
const TAG_FIRST_UNIT = 0xdb40
const LINE_FEED = 0x0a
const TAB = 0x09
const SPACE = 0x20
/** What a run of blanks has written so far: nothing (no run), a space or a line feed. */
const NO_RUN = 0
/** The bits that tell half of a pair of surrogates among the units, a first half or a second, and a second half alone. */
const HALF_BITS = 0xf800
const HALF = 0xd800
const SECOND_HALF_BITS = 0xfc00
const SECOND_HALF = 0xdc00
/** Half of a pair of surrogates whose other half is not the unit beside it, as an expression with no flag says it. */
const LONE_HALF = String.raw`[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]`

/** What a cleaning does with each unit there is, read once from its expressions so that every set of marks is written in one place. */
function unitsOf(cleaning: Cleaning): Uint8Array {
  const by = new Uint8Array(0x10000)
  for (let unit = 0; unit < by.length; unit += 1) {
    const written = String.fromCharCode(unit)
    if (cleaning.oneBlank && (unit === LINE_FEED || unit === TAB)) by[unit] = BLANK
    else if (cleaning.lineFeedsStay && unit === LINE_FEED) by[unit] = FEED_IN_BLANKS
    else if (cleaning.lineEnds && written.search(cleaning.lineEnds) === 0) by[unit] = cleaning.oneBlank ? BLANK : unit === 0x0d ? RETURN : LINE_END
    else if (cleaning.blanks && written.search(cleaning.blanks) === 0) by[unit] = BLANK
    else if (cleaning.dropped && written.search(cleaning.dropped) === 0) by[unit] = DROPPED
  }
  if (cleaning.tagBlock) {
    by[TAG_FIRST_UNIT] = TAG_FIRST
    by.fill(TAG_SECOND, 0xdc00, 0xdc80)
    by[FLAGS[0].charCodeAt(0)] = FLAG_START
  }
  return by
}

/** Where one of the three flags that starts at `at` ends, the units that go between its units left out; -1 where none starts there. */
function flagEnd(text: string, at: number, by: Uint8Array): number {
  for (const flag of FLAGS) {
    let next = at
    let found = 0
    while (found < flag.length) {
      while (next < text.length && by[text.charCodeAt(next)] === DROPPED) next += 1
      if (next >= text.length || text.charCodeAt(next) !== flag.charCodeAt(found)) break
      next += 1
      found += 1
    }
    if (found === flag.length) return next
  }
  return -1
}

/** The units that a walk holds before they become a part of the answer: one block for every walk, since a walk ends before the next begins. */
const BLOCK = 0x4000
const block: number[] = new Array<number>(BLOCK).fill(0)

/** True where the unit that stays next after `at` is the second half of a pair of surrogates. */
function secondHalfFollows(text: string, at: number, by: Uint8Array): boolean {
  let next = at + 1
  while (next < text.length && by[text.charCodeAt(next)] === DROPPED) next += 1
  return (text.charCodeAt(next) & SECOND_HALF_BITS) === SECOND_HALF
}

/** The first `count` units of the block as a text. */
const partOf = (count: number): string => String.fromCharCode.apply(undefined, count === BLOCK ? block : block.slice(0, count))

/**
 * A text cleaned in one walk over its units. What is kept is written into a block of a fixed size and each full
 * block becomes one part of the answer, so the memory is the text, the parts and the answer joined from them:
 * three times the text at the most, whatever the text is made of. (An expression that replaces costs memory in
 * step with its matches and with the pieces between them, which a text as long as a file may be does not have.)
 *
 * The tag block as its rule says: a run of first halves is counted and not written until the unit after it is
 * read. A second half there takes the run and the second halves after it; any other unit lets the run stay.
 * A run of blanks that becomes one space or one line feed is a run of what is written: marks that go do not
 * part it. A block is made a part only when the next unit needs its room, so the unit written last is in it.
 *
 * Where `halvesGo`, half of a pair of surrogates is read before every other rule: a first half stays where the
 * unit that stays next is a second half, and a second half where the unit that stayed last is such a first half.
 */
function walked(text: string, by: Uint8Array, halvesGo: boolean): string {
  const parts: string[] = []
  let filled = 0
  let firsts = 0
  let secondsGo = false
  let run = NO_RUN
  let awaitsSecond = false
  const length = text.length
  for (let at = 0; at < length; at += 1) {
    let unit = text.charCodeAt(at)
    const what = by[unit]
    if (what === DROPPED) continue
    if (halvesGo && (unit & HALF_BITS) === HALF) {
      const first = unit < SECOND_HALF
      const whole: boolean = first ? secondHalfFollows(text, at, by) : awaitsSecond
      awaitsSecond = first && whole
      if (!whole) continue
    }
    if (what !== KEPT) {
      if (what === TAG_FIRST) {
        firsts += 1
        secondsGo = false
        continue
      }
      if (what === TAG_SECOND && (firsts > 0 || secondsGo)) {
        firsts = 0
        secondsGo = true
        continue
      }
    }
    secondsGo = false
    if (firsts > 0) {
      for (; firsts > 0; firsts -= 1) {
        if (filled === BLOCK) {
          parts.push(partOf(BLOCK))
          filled = 0
        }
        block[filled] = TAG_FIRST_UNIT
        filled += 1
      }
      run = NO_RUN
    }
    if (what === BLANK) {
      if (run !== NO_RUN) continue
      run = SPACE
      unit = SPACE
    } else if (what === FEED_IN_BLANKS) {
      if (run === LINE_FEED) continue
      const spaced = run === SPACE
      run = LINE_FEED
      if (spaced) {
        // The space that the run began with is its line feed: it is the unit written last, and the block is emptied only before a unit is written.
        block[filled - 1] = LINE_FEED
        continue
      }
    } else {
      run = NO_RUN
      if (what === LINE_END) unit = LINE_FEED
      else if (what === RETURN) {
        unit = LINE_FEED
        if (text.charCodeAt(at + 1) === LINE_FEED) at += 1
      } else if (what === FLAG_START) {
        // A whole flag is written as it stands; its last unit is written as every other unit is, below.
        const last = flagEnd(text, at, by) - 1
        for (; at < last; at += 1) {
          if (by[text.charCodeAt(at)] === DROPPED) continue
          if (filled === BLOCK) {
            parts.push(partOf(BLOCK))
            filled = 0
          }
          block[filled] = text.charCodeAt(at)
          filled += 1
        }
        if (last >= 0) {
          unit = text.charCodeAt(last)
          awaitsSecond = false
        }
      }
    }
    if (filled === BLOCK) {
      parts.push(partOf(BLOCK))
      filled = 0
    }
    block[filled] = unit
    filled += 1
  }
  for (; firsts > 0; firsts -= 1) {
    if (filled === BLOCK) {
      parts.push(partOf(BLOCK))
      filled = 0
    }
    block[filled] = TAG_FIRST_UNIT
    filled += 1
  }
  parts.push(partOf(filled))
  return parts.length === 1 ? parts[0] : parts.join('')
}

/** One unit as an expression says it: a class in brackets, an escape of one unit, or a letter that means itself. */
const ONE_UNIT = String.raw`\[(?:[^\]\\]|\\[^])*\]|\\(?:u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[sSdDwWtnrfv0]|\W)|[^\\^$.*+?()[\]{}|]`
/** A carriage return with its line feed or alone, as a line end says it: the walk reads the two as one line end. */
const RETURN_AND_FEED = String.raw`\\r\\n\?`
const unitsWithBars = (unit: string): RegExp => new RegExp(`^(?:${unit})(?:\\|(?:${unit}))*$`)
const SINGLE_UNITS = unitsWithBars(ONE_UNIT)
const LINE_END_UNITS = unitsWithBars(`${RETURN_AND_FEED}|${ONE_UNIT}`)
const OF_A_PROPERTY = /\\p\{/i
const EACH_LINE_END_UNIT = new RegExp(`${RETURN_AND_FEED}|${ONE_UNIT}`, 'g')
const THE_PAIR = new RegExp(`^${RETURN_AND_FEED}$`)

/**
 * True where a unit of a line end that is not the pair takes a carriage return. Its expression would end a line
 * at the carriage return and another at the line feed behind it, where the walk reads the two as one line end:
 * so the pair is the one way in which a line end says a carriage return.
 */
const saysReturnAlone = (lineEnds: string): boolean => (lineEnds.match(EACH_LINE_END_UNIT) ?? []).some((unit) => !THE_PAIR.test(unit) && new RegExp(unit).test('\r'))

/**
 * Throws where the walk cannot read an expression of a cleaning truly: it reads one unit at a time and the
 * source without its flags, so a flag that changes what is matched, two units in a row, an anchor or a look
 * around would be read as something else, and the marks that the rule means to take would stay.
 */
function readOneUnitAtATime(cleaning: Cleaning): void {
  for (const field of ['dropped', 'lineEnds', 'blanks'] as const) {
    const expression = cleaning[field]
    if (expression === undefined) continue
    const refused = (why: string): TypeError => new TypeError(`A cleaning reads one unit at a time: ${String(expression)} (${field}) ${why}.`)
    if (expression.flags.replace('g', '') !== '') throw refused('has a flag other than g')
    if (OF_A_PROPERTY.test(expression.source)) throw refused('names a property of characters, which needs the flag u')
    if (!(field === 'lineEnds' ? LINE_END_UNITS : SINGLE_UNITS).test(expression.source)) throw refused('is not single units with "|" between them')
    if (field === 'lineEnds' && saysReturnAlone(expression.source)) throw refused('ends a line at a carriage return without its line feed')
  }
}

/**
 * What a text holds where a cleaning changes it, as one expression: a unit that goes, a line end, the first half
 * of a tag mark, a line break or a tab of a single line, a blank that is not written as it stands, and two units
 * that are written as one. A plain space among words is a blank that stays, so words with one space between them
 * hold nothing: two that are written as one are a space before a blank and, where line feeds stay, a space
 * before a line feed and a line feed before a blank or a line feed.
 */
function touchedBy(cleaning: Cleaning): RegExp {
  const blanks = cleaning.blanks?.source
  const feed = cleaning.lineFeedsStay ? '\\n' : undefined
  const second = [blanks, feed].filter((source) => source !== undefined).join('|')
  return new RegExp(
    [
      cleaning.dropped?.source,
      cleaning.lineEnds?.source,
      cleaning.tagBlock ? '\\udb40' : undefined,
      cleaning.loneHalves ? LONE_HALF : undefined,
      cleaning.oneBlank ? '[\\n\\t]' : undefined,
      blanks === undefined ? undefined : `(?![ ${feed ?? ''}])(?:${blanks})`,
      blanks === undefined ? undefined : ` (?:${second})`,
      feed === undefined ? undefined : `\\n(?:${second})`,
    ]
      .filter((source) => source !== undefined)
      .join('|'),
  )
}

/**
 * A cleaning as a function of the text. A text that holds nothing that the cleaning changes is answered as it
 * is, by one search. Exported for a reader whose words have a rule of their own: its marks stay written where the
 * rule is, and the walk, the block it writes into and the rule of the tag block are these. A rule that the walk
 * cannot read truly is refused here, where the cleaner is made.
 */
export function cleanerOf(cleaning: Cleaning): (text: string) => string {
  readOneUnitAtATime(cleaning)
  const touched = touchedBy(cleaning)
  let by: Uint8Array | undefined
  return (text) => (text.search(touched) < 0 ? text : walked(text, (by ??= unitsOf(cleaning)), cleaning.loneHalves === true))
}

/**
 * A text without the marks of the tag block, the three flags kept: asked by every cleaner, so that the block is
 * written in one place.
 */
export const withoutTagMarks = cleanerOf({ tagBlock: true })

/**
 * A text without half of a pair of surrogates whose other half is not beside it: such a half is no character,
 * and a writer of XML leaves it out. A text of whole letters is answered as it is.
 */
export const withoutLoneHalves = cleanerOf({ loneHalves: true })

const AS_A_LABEL = cleanerOf({ lineEnds: LINE_ENDS, dropped: UNSAFE_TEXT, tagBlock: true })
const AS_A_LINE = cleanerOf({ lineEnds: LINE_ENDS, dropped: UNSAFE_TEXT, tagBlock: true, oneBlank: true })

/** What a repair says of a text of a file that came back from the cleaning otherwise than it went in. */
export const CLEANED_SAYS = 'contained control characters, which were removed'

/**
 * Text as a file keeps it, before it is measured: line breaks written one way, the characters with no place in
 * diagram text and the marks of the tag block taken out, and for a single line (`name`, `line`) every run of
 * line breaks and tabs made one space. Exported so that whatever lets a person type keeps what it writes inside what a file keeps: text that
 * comes back from here unchanged is never "repaired" on the way in (its length is the caller's to hold).
 */
export function cleanText(value: string, mode: 'label' | 'name' | 'line'): string {
  return mode === 'label' ? AS_A_LABEL(value) : AS_A_LINE(value)
}

/** A name that a person typed or pasted, as a file keeps a name: one line, no space at either end; empty where nothing of it is kept. */
export const nameTyped = (typed: string): string => cleanText(typed, 'name').trim()

/** A text of a file with each separator of lines or of paragraphs written as the line break that it is. */
export const withLineBreaks = cleanerOf({ lineEnds: SEPARATORS })

/** A text with every run of white space written as one space. */
export const withSingleSpaces = cleanerOf({ blanks: /\s/ })

/**
 * A vertical tab and a form feed as a blank. They are white space between two words (a slide program writes a
 * soft line break so), and the cleaning of a text takes them out, which would join the words. A text that
 * holds neither is handed back as it came, after two searches.
 */
const VERTICAL_TAB = '\u000b'
const FORM_FEED = '\u000c'
export const feedsAsBlanks = (text: string): string =>
  text.includes(VERTICAL_TAB) || text.includes(FORM_FEED) ? text.replaceAll(VERTICAL_TAB, ' ').replaceAll(FORM_FEED, ' ') : text

const AS_ONE_LINE = cleanerOf({ lineEnds: new RegExp(`${LINE_ENDS.source}|${SEPARATORS.source}`), dropped: UNSAFE_TEXT, tagBlock: true, oneBlank: true })
const WITHOUT_DIRECTION = cleanerOf({ dropped: DIRECTION_MARKS, tagBlock: true })

/**
 * A text of a file as one line: cleaned as the validator cleans a line, a separator of lines or of paragraphs
 * read as a line break, the direction marks taken out (and the tag marks once more: two halves may meet where a
 * direction mark stood), trimmed.
 */
export function oneLine(raw: string): string {
  return WITHOUT_DIRECTION(AS_ONE_LINE(raw)).trim()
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

/**
 * Every run of marks that could close a quotation to the eye: the straight, the typographic, the low and the
 * heavy double marks, the angle marks, the primes and the fullwidth marks, and apostrophes, backticks and single
 * marks, two of which side by side read as one double mark. A letter that only looks like one stays as it is:
 * the apostrophe of a name, the marks of Armenian and Hebrew, the corners of Chinese and Japanese.
 */
const MARKS = /["'`\u00ab\u00bb\u2018-\u201f\u2032-\u2037\u2039\u203a\u2057\u275b-\u2760\u276e\u276f\u2e42\u301d-\u301f\uff02\uff07\u{1f676}-\u{1f678}]+/gu

/** Words for a place between plain quotation marks: every run of marks of quotation among them becomes one apostrophe, so that they cannot close the place. */
export function insidePlainMarks(words: string): string {
  return words.replace(MARKS, "'")
}

/** The text of a JSON file as its JSON: a file saved with a byte order mark is the same file. Throws where it is no JSON. */
export function jsonOf(text: string): unknown {
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
}

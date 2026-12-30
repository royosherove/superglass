import { MONO_LINE_HEIGHT } from '../../look/mono'
import type { WordFont, WordStyle } from '../../look/brandType'
import type { LabelBox } from '../nodes/labelLayout'
import { needsSystemFont } from '../nodes/labelText'
import { fontVariant, layoutText, LINE_HEIGHT } from '../nodes/textFit'
import type { TextBlock } from '../nodes/textFit'
import { BLOCK_GAP } from './noteDocRows'
import type { NoteDocRow, NotePicture } from './noteDocRows'

/*
 * A document that is longer than its note is cut: the rows that fit, then three dots. The note keeps its size,
 * no line is laid in part and no text reaches past the foot of the note's room, nor a word past its side: a page
 * never shrinks its words, so a word that is wider than the page stands on lines of its own pieces. Pure: no
 * canvas and no scene.
 *
 * Where the font of a row draws it (`fontOf`: the font of the note, or the monospace font for a block of code),
 * the layout knows its lines and the row is cut at a whole line. A row that the system's fonts paint is as high
 * and as wide as those fonts make it, which only the painting knows: it is kept whole or left out whole, with
 * its words as they are. A picture is never drawn in part: where one has no room at its own size, all pictures of
 * the page are drawn smaller by one measure, so that each of them stands. Where the smallest that a picture is
 * drawn leaves one out too, all keep their own sizes and the dots stand where the first without room would begin.
 */

/** What stands for the words that are left out: the one character of an ellipsis, which the label font draws. */
export const DOTS = String.fromCodePoint(0x2026)
/** A tag is a title: it carries this many lines of a first line at the most. */
export const TAG_LINES = 2
/** How high a picture is at the most, in sizes of the note's text: what the look of a note gives one. */
export const PICTURE_HIGH = 12
/** The lowest that a picture is made, in sizes of the note's text, so that others have room. One that is lower at its own size keeps it. */
export const LEAST_HIGH = 3
/** The proportion of the room of a picture whose first bytes say no measure: four across to three down. */
const UNMEASURED = 4 / 3
/** What a sum of heights may be over its room and still fit. */
const SLACK = 1e-6
/** How long the first beginning of a text is that the layout is asked of. */
const FIRST_ASKED = 256
/** One letter that does not stand before the dots: white space, a mark that ends a clause, or the first half of a letter of two halves. */
const BEFORE_DOTS = /[\s.,;:\uD800-\uDBFF]/
/** The lowest line that a text stands on, in sizes of its text: words with a frame in the monospace font stand lower than others (`lineHeightOf`). */
const LOWEST_LINE = Math.min(LINE_HEIGHT, MONO_LINE_HEIGHT)
/** Where a word ends, as the layout takes it (`textFit.ts`): white space, but not the no-break space. */
const WHITE_SPACE = /[^\S\u00A0]/
const WORD = /[\S\u00A0]+/g
const LAST_WORD = /[^\S\u00A0][\S\u00A0]*$/

/** What of a note's style sets its words. */
export type PageStyle = Pick<WordStyle, 'fontSize' | 'bold' | 'italic' | 'font'>

/** One text of a page as it is laid. */
export interface LaidRow {
  row: NoteDocRow
  /** How far under the top of the page it begins. */
  top: number
  /**
   * Which row of the document this is, where it is laid whole: its drawn text says the height of that row.
   * A row that is cut, and the dots on a line of their own, are no row of the document.
   */
  whole?: number
  /** Of a picture on a page whose pictures are drawn smaller: how many times its own size, the same for each of them. */
  by?: number
}

const DOTS_ROW: NoteDocRow = { text: DOTS, scale: 1, bold: false }

/**
 * The room of a picture on a page `width` wide whose text is `fontSize` high: its own measure, a unit a pixel,
 * never wider than the page and never higher than `PICTURE_HIGH` sizes of the text, in its own proportion. Known
 * from its first bytes, so a page is laid once, before a picture has loaded; one that says no measure, or none
 * that a picture can have, has the widest room of four to three and is fitted inside it when it is drawn.
 * `by`: how many times that size the pictures of the page are drawn (`LaidRow.by`).
 */
export function pictureRoom({ measure }: NotePicture, fontSize: number, width: number, by = 1): { width: number; height: number } {
  const most = PICTURE_HIGH * fontSize
  const measured = measure !== null && measure.width >= 1 && measure.height >= 1
  const aspect = measured ? measure.width / measure.height : UNMEASURED
  const across = Math.min(width, most * aspect, measured ? measure.width : Infinity)
  const height = across / aspect
  return height > LEAST_HIGH * fontSize ? { width: across * by, height: height * by } : { width: across, height }
}

/**
 * The length of the longest beginning of `text` that `fits`. The beginnings asked double and then halve, so the
 * answer costs what fits and not what the text holds.
 */
function longestFitting(text: string, fits: (beginning: string) => boolean): number {
  let fitting = 0
  let asked = Math.min(text.length, FIRST_ASKED)
  while (fits(text.slice(0, asked))) {
    if (asked === text.length) return asked
    fitting = asked
    asked = Math.min(text.length, asked * 2)
  }
  let over = asked
  while (over - fitting > 1) {
    const middle = (fitting + over) >> 1
    if (fits(text.slice(0, middle))) fitting = middle
    else over = middle
  }
  return fitting
}

/**
 * `text` with every word that is wider than the page on lines of its own, a line a piece that fits, as a
 * browser breaks a word that has no room. A word of no more letters than the page is sizes of its text across
 * is not asked: no letter of the label font is wider than its size.
 */
function wordsWithin(text: string, layout: (text: string) => TextBlock, letters: number): string {
  const onOneLine = (piece: string): boolean => {
    const block = layout(piece)
    return block.lines === 1 && block.wideWords === 0
  }
  return text.replace(WORD, (word) => {
    if (word.length <= letters || layout(word).wideWords === 0) return word
    const pieces: string[] = []
    let rest = word
    while (rest !== '') {
      const piece = rest.slice(0, Math.max(1, longestFitting(rest, onOneLine)))
      pieces.push(piece)
      rest = rest.slice(piece.length)
    }
    return pieces.join('\n')
  })
}

/** The font that a row is set, laid and cut in: the monospace font where the row says so, else the font of the note. */
export function fontOf(row: NoteDocRow, style: PageStyle): WordFont | undefined {
  return row.mono ? 'mono' : style.font
}

/** How the words of one row are set in a page. */
interface Setting {
  /** A text as the page lays it: no word wider than the page (`wordsWithin`); as it is where the system's fonts paint the row. */
  within: (text: string) => string
  /** How high the tables of the label font say the text is as the page lays it. */
  heightOf: (text: string) => number
  /** The least height of any text that begins with this one: its lines, each the lowest that a line is. */
  lowestOf: (text: string) => number
}

function settingOf(row: NoteDocRow, style: PageStyle, width: number): Setting {
  const size = style.fontSize * row.scale
  const variant = fontVariant(row.bold || style.bold, style.italic)
  const font = fontOf(row, style)
  const layout = (text: string): TextBlock => layoutText(text, size, width, variant, font)
  const painted = needsSystemFont(row.text, font)
  const within = (text: string): string => (painted ? text : wordsWithin(text, layout, width / size))
  return { within, heightOf: (text) => layout(within(text)).height, lowestOf: (text) => layout(within(text)).lines * size * LOWEST_LINE }
}

/**
 * Where a cut at `end` may stand: at the end of a word. A cut inside a word goes back to the end of the word
 * before; a text of one word is cut where it is. A word that would stand alone after a line break of the text
 * while its line goes on, as the mark of a list item does, goes with its line.
 */
function wordEnd(text: string, end: number): number {
  if (end >= text.length) return text.length
  let at = end
  if (!WHITE_SPACE.test(text[at]) && !WHITE_SPACE.test(text[at - 1] ?? ' ')) {
    const before = text.slice(0, at).search(LAST_WORD)
    if (before > 0) at = before
  }
  const line = text.lastIndexOf('\n', at - 1) + 1
  const alone = line > 0 && text[at] !== '\n' && !WHITE_SPACE.test(text.slice(line, at).trim())
  return alone ? line - 1 : at
}

/**
 * `beginning` with the dots after it, without the end that does not stand before them (`BEFORE_DOTS`). The end
 * is walked from the last letter back, a letter a step: a long run of blanks costs its own length.
 */
export function withDots(beginning: string): string {
  let end = beginning.length
  while (end > 0 && BEFORE_DOTS.test(beginning[end - 1])) end--
  return beginning.slice(0, end) + DOTS
}

/**
 * How far a cut of `text` can reach. `most`: the longest beginning that is not `tooHigh`, found by beginnings
 * that double and halve. `reach`: that and the letters right after it that the dots take off, walked once.
 */
function reachOf(text: string, tooHigh: (text: string) => boolean): { most: number; reach: number } {
  const most = longestFitting(text, (beginning) => !tooHigh(beginning))
  let reach = most
  while (reach < text.length && BEFORE_DOTS.test(text[reach])) reach++
  return { most, reach }
}

/**
 * The longest beginning of `text` at the end of a word that `fits` with the dots after it; the dots alone where
 * no word does. `tooHigh` is true for a beginning that no text which begins with it can fit after.
 *
 * A beginning that is far too long is never laid. Most rows are cut within the first beginning that is asked;
 * where that one fits, how far a cut can reach is found before a longer one is asked (`reachOf`). A cut that
 * ends among the letters after `most` is the cut at the first of them; a beginning past `reach` holds the
 * letter that made the text too high, and does not fit. So a row that is one run of blanks costs what fits of
 * it, and the cut is the one that asking every beginning gives.
 */
function dotted(text: string, fits: (text: string) => boolean, tooHigh: (text: string) => boolean): string {
  let reached: { most: number; reach: number } | undefined
  /** `text` cut at `end` with the dots; no text where a cut so long cannot fit. */
  const cutAt = (end: number): string => {
    if (end <= FIRST_ASKED) return withDots(text.slice(0, end))
    const { most, reach } = (reached ??= reachOf(text, tooHigh))
    if (end > reach) return ''
    return withDots(text.slice(0, end > most ? most + 1 : end))
  }
  const fitsCut = (cut: string): boolean => cut !== '' && fits(cut)
  let end = wordEnd(
    text,
    longestFitting(text, (beginning) => fitsCut(cutAt(beginning.length))),
  )
  let cut = cutAt(end)
  // A shorter beginning is not always lower: in the monospace font words without a character of a frame stand
  // on higher lines than words with one (`lineHeightOf`).
  while (end > 0 && !fitsCut(cut)) {
    end = wordEnd(text, end - 1)
    cut = cutAt(end)
  }
  return cut
}

/** `row` cut to its lines that fit in `under` with the dots; null where it is a picture, the system's fonts paint it or not one line of it fits. */
function cutRow(row: NoteDocRow, style: PageStyle, width: number, under: number): NoteDocRow | null {
  if (row.picture || needsSystemFont(row.text, fontOf(row, style))) return null
  const { within, heightOf, lowestOf } = settingOf(row, style, width)
  const fits = (text: string): boolean => heightOf(text) <= under
  return fits(DOTS) ? { ...row, text: within(dotted(row.text, fits, (text) => lowestOf(text) > under)) } : null
}

/** How high the dots are on a line of their own. */
const dotsHigh = (style: PageStyle, width: number): number => settingOf(DOTS_ROW, style, width).heightOf(DOTS)

/**
 * The page with its end: `next`, the row that does not fit whole under the rows `laid`, cut to its lines that
 * fit. Where not one line of it fits, or the system's fonts paint it, it is left out whole and the dots stand
 * on a line of their own; where they have no room either, at the end of the last row that has a line for them.
 */
function ended(laid: readonly LaidRow[], next: NoteDocRow, top: number, room: LabelBox, style: PageStyle): LaidRow[] {
  const under = (at: number): number => room.maxHeight - at + SLACK
  const cut = cutRow(next, style, room.maxWidth, under(top))
  if (cut) return [...laid, { row: cut, top }]
  const kept = laid.slice()
  let at = top
  for (;;) {
    if (dotsHigh(style, room.maxWidth) <= under(at)) return [...kept, { row: DOTS_ROW, top: at }]
    const last = kept.pop()
    if (!last) return []
    const end = cutRow(last.row, style, room.maxWidth, under(last.top))
    if (end) return [...kept, { row: end, top: last.top }]
    at = last.top
  }
}

/** A row of words as the page sets it: no word wider than the page, and how high it stands. */
interface SetWords {
  row: NoteDocRow
  height: number
}

/** The words of the row at a place in the document as the page sets them; null where they are higher than `under`. */
type WordsWithin = (whole: number, under: number) => SetWords | null

/**
 * The words of `rows` in `room`, each row laid out once however often the page is laid. A row is as high as its
 * drawn text `said` it is (by its place in `rows`), or as the tables of the label font say until then: they
 * never say fewer lines than are drawn.
 */
function wordsOf(rows: readonly NoteDocRow[], room: LabelBox, style: PageStyle, said: readonly (number | undefined)[]): WordsWithin {
  const set = new Map<number, SetWords>()
  /** Rows that are higher than so much, by their places: they are not asked again for less. */
  const higherThan = new Map<number, number>()
  return (whole, under) => {
    const known = set.get(whole)
    if (known) return known.height <= under ? known : null
    if (under <= (higherThan.get(whole) ?? -Infinity)) return null
    const row = rows[whole]
    const { within, heightOf } = settingOf(row, style, room.maxWidth)
    const fits = (text: string): boolean => heightOf(text) <= under
    // A row that is far too long is asked by its beginnings, never walked whole.
    const height = said[whole] ?? (longestFitting(row.text, fits) === row.text.length ? heightOf(row.text) : Infinity)
    if (height > under) {
      higherThan.set(whole, under)
      return null
    }
    const text = within(row.text)
    const words = { row: text === row.text ? row : { ...row, text }, height }
    set.set(whole, words)
    return words
  }
}

/** The page with its pictures at their own sizes, or `by` times as large: every row whole where all fit, else the rows that fit and the dots. */
function laidPage(rows: readonly NoteDocRow[], words: WordsWithin, room: LabelBox, style: PageStyle, by?: number): LaidRow[] {
  const gap = style.fontSize * BLOCK_GAP
  const laid: LaidRow[] = []
  let top = 0
  for (const [whole, row] of rows.entries()) {
    const under = room.maxHeight - top + SLACK
    const set = row.picture ? { row, height: pictureRoom(row.picture, style.fontSize, room.maxWidth, by).height } : words(whole, under)
    if (set === null || set.height > under) return ended(laid, row, top, room, style)
    laid.push({ row: set.row, top, whole, ...(row.picture && by !== undefined && { by }) })
    top += set.height + gap
  }
  return laid
}

const sum = (heights: readonly number[]): number => heights.reduce((all, height) => all + height, 0)

/**
 * How many times their own sizes the pictures of a page are drawn so that the `last` of them, a row by its
 * place, stands whole at the foot of the room: reckoned in one walk of the rows down to it. A line is kept for
 * the dots where rows follow it. None where a picture would be lower than `LEAST_HIGH`.
 */
function smallerBy(rows: readonly NoteDocRow[], last: number, words: WordsWithin, room: LabelBox, style: PageStyle): number | undefined {
  const gap = style.fontSize * BLOCK_GAP
  const least = LEAST_HIGH * style.fontSize
  const above = rows.slice(0, last + 1)
  const own = above.flatMap(({ picture }) => (picture ? [pictureRoom(picture, style.fontSize, room.maxWidth).height] : []))
  const made = own.filter((height) => height > least)
  /** What stands at its own height whatever the measure, and the air between the rows. */
  let fixed = last * gap + sum(own.filter((height) => height <= least)) + (last < rows.length - 1 ? gap + dotsHigh(style, room.maxWidth) : 0)
  for (const [whole, { picture }] of above.entries()) {
    if (picture) continue
    const set = words(whole, room.maxHeight - fixed - made.length * least + SLACK)
    if (set === null) return undefined
    fixed += set.height
  }
  const by = (room.maxHeight - fixed) / sum(made)
  return made.length > 0 && by * Math.min(...made) >= least - SLACK ? by : undefined
}

/**
 * The rows of a document as they are laid in `room`, one under the other from its top: every row whole where
 * all fit, else the rows that fit and the dots. A row of words is as high as `wordsOf` says; a picture is as high
 * as its room (`pictureRoom`), whatever is said. A page that would leave a picture out is laid once more with
 * all its pictures smaller, where `smallerBy` finds a measure at which each stands.
 */
export function cutPage(rows: readonly NoteDocRow[], room: LabelBox, style: PageStyle, said: readonly (number | undefined)[]): LaidRow[] {
  const words = wordsOf(rows, room, style, said)
  const page = laidPage(rows, words, room, style)
  const last = rows.findLastIndex((row) => row.picture !== undefined)
  if (last < 0 || page.some(({ whole }) => whole === last)) return page
  const by = smallerBy(rows, last, words, room, style)
  return by === undefined ? page : laidPage(rows, words, room, style, by)
}

/**
 * What a tag `width` wide carries of the first line of a document: the line whole where it stands on the lines
 * of a tag, else those lines and the dots. A line that the system's fonts paint is carried whole.
 */
export function tagWords(line: string, style: PageStyle, width: number): string {
  if (needsSystemFont(line, style.font)) return line
  // A tag is as wide as its longest word: no word of it is broken.
  const variant = fontVariant(style.bold, style.italic)
  const laid = (text: string): TextBlock => layoutText(text, style.fontSize, width, variant, style.font)
  const room = laid(DOTS).height * TAG_LINES + SLACK
  const fits = (text: string): boolean => laid(text).height <= room
  const tooHigh = (text: string): boolean => laid(text).lines * style.fontSize * LOWEST_LINE > room
  return longestFitting(line, fits) === line.length ? line : dotted(line, fits, tooHigh)
}

import type { NodeStyle } from '../../model/types'
import type { LabelBox } from '../nodes/labelLayout'
import { needsSystemFont } from '../nodes/labelText'
import { fontVariant, layoutText } from '../nodes/textFit'
import type { TextBlock } from '../nodes/textFit'
import { BLOCK_GAP } from './noteDocRows'
import type { NoteDocRow, NotePicture } from './noteDocRows'

/*
 * A document that is longer than its note is cut: the rows that fit, then three dots. The note keeps its size,
 * no line is laid in part and no text reaches past the foot of the note's room, nor a word past its side: a page
 * never shrinks its words, so a word that is wider than the page stands on lines of its own pieces. Pure: no
 * canvas and no scene.
 *
 * Where the label font draws a row, the layout knows its lines and the row is cut at a whole line. A row that
 * the system's fonts paint is as high and as wide as those fonts make it, which only the painting knows: it is
 * kept whole or left out whole, with its words as they are. A picture is never drawn in part: it has its room
 * whole or is left out, and the dots stand where it would have begun.
 */

/** What stands for the words that are left out: the one character of an ellipsis, which the label font draws. */
export const DOTS = String.fromCodePoint(0x2026)
/** A tag is a title: it carries this many lines of a first line at the most. */
export const TAG_LINES = 2
/** How high a picture is at the most, in sizes of the note's text: what the look of a note gives one. */
export const PICTURE_HIGH = 12
/** The proportion of the room of a picture whose first bytes say no measure: four across to three down. */
const UNMEASURED = 4 / 3
/** What a sum of heights may be over its room and still fit. */
const SLACK = 1e-6
/** How long the first beginning of a text is that the layout is asked of. */
const FIRST_ASKED = 256
/** White space and the marks that end a clause do not stand before the dots, nor half of a letter of two halves. */
const BEFORE_DOTS = /[\s.,;:\uD800-\uDBFF]+$/
/** Where a word ends, as the layout takes it (`textFit.ts`): white space, but not the no-break space. */
const WHITE_SPACE = /[^\S\u00A0]/
const WORD = /[\S\u00A0]+/g
const LAST_WORD = /[^\S\u00A0][\S\u00A0]*$/

/** What of a note's style sets its words. */
export type PageStyle = Pick<NodeStyle, 'fontSize' | 'bold' | 'italic' | 'font'>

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
}

const DOTS_ROW: NoteDocRow = { text: DOTS, scale: 1, bold: false }

/**
 * The room of a picture on a page `width` wide whose text is `fontSize` high: its own measure, a unit a pixel,
 * never wider than the page and never higher than `PICTURE_HIGH` sizes of the text, in its own proportion. Known
 * from its first bytes, so a page is laid once, before a picture has loaded; one that says no measure, or none
 * that a picture can have, has the widest room of four to three and is fitted inside it when it is drawn.
 */
export function pictureRoom({ measure }: NotePicture, fontSize: number, width: number): { width: number; height: number } {
  const most = PICTURE_HIGH * fontSize
  const measured = measure !== null && measure.width >= 1 && measure.height >= 1
  const aspect = measured ? measure.width / measure.height : UNMEASURED
  const across = Math.min(width, most * aspect, measured ? measure.width : Infinity)
  return { width: across, height: across / aspect }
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

/** How the words of one row are set in a page. */
interface Setting {
  /** A text as the page lays it: no word wider than the page (`wordsWithin`); as it is where the system's fonts paint the row. */
  within: (text: string) => string
  /** How high the tables of the label font say the text is as the page lays it. */
  heightOf: (text: string) => number
}

function settingOf(row: NoteDocRow, style: PageStyle, width: number): Setting {
  const size = style.fontSize * row.scale
  const variant = fontVariant(row.bold || style.bold, style.italic)
  const layout = (text: string): TextBlock => layoutText(text, size, width, variant, style.font)
  const painted = needsSystemFont(row.text, style.font)
  const within = (text: string): string => (painted ? text : wordsWithin(text, layout, width / size))
  return { within, heightOf: (text) => layout(within(text)).height }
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

const withDots = (beginning: string): string => beginning.replace(BEFORE_DOTS, '') + DOTS

/** The longest beginning of `text` at the end of a word that `fits` with the dots after it; the dots alone where no word does. */
function dotted(text: string, fits: (text: string) => boolean): string {
  let end = wordEnd(
    text,
    longestFitting(text, (beginning) => fits(withDots(beginning))),
  )
  // A shorter beginning is not always lower: in the monospace font words without a character of a frame stand
  // on higher lines than words with one (`lineHeightOf`).
  while (end > 0 && !fits(withDots(text.slice(0, end)))) end = wordEnd(text, end - 1)
  return withDots(text.slice(0, end))
}

/** `row` cut to its lines that fit in `under` with the dots; null where it is a picture, the system's fonts paint it or not one line of it fits. */
function cutRow(row: NoteDocRow, style: PageStyle, width: number, under: number): NoteDocRow | null {
  if (row.picture || needsSystemFont(row.text, style.font)) return null
  const { within, heightOf } = settingOf(row, style, width)
  const fits = (text: string): boolean => heightOf(text) <= under
  return fits(DOTS) ? { ...row, text: within(dotted(row.text, fits)) } : null
}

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
    if (settingOf(DOTS_ROW, style, room.maxWidth).heightOf(DOTS) <= under(at)) return [...kept, { row: DOTS_ROW, top: at }]
    const last = kept.pop()
    if (!last) return []
    const end = cutRow(last.row, style, room.maxWidth, under(last.top))
    if (end) return [...kept, { row: end, top: last.top }]
    at = last.top
  }
}

/**
 * The rows of a document as they are laid in `room`, one under the other from its top: every row whole where
 * all fit, else the rows that fit and the dots. A row is as high as its drawn text `said` it is (by its place
 * in `rows`), or as the tables of the label font say until then: they never say fewer lines than are drawn. A
 * picture is as high as its room (`pictureRoom`), whatever is said.
 */
export function cutPage(rows: readonly NoteDocRow[], room: LabelBox, style: PageStyle, said: readonly (number | undefined)[]): LaidRow[] {
  const gap = style.fontSize * BLOCK_GAP
  const laid: LaidRow[] = []
  let top = 0
  for (const [whole, row] of rows.entries()) {
    const under = room.maxHeight - top + SLACK
    if (row.picture) {
      const { height } = pictureRoom(row.picture, style.fontSize, room.maxWidth)
      if (height > under) return ended(laid, row, top, room, style)
      laid.push({ row, top, whole })
      top += height + gap
      continue
    }
    const { within, heightOf } = settingOf(row, style, room.maxWidth)
    const fits = (text: string): boolean => heightOf(text) <= under
    // A row that is far too long is asked by its beginnings, never walked whole.
    const height = said[whole] ?? (longestFitting(row.text, fits) === row.text.length ? heightOf(row.text) : Infinity)
    if (height > under) return ended(laid, row, top, room, style)
    const text = within(row.text)
    laid.push({ row: text === row.text ? row : { ...row, text }, top, whole })
    top += height + gap
  }
  return laid
}

/**
 * What a tag `width` wide carries of the first line of a document: the line whole where it stands on the lines
 * of a tag, else those lines and the dots. A line that the system's fonts paint is carried whole.
 */
export function tagWords(line: string, style: PageStyle, width: number): string {
  if (needsSystemFont(line, style.font)) return line
  // A tag is as wide as its longest word: no word of it is broken.
  const variant = fontVariant(style.bold, style.italic)
  const heightOf = (text: string): number => layoutText(text, style.fontSize, width, variant, style.font).height
  const room = heightOf(DOTS) * TAG_LINES + SLACK
  const fits = (text: string): boolean => heightOf(text) <= room
  return longestFitting(line, fits) === line.length ? line : dotted(line, fits)
}

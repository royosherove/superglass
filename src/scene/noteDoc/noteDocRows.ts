import { MOST_PIXELS_OF_A_NOTE, tooManyPixels } from '../../art/drawnSize'
import { brokenAddress } from '../../art/imageText'
import { neighbours, wordsOf, wordsOfRuns } from '../../model/explanation'
import { linkOf, linkWords, pictureOf } from '../../model/explanationRead'
import { headingScale } from '../../model/noteDoc'
import { measureOf } from '../../model/pictureMeasure'
import type { Measure } from '../../model/pictureMeasure'
import type { WordFont } from '../../look/brandType'
import type { ExplanationBlock, ExplanationRun } from '../../model/types'
import { PICTURE_MISSING, PICTURE_TOO_LARGE } from '../../art/notHandedSays'
import { NAME_EDGE } from '../names/nameRules'
import { displayText } from '../nodes/labelText'

/*
 * A sticky note that is a small document, as rows to draw: one row a block, each one text or one picture. Pure:
 * no canvas and no scene. Nothing here reads marks: the blocks come from the one reader, and a row holds words,
 * or a picture that the note itself holds.
 */

/** The air between two blocks, as a multiple of the note's text size. */
export const BLOCK_GAP = 0.5
/**
 * Under this height on screen, in pixels, a line of the note's own text is a hairline that says nothing: a page
 * seen that small is thin, and draws its first block alone.
 */
export const PAGE_FLOOR = 4
/**
 * A page that holds pictures gives them back only a margin past each edge at which it loads them, so that a page
 * which crosses an edge and comes back hands nothing to the browser a second time. Under this height on screen,
 * in pixels, of a line of the note's own text it gives them back: a quarter under the floor at which it is thin.
 */
export const PICTURES_FLOOR = PAGE_FLOOR * 0.75
/** A page that holds pictures counts as in sight while its room, reaching this many times as far, may be seen. */
export const SIGHT_MARGIN = 1.5
/** What stands before an item of a list that is not numbered. */
const DOT = '•'
/**
 * How large code is set among words of the label font, in sizes of those words: the monospace font draws its
 * letters larger than the label font.
 */
export const CODE_SCALE = 0.9
/** A tab in a block of code goes to the next column that is a multiple of this, as the look of the editor sets it. */
const TAB_STOP = 4

/** A picture of a note as the stage may draw it. */
export interface NotePicture {
  /** The embedded picture: one that the rule of a note's picture passes and whose first bytes say no more pixels than a note draws. */
  src: string
  /** Its measure in its own pixels, where its first bytes say one: the page gives it its room before it is loaded. */
  measure: Measure | null
}

/** One block of a note's document as it is drawn: one text, or one picture. */
export interface NoteDocRow {
  /** The words, without marks; the items of a list one a line. Of a picture: what it is as words. */
  text: string
  /** The size of the text as a multiple of the note's own text size. */
  scale: number
  /** Set in the bold cut, whatever the note's own. */
  bold: boolean
  /** The words by their runs, where one of them is strong, slanted or code: together they say `text`. */
  runs?: readonly ExplanationRun[]
  /** The row is this picture, drawn whole in a room of its own. */
  picture?: NotePicture
  /** The row is set, laid and cut in the monospace font, whatever the font of the note: a block of code. */
  mono?: true
  /** What a tag says of the row where that is not its first line: the line in the font of the note. */
  tagLine?: string
}

/** The words of a line by their runs. A link is never pressed on the stage: it is its words, and after them where it leads (`linkWords`). */
function said(runs: readonly ExplanationRun[]): ExplanationRun[] {
  return neighbours(runs, 'link').flatMap((linked) => {
    const link = linked[0].link === undefined ? null : linkOf(linked[0].link)
    if (!link) return linked
    const shown = linkWords(wordsOfRuns(linked), link)
    return shown.host === null ? [{ text: shown.words }] : [...linked, { text: ` (${shown.host})` }]
  })
}

/** The items of a list one a line, each after its number or its dot. */
function listed(items: readonly (readonly ExplanationRun[])[], ordered: boolean): ExplanationRun[] {
  return items.flatMap((item, index) => [{ text: `${index === 0 ? '' : '\n'}${ordered ? `${index + 1}.` : DOT} ` }, ...said(item)])
}

const isMarked = (run: ExplanationRun): boolean => run.strong === true || run.em === true || run.code === true

/** A row of these runs: its words, and the runs themselves where one of them is marked. */
function rowOfRuns(runs: readonly ExplanationRun[], scale: number, bold: boolean): NoteDocRow {
  const row = { text: wordsOfRuns(runs), scale, bold }
  return runs.some(isMarked) ? { ...row, runs } : row
}

/**
 * The picture of a block as the stage may be handed it, or why it is not handed it. Only a picture that is
 * embedded in the note (`pictureOf`: one of four kinds told by its first bytes, never an address of a server and
 * never an SVG picture), that breaks no bound of an image (`brokenAddress`) and whose first bytes say no more
 * pixels than a note draws; any other is missing, or too large to draw. Asked here, where the rows are made:
 * nothing is ever fetched for a note, and the browser is not handed a picture that is not drawn.
 */
function drawnPicture(src: string | undefined): NotePicture | string {
  const embedded = pictureOf(src)
  if (embedded === null) return PICTURE_MISSING
  const broken = brokenAddress(embedded)
  const measure = measureOf(embedded)
  if (broken === 'too-many-pixels' || (measure !== null && tooManyPixels(measure, MOST_PIXELS_OF_A_NOTE))) return PICTURE_TOO_LARGE
  return broken === null ? { src: embedded, measure } : PICTURE_MISSING
}

/** The row of a picture: the picture, or, where the stage is not handed it, its place: what it showed and why it is not there. */
function pictureRow(block: Extract<ExplanationBlock, { block: 'picture' }>): NoteDocRow {
  const picture = drawnPicture(block.src)
  if (typeof picture !== 'string') return { text: wordsOf([block]), scale: 1, bold: false, picture }
  return rowOfRuns(block.alt === '' ? [{ text: picture }] : [{ text: block.alt, strong: true }, { text: ` ${picture}` }], 1, false)
}

function rowOf(block: Exclude<ExplanationBlock, { block: 'code' | 'video' }>): NoteDocRow {
  switch (block.block) {
    case 'heading':
      return rowOfRuns(said(block.runs), headingScale(block.level), true)
    case 'list':
      return rowOfRuns(listed(block.items, block.ordered), 1, false)
    case 'picture':
      return pictureRow(block)
    case 'text':
      return rowOfRuns(said(block.runs), 1, false)
  }
}

/** `row` as a label is drawn in `font` (`displayText`); no row where it has no words to draw. */
function drawnRow(row: NoteDocRow, font?: WordFont): NoteDocRow[] {
  const text = displayText(row.text, font)
  if (text === '') return []
  if (text === row.text) return [row]
  // Words that are drawn otherwise than they were read no longer stand run by run: such a row is one text.
  return [{ text, scale: row.scale, bold: row.bold, ...(row.picture && { picture: row.picture }) }]
}

/**
 * The lines of a block of code with every tab as the blanks that reach its next stop, counted in letters from
 * the start of its line: one to four blanks, so the lines are at the most four times as long as the block.
 */
function atTabStops(code: string): string {
  let lines = ''
  let column = 0
  for (const letter of code) {
    const blanks = letter === '\t' ? TAB_STOP - (column % TAB_STOP) : 0
    lines += blanks > 0 ? ' '.repeat(blanks) : letter
    column = letter === '\n' ? 0 : column + Math.max(blanks, 1)
  }
  return lines
}

const firstLine = (text: string): string => text.split('\n', 1)[0]

/**
 * The row of a block of code: one text with no runs, its lines as a label in the monospace font is drawn, so
 * the blanks before a line and every run of blanks stand as columns. Among words of the label font it is set at
 * the size of code inside a line; in a note of the monospace font at the size of the note. A tag says its first
 * line in the font of the note, as it says every first line.
 */
function codeRow(code: string, font?: WordFont): NoteDocRow[] {
  const lines = atTabStops(code)
  const text = displayText(lines, 'mono')
  if (text === '') return []
  const row: NoteDocRow = { text, scale: font === 'mono' ? 1 : CODE_SCALE, bold: false, mono: true }
  const tagLine = firstLine(displayText(lines, font))
  return [tagLine === firstLine(text) ? row : { ...row, tagLine }]
}

/** The rows of a note's blocks, each as a label is drawn in `font`, a block of code in the monospace font; a block with no words to draw has no row. */
export function noteDocRows(blocks: readonly ExplanationBlock[], font?: WordFont): NoteDocRow[] {
  // A note holds no video: its reader reads none.
  return blocks.flatMap((block) => (block.block === 'code' ? codeRow(block.text, font) : block.block === 'video' ? [] : drawnRow(rowOf(block), font)))
}

/** What a tag carries of the document where names stand up: its first line of words, or what its first picture is where it has no words. */
export function firstLineOf(rows: readonly NoteDocRow[]): string {
  const row = rows.find((one) => one.picture === undefined) ?? rows[0]
  return row === undefined ? '' : (row.tagLine ?? firstLine(row.text))
}

/**
 * True for a page whose lines are seen `own` pixels high and too small to say anything. A page that `was` thin
 * is whole again only a little over the floor, and a whole one thin only a little under it (the margin of a
 * shape's name, `NAME_EDGE`): at the floor it does not flicker.
 */
export function pageIsThin(own: number, was: boolean): boolean {
  return own < (was ? PAGE_FLOOR + NAME_EDGE : PAGE_FLOOR - NAME_EDGE)
}

import { neighbours, wordsOf, wordsOfRuns } from '../../model/explanation'
import { linkOf, linkWords } from '../../model/explanationRead'
import { headingScale } from '../../model/noteDoc'
import type { ExplanationBlock, ExplanationRun, ShapeFont } from '../../model/types'
import { NAME_EDGE } from '../names/nameRules'
import { displayText } from '../nodes/labelText'

/*
 * A sticky note that is a small document, as rows to draw: one row a block, each one text. Pure: no canvas and
 * no scene. Nothing here reads marks: the blocks come from the one reader, and a row holds words alone.
 */

/** The air between two blocks, as a multiple of the note's text size. */
export const BLOCK_GAP = 0.5
/**
 * Under this height on screen, in pixels, a line of the note's own text is a hairline that says nothing: a page
 * seen that small is thin, and draws its first block alone.
 */
export const PAGE_FLOOR = 4
/** What stands before an item of a list that is not numbered. */
const DOT = '•'

/** One block of a note's document as it is drawn: one text. */
export interface NoteDocRow {
  /** The words, without marks; the items of a list one a line. */
  text: string
  /** The size of the text as a multiple of the note's own text size. */
  scale: number
  /** Set in the bold cut, whatever the note's own. */
  bold: boolean
  /** The words by their runs, where one of them is strong, slanted or code: together they say `text`. */
  runs?: readonly ExplanationRun[]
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

function rowOf(block: ExplanationBlock): NoteDocRow {
  switch (block.block) {
    case 'heading':
      return rowOfRuns(said(block.runs), headingScale(block.level), true)
    case 'list':
      return rowOfRuns(listed(block.items, block.ordered), 1, false)
    case 'picture':
      // A picture is words here: nothing of a note is fetched or drawn from an address.
      return { text: wordsOf([block]), scale: 1, bold: false }
    case 'text':
      return rowOfRuns(said(block.runs), 1, false)
  }
}

/** The rows of a note's blocks, each as a label is drawn in `font` (`displayText`); a block with no words to draw has no row. */
export function noteDocRows(blocks: readonly ExplanationBlock[], font?: ShapeFont): NoteDocRow[] {
  return blocks.map(rowOf).flatMap((row) => {
    const text = displayText(row.text, font)
    if (text === '') return []
    // Words that are drawn otherwise than they were read no longer stand run by run: such a row is one text.
    return [text === row.text ? row : { text, scale: row.scale, bold: row.bold }]
  })
}

/** What a tag carries of the document where names stand up: its first line. */
export function firstLineOf(rows: readonly NoteDocRow[]): string {
  return rows[0]?.text.split('\n')[0] ?? ''
}

/**
 * True for a page whose lines are seen `own` pixels high and too small to say anything. A page that `was` thin
 * is whole again only a little over the floor, and a whole one thin only a little under it (the margin of a
 * shape's name, `NAME_EDGE`): at the floor it does not flicker.
 */
export function pageIsThin(own: number, was: boolean): boolean {
  return own < (was ? PAGE_FLOOR + NAME_EDGE : PAGE_FLOOR - NAME_EDGE)
}

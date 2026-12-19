import { neighbours, wordsOf, wordsOfRuns } from '../../model/explanation'
import { linkOf, linkWords } from '../../model/explanationRead'
import type { ExplanationBlock, ExplanationRun, ShapeFont } from '../../model/types'
import { NAME_EDGE } from '../names/nameRules'
import { displayText } from '../nodes/labelText'

/*
 * A sticky note that is a small document, as rows to draw: one row a block, each one text. Pure: no canvas and
 * no scene. Nothing here reads marks: the blocks come from the one reader, and a row holds words alone.
 */

/** How much larger than the note's own text a heading is set. */
export const HEADING_SCALE = 1.3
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
}

/** The words of a line. A link is never pressed on the stage: it is its words, and after them where it leads (`linkWords`). */
function words(runs: readonly ExplanationRun[]): string {
  return neighbours(runs, 'link')
    .map((linked) => {
      const said = wordsOfRuns(linked)
      const link = linked[0].link === undefined ? null : linkOf(linked[0].link)
      if (!link) return said
      const shown = linkWords(said, link)
      return shown.host === null ? shown.words : `${shown.words} (${shown.host})`
    })
    .join('')
}

function rowOf(block: ExplanationBlock): NoteDocRow {
  switch (block.block) {
    case 'heading':
      return { text: words(block.runs), scale: HEADING_SCALE, bold: true }
    case 'list':
      return { text: block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : DOT} ${words(item)}`).join('\n'), scale: 1, bold: false }
    case 'picture':
      // A picture is words here: nothing of a note is fetched or drawn from an address.
      return { text: wordsOf([block]), scale: 1, bold: false }
    case 'text':
      return { text: words(block.runs), scale: 1, bold: false }
  }
}

/** The rows of a note's blocks, each as a label is drawn in `font` (`displayText`); a block with no words to draw has no row. */
export function noteDocRows(blocks: readonly ExplanationBlock[], font?: ShapeFont): NoteDocRow[] {
  return blocks.map(rowOf).flatMap((row) => {
    const text = displayText(row.text, font)
    return text === '' ? [] : [{ ...row, text }]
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

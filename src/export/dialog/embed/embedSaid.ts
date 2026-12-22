import { BLOCK_BOUND } from '../../../embed/block/blockForm'
import type { BlockOptions } from '../../../embed/block/blockOptions'
import { makeBlock } from '../../../embed/block/makeBlock'
import { overTheBound } from '../../../embed/viewer/stillBound'
import { isPicture } from '../../../files/kinds'
import { usedFiles } from '../../../files/refs'
import { entryOf } from '../../../files/table'
import { sizeWords } from '../../../files/words'
import { flattenToRoot } from '../../../model/diagrams'
import { homeLoopsOf } from '../../../model/homeLoop'
import type { ArchDocument } from '../../../model/types'
import { serializeDocument } from '../../../model/validate'

/**
 * The block that shows a diagram in a page of a person's own, as the panel of the Export window holds it. Pure:
 * the three texts of the one maker (src/embed/block), or why there is none, and the lines that stand only when
 * they hold. No sentence holds a word of the drawing: counts and sizes alone. The words that stand always are
 * embedWords.ts.
 */

/** The length of a block from which a line says that a page with it opens slower: 256 KB. */
export const HEAVY_FROM = 256 * 1024

/**
 * The most letters of the div that the field draws. A block may be megabytes, and a text of that length laid
 * out as wrapped lines holds the window still; 4,000 letters are some forty lines of the field, enough to know
 * the block by its first and its last lines.
 */
export const FIELD_SHOWS = 4000

/** A block in hand: the three texts of the maker with the length of its attribute, and the lines that hold for it. */
export interface EmbedMade {
  block: string
  div: string
  scriptLine: string
  length: number
  lines: string[]
  /** The diagram is past what the embedded viewer draws: a page with the block shows a sentence in its place. */
  pastViewer: boolean
}

/** No block: the sentence that says why and what is lighter. */
export interface EmbedRefused {
  refused: string
}

const heavySaid = (length: number): string => `This block is ${sizeWords(length)}: a page with it opens slower.`

function tooLongSaid(length: string): string {
  return `This diagram makes a block of ${length}, and a block holds ${sizeWords(BLOCK_BOUND)} at the most. Export a picture instead.`
}

/** The length of a block that the maker refused, as a size that never reads like the bound it is past. */
function pastTheBound(length: number): string {
  const [size, most] = [sizeWords(length), sizeWords(BLOCK_BOUND)]
  return size === most ? `a little more than ${most}` : size
}

/** What the drawing shows of files whose bytes are not in it, by the name of each kind: the block holds what the drawing holds, so their entries without the bytes. */
function shownFromOutside(doc: ArchDocument): Array<[count: number, name: string]> {
  const outside = [...usedFiles(doc)].flatMap((id) => entryOf(doc, id) ?? []).filter((file) => file.data === undefined)
  const kinds: Array<[number, string]> = [
    [outside.filter((file) => isPicture(file.type)).length, 'picture'],
    [outside.filter((file) => file.solid !== undefined).length, '3D model'],
  ]
  return kinds.filter(([count]) => count > 0)
}

function outsideSaid(kinds: Array<[count: number, name: string]>): string {
  const named = kinds.map(([count, name]) => `${count} ${name}${count === 1 ? '' : 's'}`)
  const one = kinds.length === 1 && kinds[0][0] === 1
  const [are, places] = one ? ['is', 'its place'] : ['are', 'their places']
  const without = kinds.length > 1 ? 'them' : `the ${named[0].slice(named[0].indexOf(' ') + 1)}`
  return `${named.join(' and ')} that this diagram shows ${are} stored outside the diagram and ${are} not in the block: the embedded diagram shows ${places} without ${without}.`
}

/**
 * The block of a document: the whole document as its file holds it, with its main diagram on top whichever
 * diagram is open, written on one line and handed to the maker with the options that the panel sets. The text on
 * one line is what is held against the bound of a block: where it alone is longer, the maker is not asked, for a
 * block holds that text and more. Whether the viewer draws the diagram is asked as its frame asks: of the main
 * diagram, with the loops that are drawn.
 */
export function embedSaid(doc: ArchDocument, options: BlockOptions = {}): EmbedMade | EmbedRefused {
  const whole = flattenToRoot(doc)
  const written = serializeDocument(whole, { compact: true })
  if (written.length > BLOCK_BOUND) return { refused: tooLongSaid(`more than ${sizeWords(written.length)}`) }
  const made = makeBlock(JSON.parse(written) as object, options)
  if ('refused' in made) return { refused: tooLongSaid(pastTheBound(made.length)) }
  const outside = shownFromOutside(whole)
  const lines = [...(made.length >= HEAVY_FROM ? [heavySaid(made.length)] : []), ...(outside.length > 0 ? [outsideSaid(outside)] : [])]
  return { block: made.block, div: made.div, scriptLine: made.scriptLine, length: made.length, lines, pastViewer: overTheBound(whole, homeLoopsOf(whole).length) }
}

/** What the field draws of a div: all of it, or its head and its foot with one line between that says what is not drawn. */
export type FieldShown = { whole: string } | { head: string; between: string; foot: string }

export function fieldOf(div: string): FieldShown {
  if (div.length <= FIELD_SHOWS) return { whole: div }
  const half = FIELD_SHOWS / 2
  const left = div.length - FIELD_SHOWS
  const letters = left === 1 ? '1 letter in the middle is' : `${left.toLocaleString('en-US')} letters in the middle are`
  return { head: div.slice(0, half), between: `${letters} not shown here. The buttons copy the whole block.`, foot: div.slice(div.length - half) }
}

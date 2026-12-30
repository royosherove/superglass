import { isPicture } from '../../files/kinds'
import { usedFiles } from '../../files/refs'
import { entryOf } from '../../files/table'
import { lettersOfText } from '../../look/brandFiles'
import { brandTypeOf } from '../../look/brandType'
import type { BrandFiles } from '../../look/brandFiles'
import { sizeWords } from '../../files/words'
import { flattenToRoot } from '../../model/diagrams'
import { homeLoopsOf } from '../../model/homeLoop'
import type { ArchDocument } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { NAME } from '../../name.mjs'
import { overTheBound } from '../viewer/stillBound'
import { VIEWER_BASE } from './blockAddress.mjs'
import { BLOCK_BOUND } from './blockForm'
import type { BlockOptions } from './blockOptions'
import { makeBlock } from './makeBlock'
import { VIEWER_NOT_YET } from './viewerNotYet'

/**
 * What is said of the block that shows a diagram in a page of a person's own, by whoever hands the block out:
 * the Export window and a tool of an agent say the same of the same drawing. Pure: the three texts of the one
 * maker, or why there is none, and the lines that stand only when they hold. No sentence holds a word of the
 * drawing: counts and sizes alone.
 */

/**
 * The words on a block that stand whatever the drawing, as the Export window shows them: what a page with it
 * loads, what it shows until the viewer is published, what it holds, what a page shows where the diagram is past
 * what the viewer draws, and the names of the row and of the button there that copy a block, for whoever sends
 * a person to them.
 */
export const BLOCK_SAID = {
  row: 'Embed in HTML',
  copyBlock: 'Copy the block',
  loads: `A page with this block needs the internet: it loads the ${NAME.display} viewer from ${new URL(VIEWER_BASE).host} when it opens.`,
  notYet: VIEWER_NOT_YET,
  holds: 'The block holds the whole diagram, also what the page does not show at first (hidden layers, notes, decisions, kept runs and the files of a factory folder it was made from): whoever can read the page can read all of it.',
  pastViewer: 'This diagram is too large for the embedded viewer: a page with this block shows a sentence in place of the diagram.',
} as const

/**
 * What whoever hands a block out says of a viewer that is not published: the sentence, and nothing once it is.
 * It is a state of the product and not of the drawing, so it is no line of `embedSaid`: the Export window says
 * it at the head of its panel, the command line in a note and the tool of an agent in its answer.
 */
export function notYetSaid(published: boolean): string | undefined {
  return published ? undefined : BLOCK_SAID.notYet
}

/** The length of a block from which a line says that a page with it opens slower: 256 KB. */
export const HEAVY_FROM = 256 * 1024

/** A block in hand: the three texts of the maker with the length of its attribute, and the lines that hold for it. */
export interface EmbedMade {
  /** The name of the document, which a page of the block is named after. */
  name: string
  block: string
  div: string
  scriptLine: string
  length: number
  lines: string[]
  /** The line of a heavy block, where the block is one: the first of `lines` then. */
  note?: string
  /** What is said of the font of the diagram's brand, where it has one. */
  font?: string
  /** How many pictures and how many 3D models the diagram shows whose bytes are not in it, and so not in the block. */
  picturesOutside: number
  modelsOutside: number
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

/** How many files of each kind the drawing shows whose bytes are not in it: the block holds what the drawing holds, so their entries without the bytes. */
function shownFromOutside(doc: ArchDocument): { pictures: number; models: number } {
  const outside = [...usedFiles(doc)].flatMap((id) => entryOf(doc, id) ?? []).filter((file) => file.data === undefined)
  return { pictures: outside.filter((file) => isPicture(file.type)).length, models: outside.filter((file) => file.solid !== undefined).length }
}

function outsideSaid(kinds: Array<[count: number, name: string]>): string {
  const named = kinds.map(([count, name]) => `${count} ${name}${count === 1 ? '' : 's'}`)
  const one = kinds.length === 1 && kinds[0][0] === 1
  const [are, places] = one ? ['is', 'its place'] : ['are', 'their places']
  const without = kinds.length > 1 ? 'them' : `the ${named[0].slice(named[0].indexOf(' ') + 1)}`
  return `${named.join(' and ')} that this diagram shows ${are} stored outside the diagram and ${are} not in the block: the embedded diagram shows ${places} without ${without}.`
}

/** What is said of the font of the drawing's brand; nothing where it has none, and where nobody was asked for it. */
export function fontOfBlockSaid(doc: Pick<ArchDocument, 'settings'>, files: BrandFiles | null | undefined): string | undefined {
  if (files === undefined || !brandTypeOf(doc.settings)) return undefined
  return files ? "The block holds the letters of the brand's font that the diagram uses." : "The font of the brand is not here, or may not be put into files: the words of the block are in the usual font."
}

/**
 * The block of a document: the whole document as its file holds it, with its main diagram on top whichever
 * diagram is open, written on one line and handed to the maker with the options that are set. The text on one
 * line is what is held against the bound of a block: where it alone is longer, the maker is not asked, for a
 * block holds that text and more. Whether the viewer draws the diagram is asked as its frame asks: of the main
 * diagram, with the loops that are drawn. `files`: the font of the drawing's brand (`brandFilesOf` of
 * src/look/brandFiles.ts); the block then brings the letters that the drawing holds.
 * null: whoever has the fonts was asked and has it not. Absent: nobody was asked yet, and nothing is said of it.
 */
export function embedSaid(doc: ArchDocument, options: BlockOptions = {}, files?: BrandFiles | null): EmbedMade | EmbedRefused {
  const whole = flattenToRoot(doc)
  const written = serializeDocument(whole, { compact: true })
  if (written.length > BLOCK_BOUND) return { refused: tooLongSaid(`more than ${sizeWords(written.length)}`) }
  const read = JSON.parse(written) as object
  const made = files ? makeBlock(read, options, lettersOfText(files, written)) : makeBlock(read, options)
  if ('refused' in made) return { refused: tooLongSaid(pastTheBound(made.length)) }
  const { pictures, models } = shownFromOutside(whole)
  const outside = ([[pictures, 'picture'], [models, '3D model']] as Array<[number, string]>).filter(([count]) => count > 0)
  const note = made.length >= HEAVY_FROM ? heavySaid(made.length) : undefined
  const font = fontOfBlockSaid(doc, files)
  const lines = [...(note === undefined ? [] : [note]), ...(font === undefined ? [] : [font]), ...(outside.length > 0 ? [outsideSaid(outside)] : [])]
  return {
    name: whole.name,
    block: made.block,
    div: made.div,
    scriptLine: made.scriptLine,
    length: made.length,
    lines,
    ...(note === undefined ? {} : { note }),
    ...(font === undefined ? {} : { font }),
    picturesOutside: pictures,
    modelsOutside: models,
    pastViewer: overTheBound(whole, homeLoopsOf(whole).length),
  }
}

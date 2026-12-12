import { byOrderThenId } from '../extend/packs/card'
import type { CardShape, PackCard } from '../extend/packs/card'
import { inMarks } from '../extend/format'
import { counted } from '../extend/packs/leftSays'
import { NO_MANIFEST, seenLine } from '../extend/packs/manifest'
import { NAME } from '../name.mjs'

/**
 * The page of a pack that a person made: its README as Markdown, made from what the pack's own files say, so
 * that the page cannot say something else than the pack.
 *
 * Every text of the pack is a stranger's: each goes through `plain`, so none of it is read as Markdown or HTML
 * and no web address in it becomes a link (a mail address keeps a backslash before its sign, and GitHub still
 * links it to that same address). What the pack says about itself stands as a quotation, and what it says of
 * its author, version and license stands in quotation marks, so that none of it reads as the app's own words.
 *
 * Pure: it reads no folder and no clock. The same pack gives the same page, byte for byte.
 */

/** A shape of the pack as its row of the page says it. */
export interface PageShape extends CardShape {
  hint: string
  /** Whether the pack brings a picture of its own for the shape. */
  picture: boolean
}

/** What the page says beyond the pack's files: whoever looked at the folder hands it in. */
export interface PageExtra {
  /** The name of the file of the example drawing, where the pack's folder holds one. */
  example?: string
}

/** The signs that Markdown or HTML reads as more than a letter, wherever they stand in a line. */
const READ_AS_MORE = /[\\`*_[\]<>|&#~]/g

/** What makes a link of a word that stands in no brackets: the colon of an address, the dot after www and the sign of a mail address. */
const BECOMES_A_LINK = /:(?=\/\/)|(?<=www)\.|@/gi

/** What makes a list or a rule of a line that begins with it: a dash or a plus, or a number with a dot or a bracket and then a blank or nothing. */
const BEGINS_A_LIST = /^(?:(?=[-+])|\d+(?=[.)](?: |$)))/

/** A text of the pack as one line of plain words: a backslash stands before each sign that would be read as more than a letter. */
function plain(text: string): string {
  return seenLine(text).replace(READ_AS_MORE, '\\$&').replace(BECOMES_A_LINK, '\\$&').replace(BEGINS_A_LIST, '$&\\')
}

const quoted = (words: string): string => `> ${plain(words)}`

const section = (title: string, words: string | undefined): string[] => (words ? [`## ${title}`, quoted(words)] : [])

/** What the pack says of itself and how much it brings, on one line; what it does not say is left out. */
function facts(card: PackCard): string[] {
  const says = [
    ...(card.author ? [`its author is ${plain(inMarks(card.author))}`] : []),
    ...(card.release ? [`its version is ${plain(inMarks(card.release))}`] : []),
    ...(card.license ? [`its license is ${plain(inMarks(card.license))}`] : []),
  ]
  return [...(says.length > 0 ? [`The pack says ${says.join(', ')}.`] : []), `${counted(card.shapes, 'shape')}${card.icons > 0 ? ` and ${counted(card.icons, 'picture')}` : ''}.`]
}

const row = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`

function table(shapes: readonly PageShape[]): string {
  return [
    row(['Shape', 'Id', 'What it is for', 'Drawn as']),
    row(['---', '---', '---', '---']),
    ...shapes.toSorted(byOrderThenId).map((shape) => row([plain(shape.name), plain(shape.id), plain(shape.hint), shape.picture ? 'Its own picture' : 'An outline'])),
  ].join('\n')
}

/** The page of a pack: its card, its shapes that were taken, and what the caller saw in its folder. */
export function copiedPackPage(card: PackCard, shapes: readonly PageShape[], extra: PageExtra): string {
  const parts = [
    `# ${plain(card.name)}`,
    // Of a folder with no small file the card has the app's own words where a pack's would stand: the page says the pack's alone.
    ...(card.about === NO_MANIFEST || !card.about ? [] : [quoted(card.about)]),
    ...section('When to use it', card.use),
    ...section('How the shapes go together', card.together),
    ...facts(card),
    ...(shapes.length > 0 ? ['## Shapes', table(shapes)] : []),
    ...(extra.example ? ['## Example', `This folder holds ${plain(extra.example)}. Open it in ${NAME.display} with File > Open diagram.`] : []),
  ]
  return `${parts.join('\n\n')}\n`
}

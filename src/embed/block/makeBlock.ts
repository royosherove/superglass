import type { SubDiagram } from '../../model/types'
import { VIEWER_ADDRESS } from './blockAddress.mjs'
import { FONTS_KEY } from './blockFonts'
import type { BlockFonts } from './blockFonts'
import { BLOCK_ATTRIBUTE, BLOCK_BOUND, BLOCK_CLASS, DIAGRAM_KEY } from './blockForm'
import { optionsSet } from './blockOptions'
import type { BlockOptions } from './blockOptions'
import { asciiJson, sentenceOf } from './blockText'

/** The script line of every block: it names the viewer, and is the same for every diagram. It is async: the page goes on being read while the viewer comes. */
export const SCRIPT_LINE = `<script async src="${VIEWER_ADDRESS}"></script>`

/** A block as text: whole, and its two parts apart. `length` is the length of the attribute's text, which is what the bound is held against. */
export interface BlockMade {
  block: string
  div: string
  scriptLine: string
  length: number
}

/** Why no block was made: the attribute would be longer than a block may be. */
export interface BlockRefused {
  refused: 'too long'
  length: number
  bound: number
}

/** What a diagram inside a shape remembers of the diagram of the workspace that it was copied from. */
const COPY_NOTE: ReadonlySet<string> = new Set(['copyOf', 'copyPhase', 'copyLevel', 'copyPrint', 'copyLive'] satisfies Array<keyof SubDiagram>)

/** The diagram without those notes: a page is in no workspace, and they name files, phases and things that it does not show. */
function withoutCopyNotes(whole: object): object {
  const { diagrams } = whole as { diagrams?: unknown }
  if (typeof diagrams !== 'object' || diagrams === null) return whole
  const inside = Object.entries(diagrams).map(([id, one]): [string, unknown] => [id, typeof one === 'object' && one !== null ? Object.fromEntries(Object.entries(one).filter(([key]) => !COPY_NOTE.has(key))) : one])
  return { ...whole, diagrams: Object.fromEntries(inside) }
}

/**
 * The block of a diagram: the element that holds the diagram, as a diagram's file holds it, with the options
 * that are set, then the script line. The attribute is one JSON object in single quotation marks and plain
 * ASCII, and the element's own text is one sentence with the diagram's name, so the block is plain ASCII whole
 * and nothing in the diagram can end the attribute or the element or begin another, nor be read by a shell or
 * a template that the block passes through on its way into a page. An option that is not set, or that the
 * table of options does not know, is not written. `fonts`: the letters of the font of the diagram's brand (./blockFonts.ts).
 */
export function makeBlock(whole: object, options: BlockOptions = {}, fonts?: BlockFonts): BlockMade | BlockRefused {
  const diagram = withoutCopyNotes(whole)
  const attribute = asciiJson({ [DIAGRAM_KEY]: diagram, ...optionsSet(options), ...(fonts && { [FONTS_KEY]: fonts }) })
  if (attribute.length > BLOCK_BOUND) return { refused: 'too long', length: attribute.length, bound: BLOCK_BOUND }
  const div = `<div class="${BLOCK_CLASS.written}" ${BLOCK_ATTRIBUTE.written}='${attribute}'>${sentenceOf(diagram)}</div>`
  return { block: `${div}\n${SCRIPT_LINE}`, div, scriptLine: SCRIPT_LINE, length: attribute.length }
}

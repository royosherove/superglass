import { linkLine, placeOfLink } from '../../model/linkedDiagram'
import type { WorkspaceNames } from '../../model/linkedDiagram'
import type { NodeItem } from '../../model/types'
import { displayText } from '../nodes/labelText'
import { nameBlock, wordsOnTwoLines } from './nameRules'
import type { NameAsk } from './nameRules'

/** The most letters of what a readable name says of a link, the "…" of a longer one among them. */
export const LINK_LINE_MOST = 28

/**
 * What a Diagram shape that has a link says of it under its readable name: the linked diagram's name, a web
 * address's host, or that the link leads nowhere. It is read where the name under the shape reads it
 * (`linkLine`). The words are a stranger's, so they are one line of a bounded length: cleaned as a shape's name
 * is (`displayText`), every run of white space one space, and cut at `LINK_LINE_MOST` letters. A host keeps its
 * end, which says whose it is; anything else keeps its beginning. Null for a shape with no link.
 */
export function linkSaid(node: Pick<NodeItem, 'concept' | 'linkedDiagram'>, names: WorkspaceNames): string | null {
  if (node.linkedDiagram === undefined) return null
  const said = displayText(linkLine(node, names) ?? '').replace(/\s+/g, ' ')
  if (said === '') return null
  const letters = Array.from(said)
  if (letters.length <= LINK_LINE_MOST) return said
  const kept = LINK_LINE_MOST - 1
  return placeOfLink(node.linkedDiagram).kind === 'address' ? `…${letters.slice(-kept).join('')}` : `${letters.slice(0, kept).join('').trimEnd()}…`
}

/** Lines of a name and the block they take on the stage (`nameBlock`). */
export interface NameLines {
  lines: string[]
  width: number
  height: number
}

/**
 * The two blocks a readable name is asked by: the one it stands by where it can, and the one the rules try
 * where the first finds no free place (`NameAsk.onTwoLines`). An ordinary name: its own lines, then its words
 * on two (`wordsOnTwoLines`). A name that says its shape's link: its own lines with the link's line under them
 * from the start, then its own lines alone; its own words are not broken at a space as well, so the link's line
 * is the first to give way and the name is never three lines for want of room.
 */
export function nameBlocks(
  own: readonly string[],
  link: string | null,
  lies: NameAsk['lies'],
  size: number,
  widthOf: (line: string) => number,
): { first: NameLines; second: NameLines | null } {
  const blockOf = (lines: string[]): NameLines => ({ lines, ...nameBlock(lines.map(widthOf), size) })
  const alone = blockOf([...own])
  return link === null ? { first: alone, second: wordsOnTwoLines(own, lies, size, widthOf) } : { first: blockOf([...own, link]), second: alone }
}

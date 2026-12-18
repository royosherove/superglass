import { accountIdShown, CUT, cutAfter, keptInRow } from '../../model/accountId'
import { lettersOf } from '../../model/letters'
import { linkLine, placeOfLink } from '../../model/linkedDiagram'
import type { WorkspaceNames } from '../../model/linkedDiagram'
import type { NodeItem } from '../../model/types'
import { displayText } from '../nodes/labelText'
import { nameBlock, wordsOnTwoLines } from './nameRules'
import type { NameAsk } from './nameRules'

/** The most letters of what a readable name says of a link or of an account, the "…" of a longer one among them. */
export const LINK_LINE_MOST = 28

/** The words of a stranger as one line of a readable name: cleaned as a shape's name is, every run of white space one space. */
const asOneLine = (words: string): string => displayText(words).replace(/\s+/g, ' ')

/** A line of `LINK_LINE_MOST` letters at the most: a longer one keeps its `end` or its beginning, with "…" where it is cut. A letter is whole. */
function bounded(line: string, keeps: 'end' | 'beginning'): string {
  const letters = [...lettersOf(line)]
  if (letters.length <= LINK_LINE_MOST) return line
  const kept = LINK_LINE_MOST - 1
  return keeps === 'end' ? `${CUT}${letters.slice(-kept).join('')}` : cutAfter(letters, kept)
}

/**
 * What a Diagram shape that has a link says of it under its readable name: the linked diagram's name, a web
 * address's host, or that the link leads nowhere. It is read where the name under the shape reads it
 * (`linkLine`). The words are a stranger's, so they are one line of a bounded length: cleaned as a shape's name
 * is (`displayText`), every run of white space one space, and cut at `LINK_LINE_MOST` letters. A host keeps its
 * end, which says whose it is; anything else keeps its beginning. Null for a shape with no link.
 */
export function linkSaid(node: Pick<NodeItem, 'concept' | 'linkedDiagram'>, names: WorkspaceNames): string | null {
  if (node.linkedDiagram === undefined) return null
  const said = asOneLine(linkLine(node, names) ?? '')
  return said === '' ? null : bounded(said, placeOfLink(node.linkedDiagram).kind === 'address' ? 'end' : 'beginning')
}

/**
 * What a readable name says on a line under its own: of a Diagram shape its link (`linkSaid`), of an account
 * zone the id of its account as it is shown (`accountIdShown`), one line that keeps its beginning. Null for a
 * shape that says neither.
 */
export function lineUnderSaid(node: Pick<NodeItem, 'concept' | 'linkedDiagram' | 'accountId'>, names: WorkspaceNames): string | null {
  const link = linkSaid(node, names)
  if (link !== null) return link
  const id = asOneLine(accountIdShown(node) ?? '')
  return id === '' ? null : bounded(id, 'beginning')
}

/** A line with what it is cut by: its letters, how wide each is painted, and how wide a "…" is. */
export interface MeasuredLine {
  letters: string[]
  widths: number[]
  cut: number
}

/** A line and the widths of its letters as the names paint them (`widthOf`). */
export function measuredLine(line: string, widthOf: (text: string) => number): MeasuredLine {
  const letters = [...lettersOf(line)]
  return { letters, widths: letters.map(widthOf), cut: widthOf(CUT) }
}

/**
 * The line under the title of a zone where the zone is seen to have `room` pixels for it: whole where they hold
 * it, else its first letters that they hold beside a "…", three at the least. Each letter counts as wide as it
 * is painted, so a line of wide letters is cut sooner than one of narrow letters and both end inside the zone.
 */
export function lineInRoom(line: MeasuredLine, room: number): string {
  return cutAfter(line.letters, keptInRow(line.widths, room, line.cut))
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
 * on two (`wordsOnTwoLines`). A name that says its shape's link or its account's id: its own lines with that
 * line under them from the start, then its own lines alone; its own words are not broken at a space as well, so
 * the line under the name is the first to give way and the name is never three lines for want of room.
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

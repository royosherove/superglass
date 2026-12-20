import { explanationMarkdown } from '../../model/explanationWords'
import type { DesignDocument, DocBlock } from './types'
import { othersLine } from './words'

/**
 * The design document as Markdown. Pure. It holds no picture (a picture is said by what it shows).
 * `mdText` is THE ONE FUNCTION through which a person's words, and a line of the app, enter Markdown.
 */

/** Marks that Markdown reads anywhere in a line. */
const ANYWHERE = /[\\`*_[\]~|]/g
/**
 * What begins a block when it stands first in a line: a heading, a quote, a list's mark; and a line of nothing
 * but "-", "=" and ":", of any length, which rules the page, underlines the lines above it as a heading or
 * rules a table.
 */
const BLOCK_MARK = /^( ?)(#{1,6}(?=\s|$)|>|[-+](?=\s|$)|[-=:][-=:\s]*$)/
/**
 * A quotation mark behind a run of backslashes. Words may escape their own mark by a backslash, as JSON writes
 * one: an odd run before it. With each backslash written twice the mark would stand behind an even run, and
 * whoever reads the FILE would take it as the end of quoted words. Such a mark is written behind a backslash of
 * its own; a renderer shows what it showed: the run and the mark.
 */
const QUOTE_BEHIND_BACKSLASHES = /(\\+)"/g
/** A number that would begin a numbered list: "1." and "1)". */
const NUMBERED = /^( ?\d+)([.)])(?=\s|$)/

/** One line of plain words as Markdown that reads as typed. White space at its start is one space: four would make it code. */
function mdLine(line: string): string {
  return line
    .replace(/^[ \t]+/, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(ANYWHERE, (mark) => `\\${mark}`)
    .replace(QUOTE_BEHIND_BACKSLASHES, (whole, written: string) => (written.length % 4 === 2 ? `${written}\\"` : whole))
    .replace(BLOCK_MARK, '$1\\$2')
    .replace(NUMBERED, '$1\\$2')
}

/**
 * A person's words, or a line of the app, as Markdown that reads as typed and makes no element: Markdown's
 * marks, "<" and "&" are escaped, and so is what would begin a heading, a quote or a list at a line's start.
 * A line break is a hard break and an empty line parts two paragraphs; in a table's cell, a heading or a
 * list's item, where a line may not end, every break is `<br>`.
 */
export function mdText(words: string, where: 'text' | 'cell' = 'text'): string {
  const lines = (part: string): string[] => part.split('\n').map(mdLine)
  const tidy = words.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
  if (where === 'cell') return lines(tidy.replace(/\n+/g, '\n')).join('<br>')
  return tidy
    .split(/\n{2,}/)
    .map((paragraph) => lines(paragraph).join('\\\n'))
    .join('\n\n')
}

function table(head: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const row = (cells: readonly string[]): string => `| ${cells.map((cell) => mdText(cell, 'cell')).join(' | ')} |`
  return [row(head), `|${head.map(() => '---').join('|')}|`, ...rows.map(row)].join('\n')
}

/** One block as Markdown pieces, to be parted by an empty line. */
function pieces(block: DocBlock): string[] {
  switch (block.block) {
    case 'heading':
      return [`${'#'.repeat(block.level)} ${mdText(block.words, 'cell')}`]
    case 'words':
      return [mdText(block.words)]
    case 'list':
      return [block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '-'} ${mdText(item, 'cell')}`).join('\n')]
    case 'table':
      return [table(block.head, block.rows)]
    case 'others':
      return [mdText(othersLine(block))]
    case 'picture':
      return []
    case 'explanation':
      return explanationMarkdown(block.blocks, { level: block.level, text: mdText })
    case 'together':
      return block.blocks.flatMap(pieces)
  }
}

/** Blocks as Markdown, in order, an empty line between two. */
export function blocksMarkdown(blocks: readonly DocBlock[]): string {
  return blocks.flatMap(pieces).join('\n\n')
}

/** The whole document as Markdown: its blocks in order, an empty line between two, one line break at the end. Each name of the drawing stands in quotes (`forText`). */
export function documentMarkdown(document: DesignDocument): string {
  return `${blocksMarkdown((document.forText ?? document.sections).flatMap((section) => section.blocks))}\n`
}

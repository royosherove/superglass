import { explanationMarkdown } from '../../model/explanationWords'
import { mdText } from './mdText'
import type { DesignDocument, DocBlock } from './types'
import { othersLine } from './words'

/**
 * The design document as Markdown. Pure. It holds no picture (a picture is said by what it shows).
 */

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

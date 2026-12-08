import type { DesignDocument, DocBlock } from '../../api/document'
import { explanationLines } from '../../model/explanationWords'

/** One block as the plain lines a reader will meet, with no mark of any format; a picture has no line. */
function linesOf(block: DocBlock): string[] {
  switch (block.block) {
    case 'heading':
    case 'words':
      return [block.words]
    case 'list':
      return block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '•'} ${item}`)
    case 'table':
      return [block.head, ...block.rows].map((row) => row.join('  ·  '))
    case 'others':
      return [`${block.lead}: ${block.names.join(', ')}.`]
    case 'picture':
      return []
    case 'explanation':
      return explanationLines(block.blocks)
    case 'together':
      return block.blocks.flatMap(linesOf)
  }
}

/** How the document begins, as plain lines: what the dialog shows before a file is saved. */
export function previewLines(document: DesignDocument, most: number): string[] {
  const lines: string[] = []
  for (const section of document.sections) {
    for (const block of section.blocks) {
      lines.push(...linesOf(block))
      if (lines.length >= most) return lines.slice(0, most)
    }
  }
  return lines
}

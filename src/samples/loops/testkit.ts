import { explanationOf } from '../../model/explanation'
import type { ArchDocument, ExplanationBlock } from '../../model/types'

/** What a shape's explanation says: a paragraph or a heading as its words, a list as its points. */
export function said(drawing: ArchDocument, shape: string): Array<string | string[]> {
  const words = (block: ExplanationBlock): string | string[] =>
    block.block === 'list' ? block.items.map((item) => item.map((run) => run.text).join('')) : block.block === 'picture' || block.block === 'video' ? '' : block.block === 'code' ? block.text : block.runs.map((run) => run.text).join('')
  return (explanationOf(drawing, drawing.nodes[shape].explainedBy)?.blocks ?? []).map(words)
}

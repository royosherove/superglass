import type { ArchDocument, ID } from '../../model/types'
import { markWords, readEnds } from './ends'
import { shapeThere } from './shapeThere'

/**
 * What the status bar says of ONE selected connector that says a shape inside the shape it ends at or starts
 * from: the sentence its end mark says on pointing, for each end that says one ("Comes out of Failed build,
 * inside CI pipeline."). Null for every other selection, so the bar is what it was.
 */
export function insideHint(doc: ArchDocument, selection: { nodeIds: readonly ID[]; edgeIds: readonly ID[] }, factory: boolean): string | null {
  if (selection.edgeIds.length !== 1 || selection.nodeIds.length > 0) return null
  // Asked on every change of the document (a drag is one a frame): an end that says nothing costs one look.
  const edge = doc.edges[selection.edgeIds[0]]
  if (!edge || (typeof edge.source.inside !== 'string' && typeof edge.target.inside !== 'string')) return null
  const sentences = readEnds(doc, selection.edgeIds[0], { factory, as: shapeThere })
    .map(markWords)
    .filter((words): words is string => words !== null)
  return sentences.length > 0 ? sentences.join(' ') : null
}

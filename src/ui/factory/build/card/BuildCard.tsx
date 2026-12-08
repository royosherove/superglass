import type { ArchDocument } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { StartCard } from './StartCard'

/**
 * The Build view's card on the stage (docs/design/ai-factory-spec.md, 8.7): the invitation to start a factory
 * while the main diagram has no shape, and nothing otherwise. Build has no other card: what the shapes show is
 * the lens, and its key is the one legend, which are the shell's in every view (2.7). The shell draws no frame
 * round a card that renders nothing.
 */

/** True for a document with no shape at all: its main diagram is on the stage and holds nothing. */
function nothingDrawn(doc: ArchDocument): boolean {
  if (doc.openDiagramId) return false
  for (const _id in doc.nodes) return false
  return true
}

export function BuildCard() {
  const empty = useDoc((s) => nothingDrawn(s.doc))
  return empty ? <StartCard /> : null
}

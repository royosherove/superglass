import type { ArchDocument } from '../../model/types'
import { docOnStage } from '../../store/docOnStage'

/** What was last answered for a drawing, and what the phase on the stage had then: the same question has the same object for an answer. */
const answered = new WeakMap<ArchDocument, { there: ArchDocument; less: ArchDocument }>()

/**
 * `drawn` with the connectors alone that are there as of the phase that holds the stage, by the one reading of
 * what a phase has (`docOnStage`): the stage draws no other, so the map of a shape counts no other. `drawn` is
 * the document `file` itself or that document with its shapes as the stage draws them; it is answered itself
 * where no phase holds the stage and where the phase has every connector.
 */
export function withConnectorsThere(file: ArchDocument, drawn: ArchDocument = file): ArchDocument {
  const there = docOnStage(file)
  if (there === file) return drawn
  const last = answered.get(drawn)
  if (last?.there === there) return last.less
  const all = Object.entries(drawn.edges)
  const kept = all.filter(([id]) => Object.hasOwn(there.edges, id))
  const less = kept.length === all.length ? drawn : { ...drawn, edges: Object.fromEntries(kept) }
  answered.set(drawn, { there, less })
  return less
}

import { docAsOf } from '../model/phases'
import type { ArchDocument, ID } from '../model/types'
import { useUI } from './uiStore'

/** What was last answered for a document: whoever keeps what it read by the document's own object reads once. */
const answered = new WeakMap<ArchDocument, { phase: ID; asOf: ArchDocument }>()

/**
 * The drawing as the stage shows it: the document itself where no phase holds the stage, else the document as of
 * the phase that holds it (the model's `docAsOf`, the one rule of what is there). The check, an export and a run
 * all ask here, so they agree with the stage on which shapes and connectors there are.
 *
 * The same document and phase give the same object.
 */
export function docOnStage(doc: ArchDocument): ArchDocument {
  const phase = useUI.getState().phaseHolds?.phase ?? null
  if (phase === null) return doc
  const last = answered.get(doc)
  if (last?.phase === phase) return last.asOf
  const asOf = docAsOf(doc, phase)
  answered.set(doc, { phase, asOf })
  return asOf
}

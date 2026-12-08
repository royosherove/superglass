import type { ArchDocument, ID } from '../model/types'
import { useDoc } from '../store/docStore'

/**
 * What can be had again of the diagram on the stage: the diagram as the stage last held it with nothing unsaved
 * in it, which is how its file, the examples or the workspace hold it. Remembered for the diagram on the stage
 * and for the one that left it last (whoever puts that one away asks a moment after it left). The one keeper of
 * it: the list of recent diagrams asks (`workNeverSaved` of replace.ts), and so does the question before the
 * page is left (leaving.ts).
 */
let onStage: ArchDocument | null = useDoc.getState().dirty ? null : useDoc.getState().doc
let leftLast: ArchDocument | null = null
/** A diagram whose place is gone (`forgetHadAgain`): nothing the stage holds of it can be had again until it is saved. */
let placeGone: ID | null = null

useDoc.subscribe((state, previous) => {
  if (state.doc.id !== previous.doc.id) [leftLast, onStage] = [onStage, null]
  // Saved: the mark is taken off the very document that wore it, so that document has a place again. (A capture
  // takes its own mark off with another object, src/export/capture.ts: that is no save.)
  if (previous.dirty && !state.dirty && state.doc === previous.doc) placeGone = null
  if (!state.dirty) onStage = state.doc.id === placeGone ? null : state.doc
  // Marked as changed with no change made to it: it came to the stage with work in it that no place holds (a
  // copy that was recovered or repaired, a recent diagram reopened with its unsaved changes, another tab's newer
  // version), or its save failed. As it stands it can be had from nowhere.
  else if (!previous.dirty && state.doc === previous.doc) onStage = null
})

/**
 * The diagram as it can be had again, or null when that is not known: a diagram that came to the stage with
 * unsaved work in it (see above; a reload brings a changed diagram back so) was never on this page's stage
 * without it.
 */
export function hadAgainOf(doc: ArchDocument): ArchDocument | null {
  return [onStage, leftLast].find((known) => known?.id === doc.id) ?? null
}

/**
 * The place that held the diagram is gone (the workspace deleted it while it was open here): as it stands on the
 * stage it can be had from nowhere, so every change to it from here on is work until it is saved.
 */
export function forgetHadAgain(id: ID): void {
  placeGone = id
  if (onStage?.id === id) onStage = null
  if (leftLast?.id === id) leftLast = null
}

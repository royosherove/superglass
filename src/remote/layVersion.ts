import { freeze } from 'immer'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { openAlong } from './glide'

/**
 * The one place where a sent version of the drawing on the stage is laid on it. A tab that follows a file lays
 * the versions of its file here, and the page that films a script lays the drawings that its steps bear. A
 * version goes onto the stage in one piece, with the same inner diagrams open as the stage has at that moment,
 * and the store is set once.
 *
 * A caller hands what is its own: a tab its history, its word of unsaved work and the first frame of its glide,
 * between the parts below. A caller with nothing of its own calls `layVersion`. What a caller does not hand
 * stays in the store as it stands.
 */

/** `sent` with the same inner diagrams open as `live`, the document on the stage, has: as far as that way still exists. */
export function alongStageWay(live: ArchDocument, sent: ArchDocument): ArchDocument {
  return openAlong(sent, (live.trail ?? []).map((frame) => frame.viaNodeId))
}

/** Frozen like a diagram after its first edit: what asks a layer's height reads its shapes once, not at every ask. The object itself, no copy. */
export function heldFrozen(doc: ArchDocument): ArchDocument {
  return freeze(doc, true)
}

/** What a caller sets with the document: the steps of Undo from here on (Redo is emptied with them), and whether work stands unsaved. */
export interface OwnOfCaller {
  readonly past?: ArchDocument[]
  readonly dirty?: boolean
}

/** Sets the store once: `doc` stands on the stage, and the revision is one more. */
export function setStage(doc: ArchDocument, own: OwnOfCaller = {}): void {
  useDoc.setState((s) => ({ doc, ...(own.past && { past: own.past, future: [] }), revision: s.revision + 1, ...(own.dirty !== undefined && { dirty: own.dirty }) }))
}

/**
 * Lays `sent`, a version of the drawing on the stage, for a caller with nothing of its own: no step of Undo is
 * made and the word of unsaved work stays. Answers the document that the store then holds. Null: the stage
 * holds another drawing, and nothing was laid.
 */
export function layVersion(sent: ArchDocument): ArchDocument | null {
  const live = useDoc.getState().doc
  if (live.id !== sent.id) return null
  const laid = heldFrozen(alongStageWay(live, sent))
  setStage(laid)
  return laid
}

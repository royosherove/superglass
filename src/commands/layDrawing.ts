import type { ArchDocument } from '../model/types'
import { openAlong } from '../remote/glide'
import { useDoc } from '../store/docStore'
import { currentDoc } from './context'

/** Lays a whole drawing over the draft of the store: every key as the drawing has it, and none that it no longer has. */
function layOver(draft: ArchDocument, drawing: ArchDocument): void {
  for (const key of Object.keys(draft)) if (!Object.hasOwn(drawing, key)) delete draft[key as keyof ArchDocument]
  Object.assign(draft, drawing)
}

/**
 * Lays the drawing that a batch of operations answered in the place of the one on the stage, as one step of Undo:
 * for a command that runs the operation an agent would. Answers whether it was laid: a drawing that is held read
 * only, or one that would hold more than its file may, takes nothing and says so itself.
 */
export function layDrawing(answered: ArchDocument): boolean {
  const drawing = currentDoc()
  // The operations answer the drawing with its root open: the diagrams that the stage has open are opened again.
  const laid = openAlong(answered, (drawing.trail ?? []).map((frame) => frame.viaNodeId))
  useDoc.getState().apply((draft) => layOver(draft, laid))
  return currentDoc() !== drawing
}

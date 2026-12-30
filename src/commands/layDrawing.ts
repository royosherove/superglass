import type { ArchDocument, ID } from '../model/types'
import { openAlong } from '../remote/glide'
import { useDoc } from '../store/docStore'
import { currentDoc } from './context'

/** Lays a whole drawing over the draft of the store: every key as the drawing has it, and none that it no longer has. */
function layOver(draft: ArchDocument, drawing: ArchDocument): void {
  for (const key of Object.keys(draft)) if (!Object.hasOwn(drawing, key)) delete draft[key as keyof ArchDocument]
  Object.assign(draft, drawing)
}

const openIn = (doc: ArchDocument): ID | null => doc.openDiagramId ?? null

const openedAsOnStage = (answered: ArchDocument): ArchDocument => openAlong(answered, (currentDoc().trail ?? []).map((frame) => frame.viaNodeId))

/**
 * Lays the drawing that a batch of operations answered in the place of the one on the stage, as one step of Undo:
 * for a command that runs the operation an agent would. Answers whether it was laid: a drawing that is held read
 * only, or one that would hold more than its file may, takes nothing and says so itself.
 */
export function layDrawing(answered: ArchDocument): boolean {
  // The operations answer the drawing with its root open: the diagrams that the stage has open are opened again.
  let laid = openedAsOnStage(answered)
  // One that the answer no longer has is left first, by a step of its own: a step that changes which diagram is open
  // is taken for walking between diagrams, and what it brings beside that is not sent to the workspace.
  while (openIn(currentDoc()) !== openIn(laid) && useDoc.getState().exitDiagram() !== null) laid = openedAsOnStage(answered)
  const drawing = currentDoc()
  useDoc.getState().apply((draft) => layOver(draft, laid), { placesOfFile: true })
  return currentDoc() !== drawing
}

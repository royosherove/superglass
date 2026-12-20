import { drawApart } from '../../art/drawn'
import type { ArchDocument } from '../../model/types'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { honourStartViews } from '../../ui/canvas/startView'

/**
 * Puts a drawing on the still stage, for the life of the page. Called once, before the stage is drawn.
 *
 * The document goes into the store and the door closes behind it (`holdReadOnly`): from here on nothing
 * changes it. The stage presents: the name tabs of the layers take no pointer and the marks of the editor are
 * not drawn. An SVG picture of the drawing is drawn in a frame apart from the page, and the drawing opens with
 * its own start view, both as in the app.
 */
export function holdStill(doc: ArchDocument): void {
  drawApart()
  useDoc.getState().setDocument(doc)
  holdReadOnly(true)
  const ui = useUI.getState()
  // No interface stands round the stage, and none is the reader's: the drawing wears what it says itself (the
  // Basic interface reads nothing into it), with its ground layer in hand, whose grid the stage draws.
  useUI.setState({ appMode: 'basic', activeLayerId: useDoc.getState().doc.layers[0]?.id ?? '' })
  ui.setShowUI(false)
  ui.setPresenting(true)
  honourStartViews({ namesViewMode: false, namesWorkspaceDiagram: false })
}

import { drawApart } from '../../art/drawn'
import type { ArchDocument } from '../../model/types'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { honourStartViews } from '../../ui/canvas/startView'
import { useWorkspaceNames } from '../../ui/linkedDiagram/workspaceNames'

/**
 * Puts a drawing on the still stage, for the life of the page. Called once, before the stage is drawn.
 *
 * The document goes into the store and the door closes behind it (`holdReadOnly`): from here on nothing
 * changes it. The stage presents: the name tabs of the layers take no pointer and the marks of the editor are
 * not drawn. An SVG picture of the drawing is drawn in a frame apart from the page, and the drawing opens with
 * its own start view, both as in the app. A shape that links to another diagram is drawn with what it says
 * itself: no server is asked for the names of a workspace.
 */
export function holdStill(doc: ArchDocument): void {
  drawApart()
  // No workspace stands behind a still drawing: its diagrams have no names to ask a server for.
  useWorkspaceNames.setState({ names: null })
  // No interface stands round the stage, and none is the reader's: the drawing wears what it says itself (the
  // Basic interface reads nothing into it). Basic is set before the drawing is laid: a fresh frame begins with
  // the AI factory interface, which would look at the arriving drawing once and check its scenarios.
  useUI.setState({ appMode: 'basic' })
  useDoc.getState().setDocument(doc)
  holdReadOnly(true)
  const ui = useUI.getState()
  // The ground layer of the drawing is in hand: the stage draws its grid.
  useUI.setState({ activeLayerId: useDoc.getState().doc.layers[0]?.id ?? '' })
  ui.setShowUI(false)
  ui.setPresenting(true)
  honourStartViews({ namesViewMode: false, namesWorkspaceDiagram: false })
}

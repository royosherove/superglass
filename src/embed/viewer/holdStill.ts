import { drawApart } from '../../art/drawn'
import { startViewOf } from '../../model/startView'
import type { ArchDocument } from '../../model/types'
import { aReaderLooks } from '../../scene/readersStage'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'
import { honourStartViews } from '../../ui/canvas/startView'
import { poseViewMode } from '../../ui/inspector/views'
import { useWorkspaceNames } from '../../ui/linkedDiagram/workspaceNames'
import { openingViewFollows } from './openingView'

/**
 * Puts a drawing on the still stage, for the life of the page. Called once, before the stage is drawn.
 *
 * The document goes into the store and the door closes behind it (`holdReadOnly`): from here on nothing
 * changes it. The stage presents: the name tabs of the layers take no pointer and the marks of the editor are
 * not drawn. An SVG picture of the drawing is drawn in a frame apart from the page, and the drawing opens with
 * its own start view, both as in the app; that view follows the size of the frame until the reader moves it
 * (./openingView.ts). A shape that links to another diagram is drawn with what it says itself: no server is
 * asked for the names of a workspace.
 *
 * Where a view is asked, as the block of an embedded diagram may, the stage is in that mode from here on, so
 * it is mounted in it. The start view of the drawing is honoured where it is of the asked mode, camera and
 * all. Where it is of the other mode the asked one holds, as on a page of the app whose address names a view
 * mode: no start view is honoured, and the stage frames the drawing by itself. What is asked is the page's
 * and never the drawing's: the document is the same whatever was asked.
 */
export function holdStill(doc: ArchDocument, asked?: ViewMode): void {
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
  aReaderLooks()
  // Set before a start view is read: the reader of start views puts a stage back in the mode it found, where a view shows nothing of the drawing.
  if (asked) ui.setViewMode(asked)
  const start = startViewOf(useDoc.getState().doc.views)
  const startIsOfTheOtherMode = asked !== undefined && start !== undefined && poseViewMode(start.pose) !== asked
  honourStartViews({ namesViewMode: startIsOfTheOtherMode, namesWorkspaceDiagram: false })
  openingViewFollows(window)
}

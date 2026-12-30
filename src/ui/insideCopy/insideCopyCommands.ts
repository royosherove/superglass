import { currentDoc, onlySelectedNode } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { copyInHand } from './copyInHand'
import { NEEDS_WORKSPACE, NO_COPY_HERE, PUT_COPY, PUT_HINT, PUT_KEYWORDS, PUT_TITLE, SELECT_ONE_SHAPE, UPDATE_COPY, UPDATE_HINT, UPDATE_KEYWORDS, UPDATE_TITLE } from './insideCopyWords'

/**
 * A person's way to the operations insertDiagram and updateFromOriginal. "Put a copy of a diagram here…" opens the
 * list of the diagrams of the workspace (./PutCopyDialog.tsx); "Bring the copy up to date…" opens what the original
 * has now, for the shape in hand or else for the copy on the stage (./UpdateCopyDialog.tsx). Each window comes with
 * its first opening.
 */

/** Whether the page has a workspace to read diagrams from. The menus leave the rows out where it has none. */
export const hasWorkspace = (): boolean => useRemote.getState().connected

function whyNotPut(): string | undefined {
  if (!hasWorkspace()) return NEEDS_WORKSPACE
  return onlySelectedNode() ? undefined : SELECT_ONE_SHAPE
}

function whyNotUpdate(): string | undefined {
  if (!hasWorkspace()) return NEEDS_WORKSPACE
  return copyInHand(currentDoc(), onlySelectedNode()) ? undefined : NO_COPY_HERE
}

export function insideCopyCommands(): CommandDef[] {
  return [
    {
      id: PUT_COPY,
      title: PUT_TITLE,
      group: 'View',
      keywords: PUT_KEYWORDS,
      run: () => useUI.getState().openDialog('putCopy'),
      enabled: () => whyNotPut() === undefined,
      meta: { hint: PUT_HINT, unavailable: whyNotPut },
    },
    {
      id: UPDATE_COPY,
      title: UPDATE_TITLE,
      group: 'View',
      keywords: UPDATE_KEYWORDS,
      run: () => useUI.getState().openDialog('updateCopy'),
      enabled: () => whyNotUpdate() === undefined,
      meta: { hint: UPDATE_HINT, unavailable: whyNotUpdate },
    },
  ]
}

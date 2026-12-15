import { AgentApiError, agentApi } from '../../remote/agent'
import type { FolderDialogAnswer } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { goToAgentFolder } from './actions'
import { FOLDER_DIALOG_IS_OPEN, FOLDER_FOR_ANOTHER_DIAGRAM, NO_FOLDER_DIALOG } from './words'

/**
 * The folder button's asking (AgentHeader.tsx, `FolderRow`; docs/agent.md, "The folder the agent works in"), and
 * that of the button beside files that wait for their folder (./files.ts, `chooseItsFolder`): the
 * app's local server opens the folder dialog of the computer it runs on and hands the chosen folder's whole path
 * back, which no dialog of the browser's own does. Nothing here throws.
 */

/** The parts of the asking that a test replaces. */
export interface DialogAsking {
  /** Has the server open the dialog, and settles with what came of it. */
  ask: () => Promise<FolderDialogAnswer>
  /** The workspace diagram that is open. */
  diagramId: () => string | null
  /** The app says a sentence. */
  say: (words: string) => void
  /** The keyboard goes to the folder's field, where the folders chosen before hang. */
  goToField: () => void
}

const OWN: DialogAsking = {
  ask: () => agentApi.chooseFolder(),
  diagramId: () => useRemote.getState().documentId,
  say: (words) => useUI.getState().toast(words),
  // Asked when it is called, not when this file is loaded: a row that stands in for the actions need not name it.
  goToField: () => goToAgentFolder(),
}

/**
 * Asks for the dialog and waits for its end: the folder that was chosen, to be handed over as a typed path is,
 * or null. A dialog that was closed changes nothing. Where no dialog came (this computer has none the server
 * can open, or the server refused), the app says why and the keyboard goes to the field: the path is typed, or
 * taken from the folders chosen before. The folder is for the diagram that was open at the press: with another
 * one open by the end, nothing is handed over and the app says so.
 */
export async function folderFromDialog({ ask, diagramId, say, goToField }: DialogAsking = OWN): Promise<string | null> {
  const askedFor = diagramId()
  let answer: FolderDialogAnswer | { dialog: 'refused'; why: string }
  try {
    answer = await ask()
  } catch (error) {
    answer = { dialog: 'refused', why: error instanceof AgentApiError ? error.message : NO_FOLDER_DIALOG }
  }
  if (answer.dialog === 'closed') return null
  if (answer.dialog === 'chosen') {
    if (diagramId() === askedFor) return answer.folder
    say(FOLDER_FOR_ANOTHER_DIAGRAM)
    return null
  }
  say(answer.dialog === 'none' ? NO_FOLDER_DIALOG : answer.why)
  goToField()
  return null
}

/** A press on the folder button while its dialog is open opens no second one: the app says where the first is. */
export function sayDialogIsOpen(say: DialogAsking['say'] = OWN.say): void {
  say(FOLDER_DIALOG_IS_OPEN)
}

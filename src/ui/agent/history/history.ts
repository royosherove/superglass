import { flushSync } from 'react-dom'
import { useStore } from 'zustand'
import { useKeeping } from '../../../persistence/status'
import { agentApi } from '../../../remote/agent'
import { openDiagramOfWorkspace } from '../../../remote/openDiagram'
import { useRemote } from '../../../remote/status'
import { useDoc } from '../../../store/docStore'
import { showAgentChat } from '../actions'
import { agent } from '../agent'
import { practising } from '../asking'
import { workspaceDiagrams } from './diagrams'
import { createHistory } from './historyStore'
import type { HistoryState } from './historyStore'
import { closeChatHistory } from './open'

/** The app's chat history, on the app's own chat and its client. */
export const history = createHistory({
  api: agentApi,
  agent,
  diagramId: () => useRemote.getState().documentId,
  documentId: () => useDoc.getState().doc.id,
  diagrams: workspaceDiagrams,
  // The one road that puts the stage away before a workspace diagram takes it (File, Recent diagrams).
  openDiagram: openDiagramOfWorkspace,
  practice: () => practising(useKeeping.getState()),
  now: () => Date.now(),
  shown: () => {
    // The dialog is gone, and the keyboard back where it was, before the chat's message box is asked to take it.
    flushSync(closeChatHistory)
    showAgentChat()
  },
})

/** A slice of the chat history's state, for components. */
export function useHistory<T>(selector: (state: HistoryState) => T): T {
  return useStore(history.store, selector)
}

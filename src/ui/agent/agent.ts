import { useStore } from 'zustand'
import { pageIsMarked } from '../../api/wire.mjs'
import { encode } from '../../commands/images'
import { agentApi } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { agentTurnEnded, NOW_IN_BROWSER } from '../../remote/sync'
import { localMemory, tabMemory } from '../../store/browserMemory'
import { useUI } from '../../store/uiStore'
import { told } from '../../tutorials/running'
import { currentUiContext } from './context'
import { takePicture } from './pictures'
import { createAgent } from './store'
import type { AgentState } from './store'
import { CHAT_COULD_NOT_START } from './words'
import { exampleOnStage, saveToWorkspace } from './workspace'

/**
 * Whether to look for a server without being asked. A page on plain static hosting does not: a request to
 * `/api` would only put an error in the console. The Superglass server marks the page it serves, a page opened on
 * a workspace diagram expects one, and under `npm run dev` the question is answered quietly either way.
 */
export function mayAskServer(): boolean {
  if (typeof window === 'undefined') return false
  if (useRemote.getState().connected || import.meta.env.DEV) return true
  if (pageIsMarked(document, 'server')) return true
  return new URLSearchParams(window.location.search).has('doc')
}

/**
 * What was said before the chat saved a drawing to the workspace and is not so once it has: the link's word, as
 * the drawing took the stage, that the browser keeps it from here on, and the chat's own that it could not start
 * (an error's pop-up stands until it is closed). Those pop-ups are taken down, and one thing is said of where
 * the drawing lives.
 */
function takeBackWhatIsNoLongerSo(): void {
  const ui = useUI.getState()
  const noLongerSo = (said: string) => said.endsWith(NOW_IN_BROWSER) || said.startsWith(CHAT_COULD_NOT_START)
  for (const toast of ui.toasts) if (noLongerSo(toast.message)) ui.dismissToast(toast.id)
}

/** The app's agent chat (docs/ARCHITECTURE.md §4.16). */
export const agent = createAgent({
  api: agentApi,
  now: () => Date.now(),
  diagramId: () => useRemote.getState().documentId,
  uiContext: currentUiContext,
  tutorial: told,
  mayAskServer,
  serverSeen: () => useRemote.getState().connected,
  afterTurn: agentTurnEnded,
  exampleOnStage,
  saveToWorkspace,
  session: tabMemory,
  local: localMemory,
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  notify: (text, tone) => useUI.getState().toast(text, tone),
  nowInWorkspace: takeBackWhatIsNoLongerSo,
  readPicture: (file) => takePicture(file, encode),
})

/*
 * When the app gets in touch with its server, the chat looks again by itself, whether or not its tab is shown: a
 * look that found no server before that was lost (the page was busy until the probe gave up), or the server was
 * started since. `lookAgain` does nothing before the chat's first look, so a page whose chat nobody opened and no
 * view asked about still asks a server for nothing.
 */
useRemote.subscribe((state, before) => {
  if (state.connected && !before.connected) agent.lookAgain()
})

/** A slice of the agent chat's state, for components. */
export function useAgent<T>(selector: (state: AgentState) => T): T {
  return useStore(agent.store, selector)
}

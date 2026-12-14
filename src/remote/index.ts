import { useRemote } from './status'
import { clientId, connectToWorkspace, openWorkspaceDiagram } from './sync'
import { applyAndTell, applyUiAction, applyUiActions, currentViewState } from './uiActions'

/**
 * The browser side of the local Superglass server (ARCHITECTURE §4.11): see sync.ts.
 *
 * `useRemote` is the status for the chrome: whether the server is there, which workspace diagram is open, and
 * whether it is saved. Scripts find the same under `window.__app.remote`, and beside it the two ends of the
 * view (§4.16): `applyUiAction`, which applies one action as a tab applies what the server relays (the page a
 * picture is taken in follows a piece of work through it; awaited, it has found that piece of work or there
 * is none), `applyUiActions`, which applies the list of one request as a tab does (what it opened is said
 * once), `applyAndTell`, the same with what an agent is told of each action, and `currentViewState`, what the
 * tab would report.
 */
export { useRemote } from './status'
export type { RemoteStatus } from './status'
export { askedNow, openWorkspaceDiagram } from './sync'

/**
 * Call once at startup, after `initPersistence()`. Returns at once; the work happens in the background.
 * On plain static hosting (no Superglass server behind the page) it changes nothing.
 */
export function startRemoteSync(): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return
  // The debug handle is created at the end of boot(); add to it once that has happened.
  queueMicrotask(() => {
    const handle = (window as unknown as { __app?: Record<string, unknown> }).__app
    if (handle) handle.remote = { useRemote, clientId, openWorkspaceDiagram, applyUiAction, applyUiActions, applyAndTell, currentViewState }
  })
  void connectToWorkspace()
}

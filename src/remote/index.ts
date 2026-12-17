import { newestDiagram, START_WAIT_MS } from './newest'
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

/** What the first drawing of the page waits for; null where it waits for nothing of the workspace. */
let awaited: Promise<void> | null = null

/**
 * The newest diagram of the workspace, opened as the page starts, within a bound of time: settled when the tab
 * is linked to it, when it is known that there is none to open, or when the time is over. The list is not asked
 * for after that time, and one that is on its way then is dropped unread.
 */
function openNewest(): Promise<void> {
  const giveUp = new AbortController()
  const opened = connectToWorkspace(() => newestDiagram(giveUp.signal))
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      giveUp.abort()
      resolve()
    }, START_WAIT_MS)
    void opened.finally(() => {
      clearTimeout(timer)
      resolve()
    })
  })
}

/**
 * The start's ask of the workspace as it stands: null until a page asked for the newest diagram of its
 * workspace. Whoever draws the page first waits for it, so that the empty diagram is never drawn before the
 * diagram that takes its place. It never rejects.
 */
export function workspaceAwaited(): Promise<void> | null {
  return awaited
}

/**
 * Call once at startup, after `initPersistence()`. Returns at once; the work happens in the background.
 * On plain static hosting (no Superglass server behind the page) it changes nothing.
 *
 * @param nothingToShow the page began on an empty diagram in a browser that keeps nothing of the app: behind a
 *   server whose workspace holds diagrams it opens the one that was changed last (`workspaceAwaited`)
 */
export function startRemoteSync(nothingToShow = false): void {
  awaited = null
  if (typeof window === 'undefined' || typeof fetch !== 'function') return
  // The debug handle is created at the end of boot(); add to it once that has happened.
  queueMicrotask(() => {
    const handle = (window as unknown as { __app?: Record<string, unknown> }).__app
    if (handle) handle.remote = { useRemote, clientId, openWorkspaceDiagram, applyUiAction, applyUiActions, applyAndTell, currentViewState }
  })
  if (nothingToShow) awaited = openNewest()
  else void connectToWorkspace()
}

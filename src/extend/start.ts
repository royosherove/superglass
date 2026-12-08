import { useRemote } from '../remote/status'
import { clientId } from '../remote/sync'
import { startIconSets } from '../ui/extend/icons/start'
import { holdAddedViews } from '../ui/factory/lifecycle'
import { registerBuiltInKinds } from './builtInKinds'
import type { ParseOptions } from './format'
import { list } from './listing'
import type { Asker } from './shelf'
import { lazyTaker } from './taking'
import { askWorkspace, holdsNothing, onWorkspaceNews, shelfIsMarked } from './workspace'

/**
 * The tab's start: the kinds, the takers, the handle for scripts, and the first taking.
 *
 * This file is in the first download, so it stays small: a kind's row, what LOADS its work and its taker, and
 * the list. The door, the shelf and everything a person sees of extensions come with their first use.
 */

let started = false
let first = false
let settled: () => void = () => {}
const whenFirst = new Promise<void>((resolve) => {
  settled = resolve
})

/**
 * Settles when the first taking is over: the first list is in, and every member that is accepted and on was
 * taken in by its taker (loaded late) or failed. At once where no workspace is behind the page.
 */
export function whenFirstTaken(): Promise<void> {
  return whenFirst
}

export function firstTaken(): boolean {
  return first
}

function firstIsOver(): void {
  first = true
  settled()
}

let loaded = false

/**
 * The tab's side of the shelf, loaded with its first use; and with it what the page does on news (a card that
 * comes back, the word on what an agent did), so that nothing can be news before somebody listens.
 */
const load = () =>
  Promise.all([import('./client'), import('../ui/extend/follow')]).then(([side]) => {
    loaded = true
    return side
  })

/** The same for the handle, once the first list is in: a script's change is asked of the shelf that keeps things. */
const client = () => whenFirst.then(load)

/**
 * Asks the workspace's shelf what it holds and takes it in: the ONE way a tab reads that shelf, for whoever
 * must know that what was added a moment ago is in (a script that takes the tab to an added view). Answers
 * whether the shelf answered. Where it holds nothing and nothing of the tab's side was loaded yet, nothing is:
 * a page that adds nothing pays one small request and no more.
 */
export async function readTheWorkspace(): Promise<boolean> {
  const listing = await askWorkspace(clientId)
  if (listing === null) return false
  if (loaded || !holdsNothing(listing)) await (await load()).takeListing(listing)
  return true
}

/**
 * The first list of a page that a server with a shelf handed out, and from then on what keeps the tab in step
 * with the workspace: the news on a diagram's stream, and a look when the window comes forward (a tab on a
 * browser drawing follows no stream).
 */
async function followTheWorkspace(): Promise<void> {
  // News that comes while the first list is on its way may be of a change that list does not hold yet.
  let early = false
  onWorkspaceNews(() => {
    early = true
  })
  if (!(await readTheWorkspace())) return
  onWorkspaceNews((news) => void load().then((side) => side.heardFromWorkspace(news)))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void readTheWorkspace()
  })
  readWhenTheStreamIsBack()
  readWhenTheTabComesToADiagram()
  if (early) await readTheWorkspace()
}

/**
 * News that went out while the server was away never reaches this tab: the list is read when a stream answers
 * again. The first stream of a page is no coming back, and costs no request.
 */
function readWhenTheStreamIsBack(): void {
  let wasDown = false
  useRemote.subscribe((now, before) => {
    if (now.connected === before.connected) return
    if (now.connected && wasDown) void readTheWorkspace()
    wasDown = !now.connected
  })
}

/**
 * Nor does news that went out while this tab followed no stream, or another diagram's (a session that ends closes
 * its stream without a word, so `connected` does not turn): the list is read when the tab has come to follow a
 * workspace diagram, from a browser drawing or from another diagram. The diagram a page STARTS on is not one it
 * comes to, and costs no request.
 */
function readWhenTheTabComesToADiagram(): void {
  const { connected, documentId, state } = useRemote.getState()
  // The page's own start may still be on its way to the diagram of its address (`?doc=<id>`, ../remote/sync.ts).
  let starting = !connected || state === 'loading' ? new URLSearchParams(window.location.search).get('doc') : null
  let followed = state === 'loading' ? null : documentId
  useRemote.subscribe((now, before) => {
    // While a diagram is being opened the tab still follows the one it had, or none.
    if (now.state === 'loading') return
    const came = now.documentId !== null && now.documentId !== followed
    const byItsStart = came && now.documentId === starting
    followed = now.documentId
    if (before.state === 'loading') starting = null
    if (came && !byItsStart) void readTheWorkspace()
  })
}

/**
 * For scripts, the browser tests and whoever checks: `window.__arch3d.extend`. Every function but `list` answers
 * a promise, settled once the change is kept and what follows from it is on the screen. `offer(json, by?)` is
 * what a tool of the agent's amounts to: kept as offered until `accept(id)`, the card's button. `add(json)` is a
 * person's own, added at once, as "Add from a file" does. `setOn`, `takeOut`, `putBack` and `putNewer` (the way
 * forward again after a put back) are a person's unless their last argument says 'agent'.
 */
const handle = {
  check: (input: unknown, options?: ParseOptions) => client().then((c) => c.checkExtension(input, options)),
  offer: (input: unknown, by?: Asker) => client().then((c) => c.offer(input, by)),
  add: (input: unknown) => client().then((c) => c.add(input)),
  accept: (id: string) => client().then((c) => c.accept(id)),
  setOn: (id: string, on: boolean, by?: Asker) => client().then((c) => c.setOn(id, on, by)),
  takeOut: (id: string, by?: Asker) => client().then((c) => c.takeOut(id, by)),
  putBack: (id: string, by?: Asker) => client().then((c) => c.putBack(id, by)),
  putNewer: (id: string, by?: Asker) => client().then((c) => c.putNewer(id, by)),
  list,
}

/** Call once at startup, after `startRemoteSync()`. Returns at once. */
export function startExtensions(): void {
  if (started) return
  started = true
  // Before anything else: the shell holds a kept view that was added until the first taking is over, so that it
  // is neither thrown out to Build before its row came nor kept open for a row that never comes.
  holdAddedViews(whenFirstTaken())
  // What a person is told of icon sets waits for the first taking too: nothing is said of a set that is on its way.
  startIconSets(whenFirstTaken())
  registerBuiltInKinds()
  // The takers, one line a kind, each loaded with the first member of its kind (`lazyTaker` of ./taking.ts).
  // The kind's own seat adds its line here when its part of the app is in the tree; until then the kind has no
  // taker and its members are listed and shown nowhere.
  lazyTaker('view', () => import('../ui/factory/added'))
  lazyTaker('icons', () => import('../ui/extend/icons'))
  lazyTaker('rule', () => import('../ui/factory/rules'))
  if (typeof window !== 'undefined') {
    // The debug handle is created at the end of boot(); add to it once that has happened.
    queueMicrotask(() => {
      const debug = (window as unknown as { __arch3d?: Record<string, unknown> }).__arch3d
      if (debug) debug.extend = handle
    })
  }
  // Where the server's page says it keeps a shelf, the first taking is over when its list is in and what it
  // holds was taken in or failed. Anywhere else nothing is asked: the tab's own shelf is empty, and nothing waits.
  if (shelfIsMarked()) void followTheWorkspace().finally(firstIsOver)
  else firstIsOver()
}

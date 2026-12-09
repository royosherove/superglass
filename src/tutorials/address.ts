import { toast } from '../commands/context'
import { inPractice } from '../persistence/practice'
import { useKeeping } from '../persistence/status'
import { browserKey, declaredKey, readTabItem, storedKey, writeTabItem } from '../store/browserMemory'
import { useDoc } from '../store/docStore'
import { doorOf } from './doors'
import { parseProgress, TUTORIALS_KEY } from './progress'
import { startHere } from './running'

/**
 * Where a tutorial runs, and how a tab gets there. A tutorial runs in a practice session: a page whose address
 * says `?tutorial=<id>` (with `&task=<n>`, and nothing else), which keeps nothing in the browser.
 *
 * - In a practice session already: here, the address replaced without a load.
 * - In a tab that holds nothing of a person's (the page started on the first-run example or on an example from
 *   a link, and nothing was changed): this tab, its address kept for the way back.
 * - In every other tab: a tab of its own beside the person's. A person's drawing, its undo history, its run and
 *   its link to a file or a workspace never leave their tab.
 */

/** Where the tab was before a tutorial took it (the tab's storage): the way back. */
export const FROM_KEY = browserKey('tutorial.from')

export type RunsWhere = 'here' | 'thisTab' | 'newTab'

/** The address of a tutorial's practice session: `?tutorial=<id>`, `&task=<n>` for another task than the first, and nothing else. */
export function tutorialAddress(id: string, task?: number): string {
  const { origin, pathname } = window.location
  const query = `?tutorial=${encodeURIComponent(id)}${task !== undefined && task > 1 ? `&task=${Math.round(task)}` : ''}`
  return `${origin}${pathname}${query}`
}

/**
 * The recorded run in hand, where this build has such a thing: read from the traces' own store, which is found
 * by its place so that a build without it has no recorded run and needs no line here.
 */
const traces = import.meta.glob<{ useTraces?: { getState: () => { inHand: unknown } } }>('../ui/factory/traces/store.ts', { eager: true })

function recordedRunInHand(): boolean {
  return Object.values(traces).some((module) => (module.useTraces?.getState().inHand ?? null) !== null)
}

/**
 * Whether this tab holds nothing of a person's: the page started on the first-run example or on an example from
 * a link, and nothing was changed (no undo, no redo, no unsaved change, no workspace diagram, no recorded run in
 * hand). Where that cannot be told the tab is a person's.
 */
export function holdsNothingOfAPersons(): boolean {
  try {
    const keeping = useKeeping.getState()
    const example = keeping.firstRunSample !== null || keeping.browserCopy === 'example'
    if (!example || keeping.restored || keeping.fileName !== null) return false
    const { past, future, dirty } = useDoc.getState()
    if (past.length > 0 || future.length > 0 || dirty) return false
    if (new URLSearchParams(window.location.search).has('doc')) return false
    return !recordedRunInHand()
  } catch {
    return false
  }
}

/** Where a tutorial started from this tab would run. */
export function runsWhere(): RunsWhere {
  if (inPractice()) return 'here'
  return holdsNothingOfAPersons() ? 'thisTab' : 'newTab'
}

/** The address this tab had before a tutorial took it; null in a tab of a tutorial's own. */
export function wayBack(): string | null {
  return readTabItem(FROM_KEY)
}

/** Back to the address the tab had. False in a tab of a tutorial's own, which has none. */
export function goBack(): boolean {
  const from = wayBack()
  if (from === null) return false
  writeTabItem(FROM_KEY, null)
  window.location.replace(from)
  return true
}

/**
 * Where a tab that opens a tutorial says so to the other tabs of this browser. Nothing is kept by it. It is named
 * as a key of the app is, under the word that the browser is on.
 */
const OPENED = browserKey('tutorial.opened')

let stopHearing: (() => void) | null = null

/**
 * The person's tab says that a tutorial opened beside it only when it HEARS the new tab: that tab says so as its
 * tutorial opens (`sayOpened`), and notes the tutorial in what the browser remembers. A toast never says what
 * did not happen. One tab is listened for at a time.
 */
export function hearNewTab(id: string, title: string): void {
  stopHearing?.()
  const heard = (): void => {
    stopHearing?.()
    stopHearing = null
    // "Browser tab": the app has tabs of its own, for the diagrams that are open (src/ui/docTabs).
    toast(`“${title}” opened in a new browser tab. This drawing is as you left it.`)
  }
  const onStorage = (event: StorageEvent): void => {
    if (declaredKey(event.key) === TUTORIALS_KEY && parseProgress(event.newValue).last === id) heard()
  }
  window.addEventListener('storage', onStorage)
  // The note in what the browser remembers is not heard when it says what it said before (the same tutorial, at
  // its first task once more): the tab's own word always is.
  let channel: BroadcastChannel | null = null
  try {
    channel = new BroadcastChannel(storedKey(OPENED))
    channel.onmessage = (event: MessageEvent) => {
      if ((event.data as { opened?: unknown } | null)?.opened === id) heard()
    }
  } catch {
    channel = null
  }
  stopHearing = () => {
    window.removeEventListener('storage', onStorage)
    channel?.close()
  }
}

/** This tab opened a tutorial: said to the other tabs of this browser, for the one that asked for it. */
export function sayOpened(id: string): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return
  try {
    const channel = new BroadcastChannel(storedKey(OPENED))
    channel.postMessage({ opened: id })
    channel.close()
  } catch {
    /* no such channel in this browser: the note in what the browser remembers is heard instead */
  }
}

/**
 * Goes to a tutorial. Answers where it went, or null where it could not: another tab is opened by a press of the
 * person's alone, so a caller that was not pressed (a script ran the command) is told, and shows the list.
 */
export function goToTutorial(id: string, task?: number): RunsWhere | null {
  const address = tutorialAddress(id, task)
  const where = runsWhere()
  if (where === 'here') {
    window.history.replaceState(window.history.state, '', address)
    return startHere(id, task) ? 'here' : null
  }
  if (where === 'thisTab') {
    // Where the tab keeps nothing, the tutorial ends with "Close this tab".
    writeTabItem(FROM_KEY, window.location.href)
    window.location.replace(address)
    return 'thisTab'
  }
  if (navigator.userActivation?.isActive !== true) return null
  const anchor = document.createElement('a')
  anchor.href = address
  anchor.target = '_blank'
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.append(anchor)
  hearNewTab(id, doorOf(id)?.title ?? id)
  anchor.click()
  anchor.remove()
  return 'newTab'
}

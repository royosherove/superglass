import type { CommandDef } from '../../commands/meta'
import { keyWord } from '../../commands/registry'
import { closedWith, hasOtherTabs, isPinned, tabBeside, TABS_WITH_A_KEY, withPin } from '../../docTabs/tabs'
import { duplicateOf } from '../../docTabs/duplicate'
import type { Several } from '../../docTabs/tabs'
import { copyNotSaved, DUPLICATE_HINT, FAMILY_TITLE, goToTitle, KEYWORDS, LANDING_IN_PRACTICE, landingRule, TITLE, WHY_NOT } from '../../docTabs/words'
import { openFromFile, startNewDocument } from '../../persistence'
import { notify } from '../../persistence/notify'
import { picturesRestored } from '../../persistence/pictures'
import { inPractice } from '../../persistence/practice'
import { replaceDocument } from '../../persistence/replace'
import { asKept, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { savedToWorkspace } from '../agent/words'
import { SavedNotOpened, saveToWorkspace } from '../agent/workspace'
import { closeTab, closeTabs, inNewTab, landNext } from './openTabs'
import { everyTabIsTaken } from './room'
import { useDocTabs } from './store'
import { bringToFront, handIsBusy } from './swap'
import { linkedAs } from './taken'

/**
 * The commands of the diagrams' tabs, in both interfaces. Each is greyed with its
 * reason where it cannot run, does nothing while a shape is in hand or a label is typed, and is silent while
 * presenting (src/commands/presentKeys.ts names what is heard there, and none of these).
 *
 * The keys are the browser's own for its tabs with Alt added, since the browser keeps the plain ones. "Close
 * tab" has a chord of its own (`CLOSE_KEY`), not the browser's with Alt: on a Mac that one closes every window
 * of the app.
 */

/** The key of "Close tab", the same on both keyboards. Never heard in a field, where a Mac types a sign with it, nor again while it is held. */
const CLOSE_KEY = 'Alt+Shift+W'

export const TABS = {
  new: 'tabs.new',
  duplicate: 'tabs.duplicate',
  close: 'tabs.close',
  closeOthers: 'tabs.closeOthers',
  closeRight: 'tabs.closeRight',
  pin: 'tabs.pin',
  unpin: 'tabs.unpin',
  next: 'tabs.next',
  previous: 'tabs.previous',
  openInTab: 'file.openInTab',
} as const

export const goToId = (n: number): string => `tabs.go.${n}`

/** One row of the cheat sheet for the commands that differ only in direction or number; the others have rows of their own. */
const FAMILY = { id: 'tabs', title: FAMILY_TITLE }

/** The key held with a click for "always a new tab", as this platform names it. */
export const MOD_KEY = keyWord('Mod')

/** Where an opening lands as things stand, in one sentence: at the foot of the examples and with "New tab". */
export function landingRuleNow(): string {
  return inPractice() ? LANDING_IN_PRACTICE : landingRule(MOD_KEY)
}

const count = (): number => useDocTabs.getState().strip.tabs.length

/** Why no tab can be made now; undefined where one can. */
export function noNewTab(): string | undefined {
  if (inPractice()) return WHY_NOT.practice
  return everyTabIsTaken() ? WHY_NOT.full : undefined
}

/** Why there is no other tab to go to or to close; undefined where there is. */
export function noOtherTab(): string | undefined {
  if (inPractice()) return WHY_NOT.practice
  return hasOtherTabs(useDocTabs.getState().strip) ? undefined : WHY_NOT.oneTab
}

const front = (): string => useDocTabs.getState().strip.front

const NONE_TO_CLOSE: Record<Several, string> = { others: WHY_NOT.othersPinned, right: WHY_NOT.noneToRight }

/** Why closing `which` of the tab `key` would close nothing; undefined where it closes a tab. */
export function noneToClose(which: Several, key = front()): string | undefined {
  return noOtherTab() ?? (closedWith(useDocTabs.getState().strip, key, which).length > 0 ? undefined : NONE_TO_CLOSE[which])
}

/** Closes `which` of the tab `key` by one press: the tab itself stays open. */
export function closeSeveral(which: Several, key = front()): Promise<void> {
  return closeTabs(closedWith(useDocTabs.getState().strip, key, which), key)
}

/**
 * "New tab": an empty diagram in a tab of its own, in front, with the Build view open as after "New diagram".
 * It says nothing: what "New diagram" says of the diagram it replaced is taken down, since nothing was replaced.
 */
function newTab(): void {
  if (handIsBusy()) return
  const ui = useUI.getState()
  const up = new Set(ui.toasts.map((toast) => toast.id))
  landNext('tab')
  startNewDocument()
  // New diagram's own message is the last thing it says; one about a diagram the browser has no room for stays.
  const said = useUI.getState().toasts.at(-1)
  if (said && !up.has(said.id)) ui.dismissToast(said.id)
}

/** The names of the diagrams that are open, tab by tab. */
function openNames(): string[] {
  const { strip, kept } = useDocTabs.getState()
  return strip.tabs.flatMap((tab) => (tab.key === strip.front ? [useDoc.getState().doc.name] : kept[tab.key] ? [kept[tab.key].doc.name] : []))
}

/** Whether the tab `key` shows a diagram of the workspace: in front by its link, behind as its tab kept it. */
function isOfWorkspace(key: string): boolean {
  return (key === front() ? linkedAs(useDoc.getState()) : (useDocTabs.getState().kept[key]?.workspace ?? null)) !== null
}

/**
 * Brings the tab `key` to the front to be copied, by the one road, and waits for the pictures that its tab kept
 * apart. False where it does not come, or where the stage holds another drawing or a busy hand by then.
 */
async function cameToFront(key: string): Promise<boolean> {
  if (!(await bringToFront(key))) return false
  const brought = useDoc.getState().doc.id
  await picturesRestored()
  return useDoc.getState().doc.id === brought && front() === key && !handIsBusy() && noNewTab() === undefined
}

/**
 * The copy on the stage becomes a diagram of the workspace, by the one request that makes one, and where it is
 * saved is said. Where the workspace does not take it the copy stays a drawing of the browser, which is said
 * once with the workspace's reason; nothing is asked a second time.
 */
async function saveCopy(): Promise<void> {
  try {
    notify(savedToWorkspace(await saveToWorkspace(), false))
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)
    notify(error instanceof SavedNotOpened ? why : copyNotSaved(why), 'error')
  }
}

/**
 * "Duplicate tab": a copy of the whole diagram of the tab `key` in a new tab in front, as a diagram of its own
 * (src/docTabs/duplicate.ts). A tab that is behind comes to the front first and is copied as it stands on the
 * stage then; where it does not come, no copy is made and nothing is said. The copy is an opening that asks
 * for a tab, like "New tab": a drawing of the browser with changes that are not saved to a file, with nothing
 * selected and no layer in focus, and of that nothing is said. The copy of a diagram of the workspace is then
 * saved there at once as a new diagram.
 */
export async function duplicateTab(key = front()): Promise<void> {
  if (handIsBusy() || noNewTab() !== undefined) return
  const ofWorkspace = isOfWorkspace(key)
  if (key !== front() && !(await cameToFront(key))) return
  landNext('tab')
  replaceDocument(duplicateOf(asKept(useDoc.getState().doc), openNames()), { unsaved: true })
  // The ids inside the copy are those of the first, so what was selected and in focus there would stay so here.
  const ui = useUI.getState()
  ui.clearSelection()
  ui.setFocusLayers([])
  if (ofWorkspace) await saveCopy()
}

/**
 * "Open diagram in a new tab": the file a person picks opens beside the tab in front, as one from "Open
 * diagram" does; this one keeps its name and its key, and is greyed where no tab is free.
 */
async function openInTab(): Promise<void> {
  if (handIsBusy()) return
  await inNewTab(() => openFromFile())
}

function goTo(n: number): CommandDef {
  const missing = (): string | undefined => noOtherTab() ?? (n > count() ? WHY_NOT.noSuchTab(n) : undefined)
  return {
    id: goToId(n),
    title: goToTitle(n),
    group: 'File',
    // Never `allowInInputs`: AltGr and a digit reaches the app as this chord, and a person typing { [ ] } in a
    // field must not switch tabs.
    keys: [`Alt+Mod+${n}`],
    keywords: KEYWORDS.go,
    enabled: () => missing() === undefined,
    run: () => void bringToFront(useDocTabs.getState().strip.tabs[n - 1].key),
    meta: { family: FAMILY, unavailable: missing },
  }
}

/** Why the tab `key` cannot be pinned (`pinned`) or let go (not `pinned`); undefined where it can. */
export function noPin(pinned: boolean, key = front()): string | undefined {
  if (inPractice()) return WHY_NOT.practice
  if (isPinned(useDocTabs.getState().strip, key) !== pinned) return undefined
  return pinned ? WHY_NOT.pinned : WHY_NOT.notPinned
}

/** Pins the tab `key`, or lets it go. Nothing of a diagram changes: it is no step of Undo and nothing to save. */
export function setPinned(pinned: boolean, key = front()): void {
  if (handIsBusy()) return
  useDocTabs.setState({ strip: withPin(useDocTabs.getState().strip, key, pinned) })
}

/** "Pin tab" and "Unpin tab", of the tab in front: the one that cannot run is greyed and says why. */
function pinning(pinned: boolean): CommandDef {
  const name = pinned ? 'pin' : 'unpin'
  return {
    id: TABS[name],
    title: TITLE[name],
    group: 'File',
    keywords: KEYWORDS[name],
    enabled: () => noPin(pinned) === undefined,
    run: () => setPinned(pinned),
    meta: { unavailable: () => noPin(pinned) },
  }
}

/** "Close other tabs" and "Close tabs to the right", of the tab in front. */
function closing(which: Several): CommandDef {
  const name = which === 'others' ? 'closeOthers' : 'closeRight'
  return {
    id: TABS[name],
    title: TITLE[name],
    group: 'File',
    keywords: KEYWORDS[name],
    enabled: () => noneToClose(which) === undefined,
    run: () => closeSeveral(which),
    meta: { unavailable: () => noneToClose(which) },
  }
}

function beside(by: 1 | -1): CommandDef {
  const name = by === 1 ? 'next' : 'previous'
  return {
    id: TABS[name],
    title: TITLE[name],
    group: 'File',
    keys: [by === 1 ? 'Alt+Mod+PageDown' : 'Alt+Mod+PageUp'],
    keywords: KEYWORDS[name],
    enabled: () => noOtherTab() === undefined,
    run: () => void bringToFront(tabBeside(useDocTabs.getState().strip, by)),
    meta: { family: FAMILY, unavailable: noOtherTab },
  }
}

export function docTabCommands(): CommandDef[] {
  return [
    {
      id: TABS.new,
      title: TITLE.new,
      group: 'File',
      keys: ['Alt+Mod+T'],
      keywords: KEYWORDS.new,
      enabled: () => noNewTab() === undefined,
      run: newTab,
      meta: { hint: landingRuleNow, unavailable: noNewTab },
    },
    {
      id: TABS.duplicate,
      title: TITLE.duplicate,
      group: 'File',
      keywords: KEYWORDS.duplicate,
      enabled: () => noNewTab() === undefined,
      run: () => duplicateTab(),
      meta: { hint: DUPLICATE_HINT, unavailable: noNewTab },
    },
    {
      id: TABS.openInTab,
      title: TITLE.openInTab,
      group: 'File',
      keys: ['Shift+Mod+O'],
      keywords: KEYWORDS.openInTab,
      enabled: () => noNewTab() === undefined,
      run: openInTab,
      meta: { unavailable: noNewTab },
    },
    {
      id: TABS.close,
      title: TITLE.close,
      group: 'File',
      keys: [CLOSE_KEY],
      keywords: KEYWORDS.close,
      enabled: () => noOtherTab() === undefined,
      run: () => closeTab(front()),
      meta: { unavailable: noOtherTab },
    },
    closing('others'),
    closing('right'),
    pinning(true),
    pinning(false),
    beside(1),
    beside(-1),
    ...Array.from({ length: TABS_WITH_A_KEY }, (_, i) => goTo(i + 1)),
  ]
}

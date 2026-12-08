import { browserKey, savedTabJson, saveTabJson, writeTabItem } from '../../store/browserMemory'
import { leanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { modeGivesSidePanelBack, modeLeavesSidePanelAsLaid, modeTakesSidePanel } from '../sidePanel/away'
import { BUILD_ONLY_ENDED } from './words'

/**
 * The distraction-free build (most windows are hidden, so that a person can keep their mind on building a
 * factory and on thinking it through): what the mode does to the windows a person can open.
 *
 * ONE FLAG: `useUI.buildOnly`. Whoever turns it on or off does that one thing (the mode's own way in and out,
 * below, which the command of src/commands/defs/modes.ts takes; src/store/sync.ts when another view opens, AI
 * factory is left or a name is to be typed in the top bar; a practice session, which starts fresh). This file
 * follows the flag. As it turns on, what is open (the two panels, the tab in front, Build's dock) is remembered
 * and CLOSED in the store, not hidden: so every command that brings one of them works in the mode as it always
 * does, and brings it alone. As it turns off, what was remembered is given back exactly; but for the tab in
 * front where another view has opened, which is that view's to say (`giveBack`).
 *
 * THE VIEW COMES BACK BY THE MODE'S OWN WAY OUT, AND BY NO OTHER. The mode is Build's: turned on in another view
 * it goes to Build first (`beginBuildOnly`), and its own way out opens that view again (`leaveBuildOnly`), which
 * brings its tab, its card and its bars as whenever it opens. Where another hand ends the mode (a view a person
 * opened, Basic, a name's field) the person stays where that hand took them, and the end is SAID: the windows
 * came back unasked.
 *
 * THE SIDE PANEL HAS ONE KEEPER, src/ui/sidePanel/away.ts, which a person's hide and a narrow window go through
 * as well: this file tells it when the mode takes the panel and when it gives it back, so that no hand gives
 * back over what another closed. What this file keeps itself is Build's dock.
 *
 * What is remembered is kept for this tab (src/store/browserMemory.ts: the dock under this file's key, the side
 * panel under its keeper's): a page that is loaded again in the mode starts without the mode, with the windows
 * as they were before it. But for a mode that begins in the simple UI (UI-v2), where every dock is closed until
 * it is asked for and nothing of one is kept: there the tab keeps nothing (`remember`).
 */

/** What this file keeps of what a person can open beside the stage, as it was before the mode closed it. */
interface Windows {
  /** Whether Build's dock was open. */
  dockOpen: boolean
}

const WINDOWS_KEY = browserKey('buildOnly.windows')

let before: Windows | null = null

/** The view the mode's own way in was last taken in: where its own way out goes. */
let cameFrom: AnyView = 'build'

/** True while the mode's own way out turns the flag off: an end that was asked for is not said. */
let leaving = false

/** What the tab kept under the key, when it is what this file keeps there. */
function kept(): Windows | null {
  const saved = savedTabJson(WINDOWS_KEY)
  if (typeof saved !== 'object' || saved === null) return null
  const { dockOpen } = saved as Partial<Record<keyof Windows, unknown>>
  return typeof dockOpen === 'boolean' ? { dockOpen } : null
}

function remember(windows: Windows | null): void {
  before = windows
  if (windows && !leanInUse()) saveTabJson(WINDOWS_KEY, windows)
  else writeTabItem(WINDOWS_KEY, null)
}

/**
 * For who holds the docks while the simple UI is in use (../factory/leanDocks.ts): whether Build's dock was open
 * as the mode holds it, with `open` laid in its place for the mode to give back as it ends. Null outside the
 * mode, where nothing changes. Laid for the page alone: what the tab keeps stays what it was.
 */
export function modeHoldsBuildDock(open: boolean): boolean | null {
  if (!before) return null
  const held = before.dockOpen
  before = { dockOpen: open }
  return held
}

/**
 * Opens or closes Build's dock. `asAChoice`: through the store's own setter, which keeps a dock in the browser as
 * a person's choice; that setter speaks of the open view's dock, so it is taken only while Build is open.
 */
function setBuildDock(open: boolean, asAChoice: boolean): void {
  const ui = useUI.getState()
  if (ui.dock.build.open === open) return
  if (asAChoice && ui.factoryView === 'build') ui.setDock({ open })
  else useUI.setState({ dock: { ...ui.dock, build: { ...ui.dock.build, open } } })
}

/**
 * Closes the windows: the side panel by its keeper. The dock is closed past the store's remembering setter: the
 * browser goes on keeping what the person chose for it, so a page loaded again finds the dock as it was before
 * the mode.
 */
function closeWindows(): void {
  modeTakesSidePanel()
  setBuildDock(false, false)
}

/**
 * Gives the windows back as they were. The dock goes through the remembering setter, so that a dock the person
 * opened and shut again in the mode is not what the browser keeps. `tabToo` is false where another view has
 * opened: which tab stands in front there is that view's to say, as whenever it opens.
 */
function giveBack(windows: Windows, tabToo: boolean): void {
  modeGivesSidePanelBack(tabToo)
  setBuildDock(windows.dockOpen, true)
}

useUI.subscribe((state, prev) => {
  if (state.buildOnly === prev.buildOnly) return
  if (state.buildOnly) {
    remember({ dockOpen: state.dock.build.open })
    closeWindows()
    return
  }
  const windows = before
  remember(null)
  // A hand that lays the windows itself as it ends the mode has said what they are (a practice session, which
  // starts every tutorial fresh: src/tutorials/freshStage.ts): nothing older is laid over that.
  if (!windows || state.panels !== prev.panels || state.sidePanel !== prev.sidePanel) return modeLeavesSidePanelAsLaid()
  const anotherViewOpened = state.appMode === 'factory' && state.factoryView !== 'build'
  giveBack(windows, !anotherViewOpened)
  // Another hand ended the mode: the windows are back though nobody asked for them, and that is said. Not while
  // presenting: the stage is shown alone there, so "the windows are back" would be untrue on the screen.
  if (!leaving && !state.presenting) state.toast(BUILD_ONLY_ENDED)
})

/** The mode's own way in. It is Build's: turned on in another view it goes to Build first. */
export function beginBuildOnly(): void {
  const ui = useUI.getState()
  cameFrom = ui.factoryView
  ui.setFactoryView('build')
  ui.setBuildOnly(true)
}

/**
 * The mode's own way out. The windows come back as they were while Build is still open (the follower above),
 * and then the view the mode was turned on in opens as it always opens.
 */
export function leaveBuildOnly(): void {
  leaving = true
  try {
    useUI.getState().setBuildOnly(false)
  } finally {
    leaving = false
  }
  useUI.getState().setFactoryView(cameFrom)
}

/*
 * A page that was loaded again in the mode: the mode is not kept, so this page starts without it, and the
 * windows it had closed are given back before anything is drawn: the dock here, the side panel by its keeper
 * as that file loads.
 */
const left = kept()
if (left) {
  remember(null)
  setBuildDock(left.dockOpen, true)
}

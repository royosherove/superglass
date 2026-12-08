import { useUI } from '../../store/uiStore'
import type { AnyView, DockState } from '../../store/uiStore'
import { modeHoldsBuildDock } from '../modes/buildOnly'
import { docksNobodyChose, layDocksAsNobodys } from './lifecycle'

/**
 * The panels under the drawing in the simple UI, UI-v2 (../../store/shellChoice.ts): every view's dock is closed
 * there until a person asks for it, and the classic UI gets back exactly what it had. Beside the side panel's
 * keeper (../sidePanel/away.ts), which does the same for the side panel; the switch's deed calls both
 * (../../commands/shellSwitch.ts).
 *
 * What the classic UI had is held here for as long as the simple UI is in use, for the page and no longer: after
 * a reload in the simple UI the classic UI gets its docks as a page starts them. Every dock is laid through the
 * lifecycle's door (./lifecycle.ts), never through the store's setter: so none of it is taken for a person's
 * choice, nothing is kept in the browser, and a dock nobody chose goes on following what its view registers.
 */

/**
 * What the classic UI had: the store's record of docks, the views nobody had chosen for, and whether Build's
 * dock was open, which the distraction-free build may hold in the store's place. Null where nothing is held.
 */
let held: { docks: Record<AnyView, DockState>; nobodys: AnyView[]; buildOpen: boolean } | null = null

/**
 * The simple UI comes into use, a page starts in it, or "Put the window back as it opens" has laid the docks
 * there: what the classic UI has is held, where nothing is held yet, and every dock is closed at the height it has.
 */
export function leanTakesDocks(): void {
  const docks = useUI.getState().dock
  // Inside the distraction-free build it is the mode that holds Build's dock: it is told to give "closed" back.
  held ??= { docks, nobodys: docksNobodyChose(), buildOpen: modeHoldsBuildDock(false) ?? docks.build.open }
  const closed = Object.entries(docks).map(([view, dock]) => [view, dock.open ? { ...dock, open: false } : dock])
  layDocksAsNobodys(Object.fromEntries(closed), [])
}

/**
 * The simple UI goes out of use: every view's dock is the very entry the classic UI had, over whatever the store
 * has since (a view that was added meanwhile keeps its own), and the views nobody had chosen for are nobody's
 * again. Build's dock across the distraction-free build: while the mode is on, the mode is told what to give
 * back and the dock stays closed; where the mode held it at the taking and has ended since, it is open or closed
 * as the mode held it.
 */
export function leanGivesDocksBack(): void {
  if (!held) return
  const { docks, nobodys, buildOpen } = held
  held = null
  const now = useUI.getState().dock
  const modeHolds = modeHoldsBuildDock(buildOpen) !== null
  const build = modeHolds ? now.build : docks.build.open === buildOpen ? docks.build : { ...docks.build, open: buildOpen }
  layDocksAsNobodys({ ...now, ...docks, build }, nobodys)
}

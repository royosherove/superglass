import { useUI } from '../../../store/uiStore'
import type { AnyView, AppMode, SidePanelTab } from '../../../store/uiStore'
import { sideViewTab, useSideViewTab } from '../../agent/sideTabs'

/**
 * Whether the view's own tab of the side panel is in sight (the owner's feature "lucks"). The side panel keeps
 * every tab's panel in the page while another is showing, so what stands in Simulate's tab (the standing of the
 * luck on the stage, the line under each expectation) is mounted where nobody sees it: under "Design" or
 * "Agent", and while the interface is hidden. A count is asked only where something on the screen shows one,
 * so those ask for none meanwhile.
 *
 * Out of sight is said only where it is known: the side panel has the view's tab and shows another, or the
 * interface is hidden. A component that stands in no side panel at all (a test, a gallery) is in sight.
 */

/** What the answer depends on: these fields of `useUI`. */
type SightState = { showUI: boolean; appMode: AppMode; factoryView: AnyView; sidePanel: SidePanelTab }

/** True while the view's own tab is what the side panel shows, asked of the stores as they are now. */
export function tabInSight(ui: SightState = useUI.getState()): boolean {
  return ui.showUI && (sideViewTab(ui) === null || ui.sidePanel === 'view')
}

/** The same for a component: it draws again when the tab comes into sight or goes out of it. */
export function useTabInSight(): boolean {
  const showUI = useUI((s) => s.showUI)
  const sidePanel = useUI((s) => s.sidePanel)
  const view = useSideViewTab()
  return showUI && (view === null || sidePanel === 'view')
}

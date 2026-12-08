import { useUI } from '../../store/uiStore'
import type { AnyView, AppMode, SidePanelTab } from '../../store/uiStore'
import { factoryViewParts, useFactoryViewParts } from '../factory/slots'

/**
 * Which tabs the side panel has and which of them is showing (docs/design/ai-factory-core.md, 1.2 and 4.1).
 *
 * Basic has two tabs, Design and Agent, as it always had. The AI factory interface has a third in front of
 * them: the open view's own tab, named after the view (the name is the factory shell's: `FACTORY_VIEW_INFO` in
 * src/ui/factory/views.ts, which the strip's tabs use too). A view has that tab when it has put a panel in its
 * place (`registerFactoryView(view, { Panel })`, src/ui/factory/slots.ts). Build never has one: Design is its
 * panel.
 *
 * `useUI.sidePanel` says which tab the person asked for. 'view' means "the open view's own tab" whichever view
 * that is, so it stays 'view' while the person goes from one view to another, and where there is no such tab
 * (Basic, Build, a view with no panel) it shows Design. Everything that needs to know what is on the screen
 * asks `shownSideTab()`, not the store.
 */

/** What the tabs depend on: these fields of `useUI`. */
export interface SideTabsState {
  appMode: AppMode
  factoryView: AnyView
  sidePanel: SidePanelTab
}

function hasRegisteredPanel(view: AnyView): boolean {
  return factoryViewParts(view).Panel !== undefined
}

/**
 * The view whose own tab the side panel has right now, or null when it has none: in Basic, in Build, and for a
 * view that has put no panel in its place.
 */
export function sideViewTab(
  ui: Pick<SideTabsState, 'appMode' | 'factoryView'> = useUI.getState(),
  hasPanel: (view: AnyView) => boolean = hasRegisteredPanel,
): AnyView | null {
  if (ui.appMode !== 'factory' || ui.factoryView === 'build') return null
  return hasPanel(ui.factoryView) ? ui.factoryView : null
}

/** The tabs, in their order on the screen. */
export function sideTabOrder(view: AnyView | null): SidePanelTab[] {
  return view === null ? ['design', 'agent'] : ['view', 'design', 'agent']
}

/** The tab that is on the screen: the one asked for, or Design when 'view' is asked for and there is no such tab. */
export function shownSideTab(ui: SideTabsState = useUI.getState(), hasPanel?: (view: AnyView) => boolean): SidePanelTab {
  if (ui.sidePanel !== 'view') return ui.sidePanel
  return sideViewTab(ui, hasPanel) === null ? 'design' : 'view'
}

/** `sideViewTab` for a component: it draws again when the interface, the view or what the view registered changes. */
export function useSideViewTab(): AnyView | null {
  const appMode = useUI((s) => s.appMode)
  const factoryView = useUI((s) => s.factoryView)
  const hasPanel = useFactoryViewParts(factoryView).Panel !== undefined
  return sideViewTab({ appMode, factoryView }, () => hasPanel)
}

/** `shownSideTab` for a component. */
export function useShownSideTab(): SidePanelTab {
  const sidePanel = useUI((s) => s.sidePanel)
  const view = useSideViewTab()
  return sidePanel === 'view' && view === null ? 'design' : sidePanel
}

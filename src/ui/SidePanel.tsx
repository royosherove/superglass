import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLeanLines } from '../app/leanFolder'
import { useLeanInUse } from '../store/shellChoice'
import { isBuiltInView, useUI } from '../store/uiStore'
import type { SidePanelTab } from '../store/uiStore'
import { doorAtTheCard, focusAgentChat } from './agent/actions'
import { AgentPanel } from './agent/AgentPanel'
import { useWorkingChord } from './agent/run'
import { shownSideTab, sideTabOrder, useShownSideTab, useSideViewTab } from './agent/sideTabs'
import { Boundary } from './Boundary'
import { ViewPanel } from './factory/ViewPanel'
import { FACTORY_VIEW_INFO, viewName as nameOfView } from './factory/views'
import { Inspector } from './Inspector'
import { TabPanel, Tabs } from './kit'
import type { TabOption } from './kit'
import { LayersPanel } from './LayersPanel'
import { useSidePartsInPage } from './sidePanel/away'
import { HideSideButton } from './sidePanel/SideButtons'
import '../styles/agent.css'

/** The `id` the tabs and their panels are tied by: a tab is `side-tab-<value>`, its panel `side-panel-<value>`. */
const TABS = 'side'

/** True while the keyboard is on the view's own tab or on something inside that tab's panel. */
function keyboardIsInViewTab(): boolean {
  const active = document.activeElement
  return active instanceof HTMLElement && (active.id === `${TABS}-tab-view` || active.closest(`#${TABS}-panel-view`) !== null)
}

/**
 * What the side of the app shows, under its tabs. `useUI.sidePanel` says which was asked for; which tabs there
 * are and which is showing is worked out in agent/sideTabs.ts.
 *
 * In Basic there are two: "Design" (the layers and the properties of the selection) and "Agent" (the chat with
 * an agent, docs/ARCHITECTURE.md §4.16). The AI factory interface puts a third in front of them, named after
 * the view that is open ("Story", "Simulate", "Observe"), which shows what that view put there
 * (docs/design/ai-factory-core.md, 1.2). Build has no tab of its own, and neither has a view that has put
 * nothing there: Design is their panel. Going from one view to another leaves the side panel on "the view's
 * tab", which then shows the other view's panel.
 *
 * Every tab's panel stays mounted while another is showing, so the chat keeps its place and its draft while you
 * work in Design or in the view's tab, and folded sections stay folded.
 *
 * In the simple UI (UI-v2) no tab is drawn: one page stands at a time (src/ui/sidePanel/away.ts) under the sheet's
 * head, which names it and carries the id the panel that shows is named by.
 */
export function SidePanel() {
  // The parts that are open; and while the panel is away, the ones that come back with it, out of sight.
  const panels = useSidePartsInPage()
  const view = useSideViewTab()
  const tab = useShownSideTab()
  // A tab shows the keys that would open it as the keys are set. While single-key shortcuts are off, J alone does
  // nothing, so the Agent tab says Mod+J; and Shift+J types a J, so the view's tab then shows no keys.
  const chatChord = useWorkingChord('agent.chat')
  const viewChord = useWorkingChord('factory.panel')
  // Set when another view, or the other interface, takes the place of the view the keyboard was in.
  const keyboardWasInViewTab = useRef(false)
  // In the simple UI (UI-v2) one page stands at a time under a head that names it, in the place of the tabs: its folder's part, once that has come.
  const lean = useLeanLines(useLeanInUse())

  useEffect(
    () =>
      useUI.subscribe((now, before) => {
        // A layer's name is edited in its row of the layers panel, which is in the Design tab: when that starts
        // (Rename layer, Shift+Enter) while another tab is showing, Design is shown. Switched in the same breath as the
        // change, not after the next render, so that the name field appears where it can take the cursor.
        if (now.renamingLayerId !== null && before.renamingLayerId === null && shownSideTab(now) !== 'design') now.setSidePanel('design')
        // Asked now, while the tab and the panel that are about to change are still on the screen.
        if (now.factoryView !== before.factoryView || now.appMode !== before.appMode) keyboardWasInViewTab.current = keyboardIsInViewTab()
      }),
    [],
  )

  // The view's tab went away, or its panel now holds another view's, while the keyboard was there: what had the
  // keyboard is gone from the screen. It goes to the tab that is showing now, so that it stays in the side panel
  // (with nothing focused the keys are the stage's, and Tab would walk the shapes).
  useLayoutEffect(() => {
    if (!keyboardWasInViewTab.current) return
    keyboardWasInViewTab.current = false
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body && active.isConnected) return
    document.getElementById(`${TABS}-tab-${shownSideTab()}`)?.focus({ preventScroll: true })
  }, [view])

  const show = (next: SidePanelTab) => {
    useUI.getState().setSidePanel(next)
    // A click on "Agent" is a wish to type; arrowing along the tabs keeps the keyboard on the tabs.
    if (next === 'agent' && !document.activeElement?.matches(':focus-visible')) focusAgentChat(true)
  }

  // The view's name is the one its tab in the strip has.
  const viewName = view === null ? '' : isBuiltInView(view) ? FACTORY_VIEW_INFO[view].name : nameOfView(view)
  const options: Record<SidePanelTab, TabOption<SidePanelTab>> = {
    view: { value: 'view', label: viewName, title: `The ${viewName} view's panel`, shortcut: viewChord },
    design: { value: 'design', label: 'Design', title: 'Layers and properties' },
    agent: { value: 'agent', label: 'Agent', title: 'Build with an agent', shortcut: chatChord },
  }

  return (
    <div className="side">
      {lean ? (
        // A boundary of its own: the window has none round this cell, and a head that failed must leave the page under it standing.
        <Boundary name="Side panel head">
          <lean.SheetHead tab={tab} viewName={viewName} />
        </Boundary>
      ) : (
        <div className="side__head">
          <Tabs id={TABS} aria-label="Side panel" value={tab} onChange={show} onPressOpen={(inFront) => inFront === 'agent' && doorAtTheCard()} tabs={sideTabOrder(view).map((value) => options[value])} />
          <HideSideButton />
        </div>
      )}
      {view !== null && (
        <TabPanel tabs={TABS} value="view" className="side__panel" hidden={tab !== 'view'} data-view-panel={view}>
          {/* A new boundary for each view: one view's panel that stopped working says nothing about the next. */}
          <Boundary key={view} name={`${viewName} panel`}>
            <ViewPanel />
          </Boundary>
        </TabPanel>
      )}
      <TabPanel tabs={TABS} value="design" className="side__panel" hidden={tab !== 'design'}>
        {panels.layers && (
          <Boundary name="Layers panel">
            <LayersPanel headed={lean !== null} />
          </Boundary>
        )}
        {panels.inspector && (
          <Boundary name="Properties panel">
            <Inspector />
          </Boundary>
        )}
      </TabPanel>
      <TabPanel tabs={TABS} value="agent" className="side__panel" hidden={tab !== 'agent'}>
        <Boundary name="Agent chat">
          <AgentPanel active={tab === 'agent'} />
        </Boundary>
      </TabPanel>
    </div>
  )
}

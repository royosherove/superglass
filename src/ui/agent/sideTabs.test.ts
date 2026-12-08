import { afterEach, describe, expect, it } from 'vitest'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import type { AppMode, FactoryView, SidePanelTab } from '../../store/uiStore'
import { registerFactoryView } from '../factory/slots'
import { shownSideTab, sideTabOrder, sideViewTab } from './sideTabs'

/** Which tabs the side panel has and which one shows: the rule itself. The panel on the screen is in SidePanel.test.tsx. */

const Panel = () => null
const everyViewHasOne = () => true
const noViewHasOne = () => false
const OWN_TAB: FactoryView[] = ['story', 'simulate', 'observe']

describe('the view that has a tab of its own in the side panel', () => {
  it('is none in Basic, whichever view was open last and whatever the views put in their places', () => {
    for (const factoryView of FACTORY_VIEWS) {
      expect(sideViewTab({ appMode: 'basic', factoryView }, everyViewHasOne)).toBeNull()
      expect(sideViewTab({ appMode: 'basic', factoryView }, noViewHasOne)).toBeNull()
    }
  })

  it('is none in Build, even if Build were to put a panel there: Design is its panel', () => {
    expect(sideViewTab({ appMode: 'factory', factoryView: 'build' }, everyViewHasOne)).toBeNull()
    expect(sideViewTab({ appMode: 'factory', factoryView: 'build' }, noViewHasOne)).toBeNull()
  })

  it('is the open view in Story, Simulate and Observe, once that view has put a panel there', () => {
    for (const factoryView of OWN_TAB) {
      expect(sideViewTab({ appMode: 'factory', factoryView }, everyViewHasOne)).toBe(factoryView)
      expect(sideViewTab({ appMode: 'factory', factoryView }, noViewHasOne)).toBeNull()
      // Only the open view's panel counts.
      expect(sideViewTab({ appMode: 'factory', factoryView }, (view) => view !== factoryView)).toBeNull()
    }
  })
})

describe('the tabs, in their order', () => {
  it('are Design and Agent where no view has a tab, and the view, Design, Agent where one has', () => {
    expect(sideTabOrder(null)).toEqual(['design', 'agent'])
    for (const view of OWN_TAB) expect(sideTabOrder(view)).toEqual(['view', 'design', 'agent'])
  })
})

describe('the tab that is on the screen', () => {
  const cases: Array<{ appMode: AppMode; factoryView: FactoryView; registered: boolean; view: SidePanelTab }> = []
  for (const appMode of ['factory', 'basic'] as const) {
    for (const factoryView of FACTORY_VIEWS) {
      for (const registered of [true, false]) {
        const hasTab = appMode === 'factory' && factoryView !== 'build' && registered
        cases.push({ appMode, factoryView, registered, view: hasTab ? 'view' : 'design' })
      }
    }
  }

  it.each(cases)('in $appMode, $factoryView, a panel registered: $registered: "view" shows $view', ({ appMode, factoryView, registered, view }) => {
    const hasPanel = () => registered
    expect(shownSideTab({ appMode, factoryView, sidePanel: 'view' }, hasPanel)).toBe(view)
    // Design and Agent are there in every interface and every view, and show when asked for.
    expect(shownSideTab({ appMode, factoryView, sidePanel: 'design' }, hasPanel)).toBe('design')
    expect(shownSideTab({ appMode, factoryView, sidePanel: 'agent' }, hasPanel)).toBe('agent')
  })
})

describe('with the app\'s own state and what the views registered (src/ui/factory/slots.ts)', () => {
  const takeBack: Array<() => void> = []
  const start = useUI.getState()
  afterEach(() => {
    for (const undo of takeBack.splice(0)) undo()
    useUI.setState({ appMode: start.appMode, factoryView: start.factoryView, sidePanel: start.sidePanel })
  })

  it('follows a view as it registers its panel and takes it back', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'story', sidePanel: 'view' })
    expect(sideViewTab()).toBeNull()
    expect(shownSideTab()).toBe('design')

    takeBack.push(registerFactoryView('story', { Panel }))
    expect(sideViewTab()).toBe('story')
    expect(shownSideTab()).toBe('view')

    // Another view is open: its own panel is what counts.
    useUI.setState({ factoryView: 'observe' })
    expect(sideViewTab()).toBeNull()
    expect(shownSideTab()).toBe('design')
    // What was asked for is kept, so the tab is back when a view that has one opens.
    expect(useUI.getState().sidePanel).toBe('view')
    useUI.setState({ factoryView: 'story' })
    expect(shownSideTab()).toBe('view')

    takeBack.pop()?.()
    expect(sideViewTab()).toBeNull()
    expect(shownSideTab()).toBe('design')
  })

  it('counts a view that registered other parts, and no panel, as having no tab', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'simulate', sidePanel: 'view' })
    takeBack.push(registerFactoryView('simulate', { Dock: Panel, Card: Panel }))
    expect(sideViewTab()).toBeNull()
    expect(shownSideTab()).toBe('design')
  })
})

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { freshSession, useUI } from '../../store/uiStore'
import type { SidePanelTab } from '../../store/uiStore'
import { registerFactoryView } from '../factory/slots'
import '../modes/buildOnly'
import { broughtBack, laySheet, sheetPage, sideDoorShown, sidePanelGivesWay, sidePanelHasRoom, sidePanelIsPointedAt, sidePanelOnScreen, toggleSidePanel, viewOpensOn } from './away'
import { BOTH, hideSidePanel, showSidePanel } from './testing'
import { startShell } from '../../store/shellChoice'
import { leanGivesSidePanelBack, leanStartsSidePanel, leanTakesSidePanel } from './away'

/** What the side panel shows: the two parts of the Design tab, and the tab that was asked for. */
type SideOpen = Parameters<typeof broughtBack>[0]

const NONE = { layers: false, inspector: false }
const CLOSED: SideOpen = { panels: NONE, sidePanel: 'design' }

/** What the store holds of the side panel. */
const side = (): SideOpen => ({ panels: useUI.getState().panels, sidePanel: useUI.getState().sidePanel })
const lay = (panels: SideOpen['panels'], sidePanel: SidePanelTab = 'design'): void => useUI.setState({ panels, sidePanel })
/** The window is as narrow as the app's own rule says, or wide again. */
const narrow = (is: boolean): void => void vi.stubGlobal('matchMedia', () => ({ matches: is }))
const becomesNarrow = (): void => {
  narrow(true)
  sidePanelGivesWay()
}
const becomesWide = (): void => {
  narrow(false)
  sidePanelHasRoom()
}

/** The distraction-free build as the app turns it on and off: the store's flag, which src/ui/modes/buildOnly.ts follows. */
const mode = (on: boolean): void => useUI.getState().setBuildOnly(on)

beforeEach(() => {
  // A page as it starts, in a wide window: whatever a test before left put away or taken comes back and is forgotten.
  vi.unstubAllGlobals()
  useUI.setState({ ...freshSession(), appMode: 'factory', factoryView: 'build', exporting: false })
})

afterEach(() => vi.unstubAllGlobals())

describe('what the panel shows as it comes back', () => {
  it('is what was open, under the tab that was in front, where nothing is in front now', () => {
    expect(broughtBack({ panels: BOTH, sidePanel: 'design' }, CLOSED)).toEqual({ panels: BOTH, sidePanel: 'design' })
    expect(broughtBack({ panels: { layers: true, inspector: false }, sidePanel: 'agent' }, CLOSED)).toEqual({
      panels: { layers: true, inspector: false },
      sidePanel: 'agent',
    })
  })

  it('keeps a chat or a view’s tab that was opened meanwhile in front, over the parts that were open', () => {
    expect(broughtBack({ panels: BOTH, sidePanel: 'design' }, { panels: NONE, sidePanel: 'agent' })).toEqual({ panels: BOTH, sidePanel: 'agent' })
    expect(broughtBack({ panels: BOTH, sidePanel: 'agent' }, { panels: NONE, sidePanel: 'view' })).toEqual({ panels: BOTH, sidePanel: 'view' })
  })

  it('keeps a part that was opened meanwhile beside the parts that were open, with Design in front', () => {
    const now: SideOpen = { panels: { layers: false, inspector: true }, sidePanel: 'design' }
    expect(broughtBack({ panels: { layers: true, inspector: false }, sidePanel: 'agent' }, now)).toEqual({ panels: BOTH, sidePanel: 'design' })
  })
})

describe('whether the side panel has something to show', () => {
  it('has nothing with Design in front and neither of its parts open', () => {
    lay(NONE)
    expect(sidePanelOnScreen()).toBe(false)
    lay({ layers: false, inspector: true })
    expect(sidePanelOnScreen()).toBe(true)
    lay(NONE, 'agent')
    expect(sidePanelOnScreen()).toBe(true)
  })

  it('asks which tab shows, not which was asked for: a view with no tab of its own shows Design', () => {
    lay(NONE, 'view')
    expect(sidePanelOnScreen()).toBe(false)
    registerFactoryView('simulate', { Panel: () => null })
    useUI.setState({ factoryView: 'simulate' })
    expect(sidePanelOnScreen()).toBe(true)
  })

  it('is on the screen only while the interface is shown', () => {
    expect(sidePanelOnScreen()).toBe(true)
    useUI.setState({ showUI: false })
    expect(sidePanelOnScreen()).toBe(false)
  })
})

describe('the button at the window’s edge', () => {
  const ui = { showUI: true, buildOnly: false, exporting: false, presenting: false }

  it('stands there while the panel is away and the interface is shown', () => {
    expect(sideDoorShown(ui, false)).toBe(true)
    expect(sideDoorShown(ui, true)).toBe(false)
  })

  it('is in no picture, not while presenting, and not while the interface is hidden', () => {
    expect(sideDoorShown({ ...ui, exporting: true }, false)).toBe(false)
    expect(sideDoorShown({ ...ui, presenting: true }, false)).toBe(false)
    expect(sideDoorShown({ ...ui, showUI: false }, false)).toBe(false)
  })

  it('is not there in the distraction-free build, whose promise is a bare stage', () => {
    expect(sideDoorShown({ ...ui, buildOnly: true }, false)).toBe(false)
  })
})

describe('a person hides the side panel', () => {
  it.each<[string, SideOpen]>([
    ['Design with both parts', { panels: BOTH, sidePanel: 'design' }],
    ['Design with the layers alone', { panels: { layers: true, inspector: false }, sidePanel: 'design' }],
    ['the chat', { panels: BOTH, sidePanel: 'agent' }],
    ['a view’s own tab', { panels: { layers: false, inspector: true }, sidePanel: 'view' }],
  ])('%s goes, and comes back as it was', (_, was) => {
    lay(was.panels, was.sidePanel)
    hideSidePanel()
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual(was)
  })

  it('takes the keyboard out of the panel and leaves it alone elsewhere', () => {
    document.body.innerHTML = '<aside class="app__side"><button id="in">Layers</button></aside><button id="out">Zoom</button>'
    document.getElementById('in')!.focus()
    hideSidePanel()
    expect(document.activeElement).toBe(document.body)
    showSidePanel()
    document.getElementById('out')!.focus()
    hideSidePanel()
    expect(document.activeElement?.id).toBe('out')
  })

  it('"Show side panel" hides it while it is on the screen and brings it back while it is not', () => {
    toggleSidePanel()
    expect(sidePanelOnScreen()).toBe(false)
    toggleSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'design' })
  })

  it('"Show side panel" with the interface hidden shows the interface, and the panel that was open stays', () => {
    lay({ layers: true, inspector: false }, 'agent')
    useUI.setState({ showUI: false })
    toggleSidePanel()
    expect(useUI.getState().showUI).toBe(true)
    expect(side()).toEqual({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
  })

  it('asked for with nothing remembered, the panel comes as a page starts it', () => {
    lay(NONE)
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'design' })
  })
})

describe('something else brings the panel after a person hid it', () => {
  it('the chat comes in front, and the parts that were open come back under it', () => {
    lay({ layers: true, inspector: false })
    hideSidePanel()
    useUI.getState().setSidePanel('agent')
    expect(side()).toEqual({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
  })

  it('a part that is asked for comes with the parts that were open', () => {
    lay({ layers: true, inspector: false })
    hideSidePanel()
    useUI.getState().togglePanel('inspector')
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'design' })
  })

  it('a capture that opens a view on its way and puts the tab back leaves the panel away, as it was hidden', () => {
    lay({ layers: true, inspector: false }, 'agent')
    hideSidePanel()
    useUI.setState({ exporting: true })
    useUI.getState().setSidePanel('view')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'view' })
    useUI.getState().setSidePanel('design')
    useUI.setState({ exporting: false })
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
  })

  it('what is hidden after that is remembered anew', () => {
    hideSidePanel()
    useUI.getState().setSidePanel('agent')
    useUI.getState().togglePanel('layers')
    hideSidePanel()
    showSidePanel()
    expect(side()).toEqual({ panels: { layers: false, inspector: true }, sidePanel: 'agent' })
  })
})

describe('in the distraction-free build, which takes the panel for as long as it lasts', () => {
  it('what a key of the mode brought is put away, and is not remembered', () => {
    lay({ layers: true, inspector: false })
    mode(true)
    useUI.getState().togglePanel('inspector')
    hideSidePanel()
    expect(side()).toEqual(CLOSED)
    // The mode ends and gives back what it took: nothing of the mode's visit is laid over that.
    mode(false)
    expect(side()).toEqual({ panels: { layers: true, inspector: false }, sidePanel: 'design' })
  })

  it('what a key brings comes alone, whatever a person hid before the mode began', () => {
    hideSidePanel()
    mode(true)
    useUI.getState().togglePanel('inspector')
    expect(side()).toEqual({ panels: { layers: false, inspector: true }, sidePanel: 'design' })
    hideSidePanel()
    // The mode ends with the panel away, as it was before it: the person's own hide still stands, and comes back whole.
    mode(false)
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'design' })
  })

  it('asked for in the mode, the panel comes as a person hid it before, and their hide still stands after the mode', () => {
    const was: SideOpen = { panels: { layers: false, inspector: true }, sidePanel: 'agent' }
    lay(was.panels, was.sidePanel)
    hideSidePanel()
    mode(true)
    showSidePanel()
    expect(side()).toEqual(was)
    mode(false)
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual(was)
  })

  it('asked for in the mode, the panel comes as the mode took it', () => {
    const was: SideOpen = { panels: { layers: true, inspector: false }, sidePanel: 'agent' }
    lay(was.panels, was.sidePanel)
    mode(true)
    showSidePanel()
    expect(side()).toEqual(was)
  })

  it('what a key brought and nobody put away goes as the mode ends, and a person’s own hide of before still stands', () => {
    lay({ layers: true, inspector: false }, 'agent')
    hideSidePanel()
    mode(true)
    useUI.getState().togglePanel('inspector')
    mode(false)
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
  })

  it('a narrow window made wide in the mode leaves the stage bare, and the mode ends with the panel as it was before the window and the mode took it', () => {
    const was: SideOpen = { panels: { layers: true, inspector: false }, sidePanel: 'agent' }
    lay(was.panels, was.sidePanel)
    becomesNarrow()
    mode(true)
    becomesWide()
    expect(side()).toEqual(CLOSED)
    mode(false)
    expect(side()).toEqual(was)
  })

  it('a window that becomes narrow in the mode puts away what the mode holds: away when the mode ends there, back when the window is wide again', () => {
    mode(true)
    becomesNarrow()
    mode(false)
    expect(side()).toEqual(CLOSED)
    becomesWide()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'design' })
  })

  it('ended by a hand that lays the panel itself, lays nothing over that, and what a person hid before comes back under it at once', () => {
    lay({ layers: true, inspector: false })
    hideSidePanel()
    mode(true)
    // A practice session starts fresh as it ends the mode (src/tutorials/freshStage.ts).
    useUI.setState({ ...freshSession(), appMode: 'factory', panels: { layers: false, inspector: true }, sidePanel: 'agent' })
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'agent' })
  })

  it('a chat that floated over the stage of a narrow window floats there again when the mode ends', () => {
    becomesNarrow()
    useUI.getState().setSidePanel('agent')
    mode(true)
    expect(side()).toEqual(CLOSED)
    mode(false)
    expect(side()).toEqual({ panels: NONE, sidePanel: 'agent' })
  })
})

describe('what the distraction-free build took, for a page that is loaded again in that mode', () => {
  /** Where the tab keeps it (src/store/browserMemory.ts). */
  const TAKEN_KEY = 'superglass.buildOnly.sidePanel'
  const keptForTab = (): unknown => JSON.parse(sessionStorage.getItem(TAKEN_KEY) ?? 'null')

  it('is kept for the tab while the mode lasts, as the window leaves it meanwhile, and no longer than that', () => {
    lay({ layers: true, inspector: false }, 'agent')
    mode(true)
    expect(keptForTab()).toEqual({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
    becomesNarrow()
    expect(keptForTab()).toEqual(CLOSED)
    mode(false)
    expect(keptForTab()).toBeNull()
  })

  it('is not laid over a page as it starts where the tab kept something that is no side panel, and is kept no longer', async () => {
    sessionStorage.setItem(TAKEN_KEY, JSON.stringify({ panels: { layers: 'yes' }, sidePanel: 'elsewhere' }))
    vi.resetModules()
    const again = await import('../../store/uiStore')
    await import('./away')
    expect([again.useUI.getState().panels, again.useUI.getState().sidePanel]).toEqual([BOTH, 'design'])
    expect(keptForTab()).toBeNull()
  })
})

describe('a view that opens (Story, Simulate, Observe, Bottleneck)', () => {
  it('brings its tab forward in place of Design while the panel is there, and never in place of the chat', () => {
    viewOpensOn('view')
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'view' })
    lay(BOTH, 'agent')
    viewOpensOn('view')
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'agent' })
  })

  it('leaves a panel that a person hid away, and the panel shows the view’s tab when it is asked for', () => {
    hideSidePanel()
    viewOpensOn('view')
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'view' })
  })

  it('leaves the chat in front of a hidden panel that had it in front', () => {
    lay(BOTH, 'agent')
    hideSidePanel()
    viewOpensOn('view')
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'agent' })
  })

  it('does not take the Design of a closed panel for the tab a view was left with', () => {
    lay(BOTH, 'view')
    hideSidePanel()
    viewOpensOn('design')
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'view' })
  })

  it('brings its tab as it always did where the window, not a person, put the panel away', () => {
    becomesNarrow()
    viewOpensOn('view')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'view' })
  })
})

describe('a tutorial’s task whose place is the side panel', () => {
  it('brings back a panel that a person hid, as it was', () => {
    lay({ layers: true, inspector: false })
    hideSidePanel()
    sidePanelIsPointedAt()
    expect(side()).toEqual({ panels: { layers: true, inspector: false }, sidePanel: 'design' })
  })

  it('leaves a panel that is there as it is', () => {
    lay({ layers: false, inspector: true }, 'agent')
    sidePanelIsPointedAt()
    expect(side()).toEqual({ panels: { layers: false, inspector: true }, sidePanel: 'agent' })
  })

  it('leaves what a narrow window put away where it is, as before', () => {
    becomesNarrow()
    sidePanelIsPointedAt()
    expect(side()).toEqual(CLOSED)
  })
})

describe('a window that becomes narrow', () => {
  it('puts the panel away, and brings it back as it was when it is wide again', () => {
    lay({ layers: true, inspector: false }, 'agent')
    becomesNarrow()
    expect(side()).toEqual(CLOSED)
    becomesWide()
    expect(side()).toEqual({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
  })

  it('leaves a chat that was opened there in front, alone until the window is wide', () => {
    becomesNarrow()
    useUI.getState().setSidePanel('agent')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'agent' })
    becomesWide()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'agent' })
  })

  it('leaves parts a person chose there as they chose them', () => {
    becomesNarrow()
    useUI.getState().togglePanel('inspector')
    becomesWide()
    expect(side()).toEqual({ panels: { layers: false, inspector: true }, sidePanel: 'design' })
    // And nothing older comes back later.
    hideSidePanel()
    showSidePanel()
    expect(side()).toEqual({ panels: { layers: false, inspector: true }, sidePanel: 'design' })
  })

  it('brings the panel there when a person asks, and what a person hides there after that stays hidden', () => {
    becomesNarrow()
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'design' })
    hideSidePanel()
    becomesWide()
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'design' })
  })

  it('leaves a chat that was opened there and hidden by a person away when it is wide again; asked for, the chat is in front of what the window took', () => {
    becomesNarrow()
    useUI.getState().setSidePanel('agent')
    hideSidePanel()
    expect(side()).toEqual(CLOSED)
    becomesWide()
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'agent' })
  })

  it('remembers parts a person chose there and then hid as they chose them, not what the window took', () => {
    becomesNarrow()
    useUI.getState().togglePanel('inspector')
    hideSidePanel()
    becomesWide()
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: { layers: false, inspector: true }, sidePanel: 'design' })
  })

  it('leaves a panel that a person hid away, there and when it is wide again', () => {
    hideSidePanel()
    becomesNarrow()
    becomesWide()
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'design' })
  })

  it('makes the panel whole when it is wide again, where something brought it in the narrow window after a person hid it', () => {
    hideSidePanel()
    becomesNarrow()
    useUI.getState().setSidePanel('agent')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'agent' })
    becomesWide()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'agent' })
  })
})

describe('the simple UI (UI-v2), in which the side panel is closed until it is asked for', () => {
  const LAYERS = { layers: true, inspector: false }
  const PROPERTIES = { layers: false, inspector: true }
  const FRESH: SideOpen = { panels: BOTH, sidePanel: 'design' }

  /** The switch to the simple UI, as its deed makes it: the choice first, then the room. */
  const begins = (agentAtWork = false): void => {
    startShell('lean')
    leanTakesSidePanel(agentAtWork)
  }
  /** A page that starts in the simple UI. */
  const startsIn = (): void => {
    startShell('lean')
    leanStartsSidePanel()
  }
  /** The switch back to the classic UI. */
  const ends = (): void => {
    startShell(null)
    leanGivesSidePanelBack()
  }
  /** A view that has a tab of its own is the open one. */
  const inViewWithTab = (): void => {
    registerFactoryView('simulate', { Panel: () => null })
    useUI.setState({ factoryView: 'simulate' })
  }

  afterEach(() => {
    // Whatever a case left: the classic UI in use and nothing held; then a page as it starts, which forgets what is put away.
    ends()
    vi.unstubAllGlobals()
    useUI.setState({ ...freshSession(), appMode: 'factory', factoryView: 'build', exporting: false, presenting: false })
  })

  it.each<[string, SideOpen]>([
    ['Design with both parts', { panels: BOTH, sidePanel: 'design' }],
    ['Design with the layers alone', { panels: LAYERS, sidePanel: 'design' }],
    ['the chat', { panels: BOTH, sidePanel: 'agent' }],
    ['a view’s own tab', { panels: PROPERTIES, sidePanel: 'view' }],
  ])('begins by a switch: %s is closed; and ends: it is there exactly, its parts the very object they were', (_, was) => {
    lay(was.panels, was.sidePanel)
    const parts = useUI.getState().panels
    begins()
    expect(side()).toEqual(CLOSED)
    ends()
    expect(side()).toEqual(was)
    expect(useUI.getState().panels).toBe(parts)
  })

  it('leaves the panel away when a view opens; asked for, it comes as the view’s own page, alone', () => {
    begins()
    inViewWithTab()
    viewOpensOn('view')
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: NONE, sidePanel: 'view' })
  })

  it('opens no panel for a view after the panel was closed with “the view’s tab” asked for: closed, it has Design asked', () => {
    // The classic UI in Build with the view's tab asked for, as its key leaves it there: Design shows.
    lay(PROPERTIES, 'view')
    begins()
    showSidePanel()
    expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'view' })
    useUI.getState().togglePanel('inspector')
    expect(side()).toEqual(CLOSED)
    inViewWithTab()
    viewOpensOn('view')
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: NONE, sidePanel: 'view' })
  })

  it('opens no panel for a view where the panel was laid closed straight into the store, with nothing remembered', () => {
    begins()
    showSidePanel()
    lay(NONE)
    inViewWithTab()
    viewOpensOn('view')
    expect(side()).toEqual(CLOSED)
  })

  it('in the classic UI a view opens the same closed panel, as it always did (a guard)', () => {
    lay(NONE)
    inViewWithTab()
    viewOpensOn('view')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'view' })
    expect(sidePanelOnScreen()).toBe(true)
  })

  it('brings what is asked for alone, and its own way back puts it away: the chat, a part, a view’s tab; asked for after each, the panel is all that was put away', () => {
    const allComesAndGoes = (): void => {
      showSidePanel()
      expect(side()).toEqual({ panels: LAYERS, sidePanel: 'design' })
      hideSidePanel()
    }
    lay(LAYERS)
    begins()
    useUI.getState().setSidePanel('agent')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'agent' })
    useUI.getState().setSidePanel('design')
    expect(sidePanelOnScreen()).toBe(false)
    allComesAndGoes()
    useUI.getState().togglePanel('inspector')
    expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'design' })
    useUI.getState().togglePanel('inspector')
    expect(sidePanelOnScreen()).toBe(false)
    allComesAndGoes()
    inViewWithTab()
    useUI.getState().setSidePanel('view')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'view' })
    useUI.getState().setSidePanel('design')
    expect(sidePanelOnScreen()).toBe(false)
    allComesAndGoes()
  })

  it('one page at a time, by each road: Layers, then “Show properties panel”; the chat, then “Show layers panel”; the view’s own page, then the chat; the chat, then “Rename layer”; the view’s page, then a step’s deed that lays the part and then the tab; and “Show side panel” with nothing remembered', () => {
    const ui = useUI.getState()
    lay(NONE)
    begins()
    ui.togglePanel('layers')
    expect(side()).toEqual({ panels: LAYERS, sidePanel: 'design' })
    ui.togglePanel('inspector')
    expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'design' })
    ui.setSidePanel('agent')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'agent' })
    ui.togglePanel('layers')
    expect(side()).toEqual({ panels: LAYERS, sidePanel: 'design' })
    inViewWithTab()
    ui.setSidePanel('view')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'view' })
    ui.setSidePanel('agent')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'agent' })
    // “Rename layer” with the chat in front: the part, the layer whose name is asked, and then the tab the side panel lays for the field.
    ui.togglePanel('layers')
    ui.setRenamingLayer('layer-asked')
    ui.setSidePanel('design')
    expect(side()).toEqual({ panels: LAYERS, sidePanel: 'design' })
    expect(useUI.getState().renamingLayerId).toBe('layer-asked')
    ui.setRenamingLayer(null)
    // Story’s step that shows a connector’s properties, with the view’s own page in front: the part, then the tab.
    ui.setSidePanel('view')
    ui.togglePanel('inspector')
    ui.setSidePanel('design')
    expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'design' })
    // Asked for where nothing is remembered: the panel as a page starts it has two parts, and one page comes.
    lay(NONE)
    showSidePanel()
    expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'design' })
  })

  it('names the page that stands by the tab that shows, Properties where both parts are open; lays one page whole and remembers nothing; and for none closes the panel and remembers what “Show side panel” brings next, touching the store only where the panel stands otherwise', () => {
    const at = (panels: SideOpen['panels'], sidePanel: SidePanelTab) => sheetPage({ ...useUI.getState(), panels, sidePanel })
    expect([at(NONE, 'design'), at(LAYERS, 'design'), at(PROPERTIES, 'design'), at(BOTH, 'design')]).toEqual([null, 'layers', 'properties', 'properties'])
    // In Build "the view’s tab" shows Design; the chat is a page whatever lies under it.
    expect([at(NONE, 'view'), at(LAYERS, 'view'), at(BOTH, 'agent')]).toEqual([null, 'layers', 'agent'])
    inViewWithTab()
    expect(at(LAYERS, 'view')).toBe('view')
    begins()
    const heard = vi.fn()
    const stop = useUI.subscribe(heard)
    laySheet('agent', 'layers')
    expect(side()).toEqual({ panels: NONE, sidePanel: 'agent' })
    laySheet('agent', 'layers')
    expect(heard).toHaveBeenCalledTimes(1)
    laySheet('layers', 'view')
    expect(side()).toEqual({ panels: LAYERS, sidePanel: 'design' })
    // Nothing is remembered under a page that was laid: closed by its own way and asked for, the panel is as a page starts it, one page of it.
    useUI.getState().togglePanel('layers')
    showSidePanel()
    expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'design' })
    laySheet(null, 'layers')
    expect(side()).toEqual(CLOSED)
    heard.mockClear()
    laySheet(null, 'view')
    expect(heard).not.toHaveBeenCalled()
    stop()
    showSidePanel()
    expect(side()).toEqual({ panels: NONE, sidePanel: 'view' })
  })

  it('in the classic UI a brought panel stands whole and both parts of Design stand together, under the chat too (a guard)', () => {
    lay(NONE)
    useUI.getState().togglePanel('layers')
    useUI.getState().togglePanel('inspector')
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'design' })
    useUI.getState().setSidePanel('agent')
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'agent' })
    hideSidePanel()
    showSidePanel()
    expect(side()).toEqual({ panels: BOTH, sidePanel: 'agent' })
  })

  it('gives the classic UI its panel back exactly, whatever was brought, changed and hidden in the simple UI', () => {
    const was: SideOpen = { panels: LAYERS, sidePanel: 'agent' }
    lay(was.panels, was.sidePanel)
    const parts = useUI.getState().panels
    begins()
    useUI.getState().togglePanel('inspector')
    useUI.getState().setSidePanel('agent')
    hideSidePanel()
    showSidePanel()
    hideSidePanel()
    ends()
    expect(side()).toEqual(was)
    expect(useUI.getState().panels).toBe(parts)
  })

  it('leaves a hidden interface hidden and presenting going, as it begins and as it ends (a guard)', () => {
    const shown = (): boolean[] => [useUI.getState().showUI, useUI.getState().presenting]
    useUI.setState({ showUI: false, presenting: true })
    begins()
    expect(shown()).toEqual([false, true])
    ends()
    expect(shown()).toEqual([false, true])
  })

  describe('across the distraction-free build', () => {
    const was: SideOpen = { panels: LAYERS, sidePanel: 'design' }
    beforeEach(() => lay(was.panels, was.sidePanel))

    it('the mode on in the classic UI, the switch inside it, the mode ended in the simple UI: closed; the switch back: as it was', () => {
      mode(true)
      begins()
      mode(false)
      expect(side()).toEqual(CLOSED)
      ends()
      expect(side()).toEqual(was)
    })

    it('the switch, the mode on in the simple UI, the switch back inside it: the stage stays bare; the mode ends: as it was', () => {
      begins()
      mode(true)
      ends()
      expect(side()).toEqual(CLOSED)
      mode(false)
      expect(side()).toEqual(was)
    })

    it('begun and ended inside the simple UI: closed before it, in it and after it', () => {
      begins()
      expect(side()).toEqual(CLOSED)
      mode(true)
      expect(side()).toEqual(CLOSED)
      mode(false)
      expect(side()).toEqual(CLOSED)
    })

    it('ended inside the simple UI by another view’s key: no panel', () => {
      begins()
      mode(true)
      registerFactoryView('simulate', { Panel: () => null })
      useUI.setState({ factoryView: 'simulate', buildOnly: false })
      expect(sidePanelOnScreen()).toBe(false)
    })

    it('what a key of the mode brought stays through a switch made inside the mode, and goes as the mode ends', () => {
      mode(true)
      useUI.getState().togglePanel('inspector')
      begins()
      expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'design' })
      mode(false)
      expect(side()).toEqual(CLOSED)
      ends()
      expect(side()).toEqual(was)
    })
  })

  describe('in a narrow window', () => {
    const was: SideOpen = { panels: LAYERS, sidePanel: 'agent' }

    it('begun in a wide window and ended in a narrow one: away, as the window puts it away, and back as it was when the window is wide again', () => {
      lay(was.panels, was.sidePanel)
      begins()
      narrow(true)
      ends()
      expect(side()).toEqual(CLOSED)
      becomesWide()
      expect(side()).toEqual(was)
    })

    it('begun in a narrow window with a chat the person opened there, and ended in it: the chat floats there again', () => {
      becomesNarrow()
      useUI.getState().setSidePanel('agent')
      begins()
      expect(side()).toEqual(CLOSED)
      ends()
      expect(side()).toEqual({ panels: NONE, sidePanel: 'agent' })
      becomesWide()
      expect(side()).toEqual({ panels: BOTH, sidePanel: 'agent' })
    })

    it('begun in a narrow window and ended in a wide one: what the window had put away is back', () => {
      lay(was.panels, was.sidePanel)
      becomesNarrow()
      begins()
      narrow(false)
      ends()
      expect(side()).toEqual(was)
    })
  })

  it('a page that starts in it: closed; asked for, Properties alone; and it ends with the panel as a page starts it', () => {
    startsIn()
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'design' })
    ends()
    expect(side()).toEqual(FRESH)
  })

  it('a page that starts in it in a narrow window ends with the panel away, as the window puts it away, and a wide window brings it', () => {
    narrow(true)
    startsIn()
    ends()
    expect(side()).toEqual(CLOSED)
    becomesWide()
    expect(side()).toEqual(FRESH)
  })

  it('a page that starts in it over a panel that was laid closed, as a page loaded again in the distraction-free build finds it: asked for, Properties alone', () => {
    lay(NONE)
    startsIn()
    showSidePanel()
    expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'design' })
  })

  it('leaves a chat that is in front while an agent works in front, alone; closes the panel as ever with Design in front and in the distraction-free build; and ends exactly', () => {
    const chat: SideOpen = { panels: BOTH, sidePanel: 'agent' }
    lay(chat.panels, chat.sidePanel)
    begins(true)
    expect(side()).toEqual({ panels: NONE, sidePanel: 'agent' })
    ends()
    expect(side()).toEqual(chat)
    lay(BOTH)
    begins(true)
    expect(side()).toEqual(CLOSED)
    ends()
    lay(chat.panels, chat.sidePanel)
    mode(true)
    begins(true)
    expect(side()).toEqual(CLOSED)
    mode(false)
    expect(side()).toEqual(CLOSED)
    ends()
    expect(side()).toEqual(chat)
  })

  it.each<[string, boolean]>([
    ['a wide window', false],
    ['a narrow window', true],
  ])('holds nothing new at a second taking, in %s: the rest laid again closes the panel, asked for it is Properties alone, and the classic UI gets what it had before the first', (_, isNarrow) => {
    const was: SideOpen = { panels: LAYERS, sidePanel: 'agent' }
    lay(was.panels, was.sidePanel)
    if (isNarrow) becomesNarrow()
    begins()
    // "Put the window back as it opens" lays the panel as a page starts it: open in a wide window, closed in a narrow one.
    lay(isNarrow ? NONE : BOTH)
    leanStartsSidePanel()
    expect(side()).toEqual(CLOSED)
    showSidePanel()
    expect(side()).toEqual({ panels: PROPERTIES, sidePanel: 'design' })
    ends()
    if (isNarrow) becomesWide()
    expect(side()).toEqual(was)
  })

  it('keeps nothing in the browser as it begins and ends, and a giving back where nothing is held lays nothing (a guard)', () => {
    const kept = (): string => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])
    const before = kept()
    begins()
    ends()
    startsIn()
    ends()
    expect(kept()).toBe(before)
    const heard = vi.fn()
    const stop = useUI.subscribe(heard)
    leanGivesSidePanelBack()
    stop()
    expect(heard).not.toHaveBeenCalled()
  })

  it('has no button at the window’s edge wherever the panel is away; back in the classic UI the button stands', () => {
    const ui = { showUI: true, buildOnly: false, exporting: false, presenting: false }
    begins()
    expect(sideDoorShown(ui, false)).toBe(false)
    ends()
    expect(sideDoorShown(ui, false)).toBe(true)
  })
})

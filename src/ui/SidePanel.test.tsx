// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chordTokens, registerCommands, setSingleKeysEnabled } from '../commands/registry'
import { useUI } from '../store/uiStore'
import type { FactoryView } from '../store/uiStore'
import { doorAtTheCard, focusAgentChat } from './agent/actions'
import { registerFactoryView } from './factory/slots'
import { ariaKeyShortcut } from './kit/chord'
import './modes/buildOnly'
import { SidePanel } from './SidePanel'
import { toggleSidePanel } from './sidePanel/away'
import { startShell } from '../store/shellChoice'
import { leanGivesSidePanelBack } from './sidePanel/away'

/**
 * The side panel's tabs in each interface and for each view, and the keyboard between them, with the real UI
 * store and the real registry of what the views put in their places (src/ui/factory/slots.ts), in a DOM without
 * layout. What the tabs hold is stood in for: the layers, the properties and the chat have tests of their own,
 * and `ViewPanel` is the factory shell's (it shows the open view's `Panel`, which is all the one here does).
 * How it looks, and real keys in the real app, are checked against the running app.
 */

vi.mock('./LayersPanel', () => ({ LayersPanel: ({ headed }: { headed?: boolean }) => <div className="layers" data-headed={String(headed)}>Layers</div> }))
vi.mock('./Inspector', () => ({ Inspector: () => <div className="insp">Properties</div> }))
vi.mock('./agent/AgentPanel', () => ({
  AgentPanel: ({ active }: { active: boolean }) => (
    <section data-agent-panel="" data-active={String(active)}>
      <textarea data-agent-message="" aria-label="Message to the agent" />
    </section>
  ),
}))
vi.mock('./agent/actions', () => ({ doorAtTheCard: vi.fn(), focusAgentChat: vi.fn() }))
/** The simple UI's folder as its door hands it: none has come unless a case lays one. */
const folder = vi.hoisted(() => ({ parts: null as { SheetHead: (props: { tab: string; viewName: string }) => React.JSX.Element } | null }))
vi.mock('../app/leanFolder', async (original) => ({ ...(await original<typeof import('../app/leanFolder')>()), useLeanLines: (wanted: boolean) => (wanted ? folder.parts : null) }))
vi.mock('./factory/ViewPanel', async () => {
  const { useUI: ui } = await import('../store/uiStore')
  const { useFactoryViewParts } = await import('./factory/slots')
  return {
    ViewPanel: () => {
      const Panel = useFactoryViewParts(ui((s) => s.factoryView)).Panel
      return Panel ? <Panel /> : null
    },
  }
})

const StoryPanel = () => (
  <div data-test-panel="story">
    <button type="button">Step 1</button>
  </div>
)
const SimulatePanel = () => <div data-test-panel="simulate">Scorecard</div>
const ObservePanel = () => <div data-test-panel="observe">Pieces of work</div>
const BuildPanel = () => <div data-test-panel="build">Not a tab</div>

let host: HTMLDivElement
let root: Root
const takeBack: Array<() => void> = []

const ui = () => useUI.getState()
const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const words = () => tabs().map((t) => t.textContent)
const tab = (name: string) => {
  const found = tabs().find((t) => t.textContent === name)
  if (!found) throw new Error(`No tab named ${name}: there are ${words().join(', ')}`)
  return found
}
const selected = () => tabs().filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent)
const tabStops = () => tabs().filter((t) => t.tabIndex === 0).map((t) => t.textContent)
const panels = () => [...host.querySelectorAll<HTMLElement>('[role="tabpanel"]')]
/** The ids of the panels that are on the screen: there must be exactly one. */
const showing = () => panels().filter((p) => !p.hidden).map((p) => p.id)
const testPanel = () => host.querySelector<HTMLElement>('#side-panel-view:not([hidden]) [data-test-panel]')?.dataset.testPanel ?? null
const focused = () => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement.textContent : null)

function register(view: FactoryView, Panel: () => React.JSX.Element): void {
  act(() => void takeBack.push(registerFactoryView(view, { Panel })))
}

/** Story, Simulate and Observe each put a panel in their place, as they do once they are built. */
function registerTheThree(): void {
  register('story', StoryPanel)
  register('simulate', SimulatePanel)
  register('observe', ObservePanel)
}

const click = (el: HTMLElement) => act(() => el.click())
const go = (change: () => void) => act(change)

/** A key pressed with the keyboard on `el` (which it puts there first, as Tab would have). */
function press(el: HTMLElement, key: string): void {
  act(() => {
    el.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

/** The key again, wherever the keyboard is now. */
function pressOn(key: string): void {
  const el = document.activeElement
  if (!(el instanceof HTMLElement)) throw new Error('Nothing has the keyboard')
  act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
}

/**
 * What a tab says of itself when the pointer rests on it: the words of its tooltip, and the keys shown beside
 * them as their key caps read ('' when it shows none). Null when no tooltip comes up. For a test with fake
 * timers; the pointer has left the tab again when this returns.
 */
function tooltip(el: HTMLElement): { words: string; keys: string } | null {
  act(() => void el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true, cancelable: true })))
  // Longer than the kit waits before it names a control.
  act(() => void vi.advanceTimersByTime(1000))
  const tips = [...document.querySelectorAll('[role="tooltip"]')]
  if (tips.length > 1) throw new Error(`${tips.length} tooltips are up at once`)
  const said = tips.length === 0 ? null : { words: tips[0].firstElementChild?.textContent ?? '', keys: tips[0].querySelector('kbd')?.textContent ?? '' }
  act(() => void el.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, cancelable: true })))
  return said
}

/** A chord as the kit's key caps read, on whatever machine the tests run. */
const caps = (chord: string) => chordTokens(chord).join('')

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    sidePanel: 'design',
    panels: { layers: true, inspector: true },
    renamingLayerId: null,
  })
  vi.mocked(focusAgentChat).mockClear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<SidePanel />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const undo of takeBack.splice(0)) undo()
})

describe('Basic: the two tabs it always had', () => {
  beforeEach(() => go(() => ui().setAppMode('basic')))

  it('has Design and Agent, Design showing, and nothing of a view', () => {
    expect(words()).toEqual(['Design', 'Agent'])
    expect(selected()).toEqual(['Design'])
    expect(showing()).toEqual(['side-panel-design'])
    expect(panels().map((p) => p.id)).toEqual(['side-panel-design', 'side-panel-agent'])
    expect(host.querySelector('[data-view-panel]')).toBeNull()
  })

  it('is the same whichever view was open last in AI factory and whatever the views put in their places', () => {
    registerTheThree()
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
      go(() => ui().setFactoryView(view))
      expect(words()).toEqual(['Design', 'Agent'])
      expect(host.querySelector('[data-view-panel]')).toBeNull()
      expect(host.querySelector('[data-test-panel]')).toBeNull()
    }
  })

  it('shows Design when the view\'s tab is asked for: there is none here', () => {
    registerTheThree()
    go(() => ui().setFactoryView('story'))
    go(() => ui().setSidePanel('view'))
    expect(selected()).toEqual(['Design'])
    expect(showing()).toEqual(['side-panel-design'])
  })

  it('goes between Design and Agent with a click, and the arrow keys go round the two', () => {
    click(tab('Agent'))
    expect(ui().sidePanel).toBe('agent')
    expect(showing()).toEqual(['side-panel-agent'])
    click(tab('Design'))
    expect(ui().sidePanel).toBe('design')

    press(tab('Design'), 'ArrowRight')
    expect(selected()).toEqual(['Agent'])
    expect(focused()).toBe('Agent')
    pressOn('ArrowRight')
    expect(selected()).toEqual(['Design'])
    pressOn('ArrowLeft')
    expect(selected()).toEqual(['Agent'])
  })
})

describe('AI factory, Build: Design is its panel', () => {
  it('has two tabs, also when the other views have put panels in their places', () => {
    expect(words()).toEqual(['Design', 'Agent'])
    registerTheThree()
    expect(words()).toEqual(['Design', 'Agent'])
    expect(host.querySelector('[data-view-panel]')).toBeNull()
  })

  it('has no tab of its own even if a panel were registered for it', () => {
    register('build', BuildPanel)
    expect(words()).toEqual(['Design', 'Agent'])
    expect(host.querySelector('[data-test-panel]')).toBeNull()
  })

  it('shows Design when the view\'s tab is asked for, and keeps what was asked', () => {
    go(() => ui().setSidePanel('view'))
    expect(selected()).toEqual(['Design'])
    expect(showing()).toEqual(['side-panel-design'])
    expect(ui().sidePanel).toBe('view')
    // From the chat too: "this view's panel" is Design.
    go(() => ui().setSidePanel('agent'))
    go(() => ui().setSidePanel('view'))
    expect(showing()).toEqual(['side-panel-design'])
  })
})

describe('AI factory, a view that has put no panel in its place yet', () => {
  it.each(['story', 'simulate', 'observe'] as const)('%s: the two tabs, and the view\'s tab asked for shows Design', (view) => {
    go(() => ui().setFactoryView(view))
    expect(words()).toEqual(['Design', 'Agent'])
    go(() => ui().setSidePanel('view'))
    expect(selected()).toEqual(['Design'])
    expect(showing()).toEqual(['side-panel-design'])
  })

  it('gets its tab the moment the view registers a panel, and loses it when the panel is taken back', () => {
    go(() => ui().setFactoryView('story'))
    go(() => ui().setSidePanel('view'))
    expect(words()).toEqual(['Design', 'Agent'])

    register('story', StoryPanel)
    expect(words()).toEqual(['Story', 'Design', 'Agent'])
    // It was asked for all along, so it is the one showing.
    expect(selected()).toEqual(['Story'])
    expect(testPanel()).toBe('story')

    act(() => takeBack.pop()?.())
    expect(words()).toEqual(['Design', 'Agent'])
    expect(selected()).toEqual(['Design'])
  })
})

describe('AI factory, a view with a panel: its own tab, then Design, then Agent', () => {
  beforeEach(registerTheThree)

  it.each([
    ['story', 'Story'],
    ['simulate', 'Simulate'],
    ['observe', 'Observe'],
  ] as const)('%s: the first tab is named %s and shows that view\'s panel', (view, name) => {
    go(() => ui().setFactoryView(view))
    expect(words()).toEqual([name, 'Design', 'Agent'])
    // Opening a view does not take the side panel: Design stays until the tab is asked for.
    expect(selected()).toEqual(['Design'])
    expect(showing()).toEqual(['side-panel-design'])

    click(tab(name))
    expect(ui().sidePanel).toBe('view')
    expect(selected()).toEqual([name])
    expect(showing()).toEqual(['side-panel-view'])
    expect(testPanel()).toBe(view)
    expect(host.querySelector('#side-panel-view')?.getAttribute('data-view-panel')).toBe(view)
  })

  it('ties every tab to its panel, and one panel is on the screen at a time', () => {
    go(() => ui().setFactoryView('simulate'))
    for (const asked of ['view', 'design', 'agent'] as const) {
      go(() => ui().setSidePanel(asked))
      expect(showing()).toEqual([`side-panel-${asked}`])
      for (const t of tabs()) {
        const panel = document.getElementById(t.getAttribute('aria-controls') ?? '')
        expect(panel?.getAttribute('role')).toBe('tabpanel')
        expect(panel?.getAttribute('aria-labelledby')).toBe(t.id)
        expect(panel?.hidden).toBe(t.getAttribute('aria-selected') !== 'true')
      }
    }
    expect(host.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('Side panel')
  })

  it('keeps the side panel on the view\'s tab from one view to the next: it shows the other view\'s panel', () => {
    go(() => ui().setFactoryView('story'))
    click(tab('Story'))
    expect(testPanel()).toBe('story')

    go(() => ui().setFactoryView('simulate'))
    expect(words()).toEqual(['Simulate', 'Design', 'Agent'])
    expect(selected()).toEqual(['Simulate'])
    expect(testPanel()).toBe('simulate')
    expect(ui().sidePanel).toBe('view')

    go(() => ui().setFactoryView('observe'))
    expect(selected()).toEqual(['Observe'])
    expect(testPanel()).toBe('observe')

    // Build has no tab: Design shows, and the view's tab is back with the next view that has one.
    go(() => ui().setFactoryView('build'))
    expect(words()).toEqual(['Design', 'Agent'])
    expect(selected()).toEqual(['Design'])
    expect(showing()).toEqual(['side-panel-design'])
    expect(ui().sidePanel).toBe('view')
    go(() => ui().setFactoryView('story'))
    expect(selected()).toEqual(['Story'])
    expect(testPanel()).toBe('story')
  })

  it('leaves Design or Agent showing when the view changes while one of them is open', () => {
    go(() => ui().setFactoryView('story'))
    for (const asked of ['design', 'agent'] as const) {
      go(() => ui().setSidePanel(asked))
      for (const view of ['simulate', 'build', 'observe', 'story'] as const) {
        go(() => ui().setFactoryView(view))
        expect(showing()).toEqual([`side-panel-${asked}`])
        expect(ui().sidePanel).toBe(asked)
      }
    }
  })

  it('shows Design in Basic while the view\'s tab is open, and the view\'s tab again back in AI factory', () => {
    go(() => ui().setFactoryView('observe'))
    click(tab('Observe'))
    go(() => ui().setAppMode('basic'))
    expect(words()).toEqual(['Design', 'Agent'])
    expect(showing()).toEqual(['side-panel-design'])
    go(() => ui().setAppMode('factory'))
    expect(selected()).toEqual(['Observe'])
    expect(testPanel()).toBe('observe')
  })

  it('keeps the chat mounted, with what was typed in it, through every tab, view and interface', () => {
    const chat = host.querySelector<HTMLElement>('[data-agent-panel]')!
    const box = host.querySelector<HTMLTextAreaElement>('[data-agent-message]')!
    go(() => ui().setSidePanel('agent'))
    expect(chat.dataset.active).toBe('true')
    box.value = 'Add a review step after CI'

    go(() => ui().setFactoryView('story'))
    click(tab('Story'))
    expect(chat.dataset.active).toBe('false')
    go(() => ui().setFactoryView('simulate'))
    go(() => ui().setFactoryView('build'))
    go(() => ui().setAppMode('basic'))
    go(() => ui().setAppMode('factory'))
    go(() => ui().setFactoryView('observe'))
    click(tab('Design'))
    click(tab('Agent'))

    expect(host.querySelector('[data-agent-panel]')).toBe(chat)
    expect(host.querySelector<HTMLTextAreaElement>('[data-agent-message]')).toBe(box)
    expect(box.value).toBe('Add a review step after CI')
    expect(chat.dataset.active).toBe('true')
  })

  it('keeps the layers and the properties mounted while the view\'s tab shows', () => {
    const layers = host.querySelector('.layers')
    go(() => ui().setFactoryView('story'))
    click(tab('Story'))
    expect(host.querySelector('.layers')).toBe(layers)
    expect(host.querySelector('#side-panel-design')?.hasAttribute('hidden')).toBe(true)
  })

  it('a click on Agent asks for the message box; a click on the view\'s tab or Design does not', () => {
    go(() => ui().setFactoryView('story'))
    click(tab('Story'))
    expect(focusAgentChat).not.toHaveBeenCalled()
    click(tab('Agent'))
    expect(focusAgentChat).toHaveBeenCalledTimes(1)
    click(tab('Design'))
    expect(focusAgentChat).toHaveBeenCalledTimes(1)
  })

  it('a press on Agent while it is in front already is a door of the chat; a press on Design in front is not', () => {
    vi.mocked(doorAtTheCard).mockClear()
    click(tab('Agent'))
    expect(doorAtTheCard).not.toHaveBeenCalled()
    click(tab('Agent'))
    expect(doorAtTheCard).toHaveBeenCalledTimes(1)
    click(tab('Design'))
    click(tab('Design'))
    expect(doorAtTheCard).toHaveBeenCalledTimes(1)
  })

  it('shows Design for a layer that is being renamed, from the view\'s tab as from the chat', () => {
    go(() => ui().setFactoryView('story'))
    for (const asked of ['view', 'agent'] as const) {
      go(() => ui().setSidePanel(asked))
      go(() => useUI.setState({ renamingLayerId: 'layer-1' }))
      expect(ui().sidePanel).toBe('design')
      expect(showing()).toEqual(['side-panel-design'])
      go(() => useUI.setState({ renamingLayerId: null }))
    }
  })

  it('leaves what was asked for alone when a layer is renamed in Build, where the view\'s tab shows Design already', () => {
    go(() => ui().setSidePanel('view'))
    go(() => useUI.setState({ renamingLayerId: 'layer-1' }))
    expect(ui().sidePanel).toBe('view')
    expect(showing()).toEqual(['side-panel-design'])
  })

  it('shows what went wrong when a view\'s panel stops working, and the next view\'s panel is not held up by it', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    register('story', () => {
      throw new Error('The story panel broke')
    })
    go(() => ui().setFactoryView('story'))
    go(() => ui().setSidePanel('view'))
    expect(host.querySelector('#side-panel-view [role="alert"]')?.textContent).toContain('Story panel stopped working')
    // The tabs and the other panels are untouched.
    expect(words()).toEqual(['Story', 'Design', 'Agent'])
    go(() => ui().setFactoryView('simulate'))
    expect(host.querySelector('#side-panel-view [role="alert"]')).toBeNull()
    expect(testPanel()).toBe('simulate')
    quiet.mockRestore()
  })
})

describe('the keyboard between the tabs', () => {
  beforeEach(() => {
    registerTheThree()
    go(() => ui().setFactoryView('story'))
  })

  it('has one Tab stop, on the tab that is showing', () => {
    expect(tabStops()).toEqual(['Design'])
    go(() => ui().setSidePanel('view'))
    expect(tabStops()).toEqual(['Story'])
    go(() => ui().setSidePanel('agent'))
    expect(tabStops()).toEqual(['Agent'])
  })

  it('goes right along the three and round to the first, showing each', () => {
    click(tab('Story'))
    press(tab('Story'), 'ArrowRight')
    expect([selected(), focused(), ui().sidePanel]).toEqual([['Design'], 'Design', 'design'])
    pressOn('ArrowRight')
    expect([selected(), focused(), ui().sidePanel]).toEqual([['Agent'], 'Agent', 'agent'])
    pressOn('ArrowRight')
    expect([selected(), focused(), ui().sidePanel]).toEqual([['Story'], 'Story', 'view'])
    expect(showing()).toEqual(['side-panel-view'])
  })

  it('goes left the same way, and Home and End go to the ends', () => {
    press(tab('Design'), 'ArrowLeft')
    expect([selected(), focused()]).toEqual([['Story'], 'Story'])
    pressOn('ArrowLeft')
    expect([selected(), focused()]).toEqual([['Agent'], 'Agent'])
    pressOn('Home')
    expect([selected(), focused()]).toEqual([['Story'], 'Story'])
    pressOn('End')
    expect([selected(), focused()]).toEqual([['Agent'], 'Agent'])
    pressOn('ArrowLeft')
    expect([selected(), focused()]).toEqual([['Design'], 'Design'])
  })

  it('leaves the arrows with a modifier to whoever wants them', () => {
    const design = tab('Design')
    act(() => {
      design.focus()
      design.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }))
    })
    expect(selected()).toEqual(['Design'])
  })

  it('goes round Design and Agent only, in Build', () => {
    go(() => ui().setFactoryView('build'))
    press(tab('Design'), 'ArrowLeft')
    expect([selected(), focused()]).toEqual([['Agent'], 'Agent'])
    pressOn('Home')
    expect([selected(), focused()]).toEqual([['Design'], 'Design'])
    pressOn('End')
    expect([selected(), focused()]).toEqual([['Agent'], 'Agent'])
  })

  it('from Build with the view\'s tab asked for, the arrows start from Design, which is what shows', () => {
    go(() => ui().setFactoryView('build'))
    go(() => ui().setSidePanel('view'))
    expect(tabStops()).toEqual(['Design'])
    press(tab('Design'), 'ArrowRight')
    expect([selected(), ui().sidePanel]).toEqual([['Agent'], 'agent'])
    pressOn('ArrowRight')
    expect([selected(), ui().sidePanel]).toEqual([['Design'], 'design'])
  })

  it('stays on the view\'s tab when another view takes it over', () => {
    click(tab('Story'))
    act(() => tab('Story').focus())
    go(() => ui().setFactoryView('observe'))
    expect(focused()).toBe('Observe')
    expect(selected()).toEqual(['Observe'])
  })

  it('moves to Design when the view\'s tab it was on goes away (Build, or Basic)', () => {
    click(tab('Story'))
    act(() => tab('Story').focus())
    go(() => ui().setFactoryView('build'))
    expect(focused()).toBe('Design')

    go(() => ui().setFactoryView('simulate'))
    act(() => tab('Simulate').focus())
    go(() => ui().setAppMode('basic'))
    expect(focused()).toBe('Design')
  })

  it('moves to the view\'s tab when the panel it was in is replaced by the next view\'s', () => {
    click(tab('Story'))
    const step = host.querySelector<HTMLButtonElement>('[data-test-panel="story"] button')!
    act(() => step.focus())
    expect(focused()).toBe('Step 1')
    go(() => ui().setFactoryView('simulate'))
    expect(focused()).toBe('Simulate')
  })

  it('does not take the keyboard from anywhere else when the view changes', () => {
    const box = host.querySelector<HTMLTextAreaElement>('[data-agent-message]')!
    go(() => ui().setSidePanel('agent'))
    act(() => box.focus())
    go(() => ui().setFactoryView('build'))
    expect(document.activeElement).toBe(box)
    // With nothing focused (the keyboard on the stage) it stays there.
    act(() => box.blur())
    go(() => ui().setSidePanel('view'))
    go(() => ui().setFactoryView('observe'))
    go(() => ui().setFactoryView('build'))
    expect(document.activeElement).toBe(document.body)
  })
})

describe('the keys in the tabs\' tooltips', () => {
  it('are those of the commands: Shift+J for the view\'s tab, J for Agent', () => {
    registerTheThree()
    act(() =>
      registerCommands([
        { id: 'factory.panel', title: "Show this view's panel", group: 'Factory', keys: ['Shift+J'], run: () => {} },
        { id: 'agent.chat', title: 'Chat with an agent', group: 'Agent', keys: ['J', 'Mod+J'], run: () => {} },
      ]),
    )
    go(() => ui().setFactoryView('story'))
    expect(tab('Story').getAttribute('aria-keyshortcuts')).toBe('Shift+J')
    expect(tab('Agent').getAttribute('aria-keyshortcuts')).toBe('J')
    expect(tab('Design').hasAttribute('aria-keyshortcuts')).toBe(false)
  })
})

describe('what a tab says when the pointer rests on it', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    registerTheThree()
    act(() =>
      registerCommands([
        { id: 'factory.panel', title: "Show this view's panel", group: 'Factory', keys: ['Shift+J'], run: () => {} },
        { id: 'agent.chat', title: 'Chat with an agent', group: 'Agent', keys: ['J', 'Mod+J'], run: () => {} },
      ]),
    )
  })

  afterEach(() => {
    act(() => setSingleKeysEnabled(true))
    vi.useRealTimers()
  })

  it.each([
    ['story', 'Story'],
    ['simulate', 'Simulate'],
    ['observe', 'Observe'],
  ] as const)('%s: the view\'s tab says it is the %s view\'s panel, with the keys that show it', (view, name) => {
    go(() => ui().setFactoryView(view))
    expect(tooltip(tab(name))).toEqual({ words: `The ${name} view's panel`, keys: caps('Shift+J') })
    // The other two say what they always said, whichever view is open.
    expect(tooltip(tab('Design'))).toEqual({ words: 'Layers and properties', keys: '' })
    expect(tooltip(tab('Agent'))).toEqual({ words: 'Build with an agent', keys: caps('J') })
  })

  it('says of Design and Agent in Build and in Basic what it says of them beside a view\'s tab', () => {
    for (const change of [() => ui().setFactoryView('build'), () => ui().setAppMode('basic')]) {
      go(change)
      expect(words()).toEqual(['Design', 'Agent'])
      expect(tooltip(tab('Design'))).toEqual({ words: 'Layers and properties', keys: '' })
      expect(tooltip(tab('Agent'))).toEqual({ words: 'Build with an agent', keys: caps('J') })
    }
  })

  it('shows no keys on the view\'s tab while single-key shortcuts are off: Shift+J would do nothing then', () => {
    go(() => ui().setFactoryView('story'))
    act(() => setSingleKeysEnabled(false))
    // Shift+J types a J, so it is silenced with the single keys.
    expect(tooltip(tab('Story'))).toEqual({ words: "The Story view's panel", keys: '' })
    // The same for a screen reader.
    expect(tab('Story').hasAttribute('aria-keyshortcuts')).toBe(false)

    // Back the moment they are switched on again.
    act(() => setSingleKeysEnabled(true))
    expect(tooltip(tab('Story'))).toEqual({ words: "The Story view's panel", keys: caps('Shift+J') })
    expect(tab('Story').getAttribute('aria-keyshortcuts')).toBe('Shift+J')
  })

  it('shows Mod+J on the Agent tab while single-key shortcuts are off: J alone would do nothing then', () => {
    for (const change of [() => ui().setFactoryView('story'), () => ui().setAppMode('basic')]) {
      go(change)
      act(() => setSingleKeysEnabled(false))
      expect(tooltip(tab('Agent'))).toEqual({ words: 'Build with an agent', keys: caps('Mod+J') })
      // The same for a screen reader: the chord that works, as the kit writes it for this platform.
      expect(tab('Agent').getAttribute('aria-keyshortcuts')).toBe(ariaKeyShortcut('Mod+J'))
      expect(tab('Agent').getAttribute('aria-keyshortcuts')).not.toBe('J')
      // J again the moment they are switched on.
      act(() => setSingleKeysEnabled(true))
      expect(tooltip(tab('Agent'))).toEqual({ words: 'Build with an agent', keys: caps('J') })
      expect(tab('Agent').getAttribute('aria-keyshortcuts')).toBe('J')
    }
  })
})

describe('the button that hides the side panel (src/ui/sidePanel)', () => {
  it('stands at the end of the tab strip, after the tabs, in every view and in Basic', () => {
    registerTheThree()
    for (const change of [() => ui().setFactoryView('story'), () => ui().setFactoryView('build'), () => ui().setAppMode('basic')]) {
      go(change)
      const head = host.querySelector('.side__head')!
      expect([...head.children].map((child) => child.getAttribute('role') ?? (child as HTMLElement).dataset.sidePanel)).toEqual(['tablist', 'hide'])
      expect(head.querySelector('[data-side-panel="hide"] button')?.getAttribute('aria-label')).toBe('Hide side panel')
    }
  })

  it('keeps the chat mounted, with what was typed in it, while the panel is away and when it is back', () => {
    const chat = host.querySelector<HTMLElement>('[data-agent-panel]')!
    const box = host.querySelector<HTMLTextAreaElement>('[data-agent-message]')!
    go(() => ui().setSidePanel('agent'))
    box.value = 'Add a review step after CI'

    go(toggleSidePanel)
    expect([ui().sidePanel, ui().panels]).toEqual(['design', { layers: false, inspector: false }])
    expect(host.querySelector('[data-agent-message]')).toBe(box)

    go(toggleSidePanel)
    expect(selected()).toEqual(['Agent'])
    expect(host.querySelector('[data-agent-panel]')).toBe(chat)
    expect(box.value).toBe('Add a review step after CI')
    expect(chat.dataset.active).toBe('true')
  })

  it('keeps the layers and the properties in the page while the panel is away: what was folded or scrolled in them is as it was', () => {
    const layers = host.querySelector('.layers')
    const properties = host.querySelector('.insp')
    for (const _ of ['away', 'back']) {
      go(toggleSidePanel)
      expect(host.querySelector('.layers')).toBe(layers)
      expect(host.querySelector('.insp')).toBe(properties)
    }
  })

  it('keeps the layers and the properties in the page through the distraction-free build: what was folded or scrolled in them is as it was', () => {
    const layers = host.querySelector('.layers')
    const properties = host.querySelector('.insp')
    const stillThere = () => [host.querySelector('.layers') === layers, host.querySelector('.insp') === properties]
    go(() => ui().setBuildOnly(true))
    const inTheMode = stillThere()
    go(() => ui().setBuildOnly(false))
    expect({ inTheMode, afterIt: stillThere() }).toEqual({ inTheMode: [true, true], afterIt: [true, true] })
  })

  it('leaves a part that a person closed out of the page, while the panel is away as while it is there', () => {
    go(() => ui().togglePanel('layers'))
    expect(host.querySelector('.layers')).toBeNull()
    go(toggleSidePanel)
    expect([host.querySelector('.layers'), host.querySelector('.insp') !== null]).toEqual([null, true])
    go(toggleSidePanel)
    expect([host.querySelector('.layers'), host.querySelector('.insp') !== null]).toEqual([null, true])
  })
})

describe('the sheet’s head in the simple UI (UI-v2): one page under its name', () => {
  /** The folder's head, stood in: it carries the id the panel is named by, can take the keyboard, and says what it was handed. */
  const Head = ({ tab, viewName }: { tab: string; viewName: string }) => (
    <p id={`side-tab-${tab}`} tabIndex={-1} data-sheet-head="">
      {tab}:{viewName}
    </p>
  )
  const head = () => host.querySelector<HTMLElement>('[data-sheet-head]')
  const agentPanel = () => host.querySelector<HTMLElement>('#side-panel-agent')!
  const chat = () => agentPanel().querySelector<HTMLElement>('[data-agent-panel]')
  const hideButton = () => host.querySelector('[data-side-panel="hide"]')

  afterEach(() => {
    folder.parts = null
    startShell(null)
    leanGivesSidePanelBack()
  })

  it('with the simple UI in use and its folder come, the head is the folder’s: no tab and no button at the tabs’ end; it is handed the tab that shows and the view’s name, the panel that shows is named by it, each page under it is whole, and no row stands above the chat', () => {
    folder.parts = { SheetHead: Head }
    registerTheThree()
    go(() => startShell('lean'))
    expect([tabs().length, hideButton(), host.querySelector('.side')?.firstElementChild === head()]).toEqual([0, null, true])
    go(() => ui().setSidePanel('agent'))
    expect([head()?.textContent, showing(), agentPanel().getAttribute('aria-labelledby'), agentPanel().firstElementChild === chat()]).toEqual(['agent:', ['side-panel-agent'], head()?.id, true])
    go(() => useUI.setState({ factoryView: 'observe', sidePanel: 'view' }))
    expect([head()?.textContent, showing(), testPanel()]).toEqual(['view:Observe', ['side-panel-view'], 'observe'])
    expect(host.querySelector('#side-panel-view')?.getAttribute('aria-labelledby')).toBe(head()?.id)
    go(() => ui().togglePanel('layers'))
    expect([head()?.textContent, showing(), host.querySelector('.layers') !== null, host.querySelector('.insp')]).toEqual(['design:Observe', ['side-panel-design'], true, null])
    // The layers are told that a head stands over them: they say their name no second time.
    expect(host.querySelector('.layers')?.getAttribute('data-headed')).toBe('true')
  })

  it('the name takes the keyboard when a view’s page goes from under it', () => {
    folder.parts = { SheetHead: Head }
    registerTheThree()
    go(() => startShell('lean'))
    go(() => useUI.setState({ factoryView: 'story', sidePanel: 'view' }))
    act(() => host.querySelector<HTMLButtonElement>('[data-test-panel="story"] button')!.focus())
    go(() => ui().setFactoryView('simulate'))
    expect([document.activeElement === head(), head()?.id]).toEqual([true, 'side-tab-view'])
  })

  it('a head that throws leaves the page under it standing, with its boundary’s words in its place', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    folder.parts = {
      SheetHead: () => {
        throw new Error('The head failed')
      },
    }
    go(() => startShell('lean'))
    go(() => ui().setSidePanel('agent'))
    expect([host.querySelector('[role="alert"] strong')?.textContent, chat() !== null, showing()]).toEqual(['Side panel head stopped working', true, ['side-panel-agent']])
  })

  it('in the classic UI the tabs and their button stand, though the folder has come, and a press on the Design tab lays Design in front and no part, as it always did (a guard)', () => {
    folder.parts = { SheetHead: Head }
    go(() => useUI.setState({ panels: { layers: false, inspector: false }, sidePanel: 'agent' }))
    expect([words(), head(), hideButton() !== null, agentPanel().firstElementChild === chat()]).toEqual([['Design', 'Agent'], null, true, true])
    click(tab('Design'))
    expect([ui().sidePanel, ui().panels]).toEqual(['design', { layers: false, inspector: false }])
    // And the layers stand under no head: they keep their own title row.
    go(() => ui().togglePanel('layers'))
    expect(host.querySelector('.layers')?.getAttribute('data-headed')).toBe('false')
  })
})

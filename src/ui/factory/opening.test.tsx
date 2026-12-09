// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { holdInput, registerCommands, unregisterCommands } from '../../commands/registry'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import type { DockState, FactoryView } from '../../store/uiStore'
import { Dock } from './Dock'
import { startViewLifecycle } from './lifecycle'
import { startShell } from '../../store/shellChoice'
import { docksNobodyChose, layDocksAsNobodys } from './lifecycle'
import { focusDock, openFinding, useShell } from './shell'
import { registerFactoryView, useFactoryViewParts } from './slots'
import type { FactoryViewParts } from './slots'

/**
 * How a view opens (docs/design/ai-factory-spec.md, 5.7, 2.9): `openFinding` and `focusDock`, how a view's
 * dock starts in a browser that has not chosen for it, and what a view says for the status bar and the agent
 * chat. In a DOM without layout, with the real stores; entering and leaving are lifecycle.test.ts's.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * Where this build keeps the docks, and the record that the first wave's app kept of them, which is never read.
 * That app spelled its key with the word before today's; here the record lies under today's word, and the door
 * treats every word alike (src/store/wordInUse.test.ts).
 */
const DOCK_KEY = 'superglass.dock.2'
const FIRST_WAVE_DOCK_KEY = 'superglass.dock'
const closed: DockState = { open: false, height: 240 }

let host: HTMLDivElement
let root: Root
let undo: Array<() => void> = []
let stop: () => void = () => {}

const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const later = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const dockOf = (view: FactoryView) => useUI.getState().dock[view]
const kept = () => window.localStorage.getItem(DOCK_KEY)

function register(view: FactoryView, parts: FactoryViewParts): void {
  undo.push(registerFactoryView(view, parts))
}

/** The window is this many pixels high; says so as a browser does when `resized`. */
function windowIs(height: number, resized = false): void {
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true, writable: true })
  if (resized) act(() => void window.dispatchEvent(new Event('resize')))
}

/**
 * A page load: the docks as the store read them from what the browser kept (closed at 240 px where it kept
 * nothing), then the lifecycle, which looks at what was kept as it starts.
 */
async function pageLoads(keptDocks: Partial<Record<FactoryView, DockState>> | null = null): Promise<void> {
  stop()
  if (keptDocks === null) window.localStorage.removeItem(DOCK_KEY)
  else window.localStorage.setItem(DOCK_KEY, JSON.stringify(keptDocks))
  useUI.setState({
    dock: Object.fromEntries(FACTORY_VIEWS.map((view) => [view, { ...(keptDocks?.[view] ?? closed) }])) as Record<FactoryView, DockState>,
  })
  stop = startViewLifecycle()
  await act(async () => {
    await Promise.resolve()
  })
}

/** Lets the lifecycle hear of what was registered: it looks once the registering is over. */
async function registered(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
  })
}

const realRects = HTMLElement.prototype.getClientRects
const realHeight = window.innerHeight

beforeAll(() => {
  // jsdom lays nothing out: everything on the page counts as seen, as the kit's `tabbables` asks.
  HTMLElement.prototype.getClientRects = function rects(this: HTMLElement) {
    return (this.isConnected ? [{}] : []) as unknown as DOMRectList
  }
})

afterAll(() => {
  HTMLElement.prototype.getClientRects = realRects
  windowIs(realHeight)
})

beforeEach(async () => {
  undo = []
  windowIs(900)
  useDoc.getState().setDocument(createDocument('Test'))
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, scenarioId: null })
  useShell.setState({ wantedFinding: null })
  await pageLoads()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <div className="app__dock">
        <Dock />
      </div>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stop()
  stop = () => {}
  for (const take of undo) take()
  window.localStorage.clear()
})

const twoRows = () => (
  <>
    <button type="button" id="first">
      The first
    </button>
    <button type="button">The second</button>
  </>
)

describe('openFinding', () => {
  it('ends with Build open, its dock open and the finding where Build looks for it, from another view', async () => {
    register('build', { Dock: () => <p>Things to fix</p> })
    register('simulate', { Dock: () => <p>Shapes</p>, part: 'load' })
    await registered()
    act(() => useUI.getState().setFactoryView('simulate'))
    act(() => openFinding('noWayOn:ci'))
    expect(useUI.getState()).toMatchObject({ appMode: 'factory', factoryView: 'build' })
    expect(dockOf('build').open).toBe(true)
    expect(useShell.getState().wantedFinding).toBe('noWayOn:ci')
    expect(q('[data-testid="factory-dock"]')?.textContent).toBe('Things to fix')
    // The dock of the view it was asked from is as it was.
    expect(dockOf('simulate').open).toBe(false)
  })

  it('does the same from Basic and with the interface hidden, and shows the interface', () => {
    act(() => useUI.getState().setShowUI(false))
    act(() => useUI.getState().setAppMode('basic'))
    act(() => openFinding('releaseWithoutReview:prod'))
    expect(useUI.getState()).toMatchObject({ appMode: 'factory', factoryView: 'build', showUI: true })
    expect(dockOf('build').open).toBe(true)
    expect(useShell.getState().wantedFinding).toBe('releaseWithoutReview:prod')
  })

  it('keeps the finding until Build has gone to it and put null back', () => {
    act(() => openFinding('noWayOn:ci'))
    act(() => openFinding('releaseWithoutReview:prod'))
    expect(useShell.getState().wantedFinding).toBe('releaseWithoutReview:prod')
    act(() => useShell.setState({ wantedFinding: null }))
    expect(dockOf('build').open).toBe(true)
  })

  it('makes the dock the person\'s own: what the view registers afterwards does not close it', async () => {
    register('build', { Dock: twoRows, dock: { open: false, height: 240 } })
    await registered()
    act(() => openFinding('noWayOn:ci'))
    register('build', { Dock: twoRows, dock: { open: false, height: 240 } })
    await registered()
    expect(dockOf('build').open).toBe(true)
  })

  describe('through the command that opens Build', () => {
    const GO_TO_BUILD = 'factory.view.build'

    beforeEach(async () => {
      registerCommands([
        {
          id: GO_TO_BUILD,
          title: 'Go to Build',
          group: 'Factory',
          run: () => {
            useUI.getState().setAppMode('factory')
            useUI.getState().setFactoryView('build')
          },
        },
      ])
      register('build', { Dock: () => <p>Things to fix</p> })
      register('simulate', { Dock: () => <p>Shapes</p>, part: 'load' })
      await registered()
      act(() => useUI.getState().setFactoryView('simulate'))
    })

    afterEach(() => unregisterCommands([GO_TO_BUILD]))

    it('opens Build and its dock when the command can run', () => {
      act(() => openFinding('noWayOn:ci'))
      expect(useUI.getState().factoryView).toBe('build')
      expect(dockOf('build').open).toBe(true)
      expect(dockOf('simulate').open).toBe(false)
      expect(useShell.getState().wantedFinding).toBe('noWayOn:ci')
    })

    it('does nothing while the registry holds commands back: no other view\'s dock is opened or kept, no finding is left waiting', () => {
      // As while the graphics are being restored: every command outside File, Help and Agent is held.
      const release = holdInput('graphics')
      try {
        act(() => openFinding('noWayOn:ci'))
        expect(useUI.getState().factoryView).toBe('simulate')
        expect(dockOf('simulate').open).toBe(false)
        expect(dockOf('build').open).toBe(false)
        expect(kept()).toBeNull()
        expect(useShell.getState().wantedFinding).toBeNull()
      } finally {
        release()
      }
      // Asked again once the hold is over, it opens.
      act(() => openFinding('noWayOn:ci'))
      expect(useUI.getState().factoryView).toBe('build')
      expect(dockOf('build').open).toBe(true)
      expect(useShell.getState().wantedFinding).toBe('noWayOn:ci')
    })
  })
})

describe('focusDock', () => {
  it('opens a closed dock and lands on the first control of what the view put there, once the dock is on the page', async () => {
    register('build', { Dock: twoRows })
    await registered()
    expect(q('[data-testid="factory-dock"]')).toBeNull()
    let moved = false
    act(() => {
      moved = focusDock()
    })
    expect(moved).toBe(true)
    expect(dockOf('build').open).toBe(true)
    await later()
    // Not the edge that makes the dock taller, though it comes first in the page.
    expect(document.activeElement?.id).toBe('first')
    expect(document.activeElement?.closest('.factory-dock__body')).not.toBeNull()
  })

  it('lands on the edge only when the body has nothing that takes the keyboard', async () => {
    register('build', { Dock: () => <p>Nothing to fix</p> })
    await registered()
    act(() => void focusDock())
    await later()
    expect(document.activeElement).toBe(q('.factory-dock__edge'))
  })

  it('passes over a control that is disabled', async () => {
    register('build', {
      Dock: () => (
        <>
          <button type="button" disabled>
            Not now
          </button>
          <button type="button" id="usable">
            Fix it
          </button>
        </>
      ),
    })
    await registered()
    act(() => void focusDock())
    await later()
    expect(document.activeElement?.id).toBe('usable')
  })

  it('opens the dock of a view that closed it, and goes into it', async () => {
    register('story', { Dock: twoRows, dock: { open: true, height: 132 } })
    await registered()
    act(() => useUI.getState().setFactoryView('story'))
    expect(dockOf('story')).toEqual({ open: true, height: 132 })
    act(() => useUI.getState().setDock({ open: false }))
    expect(q('[data-testid="factory-dock"]')).toBeNull()
    act(() => void focusDock())
    expect(dockOf('story')).toEqual({ open: true, height: 132 })
    await later()
    expect(document.activeElement?.id).toBe('first')
  })

  it('says false and does nothing for a view with no dock, and in Basic', async () => {
    register('story', { Card: () => <p>A card and no dock</p> })
    await registered()
    act(() => useUI.getState().setFactoryView('story'))
    expect(focusDock()).toBe(false)
    await later()
    expect(dockOf('story').open).toBe(false)
    expect(document.activeElement).toBe(document.body)

    register('build', { Dock: twoRows })
    await registered()
    act(() => useUI.getState().setFactoryView('build'))
    act(() => useUI.getState().setAppMode('basic'))
    expect(focusDock()).toBe(false)
    await later()
    expect(dockOf('build').open).toBe(false)
    expect(document.activeElement).toBe(document.body)
  })
})

describe('how a view\'s dock starts', () => {
  it('opens a dock that says it starts open, at its height, the first time its view is opened', async () => {
    register('simulate', { Dock: twoRows, dock: { open: true, height: 280 } })
    await registered()
    expect(dockOf('simulate')).toEqual({ open: true, height: 280 })
    act(() => useUI.getState().setFactoryView('simulate'))
    const dock = q('[data-testid="factory-dock"]')
    expect(dock?.dataset.view).toBe('simulate')
    expect(dock?.style.height).toBe('280px')
  })

  it('keeps nothing in the browser until the person changes that dock', async () => {
    register('simulate', { Dock: twoRows, dock: { open: true, height: 280 } })
    await registered()
    expect(kept()).toBeNull()
    act(() => useUI.getState().setFactoryView('simulate'))
    expect(kept()).toBeNull()
    // The person closes it: that is kept, and it stays closed whatever is registered or resized afterwards.
    act(() => useUI.getState().setDock({ open: false }))
    expect(JSON.parse(kept() ?? '{}').simulate).toEqual({ open: false, height: 280 })
    register('simulate', { Dock: twoRows, dock: { open: true, height: 280 } })
    await registered()
    windowIs(700, true)
    expect(dockOf('simulate')).toEqual({ open: false, height: 280 })
  })

  it('starts each view that has no entry of its own in what the browser kept, and leaves alone a view that has one', async () => {
    await pageLoads({ build: { open: true, height: 300 } })
    register('build', { Dock: twoRows, dock: { open: false, height: 240 } })
    register('story', { Dock: twoRows, dock: { open: true, height: 132 } })
    register('simulate', { Dock: twoRows, dock: { open: false, height: 160 } })
    register('observe', { Dock: twoRows, dock: { open: true, height: 240 } })
    await registered()
    expect(dockOf('build')).toEqual({ open: true, height: 300 })
    expect(dockOf('story')).toEqual({ open: true, height: 132 })
    expect(dockOf('simulate')).toEqual({ open: false, height: 160 })
    expect(dockOf('observe')).toEqual({ open: true, height: 240 })
    // What the browser kept is as it was: the starts were not written to it.
    expect(JSON.parse(kept() ?? '{}')).toEqual({ build: { open: true, height: 300 } })
  })

  it('stays as the person left it after a reload: closed, though the view says it starts open', async () => {
    await pageLoads({ observe: { open: false, height: 240 } })
    register('observe', { Dock: twoRows, dock: { open: true, height: 240 } })
    await registered()
    act(() => useUI.getState().setFactoryView('observe'))
    expect(dockOf('observe')).toEqual({ open: false, height: 240 })
    expect(q('[data-testid="factory-dock"]')).toBeNull()
  })

  /*
   * A browser that ran the first wave's app. That app kept a record of the docks for all four views by itself:
   * all closed the moment it loaded, and each view's own start of then once the view had been opened. This build
   * took any entry there for the person's choice, so Observe opened with no rows.
   */
  it.each([
    [
      'the moment it loaded',
      { build: { open: false, height: 200 }, story: closed, simulate: closed, observe: closed },
    ],
    [
      'once every view had been opened',
      { build: { open: false, height: 200 }, story: { open: true, height: 132 }, simulate: { open: false, height: 160 }, observe: { open: true, height: 200 } },
    ],
  ])('takes nothing of what the first wave’s app kept of the docks %s for a choice: every dock starts as its view says', async (_when, record) => {
    const firstWave = JSON.stringify(record)
    window.localStorage.setItem(FIRST_WAVE_DOCK_KEY, firstWave)
    await pageLoads()
    const views = (): void => {
      register('build', { Dock: twoRows, dock: { open: false, height: 240 } })
      register('story', { Dock: twoRows, dock: { open: false, height: 132 } })
      register('simulate', { Dock: twoRows, dock: { open: false, height: 280 } })
      register('observe', { Dock: twoRows, dock: { open: true, height: 240 } })
    }
    views()
    await registered()
    expect(dockOf('build')).toEqual({ open: false, height: 240 })
    expect(dockOf('story')).toEqual({ open: false, height: 132 })
    expect(dockOf('simulate')).toEqual({ open: false, height: 280 })
    expect(dockOf('observe')).toEqual({ open: true, height: 240 })
    // Observe's dock is on the page with what the view put there.
    act(() => useUI.getState().setFactoryView('observe'))
    const dock = q('[data-testid="factory-dock"]')
    expect(dock?.dataset.view).toBe('observe')
    expect(dock?.style.height).toBe('240px')
    expect(dock?.querySelectorAll('button').length).toBe(2)
    // Nothing is kept until a person chooses, and then under this build's key, for that view alone.
    expect(kept()).toBeNull()
    act(() => useUI.getState().setDock({ open: false }))
    expect(JSON.parse(kept() ?? 'null')).toEqual({ observe: { open: false, height: 240 } })
    expect(q('[data-testid="factory-dock"]')).toBeNull()
    // After a reload the choice is found again, and the other views still start as they say.
    await pageLoads(JSON.parse(kept() ?? 'null') as Partial<Record<FactoryView, DockState>>)
    views()
    await registered()
    expect(dockOf('observe')).toEqual({ open: false, height: 240 })
    expect(q('[data-testid="factory-dock"]')).toBeNull()
    expect(dockOf('story')).toEqual({ open: false, height: 132 })
    expect(dockOf('simulate')).toEqual({ open: false, height: 280 })
    // The first wave's record is as it was found: that app may still be opened in this browser.
    expect(window.localStorage.getItem(FIRST_WAVE_DOCK_KEY)).toBe(firstWave)
  })

  it('starts 200 px tall at the most in a window under 800 px high', async () => {
    windowIs(720)
    register('simulate', { Dock: twoRows, dock: { open: true, height: 280 } })
    register('story', { Dock: twoRows, dock: { open: true, height: 132 } })
    register('build', { Dock: twoRows })
    await registered()
    expect(dockOf('simulate')).toEqual({ open: true, height: 200 })
    expect(dockOf('story')).toEqual({ open: true, height: 132 })
    expect(dockOf('build')).toEqual({ open: false, height: 200 })
  })

  it('is read again when the window changes its height, for a view that works its height out as it is read', async () => {
    // As Build and Simulate register theirs.
    const worked = {
      open: false,
      get height(): number {
        return window.innerHeight < 800 ? 160 : 240
      },
    }
    register('simulate', { Dock: twoRows, dock: worked })
    await registered()
    expect(dockOf('simulate')).toEqual({ open: false, height: 240 })
    windowIs(720, true)
    expect(dockOf('simulate')).toEqual({ open: false, height: 160 })
    windowIs(1000, true)
    expect(dockOf('simulate')).toEqual({ open: false, height: 240 })
    expect(kept()).toBeNull()
  })

  it('leaves the height the person gave a dock when the window changes its height', async () => {
    register('build', { Dock: twoRows, dock: { open: false, height: 240 } })
    await registered()
    act(() => useUI.getState().setDock({ open: true, height: 320 }))
    windowIs(720, true)
    expect(dockOf('build')).toEqual({ open: true, height: 320 })
  })

  it('does not take a dock for chosen because its own start was written', async () => {
    register('observe', { Dock: twoRows, dock: { open: true, height: 240 } })
    await registered()
    // Still nobody's choice: a low window makes it lower.
    windowIs(720, true)
    expect(dockOf('observe')).toEqual({ open: true, height: 200 })
  })
})

describe('what a view says for the status bar and the agent chat', () => {
  function Reads({ view, onParts }: { view: FactoryView; onParts: (parts: FactoryViewParts) => void }) {
    onParts(useFactoryViewParts(view))
    return null
  }

  it('gives back the hint, as a sentence or as a function, and the suggestions, and follows a view that registers anew', async () => {
    const seen: FactoryViewParts[] = []
    act(() => root.render(<Reads view="observe" onParts={(parts) => void seen.push(parts)} />))
    expect(seen.at(-1)).toEqual({})

    const suggestions = ['Why did this one fail?', 'Which shape waits most?'] as const
    act(() => register('observe', { hint: 'Click a piece of work to read its trace.', suggestions }))
    expect(seen.at(-1)?.hint).toBe('Click a piece of work to read its trace.')
    expect(seen.at(-1)?.suggestions).toEqual(suggestions)

    // A function, asked again by whoever prints it: it answers what is true now, or null for no hint.
    let selected = false
    act(() => register('observe', { hint: () => (selected ? 'Enter opens its trace.' : null), suggestions }))
    const hint = seen.at(-1)?.hint
    expect(typeof hint).toBe('function')
    expect(typeof hint === 'function' ? hint() : hint).toBeNull()
    selected = true
    expect(typeof hint === 'function' ? hint() : hint).toBe('Enter opens its trace.')
    expect(seen.at(-1)?.suggestions).toEqual(suggestions)
    await registered()
  })
})

describe('how a view’s dock starts while the simple UI (UI-v2) is in use', () => {
  afterEach(() => startShell(null))

  it('starts closed at the height its view registered, when the view registers and at a page’s first look', async () => {
    startShell('lean')
    register('observe', { Dock: twoRows, dock: { open: true, height: 280 } })
    await registered()
    expect(dockOf('observe')).toEqual({ open: false, height: 280 })
    await pageLoads()
    expect(dockOf('observe')).toEqual({ open: false, height: 280 })
  })

  it('starts closed and 200 px tall at the most in a window under 800 px high; a change of the window’s height leaves it closed, one the person opened there stays open, and nothing is kept', async () => {
    startShell('lean')
    windowIs(720)
    register('simulate', { Dock: twoRows, dock: { open: true, height: 280 } })
    register('build', { Dock: twoRows, dock: { open: true, height: 280 } })
    await registered()
    expect(dockOf('simulate')).toEqual({ open: false, height: 200 })
    windowIs(1000, true)
    expect(dockOf('simulate')).toEqual({ open: false, height: 280 })
    // Build is the open view: the person opens its dock.
    act(() => useUI.getState().setDock({ open: true }))
    windowIs(720, true)
    expect([dockOf('build'), dockOf('simulate')]).toEqual([{ open: true, height: 280 }, { open: false, height: 200 }])
    expect(kept()).toBeNull()
  })
})

describe('the door for who holds the docks while the simple UI is in use', () => {
  beforeEach(async () => {
    register('build', { Dock: twoRows, dock: { open: false, height: 240 } })
    register('observe', { Dock: twoRows, dock: { open: true, height: 240 } })
    await registered()
    // Build's dock is the person's own from here on.
    act(() => useUI.getState().setDock({ open: true, height: 300 }))
  })
  const nobodys = () => docksNobodyChose().sort()
  const allButBuild = FACTORY_VIEWS.filter((view) => view !== 'build').sort()

  it('lists the views nobody has chosen for', () => {
    expect(nobodys()).toEqual(allButBuild)
  })

  it('lays docks that are no person’s choice: a dock nobody chose still follows what its view registers, and a person’s is left as it is laid', async () => {
    act(() => layDocksAsNobodys({ ...useUI.getState().dock, build: { open: false, height: 300 }, observe: { open: false, height: 240 } }, []))
    // Observe's is nobody's still: it has its start again at once, and follows another start.
    expect([dockOf('build'), dockOf('observe')]).toEqual([{ open: false, height: 300 }, { open: true, height: 240 }])
    expect(nobodys()).toEqual(allButBuild)
    register('observe', { Dock: twoRows, dock: { open: true, height: 160 } })
    await registered()
    expect(dockOf('observe')).toEqual({ open: true, height: 160 })
    expect(kept()).toEqual(JSON.stringify({ build: { open: true, height: 300 } }))
  })

  it('makes the views it is handed nobody’s again, each with its start, and leaves the others nobody’s', () => {
    act(() => layDocksAsNobodys(useUI.getState().dock, ['build']))
    expect(nobodys()).toEqual([...FACTORY_VIEWS].sort())
    expect(dockOf('build')).toEqual({ open: false, height: 240 })
  })
})

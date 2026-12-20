// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../factory'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { windowAsItOpens } from '../tutorials/freshStage'
import { registerAllCommands } from './defs'
import { resetApp, toasts, ui } from './defs/testkit'
import type { FakeCamera } from './defs/testkit'
import { commandHint, commandUnavailable } from './meta'
import { paletteRows } from './palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from './registry'
import { WINDOW_BACK, WINDOW_IS_BACK } from './windowBack'
import { afterEach } from 'vitest'
import { WINDOW_IS_AS_SIMPLE_OPENS } from '../factory/words/shellSwitch'
import { startShell } from '../store/shellChoice'
import { leanGivesDocksBack } from '../ui/factory/leanDocks'
import { leanGivesSidePanelBack, toggleSidePanel } from '../ui/sidePanel/away'
import { SHELL_FULL, SHELL_LEAN } from './shellSwitch'

/*
 * "Put the window back as it opens": one command clears what stays switched on after a demo, and touches
 * nothing of the drawing. The stores are the app's own; the camera writes down what it is asked.
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())
const session = vi.hoisted(() => ({ practice: false }))
vi.mock('../persistence/practice', async (original) => ({ ...(await original<typeof import('../persistence/practice')>()), inPractice: () => session.practice }))

let camera: FakeCamera

/** The window as a demo leaves it: Simulate, the camera held, a lens, "show only", a cut, another tool, the signs off, the chat in front, Build's dock and Simulate's open. */
function leaveADemo(): void {
  const state = ui()
  useUI.setState({
    factoryView: 'simulate',
    tool: 'connect',
    lens: { ...state.lens, build: 'cost' },
    shownNodeIds: ['a'],
    shownBy: 'person',
    layerCutId: state.activeLayerId,
    sidePanel: 'agent',
    panels: { layers: false, inspector: true },
    waits: false,
    dock: { ...state.dock, build: { open: true, height: 300 }, simulate: { open: true, height: 180 } },
  })
  // Simulate's dock was opened by the person: the browser keeps it.
  localStorage.setItem('superglass.dock.2', JSON.stringify({ simulate: { open: true, height: 180 } }))
  useRun.getState().holdCamera(true)
}

beforeEach(() => {
  session.practice = false
  camera = resetApp()
  registerAllCommands()
  useRun.getState().holdCamera(false)
})

describe('"Put the window back as it opens"', () => {
  it('is found in the list by the words a person who is lost would type, leads it for "reset" and "start over", and says what it will do', () => {
    for (const typed of ['put the window back', 'reset', 'tidy', 'start over', 'clear run', 'stuck']) {
      const found = paletteRows(allCommands(), typed).some((row) => row.type === 'command' && row.command.id === WINDOW_BACK)
      expect(found, typed).toBe(true)
    }
    for (const typed of ['reset', 'start over']) {
      const first = paletteRows(allCommands(), typed).find((row) => row.type === 'command')
      expect(first?.type === 'command' && first.command.id, typed).toBe(WINDOW_BACK)
    }
    expect(getCommand(WINDOW_BACK)?.title).toBe('Put the window back as it opens')
    expect(getCommand(WINDOW_BACK)?.keys ?? []).toEqual([])
    expect(commandHint(WINDOW_BACK)).toBe('Build, no run, fresh panels and camera. Your drawing stays.')
  })

  it('goes to Build with the tool, the lens, "show only", the cut, the signs and the side panel as a fresh window has them', () => {
    leaveADemo()
    runCommand(WINDOW_BACK)
    const now = ui()
    const fresh = windowAsItOpens().session
    expect(now.factoryView).toBe('build')
    expect([now.tool, now.shownNodeIds, now.shownBy, now.layerCutId, now.waits, now.sidePanel]).toEqual(['select', null, null, null, true, 'design'])
    expect(now.lens).toEqual(fresh.lens)
    expect(now.panels).toEqual(fresh.panels)
  })

  it('lets the camera go and asks for a fit of everything, which is the automatic framing again', () => {
    leaveADemo()
    runCommand(WINDOW_BACK)
    expect(useRun.getState().cameraHeld).toBe(false)
    expect(useRun.getState().followCase).toBeNull()
    expect(camera.calls).toContainEqual(['fit', 'all'])
  })

  it('takes the run off the stage', () => {
    useRun.setState({ run: { scenario: { starts: [] } } as never, status: 'ready' as never })
    runCommand(WINDOW_BACK)
    expect(useRun.getState().run).toBeNull()
    expect(useRun.getState().status).toBe('none')
  })

  it('puts the dock of every view back as its view starts it, Simulate’s as well as Build’s, and the browser keeps none: a reload agrees', () => {
    leaveADemo()
    runCommand(WINDOW_BACK)
    expect(ui().dock).toEqual(windowAsItOpens().dock)
    expect([ui().dock.build.open, ui().dock.simulate.open]).toEqual([false, false])
    expect(JSON.parse(localStorage.getItem('superglass.dock.2') ?? 'null')).toEqual({})
    expect(localStorage.getItem('superglass.waits')).toBe('on')
  })

  it('leaves the drawing, the selection, the theme, the readable names and the view mode alone: no undo step', () => {
    leaveADemo()
    useUI.setState({ selection: { nodeIds: ['a'], edgeIds: [] }, theme: 'light', names: false, viewMode: '3d' })
    const before = useDoc.getState()
    runCommand(WINDOW_BACK)
    expect(useDoc.getState().doc).toBe(before.doc)
    expect(useDoc.getState().past).toBe(before.past)
    const now = ui()
    expect([now.selection.nodeIds, now.theme, now.names, now.viewMode, now.appMode]).toEqual([['a'], 'light', false, '3d', 'factory'])
  })

  it('says that it is done and that the drawing was not changed', () => {
    runCommand(WINDOW_BACK)
    expect(toasts()).toContain(WINDOW_IS_BACK)
  })

  it('is greyed in a tutorial’s practice tab, where the card has its own button, and while presenting', () => {
    session.practice = true
    expect(isEnabled(getCommand(WINDOW_BACK)!)).toBe(false)
    expect(commandUnavailable(WINDOW_BACK)).toBe('The tutorial’s card has Put it back')
    session.practice = false
    useUI.setState({ presenting: true })
    expect(isEnabled(getCommand(WINDOW_BACK)!)).toBe(false)
    expect(commandUnavailable(WINDOW_BACK)).toBe('Presenting shows the stage alone: Esc ends it')
  })

  it('belongs to the AI factory interface: in Basic it is greyed and says so', () => {
    useUI.setState({ appMode: 'basic' })
    expect(isEnabled(getCommand(WINDOW_BACK)!)).toBe(false)
    expect(commandUnavailable(WINDOW_BACK)).toBe('This belongs to the AI factory interface')
  })
})

describe('"Put the window back as it opens" in the simple UI (UI-v2)', () => {
  const CLOSED = { layers: false, inspector: false }
  const side = () => ({ panels: ui().panels, sidePanel: ui().sidePanel })
  const openDocks = () => Object.entries(ui().dock).flatMap(([view, dock]) => (dock.open ? [view] : []))
  const keptDocks = () => localStorage.getItem('superglass.dock.2')

  beforeEach(() => {
    localStorage.clear()
    // The person of these cases was in AI factory in the simple UI before: the switch keeps the place they are in (../store/leanOpensIn.ts).
    localStorage.setItem('superglass.lean.interface', 'factory')
  })
  afterEach(() => {
    // The classic UI in use and nothing held, whatever a case left.
    vi.unstubAllGlobals()
    localStorage.clear()
    startShell(null)
    leanGivesSidePanelBack()
    leanGivesDocksBack()
  })

  it('lays the simple UI’s own room: Build, no run, the side panel closed and every dock closed', () => {
    runCommand(SHELL_LEAN)
    leaveADemo()
    useRun.setState({ run: { scenario: { starts: [] } } as never, status: 'ready' as never })
    runCommand(WINDOW_BACK)
    expect([ui().factoryView, useRun.getState().run, side(), openDocks()]).toEqual(['build', null, { panels: CLOSED, sidePanel: 'design' }, []])
  })

  it('says that the window is as the simple UI opens it, and not the classic UI’s sentence', () => {
    runCommand(SHELL_LEAN)
    useUI.setState({ toasts: [] })
    runCommand(WINDOW_BACK)
    expect(toasts()).toEqual([WINDOW_IS_AS_SIMPLE_OPENS])
    expect(toasts()).not.toContain(WINDOW_IS_BACK)
  })

  it('does not empty what the browser keeps of the docks (a guard)', () => {
    runCommand(SHELL_LEAN)
    leaveADemo()
    const kept = keptDocks()
    runCommand(WINDOW_BACK)
    expect(kept).not.toBeNull()
    expect(keptDocks()).toBe(kept)
  })

  it('leaves the classic UI what it had before the simple UI: back there, its side panel and its docks are the very ones (a guard)', () => {
    leaveADemo()
    const before = [ui().panels, ui().sidePanel, ...Object.values(ui().dock)]
    runCommand(SHELL_LEAN)
    runCommand(WINDOW_BACK)
    runCommand(SHELL_FULL)
    ;[ui().panels, ui().sidePanel, ...Object.values(ui().dock)].forEach((now, at) => expect(now, `thing ${at}`).toBe(before[at]))
  })

  it.each<[string, boolean]>([
    ['a wide window', false],
    ['a narrow window', true],
  ])('after it, in %s, the side panel that is asked for is one page, Properties', (_, narrow) => {
    vi.stubGlobal('matchMedia', () => ({ matches: narrow }))
    runCommand(SHELL_LEAN)
    leaveADemo()
    runCommand(WINDOW_BACK)
    toggleSidePanel()
    expect(side()).toEqual({ panels: { layers: false, inspector: true }, sidePanel: 'design' })
    toggleSidePanel()
    expect(side()).toEqual({ panels: CLOSED, sidePanel: 'design' })
  })
})

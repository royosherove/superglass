// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { freshSession, useUI } from '../../store/uiStore'
import './buildOnly'
import { afterEach } from 'vitest'
import { startShell } from '../../store/shellChoice'
import { modeHoldsBuildDock } from './buildOnly'

/*
 * What the distraction-free build does to the windows a person can open: closed in the store as the store's
 * flag turns on, given back exactly as it turns off, and kept for the tab so that a page loaded again in the
 * mode has them back. The store is the app's own; the browser's memory is the test page's.
 */

const WINDOWS_KEY = 'superglass.buildOnly.windows'
/** Where the store keeps the docks a person chose (src/store/uiStore.ts). */
const DOCK_KEY = 'superglass.dock.2'

const windows = (ui = useUI.getState()) => ({ panels: ui.panels, sidePanel: ui.sidePanel, dockOpen: ui.dock.build.open })
const CLOSED = { panels: { layers: false, inspector: false }, sidePanel: 'design', dockOpen: false }
const keptDockOpen = () => (JSON.parse(localStorage.getItem(DOCK_KEY) ?? 'null') as { build?: { open?: boolean } } | null)?.build?.open

function buildDock(open: boolean): void {
  const { dock } = useUI.getState()
  useUI.setState({ dock: { ...dock, build: { ...dock.build, open } } })
}

beforeEach(() => {
  useUI.setState({ ...freshSession(), appMode: 'factory', factoryView: 'build' })
  buildDock(false)
  sessionStorage.clear()
  localStorage.clear()
})

describe('the windows in the distraction-free build', () => {
  it('are closed in the store as the mode begins: the two panels, the tab in front and Build’s dock', () => {
    useUI.setState({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
    buildDock(true)

    useUI.getState().setBuildOnly(true)

    expect(windows()).toEqual(CLOSED)
  })

  it('are given back exactly as the mode ends, whatever was asked for in it', () => {
    useUI.setState({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
    buildDock(true)
    const before = windows()
    const ui = useUI.getState()
    ui.setBuildOnly(true)
    // In the mode each comes alone when it is asked for: the properties, another tab, the dock.
    ui.togglePanel('inspector')
    ui.setSidePanel('view')
    expect(windows()).toEqual({ panels: { layers: false, inspector: true }, sidePanel: 'view', dockOpen: false })

    ui.setBuildOnly(false)

    expect(windows()).toEqual(before)
  })

  it('leave the dock the browser keeps as the person chose it: the mode’s closing is no choice, and a dock opened and shut in the mode is not kept', () => {
    const ui = useUI.getState()
    ui.setDock({ open: true })
    expect(keptDockOpen()).toBe(true)

    ui.setBuildOnly(true)
    expect(useUI.getState().dock.build.open).toBe(false)
    expect(keptDockOpen()).toBe(true)

    ui.setDock({ open: true })
    ui.setDock({ open: false })
    expect(keptDockOpen()).toBe(false)
    ui.setBuildOnly(false)

    expect(useUI.getState().dock.build.open).toBe(true)
    expect(keptDockOpen()).toBe(true)
  })

  it('come back under the tab of a view that has opened: the panels and Build’s dock as they were, the tab in front as that view has it', () => {
    useUI.setState({ panels: { layers: true, inspector: true }, sidePanel: 'design' })
    buildDock(true)
    const ui = useUI.getState()
    ui.setBuildOnly(true)
    // Another view opens and brings its own tab forward, as Simulate does the first time (its `enter`).
    ui.setFactoryView('simulate')
    ui.setSidePanel('view')

    ui.setBuildOnly(false)

    expect(windows()).toEqual({ panels: { layers: true, inspector: true }, sidePanel: 'view', dockOpen: true })
  })

  it('are given back with their tab when AI factory is left: Basic opens no tab of its own', () => {
    useUI.setState({ sidePanel: 'agent' })
    const ui = useUI.getState()
    ui.setBuildOnly(true)
    ui.setAppMode('basic')

    ui.setBuildOnly(false)

    expect(useUI.getState().sidePanel).toBe('agent')
  })

  it('are not laid over a session that starts fresh as it ends the mode: a practice session says what the windows are', () => {
    useUI.setState({ panels: { layers: false, inspector: false }, sidePanel: 'agent' })
    useUI.getState().setBuildOnly(true)

    useUI.setState({ ...freshSession(), panels: { layers: true, inspector: true } })

    expect(useUI.getState().buildOnly).toBe(false)
    expect(windows()).toMatchObject({ panels: { layers: true, inspector: true }, sidePanel: 'design' })
    expect(sessionStorage.getItem(WINDOWS_KEY)).toBeNull()
  })

  it('are given back with no word about the mode to a session that starts fresh as it ends the mode: a practice session says what is on its screen itself', () => {
    useUI.getState().setBuildOnly(true)
    // What an earlier end of the mode said is not this session's.
    useUI.setState({ toasts: [] })

    useUI.setState({ ...freshSession(), panels: { layers: true, inspector: true } })

    expect(useUI.getState().toasts).toEqual([])
  })
})

describe('a page that is loaded again in the distraction-free build', () => {
  /** The app's modules as a page that loads them anew gets them: a new store, and this file's start. */
  async function loadedAgain() {
    vi.resetModules()
    const store = await import('../../store/uiStore')
    await import('./buildOnly')
    return store.useUI
  }

  it('keeps the dock that was open for the tab while the mode lasts, under one key, and no longer than that', () => {
    useUI.setState({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
    buildDock(true)
    useUI.getState().setBuildOnly(true)
    expect(JSON.parse(sessionStorage.getItem(WINDOWS_KEY)!)).toEqual({ dockOpen: true })

    useUI.getState().setBuildOnly(false)
    expect(sessionStorage.getItem(WINDOWS_KEY)).toBeNull()
  })

  it('starts without the mode and with the windows as they were before it', async () => {
    useUI.setState({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
    useUI.getState().setBuildOnly(true)

    const again = await loadedAgain()

    expect(again.getState().buildOnly).toBe(false)
    expect(windows(again.getState())).toEqual({ panels: { layers: true, inspector: false }, sidePanel: 'agent', dockOpen: false })
    expect(sessionStorage.getItem(WINDOWS_KEY)).toBeNull()
  })

  it('starts as every page starts where the tab kept nothing, or something that is not what the mode keeps', async () => {
    sessionStorage.setItem(WINDOWS_KEY, JSON.stringify({ dockOpen: 'yes' }))

    const again = await loadedAgain()

    expect(windows(again.getState())).toEqual({ panels: { layers: true, inspector: true }, sidePanel: 'design', dockOpen: false })
  })
})

describe('what the mode holds of Build’s dock, for who holds the docks while the simple UI (UI-v2) is in use', () => {
  afterEach(() => {
    startShell(null)
    useUI.getState().setBuildOnly(false)
  })
  const keptForTab = () => sessionStorage.getItem(WINDOWS_KEY)

  it('outside the mode answers nothing and changes nothing; in the mode answers what the mode holds and lays the new word, which the mode gives back as it ends; and what the tab keeps is what it was', () => {
    buildDock(true)
    expect(modeHoldsBuildDock(false)).toBeNull()
    expect(windows().dockOpen).toBe(true)

    useUI.getState().setBuildOnly(true)
    const kept = keptForTab()
    expect(modeHoldsBuildDock(false)).toBe(true)
    expect(modeHoldsBuildDock(true)).toBe(false)
    expect(modeHoldsBuildDock(false)).toBe(true)
    expect(keptForTab()).toBe(kept)
    useUI.getState().setBuildOnly(false)
    expect(windows().dockOpen).toBe(false)
  })

  it('a mode that begins while the simple UI is in use keeps nothing for the tab', () => {
    startShell('lean')
    buildDock(true)
    useUI.getState().setBuildOnly(true)
    expect(keptForTab()).toBeNull()
    expect(windows().dockOpen).toBe(false)
    useUI.getState().setBuildOnly(false)
    expect([windows().dockOpen, keptForTab(), localStorage.getItem(DOCK_KEY)]).toEqual([true, null, null])
  })

  it('a mode that begins in the classic UI keeps the dock for the tab, as it always did (a guard)', () => {
    buildDock(true)
    useUI.getState().setBuildOnly(true)
    expect(JSON.parse(keptForTab()!)).toEqual({ dockOpen: true })
  })
})

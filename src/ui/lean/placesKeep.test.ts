// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { runCommand } from '../../commands/registry'
import { SHELL_FULL, SHELL_LEAN } from '../../commands/shellSwitch'
import { WINDOW_BACK } from '../../commands/windowBack'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { classicBarsHere, forgetClassicBars, placeOf, setClassicBars } from '../chrome/leanPlace'
import { leanGivesDocksBack, leanTakesDocks } from '../factory/leanDocks'
import { docksNobodyChose, startViewLifecycle } from '../factory/lifecycle'
import { registerFactoryView } from '../factory/slots'
import '../modes/buildOnly'
import { leanGivesSidePanelBack, leanStartsSidePanel, sheetPage, sidePanelGivesWay, sidePanelHasRoom, toggleSidePanel, viewOpensOn } from '../sidePanel/away'
import { BOTH, hideSidePanel, showSidePanel } from '../sidePanel/testing'
import { keepSide, keepUnder, keptOpen, looked, NOTHING, startPlacesKeep } from './placesKeep'

/*
 * Who keeps the places of the simple UI (UI-v2): first its rules, pure; then the keeper itself over the app's
 * own stores, with the side panel's keeper, the modes and the switch's own commands run for real. The keeper
 * looks as a turn ends: each case lets the turn end (`settled`) before it reads what stands at the right.
 */

// The place is asked once at every look and by nobody else here: its calls count the keeper's looks.
vi.mock('../chrome/leanPlace', async (original) => {
  const real = await original<typeof import('../chrome/leanPlace')>()
  return { ...real, placeOf: vi.fn(real.placeOf) }
})

const ui = () => useUI.getState()
const looks = () => vi.mocked(placeOf).mock.calls.length
const page = () => sheetPage(ui())
/** The turn's end: every look that was asked for has been taken. */
const settled = () => new Promise<void>((done) => setTimeout(done, 0))
/** A view opens as its key opens it: the place changes and, in the same turn, the view chooses its tab. */
function goTo(view: FactoryView): void {
  ui().setFactoryView(view)
  if (view !== 'build') viewOpensOn('view')
}

describe('the rules of who keeps the places, pure', () => {
  const build = { quiet: false, place: 'build', ownPage: false } as const
  const observe = { quiet: false, place: 'observe', ownPage: true } as const
  /** Build, open in this page, with Layers asked for there. */
  const withLayers = looked(looked(NOTHING, { ...build, page: null }).remembered, { ...build, page: 'layers' }).remembered

  it('notes nothing and lays nothing while it is quiet, and takes the next look for a place that opens', () => {
    const quiet = looked(withLayers, { ...build, quiet: true, page: null })
    expect([quiet.lay, quiet.remembered.left, quiet.remembered.place]).toEqual([undefined, { build: 'layers' }, null])
    // The mode gave back something else: the place is laid as it was left.
    expect(looked(quiet.remembered, { ...build, page: 'properties' }).lay).toEqual({ page: 'layers', brings: 'layers' })
  })

  it('lays a place that opens as it was left, and none where it was not open yet, whatever stands there; in the same place what stands is how it is left', () => {
    const first = looked(NOTHING, { ...build, page: 'properties' })
    expect(first.lay).toEqual({ page: null, brings: 'properties' })
    const asked = looked(first.remembered, { ...build, page: 'layers' })
    expect([asked.lay, asked.remembered.left, asked.remembered]).toEqual([undefined, { build: 'layers' }, withLayers])
    // Observe opens with what Build left in the store: nothing was left there, and its own page is what comes when asked.
    const inObserve = looked(withLayers, { ...observe, page: 'layers' })
    expect(inObserve.lay).toEqual({ page: null, brings: 'view' })
    expect(looked(inObserve.remembered, { ...build, page: null }).lay).toEqual({ page: 'layers', brings: 'layers' })
  })

  it('never takes the chat for a place’s page: it stays in front through places, and when it goes and nothing else came the page under it is laid again', () => {
    const chat = looked(withLayers, { ...build, page: 'agent' })
    expect([chat.lay, chat.remembered.left, chat.remembered.last]).toEqual([undefined, { build: 'layers' }, { build: 'agent' }])
    const through = looked(chat.remembered, { ...observe, page: 'agent' })
    expect([through.lay, through.remembered.left]).toEqual([undefined, { build: 'layers', observe: null }])
    // Closed in Observe, where nothing lay under it: nothing, and the chat is what comes there when asked.
    expect(looked(through.remembered, { ...observe, page: null }).lay).toEqual({ page: null, brings: 'agent' })
    expect(looked(chat.remembered, { ...build, page: null }).lay).toEqual({ page: 'layers', brings: 'layers' })
    // Something else came in the chat's place: that is the place's page.
    const other = looked(chat.remembered, { ...build, page: 'properties' })
    expect([other.lay, other.remembered.left]).toEqual([undefined, { build: 'properties' }])
  })

  it('says at every look at which nothing stands what “Show side panel” brings next: the page that stood here last; else the place’s own page; else Properties', () => {
    expect(looked(NOTHING, { ...observe, page: null }).lay).toEqual({ page: null, brings: 'view' })
    expect(looked(NOTHING, { ...observe, ownPage: false, page: null }).lay).toEqual({ page: null, brings: 'properties' })
    const closed = looked(withLayers, { ...build, page: null })
    expect([closed.lay, closed.remembered.left]).toEqual([{ page: null, brings: 'layers' }, { build: null }])
    // Layers left in Build is not what it brings in Observe.
    expect(looked(closed.remembered, { ...observe, page: null }).lay).toEqual({ page: null, brings: 'view' })
  })

  it('takes the place’s own page that stands though the view had none at the last look for its view’s start and no person’s ask: the place is laid as it was left; from then on that page is a person’s to ask for', () => {
    /** Simulate, whose view has not registered yet: it has no page of its own. */
    const early = { quiet: false, place: 'simulate', ownPage: false } as const
    const opened = looked(NOTHING, { ...early, page: null }).remembered
    const layers = looked(opened, { ...early, page: 'layers' }).remembered
    // The view's file comes: it registers, and its start brings its own page in front of Layers.
    const cameLate = looked(layers, { ...early, ownPage: true, page: 'view' })
    expect([cameLate.lay, cameLate.remembered.left]).toEqual([{ page: 'layers', brings: 'layers' }, { simulate: 'layers' }])
    // From then on that page is the person's to ask for, as any other.
    const asked = looked(cameLate.remembered, { ...early, ownPage: true, page: 'view' })
    expect([asked.lay, asked.remembered.left]).toEqual([undefined, { simulate: 'view' }])
    // Nothing stood: nothing stands, and the place's own page is what comes when asked.
    expect(looked(opened, { ...early, ownPage: true, page: null }).lay).toEqual({ page: null, brings: 'view' })
  })

  it('at its first look after a switch that it did not see, takes a page that stands for one that was asked for since: nothing is laid and that is how the place is left; where nothing stands, or the chat, the place opens as any place opens', () => {
    const first = looked(NOTHING, { ...build, page: 'properties', firstAfterSwitch: true })
    expect([first.lay, first.remembered.left]).toEqual([undefined, { build: 'properties' }])
    // The place's own page too, which no look before saw the view bring.
    expect(looked(NOTHING, { ...observe, page: 'view', firstAfterSwitch: true }).lay).toBeUndefined()
    // Left for Observe and opened again, Build has that page.
    expect(looked(looked(first.remembered, { ...observe, page: 'properties' }).remembered, { ...build, page: null }).lay).toEqual({ page: 'properties', brings: 'properties' })
    expect(looked(NOTHING, { ...build, page: null, firstAfterSwitch: true, kept: { side: 'layers' } }).lay).toEqual({ page: 'layers', brings: 'layers' })
    expect(looked(NOTHING, { ...build, page: 'agent', firstAfterSwitch: true }).remembered.left).toEqual({ build: null })
  })
})

describe('the rules of what a place keeps open, pure', () => {
  const build = { quiet: false, place: 'build', ownPage: false } as const
  const observe = { quiet: false, place: 'observe', ownPage: true } as const

  it('lays a place that was not open yet in this page with its kept page, and from then on as it was left: a close does not bring the kept page back in this page, and it is what “Show side panel” brings there; what one place keeps is not another’s', () => {
    const kept = { side: 'layers' } as const
    const opens = looked(NOTHING, { ...build, page: null, kept })
    expect([opens.lay, opens.remembered.left]).toEqual([{ page: 'layers', brings: 'layers' }, { build: 'layers' }])
    const stands = looked(opens.remembered, { ...build, page: 'layers', kept })
    const closed = looked(stands.remembered, { ...build, page: null, kept })
    expect([stands.lay, closed.lay, closed.remembered.left]).toEqual([undefined, { page: null, brings: 'layers' }, { build: null }])
    const inObserve = looked(closed.remembered, { ...observe, page: null })
    expect(inObserve.lay).toEqual({ page: null, brings: 'view' })
    expect(looked(inObserve.remembered, { ...build, page: null, kept }).lay).toEqual({ page: null, brings: 'layers' })
    // Under the chat the kept page is remembered, and stands when the chat goes.
    const underChat = looked(NOTHING, { ...build, page: 'agent', kept })
    expect([underChat.lay, underChat.remembered.left]).toEqual([undefined, { build: 'layers' }])
    expect(looked(underChat.remembered, { ...build, page: null, kept }).lay).toEqual({ page: 'layers', brings: 'layers' })
  })

  it('lets a kept page that is the place’s own wait for its view: until the view has brought its page nothing is laid for it and the place counts as not open yet; it comes when the view has; and a page a person asked for meanwhile is how the place is left', () => {
    const early = { quiet: false, place: 'simulate', ownPage: false, kept: { side: 'view' } } as const
    const waits = looked(NOTHING, { ...early, page: null })
    expect([waits.lay, waits.remembered.left]).toEqual([{ page: null, brings: 'properties' }, {}])
    expect(looked(waits.remembered, { ...early, page: null }).remembered.left).toEqual({})
    // The view comes: its page is laid, whether its start chose that page itself or not.
    expect(looked(waits.remembered, { ...early, ownPage: true, page: null }).lay).toEqual({ page: 'view', brings: 'view' })
    const chose = looked(waits.remembered, { ...early, ownPage: true, page: 'view' })
    expect([chose.lay, chose.remembered.left]).toEqual([undefined, { simulate: 'view' }])
    // Asked for meanwhile, Layers is how the place is left: the view that comes takes nothing from the person.
    const asked = looked(waits.remembered, { ...early, page: 'layers' })
    expect(asked.remembered.left).toEqual({ simulate: 'layers' })
    expect(looked(asked.remembered, { ...early, ownPage: true, page: 'view' }).lay).toEqual({ page: 'layers', brings: 'layers' })
  })

  it('gives the panel under the drawing its turn once, when the open view has brought it: a kept one that is closed is opened, and from then on it is as a person leaves it; a place that keeps none has its turn too; after a mode no panel has a turn again, and after the classic UI every one', () => {
    const kept = { under: true } as const
    const before = looked(NOTHING, { ...observe, page: null, kept })
    expect([before.opens, before.remembered.under]).toEqual([undefined, []])
    const came = looked(before.remembered, { ...observe, page: null, kept, panel: false })
    expect([came.opens, came.remembered.under]).toEqual([true, ['observe']])
    // Closed by a person since: it stays closed. Open as its turn comes: nothing to open.
    expect(looked(came.remembered, { ...observe, page: null, kept, panel: false }).opens).toBeUndefined()
    expect(looked(NOTHING, { ...observe, page: null, kept, panel: true }).opens).toBeUndefined()
    // Build keeps none: its turn passes, so that a keep pressed later opens nothing in this page.
    const inBuild = looked(came.remembered, { ...build, page: null, panel: false })
    expect([inBuild.opens, inBuild.remembered.under]).toEqual([undefined, ['observe', 'build']])
    expect(looked(inBuild.remembered, { ...build, page: null, kept, panel: false }).opens).toBeUndefined()
    // A mode had the room and gives back what it took.
    const mode = looked(came.remembered, { ...observe, quiet: true, page: null })
    expect([mode.remembered.under, looked(mode.remembered, { ...observe, page: null, kept, panel: false }).opens]).toEqual([['observe'], undefined])
    // The classic UI was in use: the switch closed every panel, and the kept one is opened again.
    const classic = looked(came.remembered, { ...observe, quiet: true, classic: true, page: null })
    expect([classic.remembered.under, looked(classic.remembered, { ...observe, page: null, kept, panel: false }).opens]).toEqual([[], true])
  })
})

describe('who keeps the places, over the app’s stores', () => {
  let stop: () => void
  let takeBack: Array<() => void> = []
  const narrow = (is: boolean): void => void vi.stubGlobal('matchMedia', () => ({ matches: is }))

  beforeEach(() => {
    localStorage.clear()
    resetApp()
    registerAllCommands()
    useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, presenting: false, exporting: false })
    takeBack = [registerFactoryView('observe', { Panel: () => null })]
    startShell('lean')
    leanStartsSidePanel()
    stop = startPlacesKeep()
  })

  afterEach(async () => {
    stop()
    await settled()
    for (const undo of takeBack.splice(0)) undo()
    vi.unstubAllGlobals()
    useUI.setState({ buildOnly: false, presenting: false, showUI: true })
    // The classic UI in use and nothing held, whatever a case left.
    startShell(null)
    leanGivesSidePanelBack()
    leanGivesDocksBack()
    localStorage.clear()
  })

  it('a place is as it was left: Layers in Build; Observe opens with none; Build again has Layers; a page closed in Build is closed on the way back', async () => {
    ui().togglePanel('layers')
    await settled()
    goTo('observe')
    await settled()
    expect(page()).toBeNull()
    goTo('build')
    await settled()
    expect(page()).toBe('layers')
    toggleSidePanel()
    await settled()
    goTo('observe')
    await settled()
    goTo('build')
    await settled()
    expect(page()).toBeNull()
  })

  it('the chat is a visit: it stays through places and is no place’s page; closed over Layers, Layers stands again; closed over nothing, nothing', async () => {
    ui().togglePanel('layers')
    await settled()
    ui().setSidePanel('agent')
    await settled()
    goTo('observe')
    await settled()
    expect(page()).toBe('agent')
    goTo('build')
    await settled()
    expect(page()).toBe('agent')
    // The chat's own way back lays Design in front.
    ui().setSidePanel('design')
    await settled()
    expect([page(), ui().panels]).toEqual(['layers', { layers: true, inspector: false }])
    goTo('observe')
    await settled()
    ui().setSidePanel('agent')
    await settled()
    ui().setSidePanel('design')
    await settled()
    expect(page()).toBeNull()
  })

  it('“Show side panel” brings the page that stood here last; in a place that had none its own page, else Properties; Layers left in Build is not what it brings in Observe', async () => {
    await settled()
    toggleSidePanel()
    await settled()
    expect(page()).toBe('properties')
    ui().togglePanel('layers')
    await settled()
    toggleSidePanel()
    await settled()
    expect(page()).toBeNull()
    goTo('observe')
    await settled()
    toggleSidePanel()
    await settled()
    expect(page()).toBe('view')
    goTo('build')
    await settled()
    expect(page()).toBeNull()
    toggleSidePanel()
    await settled()
    expect(page()).toBe('layers')
  })

  it('the hands that are no person’s, each run for real: the distraction-free build begun in Build with Layers and ended by Observe’s key leaves Observe as Observe was left and Build with Layers; so do the interface hidden and shown, presenting, and a window made narrow and wide', async () => {
    ui().togglePanel('layers')
    await settled()
    ui().setBuildOnly(true)
    await settled()
    expect(page()).toBeNull()
    goTo('observe')
    await settled()
    expect([ui().buildOnly, page()]).toEqual([false, null])
    goTo('build')
    await settled()
    expect(page()).toBe('layers')
    ui().setShowUI(false)
    await settled()
    ui().setShowUI(true)
    await settled()
    expect(page()).toBe('layers')
    ui().setPresenting(true)
    await settled()
    ui().setPresenting(false)
    ui().setShowUI(true)
    await settled()
    expect(page()).toBe('layers')
    narrow(true)
    sidePanelGivesWay()
    await settled()
    expect(page()).toBeNull()
    narrow(false)
    sidePanelHasRoom()
    await settled()
    expect(page()).toBe('layers')
  })

  it('the switch there and back, by the switch’s own commands: the classic UI has its panel, its parts and what a person had put away exactly; back in the simple UI the place is as it was left', async () => {
    runCommand(SHELL_FULL)
    await settled()
    useUI.setState({ panels: BOTH, sidePanel: 'agent' })
    hideSidePanel()
    const [parts, tab] = [ui().panels, ui().sidePanel]
    runCommand(SHELL_LEAN)
    await settled()
    expect(page()).toBeNull()
    ui().togglePanel('layers')
    await settled()
    runCommand(SHELL_FULL)
    await settled()
    expect([ui().panels, ui().sidePanel]).toEqual([parts, tab])
    expect(ui().panels).toBe(parts)
    showSidePanel()
    expect([ui().panels, ui().sidePanel]).toEqual([BOTH, 'agent'])
    hideSidePanel()
    runCommand(SHELL_LEAN)
    await settled()
    expect(page()).toBe('layers')
  })

  it('started late, after a switch in this page: the side panel that a person asked for between the switch and the keeper’s coming stands, and is how the place is left', async () => {
    // No keeper yet, as where the folder is on its way: the switch by its own command, and the panel's key at once.
    stop()
    await settled()
    runCommand(SHELL_FULL)
    runCommand(SHELL_LEAN)
    toggleSidePanel()
    const asked = page()
    expect(asked).not.toBeNull()
    stop = startPlacesKeep()
    await settled()
    expect(page()).toBe(asked)
    goTo('observe')
    await settled()
    goTo('build')
    await settled()
    expect(page()).toBe(asked)
  })

  it('started in a page that starts in the simple UI, lays the place as it opens whatever stands there: nothing at the right (a guard)', async () => {
    stop()
    await settled()
    leanStartsSidePanel()
    ui().togglePanel('layers')
    expect(page()).toBe('layers')
    stop = startPlacesKeep()
    await settled()
    expect(page()).toBeNull()
  })

  it('looks after the views’ lifecycle has given a view that registers late its start, though the keeper listens first: between the registering and the view’s `enter` it has not looked; after it, it has, and that view’s own page is what comes when asked', async () => {
    const stopLifecycle = startViewLifecycle()
    ui().setFactoryView('simulate')
    await settled()
    const [before, atEnter] = [looks(), [] as number[]]
    takeBack.push(registerFactoryView('simulate', { Panel: () => null, enter: () => void atEnter.push(looks()) }))
    await settled()
    stopLifecycle()
    expect([atEnter, looks() > before]).toEqual([[before], true])
    toggleSidePanel()
    await settled()
    expect(page()).toBe('view')
  })

  it('a page a person asked for is not taken from them by a view that comes late: Layers asked for in a place whose view has not registered yet still stands once that view registers and, as it starts, chooses its own page', async () => {
    const stopLifecycle = startViewLifecycle()
    ui().setFactoryView('simulate')
    await settled()
    ui().togglePanel('layers')
    await settled()
    expect(page()).toBe('layers')
    // The view's file comes: it registers, and its start chooses its own page, as Observe's and Story's do.
    takeBack.push(registerFactoryView('simulate', { Panel: () => null, enter: () => viewOpensOn('view') }))
    await settled()
    stopLifecycle()
    expect(page()).toBe('layers')
  })

  it('where nothing stood at the right before a view came late, nothing stands after it has started and chosen its own page, and that page is what comes when asked (a guard: as before)', async () => {
    const stopLifecycle = startViewLifecycle()
    ui().setFactoryView('simulate')
    await settled()
    takeBack.push(registerFactoryView('simulate', { Panel: () => null, enter: () => viewOpensOn('view') }))
    await settled()
    stopLifecycle()
    expect(page()).toBeNull()
    toggleSidePanel()
    await settled()
    expect(page()).toBe('view')
  })

  it('the view’s own key pressed before its view has registered brings Properties and says that the view has no panel of its own; when the view comes Properties stands, as the person was told: the view’s start takes no page', async () => {
    const stopLifecycle = startViewLifecycle()
    ui().setFactoryView('simulate')
    await settled()
    runCommand('factory.panel')
    await settled()
    expect([page(), ui().toasts.map((toast) => toast.message)]).toEqual(['properties', ['Design is the Simulate view’s panel.']])
    takeBack.push(registerFactoryView('simulate', { Panel: () => null, enter: () => viewOpensOn('view') }))
    await settled()
    stopLifecycle()
    expect(page()).toBe('properties')
  })

  it('looks as a turn ends: inside the turn of a change it has laid nothing (a guard)', async () => {
    ui().togglePanel('layers')
    await settled()
    ui().setFactoryView('observe')
    expect(page()).toBe('layers')
    await settled()
    expect(page()).toBeNull()
  })
})

describe('what a place keeps open, over the app’s stores', () => {
  const OPEN_KEY = 'superglass.lean.open'
  let stop: () => void
  let takeBack: Array<() => void> = []
  /** Simulate's panel under the drawing as its file brings it: closed, 300 px tall where the window has the room. */
  const SIMULATE_DOCK = { Dock: () => null, dock: { open: false, height: 300 } }

  /** A page that starts in `view`: who keeps the places remembers nothing and the room is as a page's start in the simple UI leaves it, so what the browser keeps is all that is left of the page before. */
  async function startsAnew(view: FactoryView): Promise<void> {
    stop()
    await settled()
    ui().setFactoryView(view)
    leanStartsSidePanel()
    leanTakesDocks()
    stop = startPlacesKeep()
    await settled()
  }

  beforeEach(() => {
    localStorage.clear()
    resetApp()
    registerAllCommands()
    useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, presenting: false, exporting: false })
    takeBack = [startViewLifecycle(), registerFactoryView('observe', { Panel: () => null })]
    startShell('lean')
    leanStartsSidePanel()
    leanTakesDocks()
    stop = startPlacesKeep()
  })

  afterEach(async () => {
    stop()
    await settled()
    // No later case meets a thing kept: let go while the simple UI is in use, as only it writes its keys.
    startShell('lean')
    for (const place of ['build', 'observe', 'simulate'] as const) {
      keepSide(place, null)
      keepUnder(place, false)
    }
    forgetClassicBars()
    for (const undo of takeBack.splice(0)) undo()
    startShell(null)
    leanGivesSidePanelBack()
    leanGivesDocksBack()
    localStorage.clear()
  })

  it('keeps a page for its place alone: kept in Build, the browser’s object holds Build alone; a page that starts in Build has Layers at its right, and one that starts in Observe has nothing, and its own page when asked', async () => {
    ui().togglePanel('layers')
    await settled()
    keepSide('build', 'layers')
    expect([keptOpen('build'), keptOpen('observe'), localStorage.getItem(OPEN_KEY)]).toEqual([{ side: 'layers' }, {}, '{"build":{"side":"layers"}}'])
    await startsAnew('build')
    expect(page()).toBe('layers')
    await startsAnew('observe')
    expect(page()).toBeNull()
    toggleSidePanel()
    await settled()
    expect(page()).toBe('view')
  })

  it('does not end a keeping at a close: the kept page closed, its place stays as it was left in this page, and a page that starts anew has it again; let go, the next page that starts has nothing', async () => {
    ui().togglePanel('layers')
    await settled()
    keepSide('build', 'layers')
    toggleSidePanel()
    await settled()
    expect([page(), keptOpen('build')]).toEqual([null, { side: 'layers' }])
    goTo('observe')
    await settled()
    ui().setFactoryView('build')
    await settled()
    expect(page()).toBeNull()
    await startsAnew('build')
    expect(page()).toBe('layers')
    keepSide('build', null)
    expect([keptOpen('build'), localStorage.getItem(OPEN_KEY)]).toEqual([{}, '{}'])
    await startsAnew('build')
    expect(page()).toBeNull()
  })

  it('opens a kept panel under the drawing once its view has brought it, at the height that view starts it with, whether who keeps the places or the view’s file comes first; it stays through a change of the window’s height; closed by a person it stays closed in this page, and is there again after the next start', async () => {
    keepUnder('simulate', true)
    expect(localStorage.getItem(OPEN_KEY)).toBe('{"simulate":{"under":true}}')
    // The keeper first: a page starts in Simulate before Simulate's file has come.
    await startsAnew('simulate')
    expect(ui().dock.simulate.open).toBe(false)
    takeBack.push(registerFactoryView('simulate', SIMULATE_DOCK))
    await settled()
    // A window under 800 px starts a panel 200 px tall at the most: opened before its start it would keep the store's own height.
    expect([window.innerHeight < 800, ui().dock.simulate]).toEqual([true, { open: true, height: 200 }])
    window.dispatchEvent(new Event('resize'))
    await settled()
    expect(ui().dock.simulate).toEqual({ open: true, height: 200 })
    ui().setDock({ open: false })
    await settled()
    expect(ui().dock.simulate.open).toBe(false)
    // The view's file first, this time.
    await startsAnew('simulate')
    expect(ui().dock.simulate).toEqual({ open: true, height: 200 })
    // What Simulate keeps is not Build's.
    await startsAnew('build')
    expect(ui().dock.build.open).toBe(false)
  })

  it('lays a kept page that is the place’s own when its view has brought it: a page that starts in Simulate before Simulate’s file has nothing at its right, and Simulate’s own page once the file has come', async () => {
    keepSide('simulate', 'view')
    await startsAnew('simulate')
    expect(page()).toBeNull()
    takeBack.push(registerFactoryView('simulate', { Panel: () => null }))
    await settled()
    expect(page()).toBe('view')
  })

  it('forgets at “Put the window back as it opens” what was remembered, what was kept and the classic bars, for every place', async () => {
    ui().togglePanel('layers')
    await settled()
    keepSide('build', 'layers')
    keepUnder('observe', true)
    setClassicBars('build', true)
    expect(runCommand(WINDOW_BACK)).toBe(true)
    await settled()
    expect([page(), keptOpen('build'), keptOpen('observe'), classicBarsHere('build'), localStorage.getItem(OPEN_KEY), localStorage.getItem('superglass.lean.bars')]).toEqual([null, {}, {}, false, '{}', '{}'])
    // Nothing is remembered of Build: back from Observe nothing stands there.
    goTo('observe')
    await settled()
    ui().setFactoryView('build')
    await settled()
    expect(page()).toBeNull()
  })

  it('there and back with things kept, by the switch’s own commands: in the classic UI Simulate’s panel is nobody’s still and as Simulate starts it; back in the simple UI the kept page and the kept panel stand', async () => {
    takeBack.push(registerFactoryView('simulate', { Panel: () => null, Dock: () => null, dock: { open: true, height: 300 } }))
    goTo('simulate')
    await settled()
    // In the simple UI a panel nobody chose starts closed, at the height its view starts it with; and a place opens with nothing at its right.
    expect([page(), ui().dock.simulate]).toEqual([null, { open: false, height: 200 }])
    toggleSidePanel()
    await settled()
    expect(page()).toBe('view')
    ui().setDock({ open: true })
    keepUnder('simulate', true)
    keepSide('simulate', 'view')
    await settled()
    runCommand(SHELL_FULL)
    await settled()
    expect(ui().dock.simulate).toEqual({ open: true, height: 200 })
    expect(docksNobodyChose()).toContain('simulate')
    runCommand(SHELL_LEAN)
    await settled()
    expect([page(), ui().dock.simulate]).toEqual(['view', { open: true, height: 200 }])
  })
})

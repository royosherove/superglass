// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startShell } from '../../store/shellChoice'
import { FACTORY_VIEWS, freshSession, useUI } from '../../store/uiStore'
import type { DockState, FactoryView } from '../../store/uiStore'
import { leanGivesDocksBack, leanTakesDocks } from './leanDocks'
import { startViewLifecycle } from './lifecycle'
import { registerFactoryView } from './slots'

/*
 * The panels under the drawing in the simple UI (UI-v2): every view's dock closed until it is asked for, and the
 * classic UI given back exactly what it had. The store, the lifecycle and the distraction-free build are the
 * app's own; the browser's memory is the test page's.
 */

/** Where the store keeps the docks a person chose (src/store/uiStore.ts). */
const DOCK_KEY = 'superglass.dock.2'
/** Where the distraction-free build keeps Build's dock for the tab (src/ui/modes/buildOnly.ts). */
const WINDOWS_KEY = 'superglass.buildOnly.windows'
const closed: DockState = { open: false, height: 240 }
/** A window that is not a low one: a dock starts at the height its view registers (./dockSize.ts). */
const WINDOW_HEIGHT = 900
const realHeight = window.innerHeight
const windowIs = (height: number): void => void Object.defineProperty(window, 'innerHeight', { value: height, configurable: true, writable: true })

let undo: Array<() => void> = []
let stop: () => void = () => {}

const dockOf = (view: FactoryView) => useUI.getState().dock[view]
const open = () => FACTORY_VIEWS.filter((view) => dockOf(view).open)
const kept = () => window.localStorage.getItem(DOCK_KEY)
/** The lifecycle looks once a registering is over. */
const registered = () => Promise.resolve()

function register(view: FactoryView, dock: DockState): void {
  undo.push(registerFactoryView(view, { dock }))
}

/** The seven views as the app registers their docks: Observe's and Phases' start open, and Story's is 132 px high. */
async function theViewsRegister(): Promise<void> {
  for (const view of FACTORY_VIEWS) register(view, view === 'observe' || view === 'phases' ? { open: true, height: 240 } : view === 'story' ? { open: false, height: 132 } : closed)
  await registered()
}

/** A page load: the docks as the store read them from what the browser kept, then the lifecycle, which looks at what was kept as it starts. */
async function pageLoads(keptDocks: Partial<Record<FactoryView, DockState>> | null = null): Promise<void> {
  stop()
  if (keptDocks === null) window.localStorage.removeItem(DOCK_KEY)
  else window.localStorage.setItem(DOCK_KEY, JSON.stringify(keptDocks))
  useUI.setState({ dock: Object.fromEntries(FACTORY_VIEWS.map((view) => [view, { ...(keptDocks?.[view] ?? closed) }])) as Record<FactoryView, DockState> })
  stop = startViewLifecycle()
  await registered()
}

/** The switch to the simple UI and back, as its deed makes them: the choice first, then the room. A page that starts in the simple UI takes the docks the same way. */
const begins = (): void => {
  startShell('lean')
  leanTakesDocks()
}
const ends = (): void => {
  startShell(null)
  leanGivesDocksBack()
}
/** Y, or a panel's own button, on the open view's dock: a person's choice. */
const person = (patch: Partial<DockState>): void => useUI.getState().setDock(patch)
/** The distraction-free build as the app turns it on and off: the store's flag, which src/ui/modes/buildOnly.ts follows. */
const mode = (on: boolean): void => useUI.getState().setBuildOnly(on)

beforeEach(async () => {
  undo = []
  window.localStorage.clear()
  window.sessionStorage.clear()
  windowIs(WINDOW_HEIGHT)
  useUI.setState({ ...freshSession(), appMode: 'factory', factoryView: 'build' })
  await pageLoads()
})

afterEach(() => {
  // Whatever a case left: the classic UI in use and nothing held.
  ends()
  mode(false)
  stop()
  stop = () => {}
  for (const take of undo) take()
  windowIs(realHeight)
})

describe('the simple UI (UI-v2), in which every view’s dock is closed until it is asked for', () => {
  it('begins: all seven are closed, each at the height it has', async () => {
    await theViewsRegister()
    person({ open: true, height: 300 })
    expect(open()).toEqual(['build', 'observe', 'phases'])
    begins()
    expect(open()).toEqual([])
    expect(FACTORY_VIEWS.map((view) => dockOf(view).height)).toEqual([300, 132, 240, 240, 240, 240, 240])
  })

  it('there and back, each view’s dock is the very entry it was; a dock nobody chose follows its view again, and a person’s is left as they left it', async () => {
    await theViewsRegister()
    person({ open: true, height: 300 })
    const was = { ...useUI.getState().dock }
    begins()
    ends()
    for (const view of FACTORY_VIEWS) expect(dockOf(view), view).toBe(was[view])
    register('simulate', { open: true, height: 160 })
    register('build', { open: false, height: 200 })
    await registered()
    expect([dockOf('simulate'), dockOf('build')]).toEqual([{ open: true, height: 160 }, { open: true, height: 300 }])
  })

  it('a dock nobody chose that is opened and closed in the simple UI is open again back in the classic UI and still nobody’s, and nothing was kept', async () => {
    await theViewsRegister()
    useUI.setState({ factoryView: 'observe' })
    begins()
    person({ open: true })
    person({ open: false })
    ends()
    expect(dockOf('observe')).toEqual({ open: true, height: 240 })
    register('observe', { open: true, height: 180 })
    await registered()
    expect(dockOf('observe')).toEqual({ open: true, height: 180 })
    expect(kept()).toBeNull()
  })

  it('a page that starts in it, the views registering afterwards: all closed; and it ends with Observe’s and Phases’ open as their views start them', async () => {
    begins()
    await theViewsRegister()
    expect(open()).toEqual([])
    ends()
    expect(open()).toEqual(['observe', 'phases'])
  })

  it('a dock the browser kept open is closed as a page starts in it and open again when it ends, and what the browser keeps is the same text', async () => {
    await pageLoads({ build: { open: true, height: 180 } })
    const keptWas = kept()
    begins()
    await theViewsRegister()
    expect(dockOf('build')).toEqual({ open: false, height: 180 })
    ends()
    expect(dockOf('build')).toEqual({ open: true, height: 180 })
    expect(kept()).toBe(keptWas)
  })

  describe('Build’s dock across the distraction-free build, “To fix” open before it', () => {
    const toFix: DockState = { open: true, height: 300 }
    beforeEach(async () => {
      await theViewsRegister()
      person(toFix)
    })

    it('the mode on in the classic UI, the switch inside it, the mode ended in the simple UI: closed; the switch back: open', () => {
      mode(true)
      begins()
      mode(false)
      expect(dockOf('build').open).toBe(false)
      ends()
      expect(dockOf('build')).toEqual(toFix)
    })

    it('the switch, the mode on in the simple UI, the switch back inside it: closed while the mode lasts; the mode ends: open, and the browser keeps it open', () => {
      begins()
      mode(true)
      expect(window.sessionStorage.getItem(WINDOWS_KEY), 'what the tab keeps of Build’s dock for a mode begun in the simple UI').toBeNull()
      ends()
      expect(dockOf('build').open).toBe(false)
      mode(false)
      expect(dockOf('build')).toEqual(toFix)
      expect(JSON.parse(kept()!)).toEqual({ build: toFix })
    })

    it('the mode on in the classic UI, the switch and the switch back inside it: closed while the mode lasts; the mode ends: open', () => {
      mode(true)
      begins()
      ends()
      expect(dockOf('build').open).toBe(false)
      mode(false)
      expect(dockOf('build')).toEqual(toFix)
    })
  })

  it('holds nothing new at a second taking: after the docks were laid as their views start them it closes them again, and the classic UI gets what it had before the first, nobody’s still nobody’s', async () => {
    await theViewsRegister()
    person({ open: true, height: 300 })
    const was = { ...useUI.getState().dock }
    begins()
    // "Put the window back as it opens" lays every dock as its view starts it.
    useUI.getState().putDocksBack(Object.fromEntries(FACTORY_VIEWS.map((view) => [view, view === 'observe' || view === 'phases' ? { open: true, height: 240 } : closed])) as Record<FactoryView, DockState>)
    expect(open()).toEqual(['observe', 'phases'])
    leanTakesDocks()
    expect(open()).toEqual([])
    ends()
    for (const view of FACTORY_VIEWS) expect(dockOf(view), view).toBe(was[view])
    register('observe', { open: true, height: 180 })
    await registered()
    expect(dockOf('observe')).toEqual({ open: true, height: 180 })
  })

  it('a view whose dock came into the store while the simple UI was in use keeps that entry through the giving back (a guard)', async () => {
    await theViewsRegister()
    begins()
    const added = { open: true, height: 200 }
    useUI.setState({ dock: { ...useUI.getState().dock, 'x-added': added } })
    ends()
    expect((useUI.getState().dock as Record<string, DockState>)['x-added']).toBe(added)
  })

  it('a giving back where nothing is held lays nothing (a guard)', () => {
    const before = useUI.getState().dock
    leanGivesDocksBack()
    expect(useUI.getState().dock).toBe(before)
  })
})

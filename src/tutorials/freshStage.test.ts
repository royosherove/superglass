import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NARROW_WINDOW } from '../app/narrowWindow'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { docksAfterRebuild, openFresh, setStage } from './freshStage'
import { NO_TUTORIAL, useTutorial } from './store'
import { LIMITS } from './waiting'

/*
 * The stage as a page starts it in a browser that remembers nothing, with no browser: what a practice session
 * is given whatever this browser remembered, how the side panel starts in a narrow window, and what a rebuild
 * does to the docks.
 */

const session = vi.hoisted(() => ({ practice: true }))

vi.mock('../persistence/practice', () => ({ inPractice: () => session.practice }))

/** What the app's one rule for a narrow window was asked, and what it is answered. */
const asked = new Set<string>()
const windowIs = (narrow: boolean): void => {
  vi.stubGlobal('matchMedia', (query: string) => (asked.add(query), { matches: narrow }))
}

beforeEach(() => {
  session.practice = true
  asked.clear()
  LIMITS.wait = 0
  // The test's browser "remembered" Basic, Simulate, 3D, another tool and tab, a lens, an open dock, the signs off and an open dialog.
  const ui = useUI.getState()
  useUI.setState({ appMode: 'basic', factoryView: 'simulate', viewMode: '3d', tool: 'connect', sidePanel: 'view', waits: false, dialog: 'shortcuts', lens: { ...ui.lens, build: 'cost' }, dock: { ...ui.dock, build: { open: true, height: 300 } } })
})

afterEach(() => {
  useTutorial.setState({ ...NO_TUTORIAL })
  vi.unstubAllGlobals()
})

describe('a practice session whose address names no tutorial', () => {
  it('has its stage set as a browser that remembers nothing would start it', async () => {
    expect(await openFresh()).toBe(true)
    const ui = useUI.getState()
    expect([ui.appMode, ui.factoryView, ui.viewMode, ui.waits, ui.dialog, ui.tool, ui.sidePanel]).toEqual(['factory', 'build', '2d', true, null, 'select', 'design'])
    expect(ui.lens).toEqual({ build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' })
  })

  it('has every dock as its view starts it where nobody has chosen: Build\'s is closed', async () => {
    await openFresh()
    expect(useUI.getState().dock.build.open).toBe(false)
  })

  it('keeps the drawing that is on its stage, and takes no tutorial in hand', async () => {
    const drawing = useDoc.getState()
    await openFresh()
    expect(useDoc.getState()).toBe(drawing)
    expect(useTutorial.getState().phase).toBe('none')
  })

  it('is given nothing where the tab is no practice session', async () => {
    session.practice = false
    const ui = useUI.getState()
    expect(await openFresh()).toBe(false)
    expect(useUI.getState()).toBe(ui)
  })

  it('is given nothing while a tutorial is in hand', async () => {
    useTutorial.setState({ phase: 'task' })
    const ui = useUI.getState()
    expect(await openFresh()).toBe(false)
    expect(useUI.getState()).toBe(ui)
  })
})

describe('the side panel as a page starts it', () => {
  it('is closed in a narrow window, where it would float over the stage, also where the person had opened it', () => {
    windowIs(true)
    useUI.setState({ panels: { layers: true, inspector: true } })
    setStage({ app: 'factory' })
    expect(useUI.getState().panels).toEqual({ layers: false, inspector: false })
  })

  it('is open in a wide window, also where the person had closed it', () => {
    windowIs(false)
    useUI.setState({ panels: { layers: false, inspector: false } })
    setStage({ app: 'factory' })
    expect(useUI.getState().panels).toEqual({ layers: true, inspector: true })
  })

  it('asks the app\'s own rule for a narrow window, and no other', () => {
    windowIs(true)
    setStage({ app: 'factory' })
    expect([...asked]).toEqual([NARROW_WINDOW])
  })
})

describe('the docks after a rebuild', () => {
  const closed = useUI.getState().dock
  const open = (view: 'build' | 'bottleneck', height = 300) => ({ ...closed, [view]: { open: true, height } })
  const never = (): boolean => false
  /** The task is "open Build's dock". */
  const opensBuild = (docks: typeof closed): boolean => docks.build.open

  it('are the very docks they were where nothing is to change', () => {
    expect(docksAfterRebuild(closed, closed, never)).toBe(closed)
  })

  it('have a dock open again that stood open when the task first began, as tall as it was', () => {
    expect(docksAfterRebuild(closed, open('bottleneck', 280), never).bottleneck).toEqual({ open: true, height: 280 })
  })

  it('leave every other dock as the rebuild set it', () => {
    expect(docksAfterRebuild(closed, open('bottleneck', 280), never).build).toEqual(closed.build)
  })

  it('never have a dock closed: one the keys of the tasks before opened stays open, a later key may need it', () => {
    const byKeys = open('build')
    expect(docksAfterRebuild(byKeys, closed, never)).toBe(byKeys)
  })

  it('have no dock opened where that alone would do the task: the task is in hand as it begins', () => {
    expect(docksAfterRebuild(closed, open('build'), opensBuild)).toBe(closed)
  })

  it('have another dock opened that stood open and does not do the task', () => {
    expect(docksAfterRebuild(closed, open('bottleneck'), opensBuild).bottleneck.open).toBe(true)
  })
})

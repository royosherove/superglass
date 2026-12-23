// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../factory'
import type { CameraPose } from '../model/types'
import { whenDiagramSteady } from '../scene/diagramTransition'
import { useDoc } from '../store/docStore'
import { FACTORY_VIEWS, useUI } from '../store/uiStore'
import { presentingKeys } from '../ui/modes/words'
import { press, select, toasts, ui } from './defs/testkit'
import type { FakeCamera } from './defs/testkit'
import { endPresenting, PRESENTING, startPresenting } from './present'
import { answered, browserLeavesScreen, playhead, presentingStage, screen } from './presentTestkit'
import { getCommand, runCommand } from './registry'

/*
 * Presenting (docs/design/ai-factory-spec.md, 2.8; acceptance check 14): one way in and one way out. The
 * commands that are heard before every other while it lasts are held in ./presentKeys.test.ts. The stores are
 * the app's own; only the playhead's moves and the browser's whole screen are stand-ins (./presentTestkit.ts).
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())
// Whether what is selected is the shape a story's own swap of diagrams left selected: said by the test, since
// only a story that is being stepped through leaves one (./storySelection.ts has its own tests of that).
const story = vi.hoisted(() => ({ leftItSelected: false }))
vi.mock('./storySelection', async (original) => ({
  ...(await original<typeof import('./storySelection')>()),
  selectionIsTheStorys: () => story.leftItSelected,
}))

let camera: FakeCamera
/** How often the interface came back and how often presenting ended, since the test began. */
let shown = 0
let ended = 0
let stopCounting = () => {}

/**
 * Tells of every change of the two flags, each once. It keeps what it saw last itself: a listener of the store
 * that is told of a change made inside another listener is told of the outer change afterwards with the state
 * as it is by then, and would count the inner change twice by the store's own "before".
 */
function watchFlags(tell: (what: 'shown' | 'hidden' | 'presenting' | 'over') => void): () => void {
  let last = { showUI: useUI.getState().showUI, presenting: useUI.getState().presenting }
  return useUI.subscribe((state) => {
    const now = { showUI: state.showUI, presenting: state.presenting }
    const before = last
    last = now
    if (now.presenting !== before.presenting) tell(now.presenting ? 'presenting' : 'over')
    if (now.showUI !== before.showUI) tell(now.showUI ? 'shown' : 'hidden')
  })
}

presentingStage((fresh) => {
  camera = fresh
})

beforeEach(() => {
  story.leftItSelected = false
  shown = 0
  ended = 0
  stopCounting = watchFlags((what) => {
    if (what === 'shown') shown++
    if (what === 'over') ended++
  })
})
afterEach(() => stopCounting())

describe('starting to present', () => {
  it('does what 2.8 lists, in that order: pause, no selection, no interface, the whole screen, presenting, the keys', async () => {
    const order: string[] = []
    useRun.setState({ playing: true })
    select(['a'])
    const stops = [
      useRun.subscribe((state, prev) => {
        if (prev.playing && !state.playing) order.push('paused')
      }),
      useUI.subscribe((state, prev) => {
        if (prev.selection.nodeIds.length > 0 && state.selection.nodeIds.length === 0) order.push('selection cleared')
        if (prev.showUI && !state.showUI) order.push('interface hidden')
        if (!prev.presenting && state.presenting) order.push('presenting')
        if (state.toasts.length > prev.toasts.length) order.push('keys said')
      }),
    ]
    screen.asked.mockImplementation(() => order.push('screen asked'))
    startPresenting()
    for (const stop of stops) stop()
    expect(order).toEqual(['paused', 'selection cleared', 'interface hidden', 'screen asked', 'presenting', 'keys said'])
    expect(screen.asked).toHaveBeenCalledWith({ navigationUI: 'hide' })
    expect(ui()).toMatchObject({ presenting: true, showUI: false, selection: { nodeIds: [], edgeIds: [] } })
    await answered()
    expect(document.fullscreenElement).toBe(document.documentElement)
  })

  it('says the keys of the slides word for word, steps in AI factory and views in Basic, and takes them back after three seconds: on a bare stage a message would stay', () => {
    vi.useFakeTimers()
    try {
      startPresenting()
      expect(PRESENTING).toBe('Presenting. Right click or → for the next step, ← to go back, Space plays by itself, Esc ends.')
      expect(toasts()).toEqual([PRESENTING])
      vi.advanceTimersByTime(2500)
      expect(toasts()).toEqual([PRESENTING])
      vi.advanceTimersByTime(500)
      expect(toasts()).toEqual([])
      expect(ui()).toMatchObject({ presenting: true, showUI: false })
      // Basic's slides are its saved views, and the key of Play plays and pauses its data flow.
      endPresenting()
      useUI.setState({ appMode: 'basic' })
      startPresenting()
      expect(toasts()).toEqual(['Presenting. Right click or → for the next view, ← to go back, Space plays and pauses, Esc ends.'])
      expect(toasts()).toEqual([presentingKeys('view')])
      vi.advanceTimersByTime(3000)
      expect(toasts()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('holds the camera on the step, and makes the first run where there is none yet', () => {
    startPresenting()
    expect(playhead.ensure).toHaveBeenCalledTimes(1)
    expect(playhead.holdCamera).toHaveBeenCalledTimes(1)
    expect(playhead.holdCamera).toHaveBeenCalledWith(true)
    // The run first: there is nothing to hold the camera on before it.
    expect(playhead.ensure.mock.invocationCallOrder[0]).toBeLessThan(playhead.holdCamera.mock.invocationCallOrder[0])
  })

  it('asks for the hold once as it starts, and again only with a slide, and gives it back as it was when presenting ends: keeping it while the stage takes its new size is the playback’s', () => {
    startPresenting()
    expect(playhead.holdCamera).toHaveBeenCalledTimes(1)
    // Whatever lets the camera go afterwards (a pan, an orbit, a wheel of the person's) is not undone by itself:
    // one driver for the camera, in the playback (6.7).
    useRun.setState({ cameraHeld: true })
    useRun.setState({ cameraHeld: false })
    expect(playhead.holdCamera).toHaveBeenCalledTimes(1)
    // The next slide takes it again: whoever panned is back on the story.
    press('ArrowRight')
    expect(playhead.holdCamera).toHaveBeenCalledTimes(2)
    expect(playhead.holdCamera).toHaveBeenLastCalledWith(true)
    endPresenting()
    // Nobody held the camera before presenting: it is let go again, and nothing is asked of it afterwards.
    expect(playhead.holdCamera).toHaveBeenCalledTimes(3)
    expect(playhead.holdCamera).toHaveBeenLastCalledWith(false)
    useRun.setState({ cameraHeld: true })
    useRun.setState({ cameraHeld: false })
    expect(playhead.holdCamera).toHaveBeenCalledTimes(3)
  })

  it('goes on in the window when the browser refuses the whole screen, and says the same', async () => {
    screen.given = false
    startPresenting()
    await answered()
    expect(document.fullscreenElement).toBeNull()
    expect(ui()).toMatchObject({ presenting: true, showUI: false })
    expect(toasts()).toEqual([PRESENTING])
    // Esc ends it there too: it is a command, not the browser's way out of the screen.
    press('Escape')
    expect(ui()).toMatchObject({ presenting: false, showUI: true })
    expect(screen.left).not.toHaveBeenCalled()
  })

  it('starts once when asked twice, and in Basic as in AI factory: there on the drawing’s saved views, with no run made', async () => {
    startPresenting()
    startPresenting()
    expect(screen.asked).toHaveBeenCalledTimes(1)
    expect(toasts()).toEqual([PRESENTING])
    endPresenting()
    // The browser's answer arrives after the end: the screen it gave is given back (a change of interface no longer leaves it).
    await answered()
    vi.clearAllMocks()
    useUI.setState({ appMode: 'basic' })
    select(['a'])
    startPresenting()
    startPresenting()
    expect(ui()).toMatchObject({ presenting: true, showUI: false, selection: { nodeIds: [], edgeIds: [] } })
    expect(screen.asked).toHaveBeenCalledTimes(1)
    expect(toasts()).toEqual([presentingKeys('view')])
    for (const asked of Object.values(playhead)) expect(asked).not.toHaveBeenCalled()
  })

  it('goes the owner’s own way: AI factory, the switch to Basic, "Present", →, Esc', async () => {
    const overview: CameraPose = { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 2 }
    const closeUp: CameraPose = { ...overview, zoom: 6 }
    useDoc.getState().saveView('Overview', overview)
    useDoc.getState().saveView('Close-up', closeUp)
    expect(ui().appMode).toBe('factory')
    runCommand('factory.interface.basic')
    expect(runCommand('factory.present')).toBe(true)
    expect(ui()).toMatchObject({ appMode: 'basic', presenting: true, showUI: false })
    await answered()
    expect(camera.calls.at(-1)).toEqual(['setPose', overview, { animate: true }])
    expect(press('ArrowRight').defaultPrevented).toBe(true)
    await answered()
    expect(camera.calls.at(-1)).toEqual(['setPose', closeUp, { animate: true }])
    expect(playhead.stepForward).not.toHaveBeenCalled()
    press('Escape')
    expect(ui()).toMatchObject({ appMode: 'basic', presenting: false, showUI: true })
  })

  it('closes a dialog that is open: nothing stands on the bare stage', () => {
    ui().openDialog('shortcuts')
    startPresenting()
    expect(ui()).toMatchObject({ presenting: true, dialog: null })
  })

  it('is what Shift+5 runs in every view, and Shift+5 again ends it', async () => {
    for (const view of FACTORY_VIEWS) {
      ui().setFactoryView(view)
      select(['a'])
      expect(press('Shift+5').defaultPrevented, view).toBe(true)
      await answered()
      expect(ui(), view).toMatchObject({ presenting: true, showUI: false, selection: { nodeIds: [], edgeIds: [] } })
      expect(getCommand('factory.present')!.checked?.(), view).toBe(true)
      press('Shift+5')
      expect(ui(), view).toMatchObject({ presenting: false, showUI: true })
      expect(document.fullscreenElement, view).toBeNull()
    }
    expect(screen.asked).toHaveBeenCalledTimes(FACTORY_VIEWS.length)
    expect(screen.left).toHaveBeenCalledTimes(FACTORY_VIEWS.length)
  })
})

describe('ending it: each way out ends it once', () => {
  /** After any way out: presenting is over, the interface is back, the screen is the browser's again, the keys are gone. */
  const over = (how: string, leftByUs: number) => {
    expect(ui(), how).toMatchObject({ presenting: false, showUI: true })
    expect(ended, `${how}: ended`).toBe(1)
    expect(shown, `${how}: the interface shown`).toBe(1)
    expect(document.fullscreenElement, how).toBeNull()
    expect(screen.left, how).toHaveBeenCalledTimes(leftByUs)
    expect(toasts(), how).toEqual([])
  }

  const ways: Array<[how: string, end: () => void, leftByUs: number]> = [
    ['Shift+5 again (factory.present)', () => void press('Shift+5'), 1],
    ['Esc (factory.present.end)', () => void press('Escape'), 1],
    ['the browser leaves the whole screen', () => browserLeavesScreen(), 0],
    // By the list of commands or a script: in front of a room the keys of these two are silent (./presentKeys.ts).
    ['the interface is shown again (view.ui)', () => void runCommand('view.ui'), 1],
    ['AI factory is left (factory.interface.basic)', () => void runCommand('factory.interface.basic'), 1],
    ['the store is told so', () => ui().setPresenting(false), 1],
  ]

  for (const [how, end, leftByUs] of ways) {
    it(`${how}`, async () => {
      startPresenting()
      await answered()
      expect(document.fullscreenElement, how).toBe(document.documentElement)
      end()
      over(how, leftByUs)
      // And it stays over: nothing answers twice, nothing turns either back.
      await answered()
      over(how, leftByUs)
      if (how.includes('AI factory is left')) expect(ui().appMode).toBe('basic')
    })
  }

  it('does one thing only in each: `presenting` turns false, and this file answers', async () => {
    startPresenting()
    await answered()
    const changes: string[] = []
    const stop = watchFlags((what) => changes.push(what))
    runCommand('factory.present.end')
    stop()
    expect(changes).toEqual(['over', 'shown'])
    // The store's own setter, used past `startPresenting()`, gets the same answer when it is turned off again.
    ui().setShowUI(false)
    ui().setPresenting(true)
    const again: string[] = []
    const stopAgain = watchFlags((what) => again.push(what))
    ui().setPresenting(false)
    stopAgain()
    expect(again).toEqual(['over', 'shown'])
  })

  it('gives the screen back when presenting was over before the browser answered', async () => {
    screen.manual = true
    startPresenting()
    press('Escape')
    expect(ui()).toMatchObject({ presenting: false, showUI: true })
    screen.pending[0].grant()
    await answered()
    expect(screen.left).toHaveBeenCalledTimes(1)
    expect(document.fullscreenElement).toBeNull()
  })

  it('leaves a whole screen it found as it found it, and still ends when the browser leaves that', () => {
    screen.element = document.documentElement
    startPresenting()
    expect(screen.asked).not.toHaveBeenCalled()
    press('Escape')
    expect(ui()).toMatchObject({ presenting: false, showUI: true })
    expect(screen.left).not.toHaveBeenCalled()
    expect(document.fullscreenElement).toBe(document.documentElement)
    startPresenting()
    browserLeavesScreen()
    expect(ui()).toMatchObject({ presenting: false, showUI: true })
  })

  it('is not ended by the browser changing screens for someone else', () => {
    screen.given = false
    startPresenting()
    // In the window: a change of screen that is not presenting's own says nothing about it.
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(ui().presenting).toBe(true)
  })

  it('leaves the interface hidden where it was hidden before presenting began, and shows it again where presenting hid it: it gives back what it found', () => {
    ui().setShowUI(false)
    startPresenting()
    press('Escape')
    expect(ui()).toMatchObject({ presenting: false, showUI: false })
    ui().setShowUI(true)
    startPresenting()
    expect(ui().showUI).toBe(false)
    press('Escape')
    expect(ui()).toMatchObject({ presenting: false, showUI: true })
  })
})

describe('Esc inside the diagram of a shape', () => {
  /** The diagram on the stage, by its id; null on the top diagram. */
  const open = () => useDoc.getState().doc.openDiagramId ?? null
  /** Into a new diagram inside a shape of the diagram on the stage, as a press on the shape's mark goes into one. */
  const goInside = (shape: string, name: string) => {
    useDoc.getState().createSubDiagram(shape, name)
    useDoc.getState().enterDiagram(shape)
    return open()
  }
  /** Two diagrams deep: inside "b", and there inside a box of that diagram. The id of the diagram in between. */
  const twoDeep = () => {
    const outer = goInside('b', 'Inside Route')
    const box = useDoc.getState().addNode({ kind: 'box', layerId: useDoc.getState().doc.layers[0].id, label: 'Ledger', x: 0, z: 0 })
    expect(goInside(box!, 'Inside Ledger')).not.toBe(outer)
    return outer
  }
  /** One press of Esc, and where presenting stands once the way out, where there was one, has ended. */
  const afterEsc = async () => {
    press('Escape')
    await whenDiagramSteady()
    return { presenting: ui().presenting, open: open() }
  }

  it('goes back out to the diagram around it, one level a press, and presenting goes on; on the top diagram Esc ends presenting', async () => {
    startPresenting()
    await answered()
    const outer = twoDeep()
    expect(await afterEsc()).toEqual({ presenting: true, open: outer })
    expect(await afterEsc()).toEqual({ presenting: true, open: null })
    // Presenting went on untouched: the stage alone, on the whole screen.
    expect(ui().showUI).toBe(false)
    expect(document.fullscreenElement).toBe(document.documentElement)
    expect(ended).toBe(0)
    expect(await afterEsc()).toEqual({ presenting: false, open: null })
    expect(ui().showUI).toBe(true)
  })

  it('says in the keys’ sentence what Esc does there, where presenting starts inside the diagram of a shape', () => {
    goInside('b', 'Inside Route')
    startPresenting()
    expect(toasts()).toEqual([presentingKeys('step', true)])
    expect(toasts()[0]).toMatch(/ Esc leaves this diagram, then ends\.$/)
  })

  it('leaves the key to what has it before any command, as before: a dialog that is open closes by its own Esc, and the stage stays where it is', async () => {
    startPresenting()
    goInside('b', 'Inside Route')
    ui().openDialog('palette')
    expect(press('Escape').defaultPrevented).toBe(false)
    await whenDiagramSteady()
    expect({ presenting: ui().presenting, inside: open() !== null }).toEqual({ presenting: true, inside: true })
  })

  it('ends presenting wherever the stage is when it is ended by anything but the key: the line’s "End presenting", the list of commands, a script', async () => {
    startPresenting()
    const inside = goInside('b', 'Inside Route')
    expect(runCommand('factory.present.end')).toBe(true)
    await whenDiagramSteady()
    expect({ presenting: ui().presenting, open: open() }).toEqual({ presenting: false, open: inside })
  })

  it('goes out with an Esc that was pressed while one diagram was swapped for another, when the swap is over: Esc straight after a press on a mark comes back out', async () => {
    startPresenting()
    goInside('b', 'Inside Route')
    useUI.setState({ diagramTransition: 'entering' })
    press('Escape')
    expect({ presenting: ui().presenting, inside: open() !== null }).toEqual({ presenting: true, inside: true })
    useUI.setState({ diagramTransition: null })
    await answered()
    await whenDiagramSteady()
    expect({ presenting: ui().presenting, open: open() }).toEqual({ presenting: true, open: null })
  })
})

describe('Esc on the whole screen', () => {
  /** A browser that can keep keys for the page (Chromium's lock on keys), for as long as one test lasts. */
  const lock = { lock: vi.fn(async (_keys: readonly string[]) => {}), unlock: vi.fn() }
  const browserHasLock = (has: boolean) => Object.defineProperty(navigator, 'keyboard', { configurable: true, value: has ? lock : undefined })
  beforeEach(() => browserHasLock(true))
  afterEach(() => browserHasLock(false))

  it('is kept for the page once the browser has given the whole screen, where the browser can: there a browser takes Esc for itself, leaves the whole screen, and the page never hears the key', async () => {
    startPresenting()
    await answered()
    expect(lock.lock.mock.calls).toEqual([[['Escape']]])
    expect(lock.unlock).not.toHaveBeenCalled()
    // The key is the browser's again when presenting gives the whole screen back.
    press('Escape')
    expect(ui().presenting).toBe(false)
    expect(lock.unlock).toHaveBeenCalledTimes(1)
  })

  it('is asked for nothing where the browser refuses the whole screen: in the window the key reaches the page as it is', async () => {
    screen.given = false
    startPresenting()
    await answered()
    expect(lock.lock).not.toHaveBeenCalled()
  })
})

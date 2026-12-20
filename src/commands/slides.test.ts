// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../factory'
import { REDO_DELAY } from '../factory/runStore'
import type { CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import { whenDiagramSteady } from '../scene/diagramTransition'
import { useSim } from '../sim/simStore'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { registerAllCommands } from './defs'
import { doc, resetApp, sampleDocument, toasts } from './defs/testkit'
import type { FakeCamera } from './defs/testkit'
import { runCommand } from './registry'
import { beginSlides, endSlides, nextSlide, onLastSlideHeld, onSlideInHandChanged, registerSlides, restBeforeSlides, slideInHandChanged, slidesNow } from './slides'
import type { Slides } from './slides'

/*
 * What a slide is while presenting (./slides.ts): a step of the run in AI factory, a saved view of the diagram
 * on the stage in Basic. The stores are the app's own, set by hand; the run's moves and the camera are
 * written down, not made.
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

/** Whether the diagram on the stage is there by the story's own doing: the playback's to say, set by hand here. */
const storyHoldsStage = vi.hoisted(() => vi.fn(() => false))
vi.mock('../factory/playback', async (original) => ({ ...(await original<typeof import('../factory/playback')>()), storyHoldsStage }))

/** The browser has answered for the whole screen: the stage changes size no more on its account. */
const SCREEN_ANSWERED = Promise.resolve()

const playhead = { pause: vi.fn(), ensure: vi.fn(), holdCamera: vi.fn(), stepForward: vi.fn(), stepBack: vi.fn(), restart: vi.fn(), seekBeat: vi.fn() }
const realPlayhead = Object.fromEntries(Object.keys(playhead).map((name) => [name, useRun.getState()[name as keyof typeof playhead]]))

const FLAT: CameraPose = { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 2 }
const flatAt = (x: number): CameraPose => ({ ...FLAT, position: [x, 500, 0], target: [x, 0, 0] })
const IN_3D: CameraPose = { position: [300, 200, 300], target: [0, 0, 0], projection: 'perspective', zoom: 1 }

let camera: FakeCamera

/** The poses the camera was sent to, in the order it was asked. */
const trips = () => camera.calls.filter(([name]) => name === 'setPose').map(([, pose]) => pose)
/** Lets the camera's trips that are under way end, a change between flat and 3D among them (one frame). */
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 60))

const save = (name: string, pose: CameraPose = FLAT) => useDoc.getState().saveView(name, pose)
const said = () => {
  const { word, count, at, name } = slidesNow()
  return { word, count, at, name }
}

beforeAll(() => registerAllCommands())

beforeEach(() => {
  vi.clearAllMocks()
  camera = resetApp()
  useRun.setState({ ...playhead, motion: 'beats', beat: -1, beats: 0, time: 0 })
})
afterEach(async () => {
  useRun.setState(realPlayhead)
  useUI.setState({ presenting: false, appMode: 'factory' })
  // Presenting that a test left on ends here, and gives its view back to this test's camera, not to the next one's.
  await settled()
})

describe('AI factory: a slide is a step of the run on the stage', () => {
  it('counts the steps, with none in hand before the first', () => {
    useRun.setState({ beat: -1, beats: 10 })
    expect(said()).toEqual({ word: 'step', count: 10, at: 0, name: undefined })
    expect(slidesNow()).toMatchObject({ canGoBack: false, canGoOn: true })
    useRun.setState({ beat: 2 })
    expect(said()).toEqual({ word: 'step', count: 10, at: 3, name: undefined })
    expect(slidesNow()).toMatchObject({ canGoBack: true, canGoOn: true })
  })

  it('counts nothing where a run goes in time: "next" is the next thing that happens', () => {
    useRun.setState({ motion: 'time', beat: 4, beats: 10, time: 12 })
    expect(said()).toEqual({ word: 'step', count: 0, at: 0, name: undefined })
    expect(slidesNow().next()).toBe(true)
    expect(playhead.stepForward).toHaveBeenCalledTimes(1)
  })

  it('pauses what plays, makes the first run and takes the camera’s hold as presenting starts', () => {
    restBeforeSlides()
    expect(playhead.pause).toHaveBeenCalledTimes(1)
    beginSlides(SCREEN_ANSWERED)
    expect(playhead.ensure).toHaveBeenCalledTimes(1)
    expect(playhead.holdCamera).toHaveBeenCalledWith(true)
    // The run first: there is nothing to hold the camera on before it.
    expect(playhead.ensure.mock.invocationCallOrder[0]).toBeLessThan(playhead.holdCamera.mock.invocationCallOrder[0])
  })

  describe('a stage that had no run when presenting began (Build, before the first step)', () => {
    /** The first run, which presenting had made: only that it is one is read here. */
    // A record as far as these rows read it: every record carries the scenario it was made of.
    const MADE = { totals: { started: 1 }, items: [], scenario: { starts: [] } } as unknown as NonNullable<ReturnType<typeof useRun.getState>['run']>

    afterEach(() => useRun.setState({ run: null }))

    it('has none again when presenting ends: the stage is as it was found, and its bar is the short one', () => {
      beginSlides(SCREEN_ANSWERED)
      useRun.setState({ run: MADE, status: 'ready', beat: 3, beats: 10 })
      endSlides()
      expect(useRun.getState()).toMatchObject({ run: null, status: 'none', beat: -1, beats: 0 })
    })

    it('keeps a run that was there before presenting on the step where presenting ended', () => {
      useRun.setState({ run: MADE, beats: 10 })
      beginSlides(SCREEN_ANSWERED)
      useRun.setState({ beat: 3 })
      endSlides()
      expect(useRun.getState()).toMatchObject({ run: MADE, beat: 3 })
    })

    it('keeps the run where another view is on the stage by then: that view shows it', () => {
      beginSlides(SCREEN_ANSWERED)
      useRun.setState({ run: MADE, beat: 3, beats: 10 })
      useUI.setState({ factoryView: 'story' })
      endSlides()
      expect(useRun.getState().run).toBe(MADE)
    })

    it('leaves the drawing that is opened next no run either: Build asks for none again, as before presenting', async () => {
      // The run store's own moves, and its own run of the drawing on the stage.
      useRun.setState(realPlayhead)
      beginSlides(SCREEN_ANSWERED)
      expect(useRun.getState().run).not.toBeNull()
      endSlides()
      expect(useRun.getState().run).toBeNull()
      useDoc.getState().setDocument(sampleDocument())
      // Past the moment a view that asks for its run waits before it makes one for a drawing that arrived.
      await new Promise((resolve) => setTimeout(resolve, REDO_DELAY * 2))
      expect(useRun.getState()).toMatchObject({ run: null, status: 'none' })
    })
  })

  it('gives the camera’s hold back as it was when presenting ends: held only if it was held before', () => {
    useRun.setState({ cameraHeld: false })
    beginSlides(SCREEN_ANSWERED)
    endSlides()
    expect(playhead.holdCamera.mock.calls).toEqual([[true], [false]])
    useRun.setState({ cameraHeld: true })
    beginSlides(SCREEN_ANSWERED)
    endSlides()
    expect(playhead.holdCamera.mock.calls.slice(2)).toEqual([[true], [true]])
    // Asked once more with nobody presenting: nothing is given back twice.
    endSlides()
    expect(playhead.holdCamera).toHaveBeenCalledTimes(4)
  })

  it('steps on, back and to the start, and takes the camera’s hold again with each: whoever panned is back on the story', () => {
    useRun.setState({ beat: 2, beats: 10 })
    expect(slidesNow().next()).toBe(true)
    slidesNow().back()
    slidesNow().first()
    expect([playhead.stepForward, playhead.stepBack, playhead.restart].map((move) => move.mock.calls.length)).toEqual([1, 1, 1])
    expect(playhead.holdCamera.mock.calls).toEqual([[true], [true], [true]])
  })

  it('goes to the step of a number, under the camera’s hold; a number with no step, and any number where a run goes in time, moves nothing', () => {
    useRun.setState({ beat: 0, beats: 4 })
    expect(slidesNow().to(3)).toBe(true)
    expect(playhead.seekBeat.mock.calls).toEqual([[2]])
    expect(playhead.holdCamera.mock.calls).toEqual([[true]])
    vi.clearAllMocks()
    for (const none of [0, 5, 1.5]) expect(slidesNow().to(none)).toBe(false)
    useRun.setState({ motion: 'time' })
    expect(slidesNow().to(1)).toBe(false)
    expect(playhead.seekBeat).not.toHaveBeenCalled()
    expect(playhead.holdCamera).not.toHaveBeenCalled()
  })

  it('holds on the last step: "next" goes nowhere, where the store would turn to the first, and says so', () => {
    useRun.setState({ beat: 9, beats: 10 })
    expect(slidesNow()).toMatchObject({ at: 10, canGoOn: false })
    const held = vi.fn()
    const stop = onLastSlideHeld(held)
    expect(slidesNow().next()).toBe(false)
    nextSlide()
    stop()
    expect(playhead.stepForward).not.toHaveBeenCalled()
    expect(held).toHaveBeenCalledTimes(1)
    // A step before the last goes on and says nothing.
    useRun.setState({ beat: 8 })
    nextSlide()
    expect(playhead.stepForward).toHaveBeenCalledTimes(1)
  })

  it('has no slide where the run is worked out and has no step: "next" goes nowhere, and says so', () => {
    useRun.setState({ status: 'ready', beat: -1, beats: 0 })
    expect(slidesNow()).toMatchObject({ empty: true, canGoOn: false })
    const held = vi.fn()
    const stop = onLastSlideHeld(held)
    nextSlide()
    stop()
    expect(playhead.stepForward).not.toHaveBeenCalled()
    expect(held).toHaveBeenCalledTimes(1)
    // While the run is being worked out, and where a run goes in time, nothing says that there is none.
    useRun.setState({ status: 'working' })
    expect(slidesNow()).toMatchObject({ empty: false, canGoOn: true })
    useRun.setState({ status: 'ready', motion: 'time' })
    expect(slidesNow()).toMatchObject({ empty: false, canGoOn: true })
    useRun.setState({ status: 'none' })
  })

  it('does not take the drawing’s saved views for slides', () => {
    save('Overview')
    useRun.setState({ beat: 0, beats: 3 })
    expect(said()).toEqual({ word: 'step', count: 3, at: 1, name: undefined })
  })

  describe('inside a shape’s diagram', () => {
    const goInside = () => {
      useDoc.getState().createSubDiagram('b', 'Inside Route')
      useDoc.getState().enterDiagram('b')
    }

    beforeEach(() => {
      useRun.setState({ beat: 2, beats: 10 })
      useUI.setState({ presenting: true })
      beginSlides(SCREEN_ANSWERED)
      vi.clearAllMocks()
    })

    it('goes out of a diagram a person went into before it goes a step back: the step in hand stays', async () => {
      storyHoldsStage.mockReturnValue(false)
      goInside()
      expect(slidesNow()).toMatchObject({ at: 3, inside: 'Inside Route', canGoBack: true })
      slidesNow().back()
      // The way out runs for a moment (src/scene/diagramTransition.ts): it is waited for itself, not for a bound of time.
      await whenDiagramSteady()
      expect(doc().openDiagramId ?? null).toBeNull()
      expect(playhead.stepBack).not.toHaveBeenCalled()
      expect(said()).toMatchObject({ at: 3 })
      // Out, on the diagram above: "back" is the step before again.
      slidesNow().back()
      expect(playhead.stepBack).toHaveBeenCalledTimes(1)
    })

    it('goes out before the first step too, where there is no step to go back to', async () => {
      useRun.setState({ beat: -1 })
      storyHoldsStage.mockReturnValue(false)
      expect(slidesNow().canGoBack).toBe(false)
      goInside()
      expect(slidesNow().canGoBack).toBe(true)
      slidesNow().back()
      await whenDiagramSteady()
      expect(doc().openDiagramId ?? null).toBeNull()
      expect(playhead.stepBack).not.toHaveBeenCalled()
    })

    it('steps back inside a diagram the story itself opened for a step: the playback brings the step before', () => {
      storyHoldsStage.mockReturnValue(true)
      goInside()
      slidesNow().back()
      expect(playhead.stepBack).toHaveBeenCalledTimes(1)
      expect(doc().openDiagramId).toBeDefined()
    })

    it('steps back once the story has come to the diagram a person went into: it is the step’s own now', () => {
      storyHoldsStage.mockReturnValue(false)
      goInside()
      // "Next", and the step in hand is told in this very diagram.
      storyHoldsStage.mockReturnValue(true)
      slidesNow().back()
      expect(playhead.stepBack).toHaveBeenCalledTimes(1)
    })

    it('steps back in a diagram that was on the stage when presenting started: nobody went into it meanwhile', () => {
      storyHoldsStage.mockReturnValue(false)
      useUI.setState({ presenting: false })
      goInside()
      useUI.setState({ presenting: true })
      beginSlides(SCREEN_ANSWERED)
      slidesNow().back()
      expect(playhead.stepBack).toHaveBeenCalledTimes(1)
      expect(doc().openDiagramId).toBeDefined()
    })
  })
})

describe('Basic: a slide is a saved view of the diagram on the stage', () => {
  beforeEach(() => {
    // The interface first: a change of interface ends presenting (src/store/sync.ts).
    useUI.setState({ appMode: 'basic' })
    useUI.setState({ presenting: true })
  })

  it('shows the views in the list’s order, the start view first wherever it stands in the list', async () => {
    save('Overview', flatAt(0))
    save('Close-up', flatAt(100))
    const start = save('Start view', flatAt(200))
    useDoc.getState().setStartView(start)
    beginSlides(SCREEN_ANSWERED)
    expect(said()).toEqual({ word: 'view', count: 3, at: 1, name: 'Start view' })
    await settled()
    slidesNow().next()
    expect(said()).toMatchObject({ at: 2, name: 'Overview' })
    await settled()
    slidesNow().next()
    expect(said()).toMatchObject({ at: 3, name: 'Close-up' })
    await settled()
    expect(trips()).toEqual([flatAt(200), flatAt(0), flatAt(100)])
  })

  it('starts at the first view, goes on, back and to the first, and the camera goes where "Go to saved view" goes', async () => {
    save('Overview', flatAt(0))
    save('Close-up', flatAt(100))
    beginSlides(SCREEN_ANSWERED)
    await settled()
    expect(trips()).toEqual([flatAt(0)])
    expect(camera.calls.at(-1)).toEqual(['setPose', flatAt(0), { animate: true }])
    expect(slidesNow()).toMatchObject({ at: 1, canGoBack: false, canGoOn: true })
    expect(slidesNow().next()).toBe(true)
    await settled()
    expect(slidesNow()).toMatchObject({ at: 2, canGoBack: true, canGoOn: false })
    slidesNow().back()
    await settled()
    slidesNow().next()
    slidesNow().first()
    await settled()
    expect(said()).toMatchObject({ at: 1, name: 'Overview' })
    expect(trips().at(-1)).toEqual(flatAt(0))
    // Presenting does not pause the run of the other interface, nor make one.
    restBeforeSlides()
    expect(playhead.pause).not.toHaveBeenCalled()
    expect(playhead.ensure).not.toHaveBeenCalled()
  })

  it('goes to the view of a number in ONE trip of the camera; a number with no view moves nothing', async () => {
    save('Overview', flatAt(0))
    save('Close-up', flatAt(100))
    save('Detail', flatAt(200))
    beginSlides(SCREEN_ANSWERED)
    await settled()
    expect(slidesNow().to(3)).toBe(true)
    expect(said()).toMatchObject({ at: 3, name: 'Detail' })
    await settled()
    expect(trips()).toEqual([flatAt(0), flatAt(200)])
    for (const none of [0, 4, 1.5]) expect(slidesNow().to(none)).toBe(false)
    await settled()
    expect(said()).toMatchObject({ at: 3, name: 'Detail' })
    expect(trips()).toHaveLength(2)
  })

  it('holds on the last view: "next" goes nowhere and says so, and the camera is not asked', async () => {
    save('Overview', flatAt(0))
    beginSlides(SCREEN_ANSWERED)
    await settled()
    const held = vi.fn()
    const stop = onLastSlideHeld(held)
    nextSlide()
    stop()
    await settled()
    expect(held).toHaveBeenCalledTimes(1)
    expect(said()).toMatchObject({ count: 1, at: 1 })
    expect(trips()).toEqual([flatAt(0)])
  })

  it('takes a drawing with no saved view as it stands: nothing is counted and the camera does not move', async () => {
    beginSlides(SCREEN_ANSWERED)
    await settled()
    expect(said()).toEqual({ word: 'view', count: 0, at: 0, name: undefined })
    expect(slidesNow()).toMatchObject({ canGoBack: false, canGoOn: false })
    expect(slidesNow().next()).toBe(false)
    expect(trips()).toEqual([])
  })

  it('makes a view that is saved meanwhile a slide at once: the last, and the one in hand, with the camera where it stands', async () => {
    beginSlides(SCREEN_ANSWERED)
    const told = vi.fn()
    const stop = onSlideInHandChanged(told)
    save('View 1', flatAt(0))
    expect(said()).toEqual({ word: 'view', count: 1, at: 1, name: 'View 1' })
    save('View 2', flatAt(100))
    stop()
    expect(said()).toEqual({ word: 'view', count: 2, at: 2, name: 'View 2' })
    expect(told).toHaveBeenCalledTimes(2)
    await settled()
    expect(trips()).toEqual([])
    // "Back" is then the first of the two, made before a room.
    slidesNow().back()
    await settled()
    expect(trips()).toEqual([flatAt(0)])
  })

  it('lays a view saved on a slide after that slide, in the drawing’s own list: "back" is where the person was, and the sentence names the key of its place', async () => {
    save('Overview', flatAt(0))
    save('Close-up', flatAt(100))
    save('From above', flatAt(200))
    beginSlides(SCREEN_ANSWERED)
    await settled()
    slidesNow().next()
    await settled()
    const names = () => doc().views.map((view) => view.name)
    expect(runCommand('view.saveView')).toBe(true)
    expect(names()).toEqual(['Overview', 'Close-up', 'View 4', 'From above'])
    expect(said()).toEqual({ word: 'view', count: 4, at: 3, name: 'View 4' })
    expect(toasts().at(-1)).toBe('Saved this view as “View 4”. Press Alt+3 to come back to it.')
    // Alt+1 to Alt+9 go by the list's order: the third is the view that was made.
    slidesNow().first()
    await settled()
    runCommand('view.saved.3')
    await settled()
    expect(trips().at(-1)).toEqual(camera.getPose())
    expect(said()).toMatchObject({ at: 3, name: 'View 4' })
    // One step to undo, wherever the view stands: the list is as it was, the slide it was made from is in hand
    // again and the camera goes back there.
    useDoc.getState().undo()
    expect(names()).toEqual(['Overview', 'Close-up', 'From above'])
    expect(said()).toEqual({ word: 'view', count: 3, at: 2, name: 'Close-up' })
    await settled()
    expect(trips().at(-1)).toEqual(flatAt(100))
    // On the last slide the end of the list is the place after it.
    slidesNow().first()
    slidesNow().next()
    slidesNow().next()
    runCommand('view.saveView')
    expect(names()).toEqual(['Overview', 'Close-up', 'From above', 'View 4'])
    expect(toasts().at(-1)).toBe('Saved this view as “View 4”. Press Alt+4 to come back to it.')
  })

  it('lays a view saved on the start view, the first slide wherever it stands in the list, before the slide that follows it', async () => {
    save('Overview', flatAt(0))
    save('Close-up', flatAt(100))
    useDoc.getState().setStartView(save('Start view', flatAt(200)))
    beginSlides(SCREEN_ANSWERED)
    await settled()
    expect(said()).toMatchObject({ at: 1, name: 'Start view' })
    runCommand('view.saveView')
    expect(doc().views.map((view) => view.name)).toEqual(['View 4', 'Overview', 'Close-up', 'Start view'])
    expect(said()).toEqual({ word: 'view', count: 4, at: 2, name: 'View 4' })
    expect(toasts().at(-1)).toBe('Saved this view as “View 4”. Press Alt+1 to come back to it.')
  })

  it('takes in hand the view the camera is sent to by its own key: the slide in hand is the view on the stage, and "next" goes on from it', async () => {
    save('Overview', flatAt(0))
    save('Close-up', flatAt(100))
    save('From above', flatAt(200))
    beginSlides(SCREEN_ANSWERED)
    await settled()
    const told = vi.fn()
    const stop = onSlideInHandChanged(told)
    // Alt+2, as "Save this view" teaches it.
    expect(runCommand('view.saved.2')).toBe(true)
    stop()
    expect(told).toHaveBeenCalledTimes(1)
    expect(said()).toEqual({ word: 'view', count: 3, at: 2, name: 'Close-up' })
    await settled()
    // One trip, the command's own: the slides ask for none of theirs.
    expect(trips()).toEqual([flatAt(0), flatAt(100)])
    slidesNow().next()
    expect(said()).toMatchObject({ at: 3, name: 'From above' })
    // In AI factory, and while nobody presents, the key moves the camera and no slide of Basic follows.
    useUI.setState({ presenting: false })
    runCommand('view.saved.1')
    expect(said()).toMatchObject({ at: 3 })
  })

  it('pauses the data flow as presenting starts and plays it again when presenting ends, if it played', () => {
    const flow = { play: vi.fn(), pause: vi.fn() }
    const real = useSim.getState()
    try {
      useSim.setState({ ...flow, playing: true })
      restBeforeSlides()
      expect(flow.pause).toHaveBeenCalledTimes(1)
      beginSlides(SCREEN_ANSWERED)
      endSlides()
      expect(flow.play).toHaveBeenCalledTimes(1)
      // A flow that stood still stays still, and nothing is played twice.
      useSim.setState({ playing: false })
      restBeforeSlides()
      beginSlides(SCREEN_ANSWERED)
      endSlides()
      endSlides()
      expect(flow.play).toHaveBeenCalledTimes(1)
      // Ended by the other interface, which draws no flow: it is left paused there.
      useSim.setState({ playing: true })
      restBeforeSlides()
      beginSlides(SCREEN_ANSWERED)
      useUI.setState({ appMode: 'factory' })
      endSlides()
      expect(flow.play).toHaveBeenCalledTimes(1)
    } finally {
      useSim.setState({ play: real.play, pause: real.pause, playing: false })
    }
  })

  it('leaves the data flow as the presenter left it: one they played or paused meanwhile is not played again when presenting ends', () => {
    const flow = useSim.getState()
    const play = vi.spyOn(flow, 'play')
    try {
      flow.play()
      restBeforeSlides()
      beginSlides(SCREEN_ANSWERED)
      expect(useSim.getState().playing).toBe(false)
      // The presenter's own P, twice: played before the room, and paused again.
      flow.toggle()
      flow.toggle()
      play.mockClear()
      endSlides()
      expect(play).not.toHaveBeenCalled()
      expect(useSim.getState().playing).toBe(false)
    } finally {
      flow.pause()
      play.mockRestore()
    }
  })

  it('gives back the view the stage showed before the first slide when presenting ends: a camera placed and never saved is not lost', async () => {
    const before = camera.getPose()
    save('Overview', flatAt(0))
    save('Close-up', flatAt(100))
    beginSlides(SCREEN_ANSWERED)
    await settled()
    slidesNow().next()
    await settled()
    expect(useUI.getState().viewMode).toBe('2d')
    endSlides()
    await settled()
    // 3D again, as it was, by the trip a slide makes.
    expect(camera.calls.at(-1)).toEqual(['setPose', before, { animate: true }])
    expect(trips()).toEqual([flatAt(0), flatAt(100), before])
    expect(useUI.getState().viewMode).toBe('3d')
    // Asked once more with nobody presenting: nothing is given back twice.
    endSlides()
    await settled()
    expect(trips()).toHaveLength(3)
  })

  it('gives no view back where another diagram is on the stage at the end: a pose read on one diagram is not laid on the one a person went into', async () => {
    save('Overview', flatAt(0))
    beginSlides(SCREEN_ANSWERED)
    await settled()
    useDoc.getState().createSubDiagram('b', 'Inside Route')
    useDoc.getState().enterDiagram('b')
    endSlides()
    await settled()
    // The camera stays where the person is, inside the shape.
    expect(trips()).toEqual([flatAt(0)])
  })

  it('gives the view back once where presenting begins again before the camera went there: the second time owes what the first did', async () => {
    const before = camera.getPose()
    save('Overview', flatAt(0))
    beginSlides(SCREEN_ANSWERED)
    // Ended before the camera could go back, and begun again at once: the view owed is not laid over the first slide.
    endSlides()
    beginSlides(SCREEN_ANSWERED)
    await settled()
    expect(trips()).toEqual([flatAt(0)])
    endSlides()
    await settled()
    expect(trips()).toEqual([flatAt(0), before])
  })

  it('sends the camera to the later view last when two "next" come in a hurry and the first changes flat to 3D', async () => {
    save('Flat', flatAt(0))
    save('In 3D', IN_3D)
    save('Flat again', flatAt(100))
    beginSlides(SCREEN_ANSWERED)
    await settled()
    slidesNow().next()
    slidesNow().next()
    // The slide in hand is the later one at once, before any trip has ended.
    expect(said()).toMatchObject({ at: 3, name: 'Flat again' })
    await settled()
    await settled()
    expect(trips()).toEqual([flatAt(0), IN_3D, flatAt(100)])
    expect(useUI.getState().viewMode).toBe('2d')
  })

  describe('on a stage that changes size', () => {
    type Stage = { size: { width: number; height: number } }
    type Told = (stage: Stage, before: Stage) => void

    /** The stage's own store, as the scene's bridge hands it out: only its size, and who is told when it changes. */
    function stageOf(width: number, height: number) {
      let stage: Stage = { size: { width, height } }
      const listeners = new Set<Told>()
      bridge.store = { getState: () => stage, subscribe: (tell: Told) => (listeners.add(tell), () => listeners.delete(tell)) } as unknown as typeof bridge.store
      const resize = (width: number, height: number) => {
        const before = stage
        stage = { size: { width, height } }
        listeners.forEach((tell) => tell(stage, before))
      }
      return { listeners, resize }
    }

    /** The camera stands there: after a trip of the slides', or where a person put it. */
    const cameraStandsOn = (pose: CameraPose) => (camera.getPose = () => pose)

    afterEach(() => {
      bridge.store = null
    })

    it('makes one trip as presenting starts: the first view is laid when the stage has the size it presents at', async () => {
      const stage = stageOf(932, 650)
      save('Overview', flatAt(0))
      let answer = () => {}
      beginSlides(new Promise<void>((resolve) => (answer = resolve)))
      // In hand at once, so that what is said of it is true at once; the camera waits for the stage.
      expect(said()).toMatchObject({ at: 1, name: 'Overview' })
      // The interface goes, then the whole screen comes.
      stage.resize(1280, 720)
      await settled()
      expect(trips()).toEqual([])
      stage.resize(1920, 1080)
      answer()
      await vi.waitFor(() => expect(trips()).toEqual([flatAt(0)]))
      await settled()
      expect(trips()).toHaveLength(1)
    })

    it('sends the camera to the view in hand again when the stage has changed size, for as long as presenting lasts', async () => {
      const stage = stageOf(932, 650)
      save('Overview', flatAt(0))
      beginSlides(SCREEN_ANSWERED)
      await vi.waitFor(() => expect(trips()).toEqual([flatAt(0)]))
      cameraStandsOn(flatAt(0))
      // A window made larger: the view is laid again for the stage as it is now.
      stage.resize(1920, 1080)
      await vi.waitFor(() => expect(trips()).toEqual([flatAt(0), flatAt(0)]))
      // The same size told again moves nothing.
      stage.resize(1920, 1080)
      await settled()
      expect(trips()).toHaveLength(2)
      // Presenting is over: when the stage is as large again as it was before, the view it showed then is given
      // back, and nobody listens any more.
      useUI.setState({ presenting: false })
      await settled()
      expect(trips()).toHaveLength(2)
      stage.resize(932, 650)
      expect(stage.listeners.size).toBe(0)
      await vi.waitFor(() => expect(trips()).toHaveLength(3))
    })

    it('leaves a camera that a person placed where it is when the stage changes size, until the next slide', async () => {
      const stage = stageOf(932, 650)
      save('Overview', flatAt(0))
      save('Close-up', flatAt(100))
      beginSlides(SCREEN_ANSWERED)
      await vi.waitFor(() => expect(trips()).toEqual([flatAt(0)]))
      // Alt+3, a drag or the wheel: the camera stands somewhere else than on the view in hand.
      cameraStandsOn(flatAt(300))
      stage.resize(1100, 700)
      await settled()
      expect(trips()).toEqual([flatAt(0)])
      // The next "next" goes on from the slide in hand, and the camera is the slides' own again.
      slidesNow().next()
      await vi.waitFor(() => expect(trips()).toEqual([flatAt(0), flatAt(100)]))
      cameraStandsOn(flatAt(100))
      stage.resize(1280, 720)
      await vi.waitFor(() => expect(trips()).toEqual([flatAt(0), flatAt(100), flatAt(100)]))
    })
  })

  it('has the slides of the diagram inside a shape while the stage is in it, and out again the slide it was', async () => {
    save('Overview', flatAt(0))
    save('Close-up', flatAt(100))
    beginSlides(SCREEN_ANSWERED)
    slidesNow().next()
    await settled()
    expect(slidesNow().inside).toBeUndefined()
    useDoc.getState().createSubDiagram('b', 'Inside Route')
    useDoc.getState().enterDiagram('b')
    // As it opens: its own list, none in hand, and "back" is the way out.
    expect(slidesNow()).toMatchObject({ count: 0, at: 0, inside: 'Inside Route', canGoBack: true, canGoOn: false })
    save('Detail', flatAt(300))
    expect(slidesNow()).toMatchObject({ count: 1, at: 1, name: 'Detail', inside: 'Inside Route' })
    slidesNow().back()
    await whenDiagramSteady()
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(slidesNow()).toMatchObject({ count: 2, at: 2, name: 'Close-up', inside: undefined })
  })
})

describe('a maker a seat registered (the phases’ walk before a room: src/ui/phases/walk.ts)', () => {
  const phase: Slides = { word: 'phase', count: 2, at: 1, canGoBack: false, empty: false, canGoOn: true, next: () => true, back: () => undefined, first: () => undefined, to: () => true }

  it('makes the slides while its condition holds, before the interface’s own, and no longer when it does not', () => {
    let holds = true
    registerSlides(() => holds, { begin: () => undefined, now: () => phase })
    expect(slidesNow()).toBe(phase)
    holds = false
    expect(slidesNow().word).toBe('step')
  })

  it('is the one that ends presenting when it began it, whatever makes the slides by then', () => {
    let holds = true
    const end = vi.fn()
    registerSlides(() => holds, { begin: () => undefined, end, now: () => phase })
    beginSlides(SCREEN_ANSWERED)
    holds = false
    endSlides()
    expect(end).toHaveBeenCalledTimes(1)
  })

  it('tells whoever shows the slides that the one in hand changed, where no store says so', () => {
    const told = vi.fn()
    const stop = onSlideInHandChanged(told)
    slideInHandChanged()
    expect(told).toHaveBeenCalledTimes(1)
    stop()
  })
})

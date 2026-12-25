import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { phasesOf } from '../../model/phases'
import { FIXTURE_PHASES } from '../../model/phasesFixture'
import type { ArchDocument, CameraPose } from '../../model/types'
import { bridge } from '../../scene/bridge'
import type { CameraApi, FitOptions } from '../../scene/bridge'
import { fitBox } from '../../scene/stage/bounds'
import { useSim } from '../../sim/simStore'
import { browserKey } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { expectNameSaidSafely } from '../../testing/namesSaid'
import { useUI, withView } from '../../store/uiStore'
import type { AppMode, FactoryView } from '../../store/uiStore'
import { honourStartViews } from '../../ui/canvas/startView'
import { poseViewMode } from '../../ui/inspector/views'
import { startHolding } from '../../ui/phases/hold'
import { PHASE_KEY } from '../../ui/phases/remembered'
import { putWindowAway, showWindow, usePhasesWindow } from '../../ui/phases/windowKept'
import { loadSample, SAMPLES } from '../index'
import type { SampleInfo } from '../index'
import { zoomBetweenStrips } from './flatStartPart'
import { openBlank, openedOnFirstPhase, openSample, showOpeningView, takeDownOpenedMessages } from './open'

const doc = () => useDoc.getState().doc
const toasts = () => useUI.getState().toasts
const viewMode = () => useUI.getState().viewMode

/** The example that says how it opens: the reference, in 3D on its saved view "Overview". */
const REFERENCE = 'agent-platform-2027'

/** The camera of the open diagram's saved view of that name. */
function savedPose(name: string): CameraPose | undefined {
  return doc().views.find((view) => view.name === name)?.pose
}

/** Where the stage's camera was sent, in order: a stage that is up, as far as opening an example needs one. */
let sent: Array<{ pose: CameraPose; animate: boolean | undefined }>

function stage(): CameraApi {
  return {
    setPose: (pose: CameraPose, opts?: { animate?: boolean }) => {
      sent.push({ pose, animate: opts?.animate })
      return Promise.resolve()
    },
  } as unknown as CameraApi
}

/** A diagram of the user's own, with something in it, open before each test. */
function openOwnDiagram(): void {
  const own = createDocument('My diagram')
  const node = createNode({ id: 'n_mine', layerId: own.layers[0].id })
  own.nodes[node.id] = node
  useDoc.getState().setDocument(own)
}

beforeEach(() => {
  // Toasts dismiss themselves on a timer; nothing here should wait for that.
  vi.useFakeTimers()
  useSim.getState().stop()
  openOwnDiagram()
  useUI.setState({ dialog: 'examples', toasts: [], viewMode: '2d' })
  // The key that lifts a diagram into 3D, as the commands module registers it.
  registerCommands([{ id: 'view.3d', title: '3D view', group: 'View', keys: ['3'], run: () => {} }])
  sent = []
  bridge.camera = stage()
})

afterEach(() => {
  useSim.getState().stop()
  bridge.camera = null
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('openSample', () => {
  it('replaces the diagram with a fresh copy of the example and closes the dialog', () => {
    expect(openSample('event-pipeline')).toBe(true)
    expect(doc().name).toBe('Event pipeline')
    expect(doc().nodes.n_mine).toBeUndefined()
    expect(useUI.getState().dialog).toBeNull()
    // A new document starts with a clean slate: nothing to undo, nothing unsaved.
    expect(useDoc.getState().past).toEqual([])
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('says what it opened, and in the flat view how to see the layers', () => {
    openSample('ticket-to-pull-request')
    expect(toasts().map((t) => [t.tone, t.message])).toEqual([
      ['success', 'Opened Ticket to merged pull request. Press 3 to see its 3 layers in 3D.'],
    ])
  })

  it('leaves the hint out when the diagram has one layer, or the 3D view is already on', () => {
    openSample('dev-workflow')
    expect(toasts().at(-1)?.message).toBe('Opened Delivery workflow')

    useUI.setState({ viewMode: '3d' })
    openSample('ticket-to-pull-request')
    expect(toasts().at(-1)?.message).toBe('Opened Ticket to merged pull request')
  })

  it('opens the reference in 3D on its saved view "Overview", from the flat view, and never points at the key for 3D', () => {
    expect(viewMode()).toBe('2d')
    expect(openSample(REFERENCE)).toBe(true)
    expect(doc().name).toBe('Agent platform 2027')
    expect(viewMode()).toBe('3d')
    // The camera is sent to the saved view, once, flying there; nothing else moves it from here.
    expect(savedPose('Overview')).toBeDefined()
    expect(sent).toEqual([{ pose: savedPose('Overview'), animate: true }])
    // Eight layers, and no "Press 3": it is in 3D already.
    expect(doc().layers.length).toBeGreaterThan(1)
    expect(toasts().map((t) => [t.tone, t.message])).toEqual([['success', 'Opened Agent platform 2027']])
    expect(useUI.getState().dialog).toBeNull()
  })

  it('opens the reference on "Overview" from 3D too, wherever the camera was', () => {
    useUI.setState({ viewMode: '3d' })
    openSample(REFERENCE)
    expect(viewMode()).toBe('3d')
    expect(sent).toEqual([{ pose: savedPose('Overview'), animate: true }])
    expect(toasts().at(-1)?.message).toBe('Opened Agent platform 2027')
    // And again, as after orbiting away: the same view of a fresh copy.
    openSample(REFERENCE)
    expect(sent).toHaveLength(2)
    expect(sent[1]).toEqual({ pose: savedPose('Overview'), animate: true })
  })

  it('opens the delivery workflow in layers in 3D on its saved view "Overview", from the flat view and from 3D, and never points at the key for 3D', () => {
    for (const from of ['2d', '3d'] as const) {
      sent = []
      useUI.setState({ viewMode: from })
      expect(openSample('workflow-3d'), from).toBe(true)
      expect(viewMode(), from).toBe('3d')
      expect(doc().layers, from).toHaveLength(3)
      expect(savedPose('Overview'), from).toBeDefined()
      expect(sent, from).toEqual([{ pose: savedPose('Overview'), animate: true }])
      expect(toasts().at(-1)?.message, from).toBe('Opened Delivery workflow in layers')
    }
  })

  it('opens the flat delivery workflow in the flat view, also from 3D as after its twin in layers, and leaves the camera to the stage', () => {
    openSample('workflow-3d')
    expect(viewMode()).toBe('3d')
    sent = []
    expect(openSample('dev-workflow')).toBe(true)
    expect(viewMode()).toBe('2d')
    expect(doc().layers).toHaveLength(1)
    expect(sent).toEqual([])
    expect(toasts().at(-1)?.message).toBe('Opened Delivery workflow')
    // And from the flat view it stays there.
    openSample('dev-workflow')
    expect(viewMode()).toBe('2d')
    expect(sent).toEqual([])
  })

  it('keeps the view mode the stage is in for an example that does not say how it opens, and leaves the camera to the stage', () => {
    for (const id of ['ticket-to-pull-request', 'line-to-finish']) {
      expect(SAMPLES.find((sample) => sample.id === id)?.opens, id).toBeUndefined()
      useUI.setState({ viewMode: '2d' })
      openSample(id)
      expect(viewMode(), id).toBe('2d')
      useUI.setState({ viewMode: '3d' })
      openSample(id)
      expect(viewMode(), id).toBe('3d')
    }
    expect(sent).toEqual([])
  })

  it('opens a different copy each time', () => {
    openSample('layered-system')
    const first = doc()
    openSample('layered-system')
    expect(doc()).not.toBe(first)
    expect(doc().id).not.toBe(first.id)
    expect(Object.keys(doc().nodes)).toEqual(Object.keys(first.nodes))
  })

  it('refuses an example it does not know and leaves everything as it was', () => {
    expect(openSample('no-such-example')).toBe(false)
    expect(doc().name).toBe('My diagram')
    expect(useUI.getState().dialog).toBe('examples')
    expect(toasts().map((t) => t.tone)).toEqual(['error'])
    expect(toasts()[0].message).toMatch(/could not be opened/)
  })

  it('keeps the data flow playing, from the start, on the new diagram', () => {
    openSample('event-pipeline')
    useSim.getState().play()
    expect(useSim.getState().playing).toBe(true)

    openSample('layered-system')
    expect(useSim.getState().playing).toBe(true)
    expect(useSim.getState().stats.emitted).toBe(0)
    expect(useSim.getState().stats.inFlight).toBe(0)
  })

  it('does not start the data flow by itself', () => {
    openSample('layered-system')
    expect(useSim.getState().playing).toBe(false)
  })
})

describe('showOpeningView', () => {
  /** Puts a fresh copy of an example on the stage as `openSample` does, without showing it any way. */
  function put(id: string, change?: (copy: NonNullable<ReturnType<typeof loadSample>>) => void): void {
    const copy = loadSample(id)
    if (!copy) throw new Error(`The example "${id}" did not load`)
    change?.(copy)
    useDoc.getState().setDocument(copy)
  }

  /** Lists one more example for the length of a test: the list itself has one that says how it opens. */
  function withSample(sample: SampleInfo, test: () => void): void {
    SAMPLES.push(sample)
    try {
      test()
    } finally {
      SAMPLES.splice(SAMPLES.indexOf(sample), 1)
    }
  }

  /** A stage that draws a frame every 16 ms of the test's clock. */
  function frames(): void {
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => setTimeout(() => callback(Date.now()), 16))
  }

  it('sets the view mode the example names, then takes the camera of the saved view it names', () => {
    for (const from of ['2d', '3d'] as const) {
      sent = []
      useUI.setState({ viewMode: from })
      put(REFERENCE)
      showOpeningView(REFERENCE)
      expect(viewMode(), from).toBe('3d')
      expect(sent, from).toEqual([{ pose: savedPose('Overview'), animate: true }])
    }
  })

  it('sets the view mode alone when the open diagram has no view of that name', () => {
    for (const from of ['2d', '3d'] as const) {
      useUI.setState({ viewMode: from })
      put(REFERENCE, (copy) => {
        copy.views = copy.views.filter((view) => view.name !== 'Overview')
      })
      showOpeningView(REFERENCE)
      expect(viewMode(), from).toBe('3d')
    }
    expect(sent).toEqual([])
  })

  it('sets the view mode alone for an example that names no view, to the flat view as well', () => {
    withSample({ id: 'opens-flat', name: 'Opens flat', description: 'An example that opens in the flat view.', opens: { mode: '2d' } }, () => {
      useUI.setState({ viewMode: '3d' })
      showOpeningView('opens-flat')
      expect(viewMode()).toBe('2d')
      showOpeningView('opens-flat')
      expect(viewMode()).toBe('2d')
    })
    withSample({ id: 'opens-lifted', name: 'Opens lifted', description: 'An example that opens in 3D.', opens: { mode: '3d' } }, () => {
      showOpeningView('opens-lifted')
      expect(viewMode()).toBe('3d')
    })
    expect(sent).toEqual([])
  })

  it('does nothing for an example that does not say how it opens, and for an id it does not know', () => {
    for (const from of ['2d', '3d'] as const) {
      useUI.setState({ viewMode: from })
      put('ticket-to-pull-request')
      // It has a view called "Overview" too: a saved view is taken only when the example asks for it.
      expect(savedPose('Overview')).toBeDefined()
      showOpeningView('ticket-to-pull-request')
      showOpeningView('no-such-example')
      showOpeningView('')
      expect(viewMode(), from).toBe(from)
    }
    expect(sent).toEqual([])
  })

  it('goes by the diagram that is open: the view of that name there, as it is now', () => {
    put(REFERENCE, (copy) => {
      const overview = copy.views.find((view) => view.name === 'Overview')
      if (overview) overview.pose = { ...overview.pose, zoom: overview.pose.zoom * 2 }
    })
    showOpeningView(REFERENCE)
    expect(sent).toEqual([{ pose: savedPose('Overview'), animate: true }])
    expect(sent[0].pose.zoom).toBe((loadSample(REFERENCE)?.views.find((view) => view.name === 'Overview')?.pose.zoom ?? 0) * 2)
  })

  it('waits for a stage that is still starting, lets it frame the diagram first, and then takes the saved view', () => {
    frames()
    bridge.camera = null
    put(REFERENCE)
    showOpeningView(REFERENCE)
    // The view mode needs no stage: the stage starts in it.
    expect(viewMode()).toBe('3d')
    vi.advanceTimersByTime(500)
    expect(sent).toEqual([])
    bridge.camera = stage()
    // Three frames are the stage's own, to frame the diagram; the saved view comes after them.
    vi.advanceTimersByTime(16 * 3)
    expect(sent).toEqual([])
    vi.advanceTimersByTime(16)
    expect(sent).toEqual([{ pose: savedPose('Overview'), animate: true }])
    // Once, and no frame is asked for afterwards.
    vi.advanceTimersByTime(2000)
    expect(sent).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives the saved view up when another diagram has come onto the stage meanwhile', () => {
    frames()
    bridge.camera = null
    put(REFERENCE)
    showOpeningView(REFERENCE)
    openOwnDiagram()
    bridge.camera = stage()
    vi.advanceTimersByTime(2000)
    expect(sent).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives the saved view up when the person has chosen the other view mode meanwhile', () => {
    frames()
    bridge.camera = null
    put(REFERENCE)
    showOpeningView(REFERENCE)
    useUI.getState().setViewMode('2d')
    bridge.camera = stage()
    vi.advanceTimersByTime(2000)
    expect(sent).toEqual([])
    expect(viewMode()).toBe('2d')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('waits half a minute for a stage, as long as a page may take to load its scene, and then gives up', () => {
    frames()
    bridge.camera = null
    put(REFERENCE)
    showOpeningView(REFERENCE)
    // Still waiting after twenty seconds: a stage that comes now is given the saved view.
    vi.advanceTimersByTime(20_000)
    expect(vi.getTimerCount()).toBe(1)
    bridge.camera = stage()
    vi.advanceTimersByTime(16 * 4)
    expect(sent).toEqual([{ pose: savedPose('Overview'), animate: true }])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives up on a stage that does not come within half a minute, and without frames does not wait at all', () => {
    frames()
    bridge.camera = null
    put(REFERENCE)
    showOpeningView(REFERENCE)
    vi.advanceTimersByTime(31_000)
    expect(vi.getTimerCount()).toBe(0)
    bridge.camera = stage()
    vi.advanceTimersByTime(2000)
    expect(sent).toEqual([])

    // Where nothing draws frames (a test, a server) there is nothing to wait for.
    vi.unstubAllGlobals()
    bridge.camera = null
    showOpeningView(REFERENCE)
    expect(viewMode()).toBe('3d')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('is asked only for views that were saved in the view mode their example opens in', () => {
    const saying = SAMPLES.filter((sample) => sample.opens)
    for (const sample of saying) {
      // The drawings that open in the flat view name no view: the stage frames each, or fits one into the part of its flat start.
      if (sample.opens?.view === undefined) continue
      const view = loadSample(sample.id)?.views.find((saved) => saved.name === sample.opens?.view)
      expect(view, sample.id).toBeDefined()
      // A saved view carries its own view mode (the pose says which): the two must agree, or the pose would win.
      if (view) expect(poseViewMode(view.pose), sample.id).toBe(sample.opens?.mode)
    }
  })
})

describe('the flat start of an example that says the room it keeps at the top of the stage', () => {
  const FACTORY = 'ai-software-factory'
  const SIZE = { width: 932, height: 584 }
  /** The part that the rule answers for 12 px at the top of a stage of that size. */
  const PART = { x: 0, y: 12, width: 932, height: 516 }

  /** What the stand-in of a stage was asked to fit, in order. */
  let fits: Array<{ what: unknown; opts: FitOptions | undefined }>
  /** Where the stand-in's camera was put, by a fit into a part or by a hand: null while it rests on its own fit of the open diagram. */
  let put: CameraPose | null

  /** The fit of the stage between the strips of the bars: the open diagram in the middle. `share`: how much of that zoom a stage shows of which a card takes a part. */
  function ownFit(share = 1): CameraPose {
    const { min, max } = fitBox(doc(), undefined, false)
    const target: CameraPose['target'] = [(min.x + max.x) / 2, 0, (min.z + max.z) / 2]
    return { position: [target[0], 3000, target[2]], target, projection: 'orthographic', zoom: zoomBetweenStrips(SIZE.height, max.z - min.z) * share }
  }

  /** A stage of 932 by 584 that rests on its own fit, goes where a fit into a part sends it and records every fit. */
  function flatStage(share = 1): CameraApi {
    put = null
    return {
      getPose: () => put ?? ownFit(share),
      fit: (what: unknown, opts?: FitOptions) => {
        fits.push({ what, opts })
        const own = ownFit()
        if (opts?.into) put = { ...own, position: [own.position[0], 2800, own.target[2] + 80], target: [own.target[0], 0, own.target[2] + 80] }
      },
      setPose: () => Promise.resolve(),
    } as unknown as CameraApi
  }

  const START = { what: 'all', opts: { into: PART, padding: 0, animate: false } }
  const FIT_OF_EVERYTHING = { what: 'all', opts: undefined }

  beforeEach(() => {
    fits = []
    bridge.store = { getState: () => ({ size: SIZE, invalidate: () => {} }) } as unknown as typeof bridge.store
    bridge.camera = flatStage()
  })

  afterEach(() => {
    bridge.store = null
  })

  it('asks the stage once, in the flat view, for the part that keeps 12 px free at the top, and names no view mode', () => {
    openSample(FACTORY)
    expect(fits).toEqual([START])
    expect(viewMode()).toBe('2d')
    expect(toasts().at(-1)?.message).toBe('Opened AI software factory. Press 3 to see its 4 layers in 3D.')
  })

  it('asks nothing of the stage for a person in the 3D view, who stays there', () => {
    useUI.setState({ viewMode: '3d' })
    openSample(FACTORY)
    expect(fits).toEqual([])
    expect(viewMode()).toBe('3d')
  })

  it('asks nothing for an example that says no room at the top: one that names a view mode alone, and one that says nothing', () => {
    openSample('dev-workflow')
    openSample('factory-pack')
    expect(fits).toEqual([])
  })

  it('asks nothing on a stage that does not rest on the fit between the strips of the bars: a card takes a part of it', () => {
    bridge.camera = flatStage(0.8)
    openSample(FACTORY)
    expect(fits).toEqual([])
  })

  it('waits for a stage that is still starting and then asks once', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => setTimeout(() => callback(Date.now()), 16))
    bridge.camera = null
    openSample(FACTORY)
    vi.advanceTimersByTime(500)
    expect(fits).toEqual([])
    bridge.camera = flatStage()
    vi.advanceTimersByTime(2000)
    expect(fits).toEqual([START])
    expect(vi.getTimerCount()).toBe(1)
  })

  it('gives the start up when another diagram has come onto the stage, or the person has turned to the 3D view, while the stage was starting', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => setTimeout(() => callback(Date.now()), 16))
    for (const meanwhile of [openOwnDiagram, () => useUI.getState().setViewMode('3d')]) {
      useUI.setState({ viewMode: '2d' })
      bridge.camera = null
      openSample(FACTORY)
      meanwhile()
      bridge.camera = flatStage()
      vi.advanceTimersByTime(2000)
      expect(fits).toEqual([])
    }
  })

  it('asks the stage for its fit of everything at the first change of view mode after the start, and at no later one', () => {
    openSample(FACTORY)
    useUI.getState().setViewMode('3d')
    expect(fits).toEqual([START, FIT_OF_EVERYTHING])
    useUI.getState().setViewMode('2d')
    useUI.getState().setViewMode('3d')
    expect(fits).toHaveLength(2)
  })

  it('asks nothing at the first change of view mode where the person has moved the view since the start', () => {
    openSample(FACTORY)
    put = { ...put!, target: [put!.target[0] + 40, 0, put!.target[2]], position: [put!.position[0] + 40, put!.position[1], put!.position[2]] }
    useUI.getState().setViewMode('3d')
    expect(fits).toEqual([START])
  })

  it('asks nothing at the first change of view mode where another diagram has taken the stage since the start', () => {
    openSample(FACTORY)
    openOwnDiagram()
    useUI.getState().setViewMode('3d')
    expect(fits).toEqual([START])
  })

  it('waits for one change of view mode at a time: the example opened twice is fitted once at the change', () => {
    openSample(FACTORY)
    // The stage frames the drawing that replaces the first by itself.
    put = null
    openSample(FACTORY)
    useUI.getState().setViewMode('3d')
    expect(fits).toEqual([START, START, FIT_OF_EVERYTHING])
  })

  it('ends the wait for a change of view mode with the next example that opens', () => {
    openSample(FACTORY)
    openSample('dev-workflow')
    put = null
    useUI.getState().setViewMode('3d')
    expect(fits).toEqual([START])
  })
})

describe('the way back from an example that says how it opens', () => {
  /** Puts a diagram back on the stage as File, Reopen previous does: a copy of what was kept, under its own id. */
  function comeBack(kept: ArchDocument): void {
    useDoc.getState().setDocument(structuredClone(kept))
  }

  it('shows the diagram the reference took the stage from in the flat view it was left in, and leaves the camera to the stage', () => {
    const own = doc()
    openSample(REFERENCE)
    expect(viewMode()).toBe('3d')
    comeBack(own)
    expect(doc().id).toBe(own.id)
    expect(viewMode()).toBe('2d')
    // The one move asked of the camera is the example's own, to its saved view: the stage frames what comes back.
    expect(sent).toEqual([{ pose: expect.anything(), animate: true }])
  })

  it('swaps the two for as long as the person goes back and forth, each in the view mode it was left in', () => {
    const own = doc()
    openSample(REFERENCE)
    const reference = doc()
    for (let round = 0; round < 3; round++) {
      comeBack(own)
      expect(viewMode(), `my diagram, round ${round}`).toBe('2d')
      comeBack(reference)
      expect(viewMode(), `the reference, round ${round}`).toBe('3d')
    }
    // The saved view belongs to the opening: a reference that comes back is framed by the stage like any diagram.
    expect(sent).toHaveLength(1)
  })

  it('goes by the diagram: another one that comes onto the stage in between keeps the view mode the stage is in', () => {
    const own = doc()
    openSample(REFERENCE)
    const reference = doc()
    openSample('ticket-to-pull-request')
    expect(viewMode()).toBe('3d')
    openOwnDiagram()
    expect(viewMode()).toBe('3d')
    comeBack(reference)
    expect(viewMode()).toBe('3d')
    comeBack(own)
    expect(viewMode()).toBe('2d')
    comeBack(reference)
    expect(viewMode()).toBe('3d')
  })

  it('remembers nothing where the example changed no view mode: the one the person chose last stays, as it always did', () => {
    // From 3D the reference changes nothing, so the key 2 pressed on it is what the diagram comes back to.
    useUI.setState({ viewMode: '3d' })
    const own = doc()
    openSample(REFERENCE)
    useUI.getState().setViewMode('2d')
    comeBack(own)
    expect(viewMode()).toBe('2d')

    // And an example that does not say how it opens never changes it.
    for (const from of ['2d', '3d'] as const) {
      const other = from === '2d' ? '3d' : '2d'
      useUI.setState({ viewMode: from })
      const mine = doc()
      openSample('ticket-to-pull-request')
      useUI.getState().setViewMode(other)
      comeBack(mine)
      expect(viewMode(), from).toBe(other)
    }
  })

  it('comes back to an example the person laid flat as they left it', () => {
    const own = doc()
    openSample(REFERENCE)
    const reference = doc()
    useUI.getState().setViewMode('2d')
    comeBack(own)
    expect(viewMode()).toBe('2d')
    comeBack(reference)
    expect(viewMode()).toBe('2d')
  })

  it('gives a view mode back once: what the person chooses afterwards is how the diagram is left', () => {
    const own = doc()
    openSample(REFERENCE)
    const reference = doc()
    comeBack(own)
    expect(viewMode()).toBe('2d')
    useUI.getState().setViewMode('3d')
    comeBack(reference)
    expect(viewMode()).toBe('3d')
    comeBack(own)
    expect(viewMode()).toBe('3d')
  })

  it('has room for more diagrams than can be reopened, and lets the one remembered longest ago go', () => {
    const left: ArchDocument[] = []
    for (let i = 0; i < 9; i++) {
      openOwnDiagram()
      useUI.setState({ viewMode: '2d' })
      left.push(doc())
      openSample(REFERENCE)
    }
    expect(viewMode()).toBe('3d')
    // The first of the nine is no longer remembered: it comes back in the view mode the stage is in.
    comeBack(left[0])
    expect(viewMode()).toBe('3d')
    // The eight after it are, each of them.
    for (const kept of left.slice(1)) {
      useUI.setState({ viewMode: '3d' })
      comeBack(kept)
      expect(viewMode()).toBe('2d')
    }
  })

  describe('on a page that honours start views, as the app begins them', () => {
    const FLAT: CameraPose = { position: [40, 1000, 60], target: [40, 0, 60], projection: 'orthographic', zoom: 2.5 }
    const IN_3D: CameraPose = { position: [900, 700, 900], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
    /** Ends the honouring a test began: the app's own lasts as long as its page. */
    let endHonouring: () => void

    /** The page honours start views from now on. Answers the person’s own diagram, which is on the stage. */
    function honouring(): ArchDocument {
      endHonouring = honourStartViews({ namesViewMode: false, namesWorkspaceDiagram: false })
      return doc()
    }

    /** The person’s own diagram opens with this camera, and the page honours start views from now on. */
    function ownDiagramOpensWith(pose: CameraPose): ArchDocument {
      useDoc.getState().setStartView(pose)
      return honouring()
    }

    /** A diagram from a file takes the stage, as File, Open brings it: one this stage has not had before. */
    function openAFile(startView?: CameraPose): ArchDocument {
      const file = createDocument('From a file')
      if (startView) file.views = [{ id: 'v_start', name: 'Start view', pose: startView, start: true }]
      useDoc.getState().setDocument(file)
      return doc()
    }

    afterEach(() => endHonouring())

    it('swaps the two for as long as the person goes back and forth, each in the view mode it was left in', () => {
      const own = ownDiagramOpensWith(FLAT)
      openSample(REFERENCE)
      const reference = doc()
      for (let round = 0; round < 3; round++) {
        comeBack(own)
        expect(viewMode(), `my diagram, round ${round}`).toBe('2d')
        comeBack(reference)
        expect(viewMode(), `the reference, round ${round}`).toBe('3d')
      }
    })

    it('shows a diagram that was left flat flat again, whatever its start view says, and the example as the person laid it', () => {
      const own = ownDiagramOpensWith(IN_3D)
      useUI.getState().setViewMode('2d')
      openSample(REFERENCE)
      const reference = doc()
      useUI.getState().setViewMode('2d')
      comeBack(own)
      expect(viewMode(), 'my diagram').toBe('2d')
      comeBack(reference)
      expect(viewMode(), 'the reference').toBe('2d')
    })

    it('gives a diagram left flat its flat view back after a file that arrived with a start view in 3D, and the file’s diagram its 3D', () => {
      const own = honouring()
      const file = openAFile(IN_3D)
      expect(viewMode(), 'the file arrives').toBe('3d')
      for (let round = 0; round < 3; round++) {
        comeBack(own)
        expect(viewMode(), `my diagram, round ${round}`).toBe('2d')
        comeBack(file)
        expect(viewMode(), `the file’s diagram, round ${round}`).toBe('3d')
      }
    })

    it('shows a diagram that comes back as it was left, not with its start view, where the diagram that took the stage changed no view mode', () => {
      const own = ownDiagramOpensWith(IN_3D)
      useUI.getState().setViewMode('2d')
      const file = openAFile()
      expect(viewMode(), 'the file arrives').toBe('2d')
      for (let round = 0; round < 3; round++) {
        comeBack(own)
        expect(viewMode(), `my diagram, round ${round}`).toBe('2d')
        comeBack(file)
        expect(viewMode(), `the file’s diagram, round ${round}`).toBe('2d')
      }
    })
  })
})

describe('takeDownOpenedMessages', () => {
  it('takes down what was said about the examples opened, and nothing else', () => {
    useUI.getState().toast('Saved to this browser', 'success')
    openSample('ticket-to-pull-request')
    openSample('dev-workflow')
    expect(toasts().map((t) => t.message)).toEqual([
      'Saved to this browser',
      'Opened Ticket to merged pull request. Press 3 to see its 3 layers in 3D.',
      'Opened Delivery workflow',
    ])
    takeDownOpenedMessages()
    expect(toasts().map((t) => t.message)).toEqual(['Saved to this browser'])
  })

  it('leaves up the message that an example could not be opened', () => {
    openSample('no-such-example')
    takeDownOpenedMessages()
    expect(toasts().map((t) => t.tone)).toEqual(['error'])
  })

  it('does nothing once the messages have gone by themselves', () => {
    openSample('event-pipeline')
    vi.advanceTimersByTime(10_000)
    expect(toasts()).toEqual([])
    useUI.getState().toast('Saved to this browser', 'success')
    takeDownOpenedMessages()
    expect(toasts().map((t) => t.message)).toEqual(['Saved to this browser'])
  })
})

describe('openBlank', () => {
  it('starts an empty diagram and closes the dialog', () => {
    openBlank()
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(doc().layers).toHaveLength(1)
    expect(useUI.getState().dialog).toBeNull()
  })

  it('stops a data flow that has nothing left to run on', () => {
    openSample('event-pipeline')
    useSim.getState().play()
    openBlank()
    expect(useSim.getState().playing).toBe(false)
  })

  it('lets persistence say what happened, once', () => {
    openBlank()
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0].message).toMatch(/^Started a new diagram/)
  })
})

/*
 * The last rows of this file, since they start what holds the stage to the phase in hand, as the app does when it
 * starts, and nothing ends it: that listener sets the phase in hand back as a drawing takes the stage, which is
 * why an example is shown on its first phase only once it is there.
 */
describe('an example that has phases', () => {
  const PHASED = 'ticket-in-three-phases'
  /** An example with no phases, and with one layer: what is said of it is its name alone. */
  const PLAIN = 'dev-workflow'
  const IN_PHASES = { appMode: 'factory', factoryView: 'phases' }
  const OPENED = 'Opened Ticket to pull request in three phases on “Today”, phase 1 of 3'
  const ARROWS = 'The arrows beside the phase names show the next.'

  const where = () => ({ appMode: useUI.getState().appMode, factoryView: useUI.getState().factoryView })
  /** The phase in hand and the phase the stage shows the drawing as of, by their names. */
  const phaseNamed = (id: string | null | undefined) => phasesOf(doc()).find((phase) => phase.id === id)?.name
  const inHand = () => phaseNamed(useUI.getState().phaseAt)
  const onStage = () => phaseNamed(useUI.getState().phaseHolds?.phase)
  const said = () => toasts().at(-1)?.message

  /** The person is in that interface, with that view of AI factory the one open last, and has the phases' window in sight. */
  function startIn(appMode: AppMode, view: FactoryView): void {
    useUI.setState({ appMode, ...withView(view) })
    showWindow()
  }

  /** Puts a diagram back on the stage as File, Reopen previous does. */
  function comeBack(kept: ArchDocument): void {
    useDoc.getState().setDocument(structuredClone(kept))
  }

  beforeAll(() => startHolding())

  it('opens in the view “Phases”, on its first phase, from another view of AI factory', () => {
    for (const view of ['build', 'simulate'] as const) {
      startIn('factory', view)
      openSample(PHASED)
      expect(where(), view).toEqual(IN_PHASES)
      expect(inHand(), view).toBe('Today')
      expect(onStage(), view).toBe('Today')
      openOwnDiagram()
    }
  })

  it('stays in Basic on its first phase, in the view that AI factory was left in', () => {
    startIn('basic', 'story')
    openSample(PHASED)
    expect(where()).toEqual({ appMode: 'basic', factoryView: 'story' })
    expect(inHand()).toBe('Today')
    expect(onStage()).toBe('Today')
  })

  it('says where the person is when it moved them: the view', () => {
    startIn('factory', 'build')
    openSample(PHASED)
    expect(said()).toBe(`${OPENED}. You are in the view “Phases”. ${ARROWS}`)
  })

  it('says nothing of a move to a person who was in the view “Phases” already', () => {
    startIn('factory', 'phases')
    openSample(PHASED)
    expect(inHand()).toBe('Today')
    expect(said()).toBe(`${OPENED}. ${ARROWS}`)
  })

  it('says nothing of a move to a person in Basic', () => {
    startIn('basic', 'build')
    openSample(PHASED)
    expect(said()).toBe(`${OPENED}. ${ARROWS}`)
  })

  it('says of every example with phases a sentence that is true of it: each has a next phase to show', () => {
    const phased = SAMPLES.filter((sample) => phasesOf(loadSample(sample.id)!).length > 0)
    expect(phased.map((sample) => sample.id)).toContain(PHASED)
    for (const sample of phased) expect(phasesOf(loadSample(sample.id)!).length, sample.id).toBeGreaterThan(1)
  })

  it('shows the phases’ window again where the person had put it away: the message points at its arrows', () => {
    startIn('factory', 'build')
    putWindowAway()
    openSample(PHASED)
    expect(usePhasesWindow.getState().away).toBe(false)
  })

  it('shows the phases’ window again to a person in Basic who had put it away', () => {
    startIn('basic', 'build')
    putWindowAway()
    openSample(PHASED)
    expect(where().appMode).toBe('basic')
    expect(usePhasesWindow.getState().away).toBe(false)
  })

  it('leaves an example with no phases, and an example opened by its address, where the person is, with every phase showing', () => {
    startIn('basic', 'build')
    openSample(PLAIN)
    expect(where()).toEqual({ appMode: 'basic', factoryView: 'build' })
    expect(said()).toBe('Opened Delivery workflow')

    // The page's start shows an example that an address names, and never opens one as the dialog does.
    useDoc.getState().setDocument(loadSample(PHASED)!)
    showOpeningView(PHASED)
    expect(where()).toEqual({ appMode: 'basic', factoryView: 'build' })
    expect(useUI.getState().phaseAt).toBeNull()
  })

  /** What the browser holds after an example with phases was opened by a person who had put the phases' window away. */
  function keptAfterOpening(appMode: AppMode, view: FactoryView) {
    const local = memoryStorage()
    const tab = memoryStorage()
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', tab)
    startIn(appMode, view)
    putWindowAway()
    openSample(PHASED)
    return { local, tab }
  }

  /** Two things are written by their owners: the phases' window is in sight again, and this tab keeps the phase in hand. */
  function expectOnlyTheOwnersWrote({ local, tab }: ReturnType<typeof keptAfterOpening>): void {
    expect([...local.items]).toEqual([[browserKey('phasesWindow.v1'), JSON.stringify({ away: false, at: null })]])
    expect([...tab.items]).toEqual([[PHASE_KEY, JSON.stringify([[doc().id, FIXTURE_PHASES.today]])]])
  }

  it('keeps nothing of the move for the next visit in the classic UI: the interface and the view are not written to the browser', () => {
    const kept = keptAfterOpening('factory', 'story')
    expect(where()).toEqual(IN_PHASES)
    // The two keys under which the store keeps the interface and the view that a person chose.
    expect(kept.local.items.has(browserKey('interface'))).toBe(false)
    expect(kept.local.items.has(browserKey('factoryView'))).toBe(false)
    expectOnlyTheOwnersWrote(kept)

    // A person's own press on a view is written, as it always was.
    useUI.getState().setFactoryView('story')
    expect(kept.local.items.get(browserKey('factoryView'))).toBe('story')
  })

  it('writes nothing of an interface or a view to the browser for a person in Basic: the window and the phase in hand are kept as always', () => {
    const kept = keptAfterOpening('basic', 'story')
    expect(where()).toEqual({ appMode: 'basic', factoryView: 'story' })
    expectOnlyTheOwnersWrote(kept)
  })

  it('gives the view back when the next example has no phases', () => {
    startIn('factory', 'story')
    openSample(PHASED)
    expect(where()).toEqual(IN_PHASES)

    openSample(PLAIN)
    expect(where()).toEqual({ appMode: 'factory', factoryView: 'story' })
    expect(said()).toBe('Opened Delivery workflow')
  })

  it('leaves a person in Basic there when the next example has no phases', () => {
    startIn('basic', 'story')
    openSample(PHASED)
    openSample(PLAIN)
    expect(where()).toEqual({ appMode: 'basic', factoryView: 'story' })
    expect(said()).toBe('Opened Delivery workflow')
  })

  it('gives them back when the person’s own drawing returns', () => {
    startIn('factory', 'build')
    const own = doc()
    openSample(PHASED)
    expect(where()).toEqual(IN_PHASES)

    comeBack(own)
    expect(doc().id).toBe(own.id)
    expect(where()).toEqual({ appMode: 'factory', factoryView: 'build' })
  })

  it('gives nothing back once the person has gone to a view themselves, also when they came back to “Phases”', () => {
    startIn('factory', 'build')
    openSample(PHASED)
    useUI.getState().setFactoryView('simulate')
    openSample(PLAIN)
    expect(where()).toEqual({ appMode: 'factory', factoryView: 'simulate' })

    openSample(PHASED)
    useUI.getState().setFactoryView('build')
    useUI.getState().setFactoryView('phases')
    openSample(PLAIN)
    expect(where()).toEqual(IN_PHASES)
  })

  it('starts no wait for a person in Basic: one who then goes to AI factory stays where they went when the next example has no phases', () => {
    startIn('basic', 'simulate')
    openSample(PHASED)
    useUI.getState().setAppMode('factory')
    openSample(PLAIN)
    expect(where()).toEqual({ appMode: 'factory', factoryView: 'simulate' })
  })

  it('stays where it is for a next drawing that has phases, and gives back to the first one after it that has none', () => {
    startIn('factory', 'build')
    openSample(PHASED)
    openSample(PHASED)
    expect(where()).toEqual(IN_PHASES)

    openSample(PLAIN)
    expect(where()).toEqual({ appMode: 'factory', factoryView: 'build' })
  })

  it('gives back once: a later drawing with no phases stays in the view the person is in', () => {
    startIn('factory', 'build')
    openSample(PHASED)
    openSample(PLAIN)
    useUI.setState({ appMode: 'factory', ...withView('phases') })
    openSample('tiny')
    expect(where()).toEqual(IN_PHASES)
  })
})

describe('the name of the first phase in the message of an example that opens on it', () => {
  it('is said on one line between one pair of marks that it cannot close, a mark that is not seen by its number, in each form of the message', () => {
    for (const moved of [false, true]) {
      expectNameSaidSafely((name) => openedOnFirstPhase('Ticket to pull request', name, 3, moved))
    }
  })
})

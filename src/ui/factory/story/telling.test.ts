import { flushGlobalEffects } from '@react-three/fiber'
import type { RootStore } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'

/* What the stage wears and where the camera stands are the pure half's, tested where they live. Here stand-ins
   say something that can be checked by hand, and write down what they were asked. */
const pure = vi.hoisted(() => ({
  /** The beats whose shot keeps the pose of the step before. */
  held: new Set<number>(),
  /** The route has a shot of its own. */
  route: true,
  /** dressFor throws, as a function that is not built yet does. */
  broken: false,
  /** dressFor is the real one, not the stand-in. */
  real: false,
}))

/** The step the stand-in says goes wrong, counted from 0: the sixth, so that any story of seven steps has it. */
const GOES_WRONG = 5

/** The way into and out of a shape's diagram: the bare move, after `ms` of travelling, and steady `ms` after that. */
const transition = vi.hoisted(() => ({ ms: 0 }))

vi.mock('../../../factory/story/dress', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../factory/story/dress')>()
  return {
    dressFor: vi.fn((doc: ArchDocument, graph: FactoryGraph, record: FactoryRun, reader: RunReader, scenario: Scenario, beat: Beat | null, opts: DressOptions): Dress => {
      if (pure.broken) throw new Error('not built yet')
      if (pure.real) return actual.dressFor(doc, graph, record, reader, scenario, beat, opts)
      const so = opts.beats.filter((one) => one.scope === opts.scope && (beat ? one.index <= beat.index : one.index === 0))
      const draft = beat?.step !== undefined && opts.draft?.step === beat.step ? opts.draft : null
      // Which shapes are on the stage is not the telling's to ask or to hear (6.6): this stand-in says nothing of it.
      return {
        caption: beat
          ? { title: `Step ${beat.index + 1}`, text: draft?.say ?? `Words of step ${beat.index + 1}`, ...(beat.index === GOES_WRONG ? { tone: 'bad' as const } : {}) }
          : { title: scenario.name, text: opts.opening ?? (scenario.about || `${opts.beats.length} steps. Press ' to begin.`) },
        callouts: [
          ...(opts.nameTag && beat ? [{ id: 'name', at: { item: 0 }, title: 'The work', text: `at step ${beat.index + 1}` }] : []),
          ...(beat && beat.scope === opts.scope && beat.nodes.length > 0 ? [{ id: 'plate', at: { node: beat.nodes[0] }, text: 'Passed', tone: 'good' as const }] : []),
        ],
        spotlight: opts.route && beat ? { nodes: [...new Set(so.flatMap((one) => one.nodes))], edges: [...new Set(so.flatMap((one) => one.edges))] } : null,
      }
    }),
  }
})

vi.mock('../../../scene/factory/director', () => ({
  planShots: vi.fn((_doc: ArchDocument, beats: readonly Beat[]): Shot[] => {
    const shots: Shot[] = []
    beats.forEach((beat, i) => {
      const before = shots[i - 1]
      if (before && pure.held.has(i)) shots.push({ pose: before.pose, scope: beat.scope, held: true })
      else shots.push({ pose: { position: [100 * (i + 1), 1000, 0], target: [100 * (i + 1), 0, 0], projection: 'orthographic', zoom: 1 }, scope: beat.scope, held: false })
    })
    return shots
  }),
  routeShot: vi.fn((_doc: ArchDocument, _beats: readonly Beat[], _upTo: number, scope: StationId): Shot | null =>
    pure.route ? { pose: { position: [-500, 2000, 0], target: [-500, 0, 0], projection: 'orthographic', zoom: 0.5 }, scope, held: false } : null,
  ),
}))

/* The room the caption takes is the stage's own number, measured on the page. Here it is a sum that can be
   checked by hand: 200 px, 48 more for an audience, 40 less where nothing stands under the caption. */
vi.mock('../../../scene/factory/stageText', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../scene/factory/stageText')>()
  return {
    ...actual,
    captionRoom: vi.fn((_stageHeight: number, opts: { large: boolean; bare: boolean }): number => 200 + (opts.large ? 48 : 0) - (opts.bare ? 40 : 0)),
  }
})

vi.mock('../../../scene/diagramTransition', async () => {
  const { create } = await import('zustand')
  const { useDoc: docs } = await import('../../../store/docStore')
  const useDiagramTransition = create<{ veil: boolean; steady: boolean }>()(() => ({ veil: false, steady: true }))
  const wait = async (): Promise<void> => {
    if (transition.ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, transition.ms))
  }
  const travel = async (move: () => void): Promise<boolean> => {
    useDiagramTransition.setState({ steady: false })
    await wait()
    move()
    await wait()
    useDiagramTransition.setState({ steady: true })
    return true
  }
  return {
    useDiagramTransition,
    openDiagramOf: (nodeId: string) => travel(() => docs.getState().enterDiagram(nodeId)),
    closeTo: (depth: number) =>
      travel(() => {
        while ((docs.getState().doc.trail?.length ?? 0) > depth) docs.getState().exitDiagram()
      }),
  }
})

import { advancePlayback, openScenario, playhead, stageScope, useRun } from '../../../factory'
import type { Beat, FactoryGraph, RunReader } from '../../../factory/engine/types'
import { factoryDoc } from '../../../factory/engine/testkit'
import { hold, LATER, TODAY, twoPhases } from '../../../factory/runStore.phasesTestkit'
import { planShots, routeShot } from '../../../scene/factory/director'
import type { Shot } from '../../../scene/factory/director'
import { dressFor } from '../../../factory/story/dress'
import type { Dress, DressOptions } from '../../../factory/story/dress'
import type { ArchDocument, CameraPose, FactoryRun, Scenario, StationId } from '../../../model/types'
import { ticketToPullRequest } from '../../../samples/factory/ticketToPullRequest'
import { bridge } from '../../../scene/bridge'
import type { CameraApi } from '../../../scene/bridge'
import { openDiagramOf } from '../../../scene/diagramTransition'
import { captionRoom } from '../../../scene/factory/stageText'
import { diveFollowsCamera, setDiveFollowsCamera } from '../../../scene/layerDive'
import { wholeApartOnStage } from '../../../store/apartOnStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { inHandSentence } from '../../agent/context'
import { factoryViewParts } from '../slots'
import { followStory, toggleRoute } from './actions'
import { runBeats, STORY_DEFAULTS, useStory } from './store'
import { enter, leave, samePicture } from './telling'

/**
 * Telling, on the real stores and the real engine, with a stand-in camera (docs/design/ai-factory-spec.md, 9.5,
 * 2.3, 5.3 and 6.5 to 6.7): what `enter` sets and `leave` puts back, when the stage is dressed, that a told story
 * is its own follow, whose the camera is (the core's hold, and the directed camera where a person turned it on),
 * a step in another diagram, and what the view registers. Parts that arrive with a step, presenting and the
 * view's first run are not the telling's: the tests hold that it does none of them.
 *
 * On the shipped example "Ticket to merged pull request" (a told scenario) and on a small factory with a diagram
 * inside one of its shapes, which the built-in scenario walks by itself.
 */

vi.setConfig({ testTimeout: 60_000 })

const dressed = vi.mocked(dressFor)
const planned = vi.mocked(planShots)
const routed = vi.mocked(routeShot)
const roomed = vi.mocked(captionRoom)
/** The stand-in's sum for the caption's room: as it stands above the bars, and for an audience on a bare stage. */
const ROOM = 200
const ROOM_FOR_AUDIENCE = 208

const run = () => useRun.getState()
const story = () => useStory.getState()
const ui = () => useUI.getState()
const lastDress = () => dressed.mock.calls[dressed.mock.calls.length - 1]

/** What a test changed in a store's own functions, put back when it ends. */
const restores: Array<() => void> = []

/**
 * The view opens as the shell opens it (src/ui/factory/lifecycle.ts): the store is told what Story plays, then
 * `enter`, then a run is asked for when there is none (the view says `needsRun`). Story plays the lead; a test
 * that needs a stream on the stage says 'load'.
 */
function open(part: 'lead' | 'load' = 'lead'): void {
  run().wantPart(part)
  enter()
  run().ensure()
}

/** The same with "Zoom in on each step" turned on: the directed camera holds the camera. */
function directed(part: 'lead' | 'load' = 'lead'): void {
  story().set({ closeIn: true })
  open(part)
}

/** Writes down what the core is asked about its hold on the camera; the store's own answer stands. */
function holds(): boolean[] {
  const asked: boolean[] = []
  const own = run().holdCamera
  useRun.setState({
    holdCamera: (on) => {
      asked.push(on ?? !run().cameraHeld)
      own(on)
    },
  })
  restores.push(() => useRun.setState({ holdCamera: own }))
  return asked
}

/**
 * The camera's hold as 6.7 has it: it may be on while nothing is followed. A stand-in for the store's own, so
 * that what the telling does with the hold is told from what the store does with it.
 */
function holdAnyway(): void {
  const own = run().holdCamera
  useRun.setState({ holdCamera: (on) => useRun.setState({ cameraHeld: on ?? !run().cameraHeld }) })
  restores.push(() => useRun.setState({ holdCamera: own, cameraHeld: false }))
}

/** Lets what was promised happen: a camera that has arrived, a diagram that has come onto the stage. */
async function settle(ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
}

/**
 * One frame of the stage, as the scene draws it: the clock moves the playhead by exactly that much (a tenth of a
 * second at the most), and whoever looks at the stage's frames is told afterwards.
 */
function frame(seconds = 0.1): void {
  advancePlayback(seconds, true)
  flushGlobalEffects('after', 0)
}

/** How far the step in hand has glided in: 0 it begins, 1 everything of it has arrived. */
function glided(): number {
  const { cursor } = playhead()
  return cursor.at === 'beat' ? cursor.progress : 1
}

/** The plates of the story on the stage, as "title|text". */
const plates = (): string[] => run().callouts.filter((callout) => callout.owner === 'story').map((callout) => `${callout.title ?? ''}|${callout.text}`)
/** An end plate: how the journey ended, on the shape it ended at. */
const END_PLATE = /^(Done|Failed here|Dropped here)\|/

/** Chat message → Agent → CI → Main branch; inside Agent: In → Loop → Out. */
function nested(): ArchDocument {
  return factoryDoc(
    [
      { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
      { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0, inside: 'inner' },
      { id: 'ci', label: 'CI pipeline', by: 'code', takes: 200, varies: 0 },
      { id: 'main', label: 'Main branch', by: 'system', takes: 1, varies: 0 },
    ],
    [
      { id: 'e1', from: 'chat', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'ci' },
      { id: 'e3', from: 'ci', to: 'main' },
    ],
    {
      inner: {
        shapes: [
          { id: 'in', label: 'In', by: 'system', takes: 10, varies: 0 },
          { id: 'loop', label: 'Loop', by: 'agent', takes: 10, varies: 0 },
          { id: 'out', label: 'Out', by: 'system', takes: 10, varies: 0 },
        ],
        connectors: [
          { id: 'i1', from: 'in', to: 'loop' },
          { id: 'i2', from: 'loop', to: 'out' },
        ],
      },
    },
  )
}

interface StandIn {
  pose: CameraPose
  moves: Array<{ pose: CameraPose; animate: boolean }>
  /** Milliseconds a move takes to arrive; 0 = at once. */
  flight: number
}

/** A camera that goes where it is told, straight above its target, on a stage of 1200 × 800. */
function camera(): StandIn {
  const state: StandIn = { pose: { position: [0, 1000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }, moves: [], flight: 0 }
  bridge.camera = {
    getPose: () => state.pose,
    setPose: async (pose: CameraPose, opts?: { animate?: boolean }) => {
      state.moves.push({ pose, animate: opts?.animate !== false })
      if (state.flight > 0) await new Promise<void>((resolve) => setTimeout(resolve, state.flight))
      state.pose = pose
    },
    getZoomPercent: () => 100,
  } as unknown as CameraApi
  bridge.store = { getState: () => ({ size: { width: 1200, height: 800 }, invalidate: () => {} }) } as unknown as RootStore
  return state
}

/** The person moves the camera themselves, without a gesture the stage announces (the wheel, a key, the view cube). */
function nudge(cam: StandIn, dx: number): void {
  cam.pose = { ...cam.pose, position: [cam.pose.position[0] + dx, cam.pose.position[1], cam.pose.position[2]], target: [cam.pose.target[0] + dx, 0, 0] }
}

const above = (x: number): CameraPose => ({ position: [x, 1000, 0], target: [x, 0, 0], projection: 'orthographic', zoom: 1 })

beforeEach(() => {
  vi.useFakeTimers()
  pure.held.clear()
  pure.route = true
  pure.broken = false
  pure.real = false
  transition.ms = 0
  useUI.setState({
    appMode: 'factory',
    factoryView: 'story',
    scenarioId: null,
    toasts: [],
    selection: { nodeIds: [], edgeIds: [] },
    exporting: false,
    presenting: false,
    showUI: true,
    gesture: null,
    viewMode: '2d',
    shownNodeIds: null,
    dock: { build: { open: false, height: 240 }, story: { open: false, height: 240 }, simulate: { open: false, height: 240 }, observe: { open: false, height: 240 }, bottleneck: { open: false, height: 240 }, movie: { open: false, height: 240 }, phases: { open: false, height: 240 } },
  })
  useDoc.getState().setDocument(ticketToPullRequest())
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true, cameraHeld: false })
  // Story plays the lead (2.3): the shell says so before the view opens.
  useRun.getState().wantPart('lead')
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, asking: null, route: false, angle: null, focus: null, draft: null, opening: null })
  bridge.camera = null
  bridge.store = null
  setDiveFollowsCamera(false)
  dressed.mockClear()
  planned.mockClear()
  routed.mockClear()
  roomed.mockClear()
})

afterEach(() => {
  leave()
  for (const restore of restores.splice(0).reverse()) restore()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  bridge.camera = null
  bridge.store = null
})

describe('enter', () => {
  it('makes no run of its own: the shell asks the store for one, and the stage is dressed for the start when it comes', () => {
    expect(run().run).toBeNull()
    enter()
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    expect(dressed).not.toHaveBeenCalled()
    expect(run().caption).toBeNull()

    // What the shell does after `enter` for a view that says it needs a run (lifecycle.ts, 5.3).
    run().ensure()
    expect(run().run).not.toBeNull()
    expect(run().beat).toBe(-1)
    const told = openScenario()
    expect(run().caption).toEqual({ title: told.name, text: told.about })
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()
    // Asked with the scenario in hand, the start and how the story is told (at rest, on the stage and not in a
    // capture); not which shapes are on the stage.
    expect(dressed).toHaveBeenCalled()
    const [doc, , record, , scenario, beat, opts] = lastDress()
    expect(doc).toBe(useDoc.getState().doc)
    expect(record).toBe(run().run)
    expect(scenario).toBe(told)
    expect(beat).toBeNull()
    expect(opts).toEqual({ beats: runBeats(), scope: '', nameTag: true, route: false, draft: null, opening: null, dim: true, arrived: true, capture: false, captions: true, numbers: true })
  })

  it('keeps the run that is on the stage, and the step it is at', () => {
    run().rerun()
    run().seekBeat(3)
    const record = run().run
    open()
    expect(run().run).toBe(record)
    expect(run().beat).toBe(3)
    expect(run().caption).toEqual({ title: 'Step 4', text: 'Words of step 4' })
  })

  it('sets the light from "Dim what the step does not touch", and follows the switch', () => {
    story().set({ dim: false })
    open()
    expect(run().lightBeats).toBe(false)
    story().set({ dim: true })
    expect(run().lightBeats).toBe(true)
    story().set({ dim: false })
    expect(run().lightBeats).toBe(false)
  })

  it('tells the pure half the switch too, and dresses again when it flips', () => {
    open()
    run().stepForward()
    expect(lastDress()[6].dim).toBe(true)
    const asked = dressed.mock.calls.length
    story().set({ dim: false })
    expect(dressed.mock.calls.length).toBe(asked + 1)
    expect(lastDress()[6].dim).toBe(false)
  })

  it('brings the Story tab forward in place of Design, and leaves the chat in front', () => {
    useUI.setState({ sidePanel: 'design' })
    open()
    expect(ui().sidePanel).toBe('view')
    leave()
    useUI.setState({ sidePanel: 'agent' })
    open()
    expect(ui().sidePanel).toBe('agent')
    useUI.setState({ sidePanel: 'design' })
  })

  it('asks the core to hold the camera on the step, and gives the directed camera nothing (6.7)', async () => {
    const cam = camera()
    const asked = holds()
    open()
    expect(asked).toEqual([true])
    expect(story().angle).toBeNull()
    // Nothing of the telling moves the camera, as the view opens or at a step.
    run().stepForward()
    run().stepForward()
    await settle(1000)
    expect(cam.moves).toHaveLength(0)
    expect(planned).not.toHaveBeenCalled()
  })

  it('gives the directed camera the camera only where its switch is on, and the core then lets go', () => {
    camera()
    story().set({ closeIn: true })
    const asked = holds()
    open()
    expect(story().angle).toEqual({ azimuth: 0, polar: 0 })
    expect(asked).toEqual([false])
    leave()
    story().set({ closeIn: false })
    open()
    expect(story().angle).toBeNull()
    expect(asked).toEqual([false, true])
  })

  it('gives the directed camera nothing while someone presents: presenting holds the camera through the core (2.8)', async () => {
    const cam = camera()
    holdAnyway()
    story().set({ closeIn: true })
    // Presenting began in another view: the shared command holds the camera and says that someone presents.
    useRun.setState({ cameraHeld: true })
    useUI.setState({ presenting: true })
    const asked = holds()
    open()
    expect(story().angle).toBeNull()
    expect(run().cameraHeld).toBe(true)
    expect(asked).toEqual([true])
    run().stepForward()
    await settle(1000)
    expect(cam.moves).toHaveLength(0)
    expect(planned).not.toHaveBeenCalled()
    // The wish is the person's and stays.
    expect(story().settings.closeIn).toBe(true)
  })

  it('opens no dock: how the dock starts is what the view registers', () => {
    open()
    expect(ui().dock.story).toEqual({ open: false, height: 240 })
    // The other views' docks are as they were, and the person's own choice stays.
    expect(ui().dock.build).toEqual({ open: false, height: 240 })
    leave()
    ui().setDock({ open: true, height: 200 })
    open()
    expect(ui().dock.story).toEqual({ open: true, height: 200 })
  })

  it('leaves the motion as the shell set it', () => {
    run().setMotion('time')
    open()
    expect(run().motion).toBe('time')
  })
})

describe('leave', () => {
  it('takes everything of the story off the stage, and never touches what is shown, the lens, the speed or the run', async () => {
    const cam = camera()
    story().set({ dim: false, closeIn: true })
    ui().showOnly(Object.keys(useDoc.getState().doc.nodes).slice(0, 3))
    const shown = ui().shownNodeIds
    ui().setLens('cost')
    run().setSpeed(2)
    open()
    const record = run().run
    run().stepForward()
    run().stepForward()
    await settle()
    toggleRoute()
    useStory.setState({ recording: true, asking: { kind: 'far', way: { hops: [], to: { node: 'x' }, role: 'flow', on: '', kind: 'route', label: 'x' } } })
    expect(run().caption).not.toBeNull()
    expect(run().callouts.length).toBeGreaterThan(0)
    expect(run().spotlight).not.toBeNull()
    expect(run().lightBeats).toBe(false)
    expect(diveFollowsCamera()).toBe(true)
    expect(story().angle).not.toBeNull()
    expect(cam.moves.length).toBeGreaterThan(0)

    leave()
    expect(run().caption).toBeNull()
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()
    expect(run().lightBeats).toBe(true)
    expect(diveFollowsCamera()).toBe(false)
    expect(story().recording).toBe(false)
    expect(story().route).toBe(false)
    expect(story().asking).toBeNull()
    expect(story().angle).toBeNull()
    // What is not the view's to touch is as it was.
    expect(ui().shownNodeIds).toBe(shown)
    expect(ui().lens.story).toBe('cost')
    expect(run().speed).toBe(2)
    expect(run().run).toBe(record)
    expect(run().beat).toBe(1)
    // The wish for the directed camera is the person's, and stays.
    expect(story().settings.closeIn).toBe(true)
  })

  it('leaves the callouts of the other views alone', () => {
    open()
    run().stepForward()
    run().setCallouts('simulate', [{ id: 'theirs', at: { node: 'a' }, text: 'Theirs' }])
    expect(run().callouts.length).toBeGreaterThan(1)
    leave()
    expect(run().callouts.map((callout) => callout.id)).toEqual(['theirs'])
    run().setCallouts('simulate', [])
  })

  it('writes a caption that was being typed, as one undo step', () => {
    open()
    run().stepForward()
    const step = openScenario().steps[0]
    const before = useDoc.getState().past.length
    useStory.setState({ draft: { step: step.id, say: 'A ticket comes in, typed while the view closed.' } })
    expect(run().caption?.text).toBe('A ticket comes in, typed while the view closed.')
    leave()
    expect(story().draft).toBeNull()
    expect(openScenario().steps[0].say).toBe('A ticket comes in, typed while the view closed.')
    expect(useDoc.getState().past.length).toBe(before + 1)
    expect(run().caption).toBeNull()
  })

  it('ends every subscription and timer: nothing is dressed or moved after it', async () => {
    const cam = camera()
    directed()
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)
    leave()
    // Another view is open now: the store, which gives a document that arrives under Story its run, gives none.
    useUI.setState({ factoryView: 'build' })
    const asked = dressed.mock.calls.length
    const moved = cam.moves.length
    run().stepForward()
    story().set({ nameTag: false })
    useStory.setState({ route: true, angle: { azimuth: 0, polar: 0 } })
    ui().setGesture('pan')
    useUI.setState({ presenting: true })
    useRun.setState({ cameraHeld: true })
    useDoc.getState().setDocument(nested())
    await settle(2000)
    expect(dressed.mock.calls.length).toBe(asked)
    expect(cam.moves.length).toBe(moved)
    expect(run().caption).toBeNull()
    // No run is asked for by a view that is closed.
    expect(run().run).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
    useStory.setState({ route: false, angle: null })
  })

  it('ends a move of the directed camera that is in the air: the camera stands where it is when the view is left', async () => {
    const cam = camera()
    cam.flight = 600
    directed()
    run().stepForward()
    await settle(100)
    expect(cam.moves).toHaveLength(1)
    expect(cam.moves[0].animate).toBe(true)
    const here = cam.pose
    leave()
    expect(cam.moves).toHaveLength(2)
    expect(cam.moves[1]).toEqual({ pose: here, animate: false })
    await settle(2000)
    expect(cam.moves).toHaveLength(2)

    // A camera that stands still is not touched by leaving.
    cam.flight = 0
    directed()
    run().stepForward()
    await settle()
    const moved = cam.moves.length
    leave()
    expect(cam.moves).toHaveLength(moved)
  })

  it('can be called without enter, and twice', () => {
    leave()
    open()
    leave()
    leave()
    expect(run().caption).toBeNull()
    expect(run().lightBeats).toBe(true)
  })
})

describe('the hold on the camera, given back', () => {
  beforeEach(() => holdAnyway())

  it('is as enter found it when the view is left: off where it was off', () => {
    expect(run().cameraHeld).toBe(false)
    open()
    expect(run().cameraHeld).toBe(true)
    leave()
    expect(run().cameraHeld).toBe(false)
  })

  it('is as enter found it when the view is left: on again where the directed camera had taken it', () => {
    camera()
    useRun.setState({ cameraHeld: true })
    directed()
    expect(run().cameraHeld).toBe(false)
    expect(story().angle).not.toBeNull()
    leave()
    expect(run().cameraHeld).toBe(true)
    expect(story().angle).toBeNull()
  })

  it('is as enter found it when the view is left: on again where the person turned the directed camera on inside the view', () => {
    camera()
    useRun.setState({ cameraHeld: true })
    open()
    expect(run().cameraHeld).toBe(true)
    // "Zoom in on each step", from the palette: one driver, so the core lets go.
    followStory(true)
    expect(story().angle).not.toBeNull()
    expect(run().cameraHeld).toBe(false)
    leave()
    expect(story().angle).toBeNull()
    expect(run().cameraHeld).toBe(true)

    // Where no hold was found, none is left: the one `enter` asked for went when the switch was turned on.
    story().set({ closeIn: false })
    useRun.setState({ cameraHeld: false })
    open()
    expect(run().cameraHeld).toBe(true)
    followStory(true)
    expect(run().cameraHeld).toBe(false)
    leave()
    expect(run().cameraHeld).toBe(false)
  })

  it('is the person’s where they took the camera from the directed camera: a pan, or the switch turned off, and no hold comes back (6.7)', () => {
    camera()
    useRun.setState({ cameraHeld: true })
    directed()
    expect(run().cameraHeld).toBe(false)
    // A pan takes the camera from the directed camera at once.
    useUI.setState({ gesture: 'pan' })
    useUI.setState({ gesture: null })
    expect(story().angle).toBeNull()
    leave()
    expect(run().cameraHeld).toBe(false)

    // The same for a person who turned "Zoom in on each step" off: off gives the camera to the person.
    useRun.setState({ cameraHeld: true })
    open()
    expect(story().angle).not.toBeNull()
    expect(run().cameraHeld).toBe(false)
    followStory(false)
    expect(story().angle).toBeNull()
    leave()
    expect(run().cameraHeld).toBe(false)

    // And a hold they asked for after that (8) is theirs too.
    story().set({ closeIn: true })
    useRun.setState({ cameraHeld: false })
    open()
    run().holdCamera(true)
    expect(story().angle).toBeNull()
    leave()
    expect(run().cameraHeld).toBe(true)
  })

  it('is the person’s where the camera is not where the story left it when the view is left: a zoom, a key, the view cube', async () => {
    const cam = camera()
    useRun.setState({ cameraHeld: true })
    directed()
    run().stepForward()
    await settle()
    expect(cam.pose).toEqual(above(100))
    // The control: the camera is where the story left it, so the hold that was found is on again.
    leave()
    expect(run().cameraHeld).toBe(true)

    // Moved without a gesture the stage announces, and the view left before the next step comes.
    directed()
    expect(run().cameraHeld).toBe(false)
    run().stepForward()
    await settle()
    expect(cam.pose).toEqual(above(200))
    nudge(cam, 50)
    expect(story().angle).not.toBeNull()
    leave()
    expect(run().cameraHeld).toBe(false)
  })

  it('leaves the hold of a followed piece of a stream alone, though the switch of the directed camera is on: the directed camera stands down for it', () => {
    useDoc.getState().setDocument(nested())
    ui().setScenario('builtin:day')
    run().wantPart('load')
    run().rerun()
    const cases = [...new Set((run().run?.items ?? []).filter((item) => item.parent === null).map((item) => item.case))]
    run().follow(cases[1])
    expect(run().cameraHeld).toBe(true)
    camera()
    story().set({ closeIn: true })
    enter()
    expect(run().followCase).toBe(cases[1])
    expect(run().cameraHeld).toBe(true)
    // The person takes the camera from the follow (a zoom): the core lets go, and nothing brings the hold back.
    useRun.setState({ cameraHeld: false })
    leave()
    expect(run().cameraHeld).toBe(false)
  })

  it('is left as someone changed it since: a person who took the camera while the story was told keeps it', () => {
    useRun.setState({ cameraHeld: true })
    open()
    expect(run().cameraHeld).toBe(true)
    // A pan, an orbit or a zoom: the core lets go at once.
    useRun.setState({ cameraHeld: false })
    leave()
    expect(run().cameraHeld).toBe(false)

    // A hold asked for again with 8 is the hold the view asked for when it opened (in a told story the key holds
    // the camera on the step): it goes with the view, and the camera is as it was before the view opened.
    open()
    useRun.setState({ cameraHeld: false })
    useRun.setState({ cameraHeld: true })
    leave()
    expect(run().cameraHeld).toBe(false)
  })

  it('is presenting’s while someone presents: leaving the view in the middle of a presentation keeps the camera held (2.8, 6.7)', () => {
    open()
    expect(run().cameraHeld).toBe(true)
    // The shared command asks for a hold, which is there already, and says that someone presents.
    run().holdCamera(true)
    useUI.setState({ presenting: true })
    leave()
    expect(run().cameraHeld).toBe(true)

    // Once nobody presents, the view gives back what it took, as before.
    useUI.setState({ presenting: false })
    useRun.setState({ cameraHeld: false })
    open()
    expect(run().cameraHeld).toBe(true)
    leave()
    expect(run().cameraHeld).toBe(false)
  })

  it('is not asked for where another piece of a stream stays followed: its camera is as the person has it', () => {
    useDoc.getState().setDocument(nested())
    ui().setScenario('builtin:day')
    run().wantPart('load')
    run().rerun()
    const cases = [...new Set((run().run?.items ?? []).filter((item) => item.parent === null).map((item) => item.case))]
    expect(cases.length).toBeGreaterThan(1)
    run().follow(cases[1], { camera: false })
    expect(run().cameraHeld).toBe(false)
    const asked = holds()
    enter()
    expect(run().followCase).toBe(cases[1])
    expect(asked).toEqual([])
    leave()
    expect(run().cameraHeld).toBe(false)
  })
})

describe('dressing', () => {
  it('sets the caption and the callouts of each step, and one press is one step', () => {
    open()
    for (let step = 1; step <= 3; step++) {
      run().stepForward()
      expect(run().beat).toBe(step - 1)
      expect(run().caption).toEqual({ title: `Step ${step}`, text: `Words of step ${step}` })
      expect(run().callouts.find((callout) => callout.id === 'name')?.text).toBe(`at step ${step}`)
      expect(lastDress()[5]).toBe(runBeats()[step - 1])
    }
    run().stepBack()
    expect(run().caption).toEqual({ title: 'Step 2', text: 'Words of step 2' })
    // The spotlight is the core's own light of the beat: Story sets none while the route is off.
    expect(run().spotlight).toBeNull()
  })

  it('is not asked again for the playhead moving in time, nor for what it sets itself', () => {
    open()
    run().stepForward()
    const asked = dressed.mock.calls.length
    useRun.setState({ time: run().time + 1 })
    useRun.setState({ speed: 2 })
    useRun.setState({ playing: true })
    useRun.setState({ playing: false })
    ui().setLens('cost')
    ui().select({ nodeIds: [Object.keys(useDoc.getState().doc.nodes)[0]] })
    expect(dressed.mock.calls.length).toBe(asked)
  })

  it('dresses again for the switches, the route and a caption being typed', () => {
    open()
    run().stepForward()
    run().stepForward()
    expect(run().callouts.some((callout) => callout.id === 'name')).toBe(true)
    story().set({ nameTag: false })
    expect(run().callouts.some((callout) => callout.id === 'name')).toBe(false)
    expect(lastDress()[6].nameTag).toBe(false)

    toggleRoute()
    expect(lastDress()[6].route).toBe(true)
    expect(run().spotlight?.nodes.length).toBeGreaterThan(0)
    toggleRoute()
    expect(run().spotlight).toBeNull()

    const step = openScenario().steps[1]
    useStory.setState({ draft: { step: step.id, say: 'Typed just now' } })
    expect(run().caption).toEqual({ title: 'Step 2', text: 'Typed just now' })
    useStory.setState({ draft: null })
    expect(run().caption).toEqual({ title: 'Step 2', text: 'Words of step 2' })
  })

  it('hands the opening words being typed to the dress, and dresses again when they change', () => {
    open()
    const stored = run().caption
    useStory.setState({ opening: 'Typed at the start' })
    expect(lastDress()[6].opening).toBe('Typed at the start')
    expect(run().caption?.text).toBe('Typed at the start')
    // Kept, dropped or left: nothing is typed, and the stage says the document's words again.
    useStory.setState({ opening: null })
    expect(lastDress()[6].opening).toBeNull()
    expect(run().caption).toEqual(stored)
  })

  it('dresses again for the document, the scenario in hand and the run', () => {
    open()
    run().stepForward()
    let asked = dressed.mock.calls.length
    const first = Object.keys(useDoc.getState().doc.nodes)[0]
    useDoc.getState().updateNode(first, { label: 'Another name' })
    expect(dressed.mock.calls.length).toBeGreaterThan(asked)
    expect(lastDress()[0]).toBe(useDoc.getState().doc)

    asked = dressed.mock.calls.length
    const other = useDoc.getState().addScenario({ name: 'Another story', about: 'Told another way.' })
    ui().setScenario(other)
    expect(dressed.mock.calls.length).toBeGreaterThan(asked)
    expect(lastDress()[4].id).toBe(other)

    asked = dressed.mock.calls.length
    run().rerun()
    expect(dressed.mock.calls.length).toBeGreaterThan(asked)
    expect(lastDress()[2]).toBe(run().run)
    expect(run().caption?.title).toBe('Another story')
  })

  it('sets nothing with no run, and dresses again when one is back', async () => {
    open()
    run().stepForward()
    useStory.setState({ recording: true })
    useDoc.getState().setDocument(nested())
    // Another document drops the run, and what was set for it, by itself; recording stops.
    expect(run().run).toBeNull()
    expect(run().caption).toBeNull()
    expect(run().callouts).toEqual([])
    expect(story().recording).toBe(false)
    const asked = dressed.mock.calls.length
    // The view tells nothing without a run: one is asked for a moment later.
    await settle(300)
    expect(run().run).not.toBeNull()
    expect(dressed.mock.calls.length).toBeGreaterThan(asked)
    expect(run().caption).toEqual({ title: 'A working day', text: expect.any(String) })
    run().stepForward()
    expect(run().caption).toEqual({ title: 'Step 1', text: 'Words of step 1' })
    expect(run().callouts.some((callout) => callout.id === 'name')).toBe(true)
  })

  it('leaves the stage as it is when what it wears cannot be worked out', () => {
    const complaint = vi.spyOn(console, 'error').mockImplementation(() => {})
    open()
    run().stepForward()
    const caption = run().caption
    pure.broken = true
    run().stepForward()
    run().stepForward()
    expect(run().beat).toBe(2)
    expect(run().caption).toBe(caption)
    // Said once, not at every step.
    expect(complaint).toHaveBeenCalledTimes(1)
    pure.broken = false
    run().stepForward()
    expect(run().caption).toEqual({ title: 'Step 4', text: 'Words of step 4' })
    complaint.mockRestore()
  })

  it('goes on dressing while an export is rendering', () => {
    open()
    useUI.setState({ exporting: true })
    run().stepForward()
    expect(run().caption).toEqual({ title: 'Step 1', text: 'Words of step 1' })
    expect(run().callouts.some((callout) => callout.id === 'name')).toBe(true)
  })

  it('says when a capture is being made, and dresses again as it begins and ends: its title names no key (the real words)', () => {
    pure.real = true
    // A story with nothing written under its name: its title says how many steps it has.
    useDoc.getState().updateScenario(openScenario().id, { about: '' })
    open()
    const title = openScenario().name
    const steps = run().beats
    expect(steps).toBeGreaterThan(1)
    expect(run().beat).toBe(-1)
    expect(lastDress()[6].capture).toBe(false)
    expect(run().caption).toEqual({ title, text: `${steps} steps. Press ' to begin.` })

    // A picture, a slide or a clip: nobody can press a key there.
    let asked = dressed.mock.calls.length
    useUI.setState({ exporting: true })
    expect(dressed.mock.calls.length).toBe(asked + 1)
    expect(lastDress()[6].capture).toBe(true)
    expect(run().caption).toEqual({ title, text: `${steps} steps.` })

    // A clip stands at its title as it begins: still without the key.
    run().seekBeat(0)
    run().restart()
    expect(run().caption).toEqual({ title, text: `${steps} steps.` })

    asked = dressed.mock.calls.length
    useUI.setState({ exporting: false })
    expect(dressed.mock.calls.length).toBe(asked + 1)
    expect(lastDress()[6].capture).toBe(false)
    expect(run().caption).toEqual({ title, text: `${steps} steps. Press ' to begin.` })
  })

  it('passes the tone of a step that goes wrong, for the edge of its caption', () => {
    open()
    run().seekBeat(GOES_WRONG)
    expect(run().caption).toEqual({ title: 'Step 6', text: 'Words of step 6', tone: 'bad' })
    run().stepForward()
    expect(run().caption).toEqual({ title: 'Step 7', text: 'Words of step 7' })
    expect(run().caption).not.toHaveProperty('tone')
  })

  it('sets no size for the caption: the scene draws it larger while someone presents (6.5)', () => {
    open()
    run().seekBeat(GOES_WRONG)
    expect(run().caption).not.toHaveProperty('size')
    useUI.setState({ presenting: true })
    expect(run().caption).toEqual({ title: 'Step 6', text: 'Words of step 6', tone: 'bad' })
    run().stepForward()
    expect(run().caption).toEqual({ title: 'Step 7', text: 'Words of step 7' })
    // The start is a caption like any other.
    run().restart()
    expect(run().caption).toEqual({ title: openScenario().name, text: openScenario().about })
    useUI.setState({ presenting: false })
    expect(run().caption).toEqual({ title: openScenario().name, text: openScenario().about })
  })

  it('names the work for an audience, whatever the switch says, and the switch stays as the person left it', () => {
    story().set({ nameTag: false })
    open()
    run().stepForward()
    expect(run().callouts.some((callout) => callout.id === 'name')).toBe(false)
    const asked = dressed.mock.calls.length
    useUI.setState({ presenting: true })
    expect(dressed.mock.calls.length).toBe(asked + 1)
    expect(lastDress()[6].nameTag).toBe(true)
    expect(run().callouts.some((callout) => callout.id === 'name')).toBe(true)
    run().stepForward()
    expect(run().callouts.find((callout) => callout.id === 'name')?.text).toBe('at step 2')
    expect(story().settings.nameTag).toBe(false)
    useUI.setState({ presenting: false })
    expect(lastDress()[6].nameTag).toBe(false)
    expect(run().callouts.some((callout) => callout.id === 'name')).toBe(false)
    expect(story().settings.nameTag).toBe(false)
  })
})

describe('the end of a story', () => {
  /** The playback comes to the last step while it plays by itself, rests there and stops by itself. */
  async function playToTheEnd(): Promise<number> {
    const last = run().beats - 1
    run().seekBeat(last - 1)
    useRun.setState({ playing: true })
    run().seekBeat(last)
    await settle(20_000)
    useRun.setState({ playing: false })
    await settle()
    return last
  }

  it('lights nothing by itself: at the last step, as at any other, what is lit is the step’s (9.5)', async () => {
    const cam = camera()
    directed()
    const last = await playToTheEnd()
    expect(story().route).toBe(false)
    expect(lastDress()[6].route).toBe(false)
    expect(run().spotlight).toBeNull()
    expect(routed).not.toHaveBeenCalled()
    // The camera is on the last step, and the caption is the step's.
    expect(cam.pose).toEqual(above(100 * (last + 1)))
    expect(run().caption).toEqual({ title: `Step ${last + 1}`, text: `Words of step ${last + 1}` })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaves a route the person lit as they lit it', async () => {
    camera()
    open()
    run().stepForward()
    toggleRoute()
    await playToTheEnd()
    expect(story().route).toBe(true)
    expect(run().spotlight?.nodes.length).toBeGreaterThan(0)
    run().stepBack()
    await settle()
    expect(story().route).toBe(true)
    toggleRoute()
    expect(story().route).toBe(false)
    expect(run().spotlight).toBeNull()
  })

  it('wears the end plate once the last step has arrived, and not while the work is still on its way (9.5, the real plates)', () => {
    pure.real = true
    open()
    const last = run().beats - 1
    run().seekBeat(last - 1)
    expect(plates().some((plate) => END_PLATE.test(plate))).toBe(false)

    // The key: the last step begins to glide in. The pure half is told so, and the step wears what any step would.
    run().stepForward()
    expect(run().beat).toBe(last)
    expect(glided()).toBe(0)
    expect(lastDress()[6].arrived).toBe(false)
    expect(plates().some((plate) => END_PLATE.test(plate))).toBe(false)

    // Frame by frame: nothing is dressed and no end plate comes while the work is on its way.
    const asked = dressed.mock.calls.length
    let frames = 0
    while (glided() < 1 && frames < 50) {
      expect(dressed.mock.calls.length).toBe(asked)
      expect(plates().some((plate) => END_PLATE.test(plate))).toBe(false)
      frame()
      frames++
    }
    expect(frames).toBeGreaterThan(5)
    // In the frame the glide is over the stage is dressed once more, and the end plate is on it.
    expect(glided()).toBe(1)
    expect(dressed.mock.calls.length).toBe(asked + 1)
    expect(lastDress()[6].arrived).toBe(true)
    expect(plates().filter((plate) => END_PLATE.test(plate))).toEqual([expect.stringMatching(/^Done\|\d+ min, \$\d/)])
    // And no frame is looked at after that.
    frame()
    frame()
    expect(dressed.mock.calls.length).toBe(asked + 1)
  })

  it('has the end plate at once where nothing glides: after a seek, and with less motion asked for', () => {
    pure.real = true
    open()
    const last = run().beats - 1
    run().seekBeat(last)
    expect(lastDress()[6].arrived).toBe(true)
    expect(plates().some((plate) => END_PLATE.test(plate))).toBe(true)

    run().seekBeat(last - 1)
    expect(plates().some((plate) => END_PLATE.test(plate))).toBe(false)
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
    run().stepForward()
    expect(run().beat).toBe(last)
    expect(lastDress()[6].arrived).toBe(true)
    expect(plates().some((plate) => END_PLATE.test(plate))).toBe(true)
  })

  it('looks at the frames for the last step alone, and no longer when another step comes first or the view is left', () => {
    open()
    const last = run().beats - 1
    // Any other step: told that it has not arrived, and not dressed again when it has.
    run().stepForward()
    expect(lastDress()[6].arrived).toBe(false)
    let asked = dressed.mock.calls.length
    for (let i = 0; i < 12; i++) frame()
    expect(glided()).toBe(1)
    expect(dressed.mock.calls.length).toBe(asked)

    // The last step, left for the one before while it glides.
    run().seekBeat(last - 1)
    run().stepForward()
    frame()
    expect(glided()).toBeLessThan(1)
    run().stepBack()
    asked = dressed.mock.calls.length
    for (let i = 0; i < 12; i++) frame()
    expect(dressed.mock.calls.length).toBe(asked)

    // The last step again, and the view is left while it glides.
    run().stepForward()
    frame()
    expect(glided()).toBeLessThan(1)
    leave()
    asked = dressed.mock.calls.length
    for (let i = 0; i < 12; i++) frame()
    expect(dressed.mock.calls.length).toBe(asked)
    expect(run().callouts).toEqual([])
  })
})

describe('a told story is its own follow', () => {
  it('puts a followed piece of work back, and asks the core to hold the camera on the step', async () => {
    const cam = camera()
    open()
    run().stepForward()
    run().stepForward()
    await settle()
    const beats = run().beats
    const asked = holds()

    // A click on the work, key 8, Follow in the playback bar.
    run().follow(1)
    await settle()
    expect(run().followCase).toBeNull()
    expect(run().beats).toBe(beats)
    expect(run().beat).toBe(1)
    expect(asked).toEqual([true])
    // Following is the core's here: the directed camera is not turned on by it, and nothing of the telling moves.
    expect(story().angle).toBeNull()
    expect(story().settings.closeIn).toBe(false)
    expect(cam.moves).toHaveLength(0)
    expect(run().caption).toEqual({ title: 'Step 2', text: 'Words of step 2' })
  })

  it('gives the camera back to the core when the directed camera has it: 8 ends the closing in', async () => {
    const cam = camera()
    directed()
    run().stepForward()
    run().stepForward()
    await settle()
    expect(cam.pose).toEqual(above(200))
    const moved = cam.moves.length
    const asked = holds()

    run().follow(1)
    await settle()
    expect(run().followCase).toBeNull()
    expect(asked).toEqual([true])
    expect(story().angle).toBeNull()
    expect(diveFollowsCamera()).toBe(false)
    run().stepForward()
    await settle()
    expect(cam.moves.length).toBe(moved)
    expect(run().caption).toEqual({ title: 'Step 3', text: 'Words of step 3' })
  })

  it('puts back a piece of work that was followed before the view opened', () => {
    run().rerun()
    run().follow(1)
    expect(run().followCase).toBe(1)
    const asked = holds()
    enter()
    expect(run().followCase).toBeNull()
    expect(run().caption).not.toBeNull()
    expect(asked).toEqual([true])
  })

  it('in a scenario with no steps, following the lead puts it back and the core holds the step', async () => {
    useDoc.getState().setDocument(nested())
    const cam = camera()
    open()
    run().stepForward()
    await settle()
    const beats = runBeats()
    const lead = run().run?.items.find((item) => item.parent === null)?.case ?? -1
    const asked = holds()
    run().follow(lead)
    await settle()
    expect(run().followCase).toBeNull()
    expect(runBeats()).toBe(beats)
    expect(asked).toEqual([true])
    expect(story().angle).toBeNull()
    expect(cam.moves).toHaveLength(0)
  })

  it('leaves another piece of a stream followed in a scenario with no steps, and the director stands down', async () => {
    useDoc.getState().setDocument(nested())
    ui().setScenario('builtin:day')
    const cam = camera()
    directed('load')
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)
    expect(diveFollowsCamera()).toBe(true)
    const cases = [...new Set((run().run?.items ?? []).filter((item) => item.parent === null).map((item) => item.case))]
    expect(cases.length).toBeGreaterThan(1)
    const another = cases[1]

    // Taken in hand without the camera: the director stands down, and keeps its claim to the camera.
    run().follow(another, { camera: false })
    await settle()
    expect(run().followCase).toBe(another)
    expect(diveFollowsCamera()).toBe(false)
    const moved = cam.moves.length
    run().stepForward()
    await settle(1000)
    expect(cam.moves.length).toBe(moved)
    expect(story().angle).not.toBeNull()
    expect(run().caption).not.toBeNull()
    // Follow again stops following: the story has the camera back.
    run().follow(null)
    await settle(1000)
    expect(cam.moves.length).toBeGreaterThan(moved)
    expect(diveFollowsCamera()).toBe(true)

    // Followed with the camera (8, the bar's Follow): the core holds it on that piece, and the director lets go.
    run().follow(another)
    await settle()
    expect(run().followCase).toBe(another)
    expect(run().cameraHeld).toBe(true)
    expect(story().angle).toBeNull()
    const then = cam.moves.length
    run().follow(null)
    await settle(1000)
    expect(cam.moves.length).toBe(then)
    expect(story().angle).toBeNull()
  })
})

describe('the directed camera, where a person turned it on', () => {
  it('stays at the start, and eases to each step that leaves the frame', async () => {
    const cam = camera()
    pure.held.add(1)
    directed()
    await settle()
    expect(cam.moves).toHaveLength(0)
    expect(diveFollowsCamera()).toBe(false)

    run().stepForward()
    await settle()
    expect(cam.moves).toEqual([{ pose: above(100), animate: true }])
    expect(diveFollowsCamera()).toBe(true)

    // The second step is in the picture already: the shot is held and nothing moves.
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)

    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(2)
    expect(cam.pose).toEqual(above(300))

    // Back to the start: the camera stays where the story left it.
    run().restart()
    await settle()
    expect(cam.moves).toHaveLength(2)
    expect(story().angle).not.toBeNull()
  })

  it('plans once for what is on the stage, and again when the document or the stage changes', async () => {
    camera()
    directed()
    for (let i = 0; i < 4; i++) {
      run().stepForward()
      await settle()
    }
    expect(planned).toHaveBeenCalledTimes(1)
    const [doc, beats, angle, lens, opts] = planned.mock.calls[0]
    expect(doc).toBe(useDoc.getState().doc)
    expect(beats).toBe(runBeats())
    expect(angle).toEqual({ azimuth: 0, polar: 0 })
    expect(lens).toEqual({ spatial: false, projection: ui().projection, viewport: { width: 1200, height: 800 } })
    // The flat view has no layers to go through; the caption's room is what the stage says it is.
    expect(opts).toEqual({ through: false, fades: false, captionRoom: ROOM })
    expect(roomed).toHaveBeenLastCalledWith(800, { large: false, bare: false })

    bridge.store = { getState: () => ({ size: { width: 900, height: 600 }, invalidate: () => {} }) } as unknown as RootStore
    run().stepForward()
    await settle()
    expect(planned).toHaveBeenCalledTimes(2)
    expect(planned.mock.calls[1][3].viewport).toEqual({ width: 900, height: 600 })
  })

  it('keeps the room the stage says its caption takes: more for an audience, and none of its own numbers', async () => {
    camera()
    directed()
    run().stepForward()
    run().stepForward()
    await settle()
    expect(roomed).toHaveBeenLastCalledWith(800, { large: false, bare: false })
    expect(planned.mock.calls[planned.mock.calls.length - 1][4].captionRoom).toBe(ROOM)
    toggleRoute()
    await settle()
    expect(routed.mock.calls[routed.mock.calls.length - 1][6]).toEqual({ fades: false, captionRoom: ROOM })
    toggleRoute()

    // Someone presents: the caption is a third larger and stands on a bare stage. The step is framed again for
    // it, with no step in between.
    const before = planned.mock.calls.length
    useUI.setState({ presenting: true, showUI: false })
    await settle(300)
    expect(planned.mock.calls.length).toBe(before + 1)
    expect(roomed).toHaveBeenLastCalledWith(800, { large: true, bare: true })
    expect(planned.mock.calls[before][4].captionRoom).toBe(ROOM_FOR_AUDIENCE)
    useUI.setState({ presenting: false, showUI: true })
    await settle(300)
    expect(roomed).toHaveBeenLastCalledWith(800, { large: false, bare: false })
    expect(planned.mock.calls[planned.mock.calls.length - 1][4].captionRoom).toBe(ROOM)

    // The interface hidden with nobody presenting: nothing stands under the caption.
    useUI.setState({ showUI: false })
    run().stepForward()
    await settle()
    expect(roomed).toHaveBeenLastCalledWith(800, { large: false, bare: true })
    expect(planned.mock.calls[planned.mock.calls.length - 1][4].captionRoom).toBe(ROOM - 40)
  })

  it('is directed again when the stage changes size, once the stage has settled', async () => {
    const cam = camera()
    const stage = createStore(() => ({ size: { width: 1200, height: 800 }, invalidate: () => {} }))
    bridge.store = stage as unknown as RootStore
    directed()
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)
    expect(planned).toHaveBeenCalledTimes(1)

    // The window is made smaller: the stage frames its content again by itself, and the step is no longer framed.
    stage.setState({ size: { width: 1000, height: 700 } })
    stage.setState({ size: { width: 900, height: 600 } })
    nudge(cam, 35)
    await settle(100)
    expect(cam.moves).toHaveLength(1)
    await settle(200)
    // One move for the whole resize, to the same step, planned for the stage as it is now; the story keeps the camera.
    expect(planned).toHaveBeenCalledTimes(2)
    expect(planned.mock.calls[1][3].viewport).toEqual({ width: 900, height: 600 })
    expect(cam.moves).toHaveLength(2)
    expect(cam.pose).toEqual(above(100))
    expect(story().angle).not.toBeNull()
    expect(run().beat).toBe(0)

    // The person has the camera: a resize moves nothing.
    ui().setGesture('pan')
    ui().setGesture(null)
    stage.setState({ size: { width: 1200, height: 800 } })
    await settle(500)
    expect(cam.moves).toHaveLength(2)
    expect(story().angle).toBeNull()

    // After the view is left the stage is no longer watched.
    followStory(true)
    await settle()
    leave()
    const moved = cam.moves.length
    stage.setState({ size: { width: 800, height: 500 } })
    await settle(500)
    expect(cam.moves.length).toBe(moved)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('is the person’s when they had moved it before the stage changed size: a resize does not undo a zoom', async () => {
    const cam = camera()
    const stage = createStore(() => ({ size: { width: 1200, height: 800 }, invalidate: () => {} }))
    bridge.store = stage as unknown as RootStore
    directed()
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)

    // The wheel, a key, the view cube: no gesture is announced, and the story still counts the camera as its own.
    cam.pose = { ...cam.pose, zoom: 1.4 }
    expect(story().angle).not.toBeNull()
    // The dock closes: the stage is another size. The camera is theirs from that moment, and nothing moves.
    stage.setState({ size: { width: 1200, height: 932 } })
    expect(story().angle).toBeNull()
    expect(diveFollowsCamera()).toBe(false)
    await settle(500)
    expect(cam.moves).toHaveLength(1)
    expect(cam.pose.zoom).toBe(1.4)
    expect(vi.getTimerCount()).toBe(0)
    // Nor when the next step comes, nor at the next change of size.
    run().stepForward()
    stage.setState({ size: { width: 1200, height: 800 } })
    await settle(500)
    expect(cam.moves).toHaveLength(1)
    expect(story().angle).toBeNull()

    // Given back, the story frames the step for the stage as it is now.
    followStory(true)
    await settle()
    expect(cam.moves).toHaveLength(2)
    expect(cam.pose).toEqual(above(200))
    expect(planned.mock.calls[planned.mock.calls.length - 1][3].viewport).toEqual({ width: 1200, height: 800 })
  })

  it('does not take the stage’s own moves for the person’s when the stage changes size', async () => {
    const cam = camera()
    const stage = createStore(() => ({ size: { width: 1200, height: 800 }, invalidate: () => {} }))
    bridge.store = stage as unknown as RootStore
    directed()
    run().stepForward()
    await settle()

    // A capture moves the camera for itself and renders at its own size.
    useUI.setState({ exporting: true })
    nudge(cam, 500)
    stage.setState({ size: { width: 1920, height: 1080 } })
    stage.setState({ size: { width: 1200, height: 800 } })
    useUI.setState({ exporting: false })
    await settle(500)
    expect(story().angle).not.toBeNull()
    expect(cam.pose).toEqual(above(100))

    // A second change of size, after the stage framed its content for the first: still not the person.
    stage.setState({ size: { width: 1000, height: 700 } })
    nudge(cam, 35)
    stage.setState({ size: { width: 900, height: 600 } })
    await settle(500)
    expect(story().angle).not.toBeNull()
    expect(cam.pose).toEqual(above(100))

    // A move of the story's that is in the air when the size changes.
    cam.flight = 600
    run().stepForward()
    await settle(100)
    stage.setState({ size: { width: 1200, height: 800 } })
    await settle(2000)
    expect(story().angle).not.toBeNull()
    expect(cam.pose).toEqual(above(200))
    cam.flight = 0
  })

  it('goes through the layers only in the 3D view through the lens, with fading on and Record off', async () => {
    const cam = camera()
    useUI.setState({ viewMode: '3d', projection: 'perspective', dive: true })
    directed()
    run().stepForward()
    await settle()
    expect(planned.mock.calls[0][4]).toEqual({ through: true, fades: true, captionRoom: ROOM })
    expect(planned.mock.calls[0][3].spatial).toBe(true)

    useStory.setState({ recording: true })
    run().stepForward()
    await settle()
    expect(planned.mock.calls[1][4]).toEqual({ through: false, fades: true, captionRoom: ROOM })

    useStory.setState({ recording: false })
    useUI.setState({ dive: false })
    run().stepForward()
    await settle()
    expect(planned.mock.calls[planned.mock.calls.length - 1][4]).toEqual({ through: false, fades: false, captionRoom: ROOM })
    expect(cam.moves.length).toBeGreaterThan(0)
  })

  it('does not animate under reduced motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
    const cam = camera()
    directed()
    run().stepForward()
    await settle()
    expect(cam.moves).toEqual([{ pose: above(100), animate: false }])
  })

  it('is the person’s after a pan or an orbit, until it is given back', async () => {
    const cam = camera()
    directed()
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)

    ui().setGesture('pan')
    expect(story().angle).toBeNull()
    expect(diveFollowsCamera()).toBe(false)
    ui().setGesture(null)
    nudge(cam, 40)
    run().stepForward()
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)
    // The telling goes on without the camera.
    expect(run().caption).toEqual({ title: 'Step 3', text: 'Words of step 3' })

    // The switch, `story.camera`: given back, from where the person left it, to the step in hand.
    followStory(true)
    await settle()
    expect(story().angle).toEqual({ azimuth: 0, polar: 0 })
    expect(cam.moves).toHaveLength(2)
    expect(cam.pose).toEqual(above(300))
    expect(diveFollowsCamera()).toBe(true)

    ui().setGesture('orbit')
    expect(story().angle).toBeNull()
    ui().setGesture(null)
    // Other gestures are work on the diagram, not the camera.
    followStory(true)
    await settle()
    ui().setGesture('move')
    ui().setGesture('marquee')
    ui().setGesture(null)
    expect(story().angle).not.toBeNull()
  })

  it('is the person’s when it is not where the story left it when the next step comes (a zoom, a key, the view cube)', async () => {
    const cam = camera()
    directed()
    run().stepForward()
    await settle()
    expect(cam.pose).toEqual(above(100))

    cam.pose = { ...cam.pose, zoom: 1.4 }
    expect(story().angle).not.toBeNull()
    run().stepForward()
    await settle()
    expect(story().angle).toBeNull()
    expect(cam.moves).toHaveLength(1)
    expect(cam.pose.zoom).toBe(1.4)
    expect(diveFollowsCamera()).toBe(false)

    // The switch off and on again gives it back.
    followStory(false)
    followStory(true)
    await settle()
    expect(cam.moves).toHaveLength(2)
    expect(cam.pose).toEqual(above(200))
  })

  it('is not taken for the person’s when the stage frames another document by itself and shows another zoom', async () => {
    useUI.setState({ zoomPercent: 100 })
    const cam = camera()
    // The stage hears of another document before the view does, frames it at once and says the zoom it has now.
    const stop = useDoc.subscribe((state, before) => {
      if (state.doc.id === before.doc.id) return
      cam.pose = { position: [700, 2000, 0], target: [700, 0, 0], projection: 'orthographic', zoom: 0.48 }
      ui().setZoomPercent(48)
    })
    directed()
    run().stepForward()
    await settle()
    expect(cam.pose).toEqual(above(100))

    useDoc.getState().setDocument(nested())
    expect(story().angle).not.toBeNull()
    await settle(300)
    expect(run().run).not.toBeNull()
    run().stepForward()
    await settle()
    // The story still holds the camera, and takes it to the new document's first step.
    expect(story().angle).not.toBeNull()
    expect(cam.pose).toEqual(above(100))
    stop()
  })

  it('is not taken for the person’s when the stage slides the point it looks at along the line of sight', async () => {
    const cam = camera()
    directed()
    run().stepForward()
    await settle()
    // The stage puts the focus back on the diagram after every move: the picture is the same.
    cam.pose = { ...cam.pose, position: [100, 700, 0], target: [100, -300, 0] }
    run().stepForward()
    await settle()
    expect(story().angle).not.toBeNull()
    expect(cam.moves).toHaveLength(2)
  })

  it('is not taken for the person’s when the stage was resized and framed its content again', async () => {
    const cam = camera()
    directed()
    run().stepForward()
    await settle()
    // The dock closes, the interface is hidden: the stage is another size, and may have moved its camera for it.
    bridge.store = { getState: () => ({ size: { width: 1600, height: 1000 }, invalidate: () => {} }) } as unknown as RootStore
    nudge(cam, 35)
    run().stepForward()
    await settle()
    expect(story().angle).not.toBeNull()
    expect(cam.pose).toEqual(above(200))
    // On a stage that stayed as it was, the same move is the person's.
    nudge(cam, 35)
    run().stepForward()
    await settle()
    expect(story().angle).toBeNull()
  })

  it('takes a pan while a step glides, and a later arrival does not give the camera back', async () => {
    const cam = camera()
    cam.flight = 600
    directed()
    run().stepForward()
    await settle(200)
    expect(cam.moves).toHaveLength(1)
    ui().setGesture('pan')
    ui().setGesture(null)
    await settle(1000)
    expect(story().angle).toBeNull()
    run().stepForward()
    await settle(1000)
    expect(cam.moves).toHaveLength(1)
  })

  it('keeps up with steps that come faster than the camera flies', async () => {
    const cam = camera()
    cam.flight = 600
    directed()
    // Every step but the last, however many the story has.
    const fast = run().beats - 1
    expect(fast).toBeGreaterThan(4)
    for (let i = 0; i < fast; i++) {
      run().stepForward()
      await settle(50)
    }
    await settle(2000)
    expect(run().beat).toBe(fast - 1)
    expect(story().angle).not.toBeNull()
    expect(cam.moves[cam.moves.length - 1].pose).toEqual(above(100 * fast))
    expect(run().caption?.title).toBe(`Step ${fast}`)
    // And the next step is still the story's to direct.
    cam.flight = 0
    run().stepForward()
    await settle()
    expect(cam.pose).toEqual(above(100 * (fast + 1)))
  })

  it('lets a move that is in the air go on when the next step is held in the same shot', async () => {
    const cam = camera()
    cam.flight = 600
    pure.held.add(1)
    directed()
    run().stepForward()
    await settle(100)
    run().stepForward()
    await settle(100)
    // One move, not a second one to the same place.
    expect(cam.moves).toHaveLength(1)
    await settle(1000)
    expect(cam.pose).toEqual(above(100))
    expect(story().angle).not.toBeNull()
    run().stepForward()
    await settle(1000)
    expect(cam.pose).toEqual(above(300))
  })

  it('takes the whole route into the picture while the route is lit, and goes back to the step', async () => {
    const cam = camera()
    directed()
    run().stepForward()
    run().stepForward()
    await settle()
    expect(cam.pose).toEqual(above(200))

    toggleRoute()
    await settle()
    expect(routed).toHaveBeenCalled()
    const [, beats, upTo, scope, angle] = routed.mock.calls[routed.mock.calls.length - 1]
    expect(beats).toBe(runBeats())
    expect(upTo).toBe(1)
    expect(scope).toBe('')
    expect(angle).toEqual({ azimuth: 0, polar: 0 })
    expect(cam.pose.zoom).toBe(0.5)

    toggleRoute()
    await settle()
    expect(cam.pose).toEqual(above(200))

    // A route with nothing of it in this diagram: the step's own shot.
    pure.route = false
    toggleRoute()
    run().stepForward()
    await settle()
    expect(cam.pose).toEqual(above(300))
  })

  it('is left alone while an export is rendering, and is the story’s again after it', async () => {
    const cam = camera()
    directed()
    run().stepForward()
    await settle()
    useUI.setState({ exporting: true })
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)
    // The capture moved the camera for itself: that is not the person taking it.
    nudge(cam, 500)
    useUI.setState({ exporting: false })
    // The stage ends the fade's following when a capture ends: the story takes it up again at once.
    setDiveFollowsCamera(false)
    await settle()
    expect(diveFollowsCamera()).toBe(true)
    run().stepForward()
    await settle()
    expect(story().angle).not.toBeNull()
    expect(cam.pose).toEqual(above(300))
  })

  it('waits for a switch between the flat and the 3D view, then tells on from the angle the switch left', async () => {
    const cam = camera()
    directed()
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)
    // The switch turns the camera by itself.
    useUI.setState({ viewMode: '3d' })
    cam.pose = { position: [600, 800, 600], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
    run().stepForward()
    await settle(100)
    expect(cam.moves).toHaveLength(1)
    await settle(700)
    expect(story().angle?.polar).toBeGreaterThan(0.5)
    expect(cam.moves).toHaveLength(2)
    expect(planned.mock.calls[planned.mock.calls.length - 1][3].spatial).toBe(true)
  })

  it('moves nothing while the switch of the directed camera is off, as it is at first', async () => {
    const cam = camera()
    expect(STORY_DEFAULTS.closeIn).toBe(false)
    open()
    for (let i = 0; i < 3; i++) run().stepForward()
    await settle()
    expect(story().angle).toBeNull()
    expect(cam.moves).toHaveLength(0)
    expect(planned).not.toHaveBeenCalled()
    expect(roomed).not.toHaveBeenCalled()
    expect(diveFollowsCamera()).toBe(false)
    expect(run().caption).toEqual({ title: 'Step 3', text: 'Words of step 3' })
  })

  it('moves nothing as the view opens, though it holds the camera: the next step is its first move (16, check 27)', async () => {
    const cam = camera()
    const stage = createStore(() => ({ size: { width: 1200, height: 800 }, invalidate: () => {} }))
    bridge.store = stage as unknown as RootStore
    story().set({ closeIn: true })
    run().rerun()
    run().seekBeat(3)
    open()
    await settle(1000)
    expect(story().angle).not.toBeNull()
    expect(cam.moves).toHaveLength(0)
    expect(diveFollowsCamera()).toBe(false)
    // The stage changes size as the view opens (its tab, its dock): still nothing.
    stage.setState({ size: { width: 1200, height: 668 } })
    await settle(1000)
    expect(cam.moves).toHaveLength(0)
    // Nor for a switch of the view.
    useUI.setState({ viewMode: '3d' })
    await settle(1000)
    useUI.setState({ viewMode: '2d' })
    await settle(1000)
    expect(cam.moves).toHaveLength(0)

    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)
    expect(cam.pose).toEqual(above(500))
    expect(diveFollowsCamera()).toBe(true)
  })

  it('plans on the drawing with its layers laid apart, where the flat view draws it so', async () => {
    camera()
    directed()
    useDoc.setState({ doc: { ...useDoc.getState().doc, settings: { ...useDoc.getState().doc.settings, layersApart: true } } })
    run().stepForward()
    await settle()
    expect(planned.mock.calls[planned.mock.calls.length - 1][0]).toBe(wholeApartOnStage(useDoc.getState().doc))
    expect(planned.mock.calls[planned.mock.calls.length - 1][0]).not.toBe(useDoc.getState().doc)
  })

  it('goes to the step in hand at once when the person turns it on, and the core lets go (one driver)', async () => {
    const cam = camera()
    holdAnyway()
    open()
    run().stepForward()
    run().stepForward()
    await settle()
    expect(run().cameraHeld).toBe(true)
    expect(cam.moves).toHaveLength(0)

    // The switch, `story.camera`.
    followStory(true)
    await settle()
    expect(run().cameraHeld).toBe(false)
    expect(story().angle).toEqual({ azimuth: 0, polar: 0 })
    expect(story().settings.closeIn).toBe(true)
    expect(cam.moves).toHaveLength(1)
    expect(cam.pose).toEqual(above(200))
  })

  it('lets go when the core is asked to hold the camera: 8, the bar’s Follow, presenting', async () => {
    const cam = camera()
    holdAnyway()
    directed()
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)
    expect(run().cameraHeld).toBe(false)

    run().holdCamera(true)
    expect(story().angle).toBeNull()
    expect(diveFollowsCamera()).toBe(false)
    run().stepForward()
    await settle(1000)
    expect(cam.moves).toHaveLength(1)
    // The wish is the person's and stays: the switch turns the closing in on again.
    expect(story().settings.closeIn).toBe(true)
    followStory(true)
    await settle()
    expect(run().cameraHeld).toBe(false)
    expect(cam.moves).toHaveLength(2)
    expect(cam.pose).toEqual(above(200))
  })

  it('ends a move that is in the air when the core is asked to hold the camera: the core takes a camera that stands still', async () => {
    const cam = camera()
    cam.flight = 600
    holdAnyway()
    directed()
    run().stepForward()
    await settle(100)
    expect(cam.moves).toHaveLength(1)
    expect(cam.moves[0].animate).toBe(true)

    // 8 while the camera is on its way: it is put where it is now, at once, and the directed camera lets go.
    const here = cam.pose
    run().holdCamera(true)
    expect(story().angle).toBeNull()
    expect(cam.moves).toHaveLength(2)
    expect(cam.moves[1]).toEqual({ pose: here, animate: false })
    // The move that was in the air says nothing any more when it ends, and nothing more is sent.
    await settle(2000)
    expect(cam.moves).toHaveLength(2)
    expect(story().angle).toBeNull()
    expect(run().cameraHeld).toBe(true)
  })

  it('stands down in a capture without letting go: the exporter holds the camera for its clip and puts the hold back', async () => {
    const cam = camera()
    holdAnyway()
    directed()
    run().stepForward()
    await settle()
    expect(cam.moves).toHaveLength(1)

    useUI.setState({ exporting: true })
    run().holdCamera(true)
    run().stepForward()
    await settle()
    expect(story().angle).not.toBeNull()
    expect(cam.moves).toHaveLength(1)
    run().holdCamera(false)
    useUI.setState({ exporting: false })
    await settle()
    run().stepForward()
    await settle()
    expect(story().angle).not.toBeNull()
    expect(cam.pose).toEqual(above(300))
  })
})

describe('a step in another diagram', () => {
  /** The walk of the nested factory: the index of the first step inside the agent, and of the first after it outside. */
  function walk(): { inside: number; out: number } {
    const beats = runBeats()
    const inside = beats.findIndex((beat) => beat.scope === 'agent')
    const out = beats.findIndex((beat, i) => i > inside && beat.scope === '')
    expect(inside).toBeGreaterThan(0)
    expect(out).toBeGreaterThan(inside)
    return { inside, out }
  }

  it('waits until the diagram is on the stage and the stage is steady, then eases to the step', async () => {
    useDoc.getState().setDocument(nested())
    const cam = camera()
    transition.ms = 300
    directed()
    const { inside, out } = walk()
    for (let i = 0; i < inside; i++) run().stepForward()
    await settle()
    const before = cam.moves.length
    expect(cam.pose).toEqual(above(100 * inside))

    // Into the agent.
    run().stepForward()
    expect(run().beat).toBe(inside)
    await settle(100)
    expect(stageScope()).toBe('')
    expect(cam.moves.length).toBe(before)
    // The playback is taking the stage there: the step is told from the moment it comes.
    expect(run().caption).toEqual({ title: `Step ${inside + 1}`, text: `Words of step ${inside + 1}` })
    expect(run().callouts.some((callout) => callout.id === 'name')).toBe(true)
    await settle(300)
    // The diagram is there, but the stage is not steady yet: the camera still waits.
    expect(stageScope()).toBe('agent')
    expect(cam.moves.length).toBe(before)
    // The caption is right on arrival, and a plate is only given in the diagram it belongs to.
    expect(run().caption).toEqual({ title: `Step ${inside + 1}`, text: `Words of step ${inside + 1}` })
    expect(lastDress()[6].scope).toBe('agent')
    await settle(400)
    expect(cam.moves.length).toBe(before + 1)
    expect(cam.pose).toEqual(above(100 * (inside + 1)))
    expect(story().angle).not.toBeNull()

    // And out again: the way out moves the camera by itself, which is not the person taking it.
    for (let i = inside + 1; i < out; i++) run().stepForward()
    await settle()
    nudge(cam, -900)
    run().stepForward()
    expect(run().beat).toBe(out)
    await settle(700)
    expect(stageScope()).toBe('')
    expect(story().angle).not.toBeNull()
    expect(cam.pose).toEqual(above(100 * (out + 1)))
  })

  it('tells a diagram that is run alone, by its own shapes', async () => {
    const doc = nested()
    // Nothing leads into the agent: no work reaches its diagram from outside.
    delete doc.edges.e1
    useDoc.getState().setDocument(doc)
    useDoc.getState().enterDiagram('agent')
    const cam = camera()
    directed()
    await settle(300)
    expect(run().alone).toBe(true)
    run().stepForward()
    await settle()
    // The run names the open diagram as the main one: the stage is dressed, and the camera planned, for that.
    expect(lastDress()[6].scope).toBe('')
    expect(cam.moves).toHaveLength(1)
    const planFor = planned.mock.calls[planned.mock.calls.length - 1][0]
    expect(Object.keys(planFor.nodes).sort()).toEqual(['in', 'loop', 'out'])
    expect(planFor.openDiagramId ?? null).toBeNull()
    // And asked what it wears with that diagram's own graph: its shapes are named as the run names them.
    expect([...lastDress()[1].stations.keys()].sort()).toEqual(['in', 'loop', 'out'])
  })

  it('writes a caption for every step of a diagram that is run alone (the real words)', async () => {
    pure.real = true
    const doc = nested()
    delete doc.edges.e1
    useDoc.getState().setDocument(doc)
    useDoc.getState().enterDiagram('agent')
    camera()
    directed()
    await settle(300)
    expect(run().alone).toBe(true)
    expect(run().beats).toBeGreaterThan(1)
    const said: string[] = []
    for (let i = 0; i < run().beats; i++) {
      run().stepForward()
      await settle()
      expect(run().beat).toBe(i)
      expect(run().caption?.text ?? '').not.toBe('')
      said.push(run().caption?.text ?? '')
      // The name tag travels with the work.
      expect(run().callouts.some((callout) => 'item' in callout.at)).toBe(true)
    }
    // The words are written from the diagram's own shapes (the sentences themselves are the pure half's).
    expect(said[0]).toMatch(/\bIn\b.*\bLoop\b/)
    expect(said[1]).toMatch(/\bLoop\b.*\bOut\b/)
    // Back in the main diagram the run is the whole document's again, read with the whole document's graph.
    useDoc.getState().exitDiagram()
    await settle(300)
    expect(run().alone).toBe(false)
    expect([...lastDress()[1].stations.keys()]).toContain('agent/loop')
  })

  it('keeps the words of a step while a person looks at another diagram than the one it is in', async () => {
    useDoc.getState().setDocument(nested())
    const cam = camera()
    directed()
    const { inside, out } = walk()
    expect(out).toBeGreaterThan(inside + 1)
    for (let i = 0; i <= inside; i++) run().stepForward()
    await settle()
    expect(stageScope()).toBe('agent')
    const told = { title: `Step ${inside + 1}`, text: `Words of step ${inside + 1}` }
    expect(run().caption).toEqual(told)
    expect(run().callouts.map((callout) => callout.id)).toEqual(['name', 'plate'])

    // The person closes the diagram the step is in. The step keeps its caption (3.8); the name tag stays with the
    // work, which the stage draws only where the work is; nothing is pinned to a shape that is not in the picture;
    // and the camera is left alone.
    const moved = cam.moves.length
    useDoc.getState().exitDiagram()
    await settle()
    expect(stageScope()).toBe('')
    expect(run().beat).toBe(inside)
    expect(run().caption).toEqual(told)
    expect(run().callouts.map((callout) => callout.id)).toEqual(['name'])
    expect(run().callouts.every((callout) => 'item' in callout.at)).toBe(true)
    expect(cam.moves.length).toBe(moved)
    expect(story().angle).not.toBeNull()

    // They open the diagram again: the plate is back, and the camera goes to the step.
    await openDiagramOf('agent')
    await settle()
    expect(run().caption).toEqual(told)
    expect(run().callouts.map((callout) => callout.id)).toEqual(['name', 'plate'])
    expect(cam.pose).toEqual(above(100 * (inside + 1)))

    // Closed by hand once more, then a step: the playback takes the stage to it, and it is told from the first moment.
    useDoc.getState().exitDiagram()
    await settle()
    expect(run().caption).toEqual(told)
    run().stepForward()
    expect(run().caption).toEqual({ title: `Step ${inside + 2}`, text: `Words of step ${inside + 2}` })
    await settle()
    expect(stageScope()).toBe('agent')
    expect(run().caption).toEqual({ title: `Step ${inside + 2}`, text: `Words of step ${inside + 2}` })

    // The other way round: at a step of the main diagram, a look inside a shape. The same words; no plate there.
    run().seekBeat(0)
    await settle()
    expect(stageScope()).toBe('')
    const first = { title: 'Step 1', text: 'Words of step 1' }
    expect(run().callouts.map((callout) => callout.id)).toEqual(['name', 'plate'])
    await openDiagramOf('agent')
    await settle()
    expect(stageScope()).toBe('agent')
    expect(run().beat).toBe(0)
    expect(run().caption).toEqual(first)
    expect(run().callouts.map((callout) => callout.id)).toEqual(['name'])
    useDoc.getState().exitDiagram()
    await settle()
    expect(run().caption).toEqual(first)
    expect(run().callouts.map((callout) => callout.id)).toEqual(['name', 'plate'])
  })

  it('opens on the diagram of the step in hand: the stage goes there, and the step is told from the first moment', async () => {
    useDoc.getState().setDocument(nested())
    const cam = camera()
    directed()
    const { inside } = walk()
    for (let i = 0; i <= inside; i++) run().stepForward()
    await settle()
    expect(stageScope()).toBe('agent')
    const told = { title: `Step ${inside + 1}`, text: `Words of step ${inside + 1}` }

    // Another view, where a change of view moves no diagram; the person closes the diagram there, and comes back.
    leave()
    useDoc.getState().exitDiagram()
    // The way out of the shape moves the camera by itself.
    nudge(cam, -900)
    await settle()
    expect(stageScope()).toBe('')
    expect(run().beat).toBe(inside)
    expect(run().caption).toBeNull()
    const moved = cam.moves.length

    transition.ms = 300
    directed()
    // The caption is there at once; the stage is on its way there.
    expect(run().caption).toEqual(told)
    expect(stageScope()).toBe('')
    await settle(1000)
    expect(stageScope()).toBe('agent')
    expect(run().beat).toBe(inside)
    expect(run().caption).toEqual(told)
    expect(run().callouts.map((callout) => callout.id)).toEqual(['name', 'plate'])
    // The way into the shape is the stage's own move. The directed camera moves nothing as the view opens: it
    // goes to the next step that comes.
    expect(cam.moves.length).toBe(moved)
    expect(story().angle).not.toBeNull()
    run().stepForward()
    await settle(1000)
    expect(cam.moves.length).toBe(moved + 1)
    expect(cam.pose).toEqual(above(100 * (inside + 2)))
    run().stepBack()
    await settle(1000)

    // On a step of the diagram that is on the stage, and at the start, nothing travels.
    leave()
    run().restart()
    directed()
    await settle(1000)
    expect(stageScope()).toBe('agent')
    expect(run().caption).toEqual({ title: openScenario().name, text: expect.any(String) })
  })
})

describe('parts that arrive with a step', () => {
  it('are the playback’s: the telling never shows or hides a shape, whatever the story does (6.6)', async () => {
    camera()
    // A story that builds the factory up: its second step brings two shapes in.
    const nodes = Object.keys(useDoc.getState().doc.nodes)
    const told = openScenario()
    useDoc.getState().updateScenario(told.id, {
      steps: told.steps.map((step, i) => (i === 1 ? { ...step, shows: [{ node: nodes[0] }, { node: nodes[1] }] } : step)),
    })
    // The person's own choice of what is shown.
    ui().showOnly(nodes.slice(0, 4))
    const shown = ui().shownNodeIds
    const asked: unknown[] = []
    const own = ui().showOnly
    useUI.setState({
      showOnly: (ids, by) => {
        asked.push(ids)
        own(ids, by)
      },
    })
    restores.push(() => useUI.setState({ showOnly: own }))

    directed()
    for (let i = 0; i < 5; i++) run().stepForward()
    await settle()
    toggleRoute()
    useStory.setState({ recording: true })
    useStory.setState({ recording: false })
    run().stepBack()
    run().restart()
    await settle()
    leave()
    expect(asked).toEqual([])
    expect(ui().shownNodeIds).toBe(shown)
    // And the pure half is not asked which shapes a story has reached.
    for (const call of dressed.mock.calls) expect(call[6]).not.toHaveProperty('buildUp')
  })
})

describe('what the view registers', () => {
  it('is the lead, a run the moment it opens, a dock that starts closed, the four things to ask the agent, and no shot (9.10, 5.7, 12.4)', async () => {
    await import('./index')
    const parts = factoryViewParts('story')
    expect(parts.part).toBe('lead')
    expect(parts.needsRun).toBe(true)
    expect(parts.enter).toBe(enter)
    expect(parts.leave).toBe(leave)
    expect(parts.suggestions).toEqual([
      'Tell the story of one request, start to finish',
      'Shorten every caption to one line',
      'Write presenter notes for each step',
      'Add a second way where a check fails',
    ])
    // The storyboard stays, and starts closed at one card's height: Y opens it.
    expect(parts.Dock).toBeTypeOf('function')
    expect(parts.dock).toEqual({ open: false, height: 132 })
    expect(parts.Panel).toBeTypeOf('function')
    expect(parts.Card).toBeTypeOf('function')
    expect(parts.Extras).toBeTypeOf('function')
    expect(parts.hint).toBeTypeOf('function')
    expect(parts).not.toHaveProperty('shot')
  })
})

describe('the same picture', () => {
  const pose = (position: [number, number, number], target: [number, number, number], zoom = 1, projection: CameraPose['projection'] = 'perspective'): CameraPose => ({ position, target, projection, zoom })

  it('is told by where the camera stands and where it looks, not by the point it looks at', () => {
    const a = pose([0, 1000, 1000], [0, 0, 0])
    expect(samePicture(a, a)).toBe(true)
    // The focus slid along the line of sight.
    expect(samePicture(a, pose([0, 1000, 1000], [0, 300, 300]))).toBe(true)
    // Closer (a zoom), to the side (a pan), turned (an orbit).
    expect(samePicture(a, pose([0, 800, 800], [0, 0, 0]))).toBe(false)
    expect(samePicture(a, pose([30, 1000, 1000], [30, 0, 0]))).toBe(false)
    expect(samePicture(a, pose([1000, 1000, 0], [0, 0, 0]))).toBe(false)
    expect(samePicture(a, pose([0, 1000, 1000], [0, 0, 0], 1, 'orthographic'))).toBe(false)
  })

  it('in parallel projection is the same from anywhere along the line of sight, at the same zoom', () => {
    const a = pose([0, 1000, 0], [0, 0, 0], 1, 'orthographic')
    expect(samePicture(a, pose([0, 700, 0], [0, -300, 0], 1, 'orthographic'))).toBe(true)
    expect(samePicture(a, pose([0, 1000, 0], [0, 0, 0], 1.2, 'orthographic'))).toBe(false)
    expect(samePicture(a, pose([5, 1000, 0], [5, 0, 0], 1, 'orthographic'))).toBe(false)
  })
})

describe('where a phase holds the stage', () => {
  afterEach(() => {
    hold(null)
  })

  /** Every shape and connector that the stage was dressed for a step at, as a run names them. */
  const dressedAt = (): string[] =>
    dressed.mock.calls.flatMap(([, , , , , beat]) => (beat === null ? [] : [...beat.nodes, ...beat.edges].map((id) => (beat.scope === '' ? id : `${beat.scope}/${id}`))))

  /** Tells the story of the drawing of two phases step by step, to its last step. */
  function tellToTheEnd(): number {
    enter()
    run().ensure()
    const steps = runBeats().length
    for (let at = 0; at < steps; at++) run().seekBeat(at)
    return steps
  }

  it('with the first phase holding dresses the stage for no step at a shape that the phase lacks, and the step in hand that the chat is told is a step of that telling; with all phases at once a step is at such a shape', () => {
    useDoc.getState().setDocument(twoPhases())
    hold(TODAY)
    const steps = tellToTheEnd()
    expect(steps).toBeGreaterThan(0)
    expect(dressedAt().length).toBeGreaterThan(0)
    expect(dressedAt().filter((id) => LATER.includes(id))).toEqual([])
    expect(inHandSentence(null)).toContain(`Step ${steps} of ${steps}, Step ${steps}: Words of step ${steps}`)

    leave()
    dressed.mockClear()
    hold(null)
    useDoc.getState().setDocument(twoPhases())
    tellToTheEnd()
    expect(dressedAt()).toEqual(expect.arrayContaining(['late']))
  })
})

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { describeView, DID, refusedBecause, workToFollow } from '../api/view'
import { startPresenting } from '../commands/present'
import { registerCommands, unregisterCommands } from '../commands/registry'
import type { CaseSummary } from '../factory/engine'
import { readFactory, readRun, simulate } from '../factory/engine'
import { recordEnd } from '../factory/engine/measures'
import { batchWithInbox, doorway, lineWithReviewer } from '../factory/engine/testcases'
import { factoryDoc, scenario as scenarioOf } from '../factory/engine/testkit'
import { factoryGraph, openScenario, runReader, takeRunOff, useRun } from '../factory/runStore'
import { advancePlayback } from '../factory/stage'
import { chipWords, FREE_THEIR_PLACE_FOR_PEOPLE, workName } from '../factory/words'
import { FLOWS_PLAYED_ALONE, FLOWS_PLAYED_ONCE, LOOPS_PLAYED_ALONE } from '../factory/words/nothingPlays'
import { createLayer } from '../model/defaults'
import { subDiagramsOf } from '../model/diagrams'
import { loadSample } from '../samples'
import type { ArchDocument, CameraPose, Scenario } from '../model/types'
import { bridge } from '../scene/bridge'
import { ARRIVE_MS, noteDocumentChange, resetLiveChanges } from '../scene/liveChanges'
import { useLoopsAlone } from '../sim/loopsPlay'
import { advanceFlow, BASIC_ONLY, endPlayingAlone, flowEngine, syncFlowTopology, useSim, VIDEO_PLAYS_FLOWS, WAVE_BOUND_SECONDS, waveFilmedByClip, waveUnderWay } from '../sim/simStore'
import { docOf } from '../sim/testkit'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { startViewLifecycle } from '../ui/factory/lifecycle'
import { orderCases } from '../ui/factory/observe/reading'
import { calloutsFor } from '../ui/factory/observe/stageLink'
import { registerFactoryView } from '../ui/factory/slots'
import { applyAndTell, applyUiAction, applyUiActions, currentViewState, showDiagram } from './uiActions'

/**
 * The two actions of the AI factory interface applied in a tab (docs/design/ai-factory-spec.md, 12.3), on the
 * real stores, with runs the product's engine makes of its own fixtures: each field that is applied is read
 * back from the stores and from what the tab then reports.
 */

/** "A line with a reviewer", with "Merged" on a hidden layer, and two scenarios: one with a lead and a load, one with a lead alone. */
function reference(): ArchDocument {
  const spec = lineWithReviewer()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  const delivery = { ...createLayer('Delivery', 1, 'l_delivery'), visible: false }
  doc.layers.push(delivery)
  doc.nodes.merged.layerId = delivery.id
  const close: Scenario = scenarioOf({
    id: 's_close',
    name: 'Month-end close',
    starts: [{ at: { node: 'tickets' }, when: 0, count: 6, label: 'Acme, March close' }],
    whatIfs: [
      { id: 'w_second', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
      { id: 'w_slow', name: 'A slow model', changes: [{ target: { node: 'model' }, set: { takes: 60 } }] },
    ],
  })
  const one: Scenario = scenarioOf({ id: 's_one', name: 'One ticket' })
  doc.factory = { scenarios: [close, one], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

const startUi = useUI.getState()
const startRun = useRun.getState()
const startDoc = useDoc.getState()
const undo: Array<() => void> = []
let presented = 0
let picked: string[] = []
let fits: unknown[] = []

const run = () => useRun.getState()
const ui = () => useUI.getState()
const said = (): string[] => ui().toasts.map((toast) => toast.message)
const cases = (): readonly CaseSummary[] => runReader()?.cases() ?? []
/** What the strip's chip is written from, as the shell hands it over (2.5), but for the moment it is drawn at. */
const chip = () => ({ run: run().run, status: run().status, graph: factoryGraph(), scenario: openScenario(), part: run().part, advice: run().advice, whatIf: null, alone: run().alone, lastChange: run().lastChange })
const took = (one: CaseSummary): number => (one.ended ?? run().run!.ended) - one.born

/** How far a fit of the stand-in camera moves it, and how many frames it takes. */
const FIT = { by: 600, frames: 8 }

/**
 * A stage with a camera, as far as the camera's hold needs one (6.7): a fit eases the camera to its place over a
 * few frames, as the rig's does; a pose that is handed to it ends a fit in the air; and every frame the stage's
 * own driver looks at the camera (`advancePlayback`, which the scene calls from its one `useFrame`).
 * `downBeforeFit` says, for each fit, whether a frame had found the hold put down since the fit before it.
 */
function cameraOnStage(): { pose: () => CameraPose; drawn: (count: number) => Promise<void>; downBeforeFit: boolean[] } {
  let pose: CameraPose = { position: [0, 1000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }
  let percent = 100
  let flight: { x: number; percent: number; left: number } | null = null
  let down = false
  let count = 0
  const downBeforeFit: boolean[] = []
  bridge.camera = {
    getPose: () => pose,
    setPose: async (next: CameraPose) => {
      pose = next
      flight = null
    },
    getZoomPercent: () => percent,
    fit: (what: unknown) => {
      fits.push(what)
      downBeforeFit.push(down)
      down = false
      flight = { x: pose.target[0] + FIT.by, percent: percent * 2, left: FIT.frames }
    },
  } as unknown as CameraApi
  const frame = (): void => {
    if (flight) {
      const by = (flight.x - pose.target[0]) / flight.left
      pose = { ...pose, position: [pose.position[0] + by, pose.position[1], pose.position[2]], target: [pose.target[0] + by, pose.target[1], pose.target[2]] }
      percent += (flight.percent - percent) / flight.left
      flight.left -= 1
      if (flight.left === 0) flight = null
    }
    if (!run().cameraHeld) down = true
    advancePlayback(1 / 60, true)
    count += 1
  }
  let handle = requestAnimationFrame(function loop() {
    frame()
    handle = requestAnimationFrame(loop)
  })
  undo.push(() => cancelAnimationFrame(handle))
  const drawn = async (more: number): Promise<void> => {
    const until = count + more
    for (let i = 0; i < 2000 && count < until; i++) await new Promise((resolve) => setTimeout(resolve, 5))
    expect(count).toBeGreaterThanOrEqual(until)
  }
  return { pose: () => pose, drawn, downBeforeFit }
}

/** Resolves when the run on the stage is whole: another part and another what-if are worked out a moment after they are asked for (5.5). */
async function ready(): Promise<void> {
  for (let i = 0; i < 400 && run().status !== 'ready'; i++) await new Promise((resolve) => setTimeout(resolve, 10))
  expect(run().status).toBe('ready')
}

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, shownBy: null, presenting: false, showUI: true })
  useDoc.getState().setDocument(reference())
  // As Build has it when it opens: the lead.
  useRun.setState({ part: 'lead' })
  presented = 0
  picked = []
  fits = []
  // The two commands an action runs, as the app has them: presenting through its one way in (src/commands/present.ts),
  // and Observe's own "Pick the first row at the selected shape", here a witness of when it is run and on what.
  registerCommands([
    {
      id: 'factory.present',
      title: 'Present',
      group: 'Factory',
      enabled: () => ui().appMode === 'factory',
      run: () => {
        presented += 1
        if (ui().presenting) ui().setPresenting(false)
        else startPresenting()
      },
    },
    { id: 'observe.pick.selected', title: 'Pick the first row at the selected shape', group: 'Factory', run: () => void picked.push(ui().selection.nodeIds.join(',')) },
  ])
  undo.push(() => unregisterCommands(['factory.present', 'observe.pick.selected']))
  bridge.camera = { fit: (what: unknown) => void fits.push(what) } as unknown as CameraApi
  undo.push(() => {
    bridge.camera = null
  })
})

afterEach(() => {
  for (const back of undo.splice(0).reverse()) back()
  useUI.setState(startUi, true)
  useRun.setState(startRun, true)
  useDoc.setState(startDoc, true)
})

describe('the part of the scenario on the stage', () => {
  it('is put on, and is what the tab then reports', async () => {
    expect(await applyUiAction({ type: 'factory', part: 'load' })).toBe(true)
    expect(run().part).toBe('load')
    expect(currentViewState().part).toBe('load')
    await applyUiAction({ type: 'factory', part: 'lead' })
    expect(run().part).toBe('lead')
    expect(currentViewState().part).toBe('lead')
    // with a run on the stage, the run is worked out again as that part: six pieces of work, or the lead alone
    run().ensure()
    expect(run().run?.totals.started).toBe(1)
    await applyUiAction({ type: 'factory', part: 'load' })
    expect(run().part).toBe('load')
    await ready()
    expect(run().run?.part).toBe('load')
    expect(run().run?.totals.started).toBe(6)
    expect(describeView(currentViewState(), useDoc.getState().doc)).toContain('Part on the stage: the load of "Month-end close", with no what-if')
  })

  it('is asked last: `load` in Simulate and `lead` in Build as the views have it, and the other way round when the action says so', async () => {
    // The views say what they play when they open (2.3); the lifecycle hands it to the store.
    undo.push(registerFactoryView('build', { part: 'lead' }), registerFactoryView('simulate', { part: 'load', needsRun: true }), registerFactoryView('observe', { part: 'keep', needsRun: true }))
    undo.push(startViewLifecycle())
    await applyUiAction({ type: 'factory', view: 'simulate' })
    expect(run().part).toBe('load')
    await applyUiAction({ type: 'factory', view: 'build' })
    expect(run().part).toBe('lead')
    await applyUiAction({ type: 'factory', view: 'simulate', part: 'load' })
    expect([ui().factoryView, run().part]).toEqual(['simulate', 'load'])
    await applyUiAction({ type: 'factory', view: 'build', part: 'lead' })
    expect([ui().factoryView, run().part]).toEqual(['build', 'lead'])
    // what the action asks for wins over what the view opens with
    await applyUiAction({ type: 'factory', view: 'simulate', part: 'lead' })
    expect([ui().factoryView, run().part]).toEqual(['simulate', 'lead'])
    await applyUiAction({ type: 'factory', view: 'build', part: 'load' })
    expect([ui().factoryView, run().part]).toEqual(['build', 'load'])
  })

  it('is not put on as a load the scenario in hand does not have', async () => {
    await applyUiAction({ type: 'factory', scenario: 'One ticket', part: 'load' })
    expect(ui().scenarioId).toBe('s_one')
    expect(run().part).toBe('lead')
    await applyUiAction({ type: 'factory', scenario: 'Month-end close', part: 'load' })
    expect(run().part).toBe('load')
  })
})

describe('the what-if on the stage', () => {
  it('is put on by its id or its name, reported by its name, and taken off with null', async () => {
    await applyUiAction({ type: 'factory', whatIf: 'w_second' })
    expect(run().whatIf).toBe('w_second')
    expect(currentViewState().whatIf).toBe('A second reviewer')
    expect(describeView(currentViewState(), useDoc.getState().doc)).toContain('with the what-if "A second reviewer"')
    await applyUiAction({ type: 'factory', whatIf: ' a slow MODEL ' })
    expect(run().whatIf).toBe('w_slow')
    await applyUiAction({ type: 'factory', whatIf: null })
    expect(run().whatIf).toBeNull()
    expect(currentViewState().whatIf).toBeNull()
  })

  it('is put on by a name the app gave it before, however it is typed (an action sent by hand)', async () => {
    useDoc.getState().setWhatIf('s_close', { id: 'w_people', name: FREE_THEIR_PLACE_FOR_PEOPLE, changes: [] })
    await applyUiAction({ type: 'factory', whatIf: '  LET go while   waiting for people ' })
    expect(run().whatIf).toBe('w_people')
    expect(currentViewState().whatIf).toBe(FREE_THEIR_PLACE_FOR_PEOPLE)
  })

  it('changes the run that is on the stage: a second reviewer gets more done in the same time', async () => {
    await applyUiAction({ type: 'factory', part: 'load' })
    run().ensure()
    await ready()
    const before = run().run!
    await applyUiAction({ type: 'factory', whatIf: 'A second reviewer' })
    expect(run().whatIf).toBe('w_second')
    await ready()
    expect(run().run).not.toBe(before)
    expect(run().run!.ended).toBeLessThan(before.ended)
  })

  it('stays as it is for a what-if the scenario in hand does not have', async () => {
    await applyUiAction({ type: 'factory', whatIf: 'w_second' })
    await applyUiAction({ type: 'factory', whatIf: 'w_gone' })
    expect(run().whatIf).toBe('w_second')
    // another scenario in hand has none of them: with the scenario and the what-if in one action, the what-if is looked for there
    await applyUiAction({ type: 'factory', scenario: 's_one', whatIf: 'w_second' })
    expect(ui().scenarioId).toBe('s_one')
    expect(run().whatIf).toBeNull()
  })
})

describe('presenting', () => {
  it('starts through the command, once: a second `present: true` changes nothing', async () => {
    await applyUiAction({ type: 'factory', present: true })
    expect([presented, ui().presenting, ui().showUI]).toEqual([1, true, false])
    expect(currentViewState().presenting).toBe(true)
    await applyUiAction({ type: 'factory', present: true })
    expect([presented, ui().presenting, ui().showUI]).toEqual([1, true, false])
    expect(describeView(currentViewState(), useDoc.getState().doc)).toContain('the Build view, presenting')
  })

  it('ends through the command, and `present: false` while not presenting runs nothing', async () => {
    await applyUiAction({ type: 'factory', present: false })
    expect(presented).toBe(0)
    await applyUiAction({ type: 'factory', present: true })
    await applyUiAction({ type: 'factory', present: false })
    expect([presented, ui().presenting, ui().showUI]).toEqual([2, false, true])
    expect(currentViewState().presenting).toBe(false)
  })

  it('does not start in Basic, where the command is unavailable; with `mode: factory` in the same action it does', async () => {
    useUI.setState({ appMode: 'basic' })
    await applyUiAction({ type: 'factory', present: true })
    expect([presented, ui().presenting]).toEqual([0, false])
    await applyUiAction({ type: 'factory', mode: 'factory', present: true })
    expect([presented, ui().presenting]).toEqual([1, true])
  })
})

describe('playback in the views that wait for the first press of Play, and in Story', () => {
  /** Build and Phases wait for the first press of Play; Story shows a run as it opens. */
  const withViews = async (): Promise<void> => {
    undo.push(registerFactoryView('build', { part: 'lead' }), registerFactoryView('phases', { part: 'lead' }), registerFactoryView('story', { part: 'lead', needsRun: true }), startViewLifecycle())
    await Promise.resolve()
  }

  it.each([{ do: 'play' }, { do: 'step' }, { do: 'back' }, { do: 'seek', beat: 1 }, { do: 'seek', time: 5 }, { do: 'pause', follow: 'lead' }])('$do starts something in Build and in Phases, and the answer says no sentence', async (asked) => {
    await withViews()
    for (const view of ['build', 'phases'] as const) {
      takeRunOff()
      ui().setFactoryView(view)
      await Promise.resolve()
      const [told] = await applyAndTell([{ type: 'playback', ...asked }])
      expect([view, told, run().run !== null]).toEqual([view, { understood: true, did: DID.done }, true])
    }
  })

  it('pause and restart, which make no run, answer as on every drawing', async () => {
    await withViews()
    expect(await applyAndTell([{ type: 'playback', do: 'pause' }, { type: 'playback', do: 'restart' }])).toEqual([{ understood: true, did: DID.done }, { understood: true, did: DID.done }])
    expect(run().run).toBeNull()
  })

  it('steps in Story where the same call opens it: the view shows a run as it opens', async () => {
    await withViews()
    const told = await applyAndTell([{ type: 'factory', view: 'story' }, { type: 'playback', do: 'step' }])
    expect(told.map((one) => one.did)).toEqual([DID.done, DID.done])
    expect([run().run !== null, run().beat]).toEqual([true, 0])
  })
})

describe('playback where no piece of work would take a step', () => {
  /** A box that uses a database: a resource in use hands no work on, and data flows along it. */
  const boxUsesDatabase = (): void => {
    const doc = docOf(
      [
        { id: 'box', label: 'Box', sim: { rate: 4 } },
        { id: 'data', x: 240, label: 'Database' },
      ],
      [{ id: 'uses', source: 'box', target: 'data' }],
    )
    doc.edges.uses.factory = { role: 'uses' }
    useDoc.getState().setDocument(doc)
  }
  /** Two shapes that nothing connects, with a loop from one to the other where asked. */
  const twoShapes = (loop: 'with a loop' | 'with no loop'): void => {
    useDoc.getState().setDocument(factoryDoc([{ id: 'a' }, { id: 'b' }], []))
    if (loop === 'with a loop') useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
  }
  const alone = () => useLoopsAlone.getState()
  const play = async () => (await applyAndTell([{ type: 'playback', do: 'play' }]))[0]
  /** What the tab then reports of what plays. */
  const reports = () => {
    const { playing, run: onStage, flow } = currentViewState()
    return { playing, run: onStage.status, flow: flow?.state }
  }

  beforeEach(() => {
    undo.push(() => void endPlayingAlone())
  })

  /** The frames of the stage, a thirtieth of a second each. */
  const frames = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 30); i++) advanceFlow(1 / 30, true)
  }
  const dots = () => flowEngine.packets.map(({ edgeId, t }) => ({ edgeId, t }))

  it('`play` makes no run where a connector carries data: the flows play alone as one wave, the answer says in one sentence after its word that they play once and end by themselves, and the tab reports no run and the data flow playing', async () => {
    boxUsesDatabase()
    expect(await play()).toEqual({ understood: true, did: `${DID.done}; ${FLOWS_PLAYED_ONCE}` })
    expect([alone(), run().run, reports()]).toEqual([{ playing: true, flows: true }, null, { playing: false, run: 'none', flow: 'playing' }])
    // Asked again while the wave is on its way: the same answer, and the wave goes on from where it is.
    frames(0.2)
    const onItsWay = dots()
    expect(onItsWay.length).toBe(1)
    expect((await play()).did).toBe(`${DID.done}; ${FLOWS_PLAYED_ONCE}`)
    expect([alone().flows, run().run, dots()]).toEqual([true, null, onItsWay])
  })

  it('once the wave has ended by itself the tab reports nothing playing and no data flow, `pause` changes nothing, and `play` sends the wave again with the same answer', async () => {
    boxUsesDatabase()
    syncFlowTopology()
    const kept = flowEngine.snapshot()
    await play()
    frames(0.2)
    const onItsWay = dots()
    frames(WAVE_BOUND_SECONDS / 2)
    expect([alone(), useSim.getState().playing, reports(), flowEngine.snapshot()]).toEqual([{ playing: false, flows: false }, false, { playing: false, run: 'none', flow: undefined }, kept])
    expect(await applyAndTell([{ type: 'playback', do: 'pause' }])).toEqual([{ understood: true, did: DID.done }])
    expect([alone(), run().run, flowEngine.snapshot()]).toEqual([{ playing: false, flows: false }, null, kept])
    expect((await play()).did).toBe(`${DID.done}; ${FLOWS_PLAYED_ONCE}`)
    frames(0.2)
    expect([alone(), reports().flow, dots()]).toEqual([{ playing: true, flows: true }, 'playing', onItsWay])
  })

  it('`play` asked while a connector between two shapes that stay out of a run still draws itself in sends no dot and says of none that it played: a run with no step is made, as before the connector came; asked once the connector stands, the wave is sent and the answer says so', async () => {
    const CAME = 40_000
    const now = vi.spyOn(performance, 'now').mockReturnValue(CAME)
    onTestFinished(() => {
      now.mockRestore()
      resetLiveChanges()
    })
    useDoc.getState().setDocument(docOf([{ id: 'kiln', concept: 'threat-process' }, { id: 'shelf', x: 240, concept: 'threat-data-store' }]))
    const before = useDoc.getState().doc
    useDoc.getState().addEdge({ source: 'kiln', target: 'shelf' })
    noteDocumentChange(before, useDoc.getState().doc, { now: CAME, animate: true })
    now.mockReturnValue(CAME + ARRIVE_MS / 2)
    expect(await play()).toEqual({ understood: true, did: DID.done })
    frames(0.2)
    expect([alone(), run().run?.items.length, dots()]).toEqual([{ playing: false, flows: false }, 0, []])
    now.mockReturnValue(CAME + ARRIVE_MS + 1)
    expect((await play()).did).toBe(`${DID.done}; ${FLOWS_PLAYED_ONCE}`)
    frames(0.2)
    expect([alone(), dots().length]).toEqual([{ playing: true, flows: true }, 1])
  })

  it('`play` sends the wave again beside loops that travel on since it ended, and says so of the flows', async () => {
    boxUsesDatabase()
    useDoc.getState().addHomeLoop({ home: 'box', end: 'data' })
    expect((await play()).did).toBe(`${DID.done}; ${FLOWS_PLAYED_ONCE}`)
    frames(WAVE_BOUND_SECONDS / 2)
    expect([alone(), reports().flow]).toEqual([{ playing: true, flows: false }, undefined])
    expect((await play()).did).toBe(`${DID.done}; ${FLOWS_PLAYED_ONCE}`)
    frames(0.2)
    expect([alone(), reports().flow, dots().length]).toEqual([{ playing: true, flows: true }, 'playing', 1])
  })

  it('`play` says of a drawing in which a band of a Sankey plays that its flows play, with no word of an end: they play on past the bound of a wave', async () => {
    const doc = loadSample('household-budget') as ArchDocument
    for (const edge of Object.values(doc.edges)) edge.factory = { role: 'uses' }
    useDoc.getState().setDocument(doc)
    expect(await play()).toEqual({ understood: true, did: `${DID.done}; ${FLOWS_PLAYED_ALONE}` })
    frames(WAVE_BOUND_SECONDS + 1)
    expect([alone(), reports().flow, dots().length > 3]).toEqual([{ playing: true, flows: true }, 'playing', true])
    expect((await play()).did).toBe(`${DID.done}; ${FLOWS_PLAYED_ALONE}`)
  })

  it('`play` plays the loops alone where they are all that would travel, and says so of the loops', async () => {
    twoShapes('with a loop')
    expect(await play()).toEqual({ understood: true, did: `${DID.done}; ${LOOPS_PLAYED_ALONE}` })
    expect([alone(), run().run, reports()]).toEqual([{ playing: true, flows: false }, null, { playing: false, run: 'none', flow: undefined }])
  })

  it.each(['pause', 'restart'] as const)('`%s` ends what plays alone, answers as on every drawing and makes no run; the run that Basic keeps is as it was', async (verb) => {
    boxUsesDatabase()
    // As Basic keeps it once the stage has read the drawing: its graph, and no dot sent yet.
    syncFlowTopology()
    const kept = flowEngine.snapshot()
    await play()
    expect(await applyAndTell([{ type: 'playback', do: verb }])).toEqual([{ understood: true, did: DID.done }])
    expect([alone(), useSim.getState().playing, run().run, reports().flow, flowEngine.snapshot()]).toEqual([{ playing: false, flows: false }, false, null, undefined, kept])
  })

  it('`pause` while a clip films the wave is refused with the sentence that the video plays the flows, and ends nothing: the wave goes on as it was; once the clip is made a pause ends it as always', async () => {
    boxUsesDatabase()
    await play()
    const made = waveFilmedByClip()
    undo.push(made)
    frames(0.2)
    const onTheirWay = dots()
    const pause = async () => (await applyAndTell([{ type: 'playback', do: 'pause', pick: 'Database' }]))[0]
    expect(await pause()).toEqual({ understood: true, did: refusedBecause(VIDEO_PLAYS_FLOWS) })
    expect([alone(), waveUnderWay(), dots(), reports().flow, ui().selection.nodeIds]).toEqual([{ playing: true, flows: true }, true, onTheirWay, 'playing', []])
    made()
    expect((await pause()).did).toBe(DID.done)
    expect([alone(), waveUnderWay(), reports().flow]).toEqual([{ playing: false, flows: false }, false, undefined])
  })

  it('`pause` while a clip films the wave pauses as always where the clip would send no wave again: in a tab whose run has the stage, and with a piece of work to follow, which makes one', async () => {
    boxUsesDatabase()
    await play()
    undo.push(waveFilmedByClip())
    expect((await applyAndTell([{ type: 'playback', do: 'pause', follow: 'lead' }]))[0].did).toBe(DID.done)
    expect([alone(), run().run !== null]).toEqual([{ playing: false, flows: false }, true])
    expect((await applyAndTell([{ type: 'playback', do: 'pause' }]))[0].did).toBe(DID.done)
  })

  it('`play` plays a run as before where nothing would move alone, where the action names a step, a moment or a piece of work, and where a run is on the stage', async () => {
    twoShapes('with no loop')
    expect(await play()).toEqual({ understood: true, did: DID.done })
    expect([alone().playing, run().run !== null]).toEqual([false, true])
    for (const asked of [{ beat: 0 }, { time: 1 }, { follow: 'lead' }] as const) {
      takeRunOff()
      boxUsesDatabase()
      expect((await applyAndTell([{ type: 'playback', do: 'play', ...asked }]))[0], JSON.stringify(asked)).toEqual({ understood: true, did: DID.done })
      expect([alone().playing, run().run !== null], JSON.stringify(asked)).toEqual([false, true])
    }
    takeRunOff()
    boxUsesDatabase()
    await applyAndTell([{ type: 'playback', do: 'step' }])
    expect(await play()).toEqual({ understood: true, did: DID.done })
    expect([alone().playing, run().playing]).toEqual([false, true])
  })

  it('a run that an action asks for while the flows play alone takes the stage: the dots leave', async () => {
    boxUsesDatabase()
    await play()
    expect((await applyAndTell([{ type: 'playback', do: 'step' }]))[0].did).toBe(DID.done)
    expect([alone().flows, run().run !== null, reports().flow]).toEqual([false, true, undefined])
  })

  it('`play` makes the run once a piece of work would take a step, also where the flows play alone since before the drawing changed: it answers its plain word, the run plays and the dots leave', async () => {
    boxUsesDatabase()
    await play()
    useDoc.getState().apply((draft) => {
      draft.edges.uses.factory = { role: 'flow' }
    })
    expect(await play()).toEqual({ understood: true, did: DID.done })
    expect([alone(), run().run !== null, run().playing, reports().flow]).toEqual([{ playing: false, flows: false }, true, true, undefined])
  })

  it('`play` says nothing of flows once the one connector that carried data is gone: what played alone has ended, the tab reports no data flow, and the action answers its plain word', async () => {
    boxUsesDatabase()
    await play()
    useDoc.getState().apply((draft) => {
      delete draft.edges.uses
    })
    expect([alone(), useSim.getState().playing, reports().flow]).toEqual([{ playing: false, flows: false }, false, undefined])
    expect((await play()).did).toBe(DID.done)
    expect(alone()).toEqual({ playing: false, flows: false })
  })

  it('a `flow` action is refused in AI factory with the sentence of Basic while the flows play alone too, whatever its verb, and they play on', async () => {
    boxUsesDatabase()
    await play()
    const refused = { understood: true, did: refusedBecause(BASIC_ONLY) }
    expect(await applyAndTell([{ type: 'flow', do: 'pause' }, { type: 'flow', do: 'stop' }, { type: 'flow', do: 'play' }, { type: 'flow', only: ['Box'] }])).toEqual([refused, refused, refused, refused])
    expect([alone(), useSim.getState().playing]).toEqual([{ playing: true, flows: true }, true])
  })
})

describe('the piece of work that is followed', () => {
  it('is the lead for `lead`, with the camera: the run is made first when there is none', async () => {
    expect(run().run).toBeNull()
    expect(await applyUiAction({ type: 'playback', do: 'pause', follow: 'lead' })).toBe(true)
    expect(run().run).not.toBeNull()
    const lead = cases().find((one) => one.lead)!
    expect(lead.name).toBe('Acme, March close')
    expect(run().followCase).toBe(lead.case)
    expect(run().cameraHeld).toBe(true)
    expect(currentViewState().following).toBe('Acme, March close')
    expect(describeView(currentViewState(), useDoc.getState().doc)).toContain('Following: "Acme, March close"')
  })

  it('is the lead for `first`, the name it had before', async () => {
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'first' })
    expect(run().followCase).toBe(cases().find((one) => one.lead)!.case)
  })

  it('is the piece of work with that number, by the number in its name; one that is not there leaves what is followed', async () => {
    await applyUiAction({ type: 'factory', part: 'load' })
    await applyUiAction({ type: 'playback', do: 'pause', follow: 3 })
    const third = cases()[2]
    expect(third.number).toBe(3)
    expect(run().followCase).toBe(third.case)
    expect(currentViewState().following).toBe(workName(useDoc.getState().doc, run().run!, third.case))
    expect(currentViewState().following).toMatch(/ 3$/)
    await applyUiAction({ type: 'playback', do: 'pause', follow: 99 })
    expect(run().followCase).toBe(third.case)
    // a number as an older client could send it by hand, 0, names nothing now
    await applyUiAction({ type: 'playback', do: 'pause', follow: 0 })
    expect(run().followCase).toBe(third.case)
  })

  it('is the first by an order of the list for `slowest`, `costliest` and `failed`', async () => {
    await applyUiAction({ type: 'factory', part: 'load' })
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'slowest' })
    const all = cases()
    expect(all.length).toBe(6)
    const slowest = all.find((one) => one.case === run().followCase)!
    expect(took(slowest)).toBe(Math.max(...all.map(took)))
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'costliest' })
    expect(all.find((one) => one.case === run().followCase)!.cost).toBe(Math.max(...all.map((one) => one.cost)))
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'failed' })
    expect(run().followCase).toBe(workToFollow(all, 'failed', run().run!.ended)!.case)
  })

  it('waits for a run that is being worked out again before it says which piece of work that is', async () => {
    await applyUiAction({ type: 'factory', part: 'load' })
    run().ensure()
    await ready()
    const before = run().run
    // An edit makes the run old; it is worked out again a moment later (5.5).
    useDoc.getState().updateNode('reviewer', { factory: { takes: 3000 } })
    expect(run().status).toBe('old')
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'slowest' })
    expect(run().status).toBe('ready')
    expect(run().run).not.toBe(before)
    const all = cases()
    expect(took(all.find((one) => one.case === run().followCase)!)).toBe(Math.max(...all.map(took)))
  })

  it('is found in the run of the part and the what-if the actions before it asked for, not in the run that was there', async () => {
    run().ensure()
    await ready()
    // The lead alone is on the stage: one piece of work. The load has six, and the third is asked for.
    expect(cases().length).toBe(1)
    await applyUiAction({ type: 'factory', part: 'load', whatIf: 'A second reviewer' })
    await applyUiAction({ type: 'playback', do: 'pause', follow: 3 })
    expect(run().status).toBe('ready')
    expect(run().run?.part).toBe('load')
    expect(cases().length).toBe(6)
    expect(run().followCase).toBe(cases()[2].case)
    // and the lead of the load is the piece of work the reader marks in that run
    await applyUiAction({ type: 'factory', part: 'lead' })
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'lead' })
    expect(run().run?.part).toBe('lead')
    expect(run().followCase).toBe(cases().find((one) => one.lead)!.case)
    expect(currentViewState().following).toBe('Acme, March close')
  })

  it('is the piece of work Observe lists first in that order (11.3), on a run where work failed, was dropped, was done and is still open', () => {
    // "A batch with a call into an inbox": two mails in five are dropped, one answer in ten is "rejected" with no way on.
    const spec = batchWithInbox()
    const graph = readFactory(factoryDoc(spec.shapes, spec.connectors))
    // Cut off after three hours, so that some of it is still open at the end of the record.
    const record = simulate(graph, scenarioOf({ id: 's_mail', name: 'A morning of mail', load: 'stream', clock: { lasts: 3 * 3600 } }), { part: 'load' })
    const all = readRun(record, graph).cases()
    const end = recordEnd(record)
    expect([...new Set(all.map((one) => one.fate))].sort()).toEqual(['done', 'dropped', 'failed', 'open'])
    // One rule in two places: the server cannot import a view, so `workToFollow` says the orders again; this holds them equal.
    const firsts = (['slowest', 'costliest', 'failures'] as const).map((order) => orderCases(all, order, end)[0])
    expect(workToFollow(all, 'slowest', end)).toBe(firsts[0])
    expect(workToFollow(all, 'costliest', end)).toBe(firsts[1])
    expect(workToFollow(all, 'failed', end)).toBe(firsts[2])
    // and they are three different pieces of work here, so no order stands in for another
    expect(firsts[2].fate).toBe('failed')
    expect(new Set(firsts.map((one) => one.case)).size).toBe(3)
  })

  it('follows nothing in Basic, where there is no run to play', async () => {
    useUI.setState({ appMode: 'basic' })
    expect(await applyUiAction({ type: 'playback', do: 'pause', follow: 'lead', pick: 'Reviewer' })).toBe(true)
    expect(run().run).toBeNull()
    expect(run().followCase).toBeNull()
    expect(ui().selection.nodeIds).toEqual([])
  })
})

describe('a shape that is picked', () => {
  it('is selected and framed, by its id or by what is written on it', async () => {
    expect(await applyUiAction({ type: 'playback', do: 'pause', pick: 'reviewer' })).toBe(true)
    expect(ui().selection.nodeIds).toEqual(['reviewer'])
    expect(fits).toEqual([['reviewer']])
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Coding  agent' })
    expect(ui().selection.nodeIds).toEqual(['agent'])
    expect(fits).toEqual([['reviewer'], ['agent']])
    expect(currentViewState().selection.shapes).toEqual(['agent'])
    // a shape that is not in the document is ignored
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Nobody' })
    expect(ui().selection.nodeIds).toEqual(['agent'])
    // in Build no row is picked: that is Observe's
    expect(picked).toEqual([])
  })

  it('is what the camera frames: a camera held on the piece of work that is followed is let go', async () => {
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'lead' })
    expect(run().cameraHeld).toBe(true)
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    expect(run().cameraHeld).toBe(false)
    expect(fits).toEqual([['reviewer']])
    // the piece of work is still the one in hand
    expect(run().followCase).toBe(cases().find((one) => one.lead)!.case)
  })

  it('has its layer shown, and joins what "show only" shows without taking the set from whoever holds it', async () => {
    const hidden = (): boolean => useDoc.getState().doc.layers.find((layer) => layer.id === 'l_delivery')!.visible === false
    expect(hidden()).toBe(true)
    ui().showOnly(['tickets', 'agent'], 'story')
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Merged' })
    expect(hidden()).toBe(false)
    expect(ui().shownNodeIds).toEqual(['tickets', 'agent', 'merged'])
    expect(ui().shownBy).toBe('story')
    expect(ui().selection.nodeIds).toEqual(['merged'])
  })

  it('has its first row picked in Observe, by that view’s own command, once the shape is selected', async () => {
    await applyUiAction({ type: 'factory', view: 'observe' })
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'lead', pick: 'Reviewer' })
    expect(picked).toEqual(['reviewer'])
    // with a shape picked the camera frames the shape: it is not held on the piece of work
    expect(run().followCase).toBe(cases().find((one) => one.lead)!.case)
    expect(run().cameraHeld).toBe(false)
    expect(fits).toEqual([['reviewer']])
  })

  it('is not left selected while the tab is presenting, so that the keys go on stepping the telling (2.8)', async () => {
    // As the view tool sends it: presenting first, then the shape.
    await applyUiAction({ type: 'factory', view: 'observe', present: true })
    expect(ui().presenting).toBe(true)
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    // it is framed, and Observe picked its row while it was selected
    expect(fits).toEqual([['reviewer']])
    expect(picked).toEqual(['reviewer'])
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(currentViewState().selection.shapes).toEqual([])
    // and the camera's hold, which presenting turned on, is kept: the next step of the telling takes the camera back (lead-addenda 31 d)
    expect(run().cameraHeld).toBe(true)
    // also when a piece of work is followed in the same action
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'lead', pick: 'Coding agent' })
    expect(run().followCase).toBe(cases().find((one) => one.lead)!.case)
    expect(fits).toEqual([['reviewer'], ['agent']])
    expect([run().cameraHeld, ui().selection.nodeIds]).toEqual([true, []])
    // once presenting is over a pick selects again, and lets a held camera go
    await applyUiAction({ type: 'factory', present: false })
    run().holdCamera(true)
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    expect(ui().selection.nodeIds).toEqual(['reviewer'])
    expect(run().cameraHeld).toBe(false)
  })

  it('keeps the camera’s hold on a stage that draws, while the tab is presenting: the pick’s frame is the hold’s own move, and the next step is followed (lead-addenda 31 d)', async () => {
    expect(typeof requestAnimationFrame).toBe('function')
    const stage = cameraOnStage()
    await applyUiAction({ type: 'factory', present: true })
    await ready()
    await stage.drawn(6)
    expect([ui().presenting, run().cameraHeld]).toEqual([true, true])
    // The control: under a hold that has found the camera at rest, a camera that moves is a person's, and the hold lets go (6.7).
    bridge.camera!.fit(['tickets'], { animate: true })
    await stage.drawn(FIT.frames + 4)
    expect(run().cameraHeld).toBe(false)
    run().holdCamera(true)
    await stage.drawn(6)
    expect(run().cameraHeld).toBe(true)

    // A pick, long after presenting began: the shape is framed, and the hold is still on when the camera rests.
    const from = stage.pose().target[0]
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    await stage.drawn(FIT.frames + 6)
    expect(fits.at(-1)).toEqual(['reviewer'])
    expect(stage.pose().target[0]).toBeCloseTo(from + FIT.by, 6)
    expect([run().cameraHeld, ui().selection.nodeIds]).toEqual([true, []])
    // The stage's driver found the hold put down before the camera moved: that is what drops the camera move of
    // a step that began with the same action, which would otherwise be made over the pick's frame.
    expect(stage.downBeforeFit.at(-1)).toBe(true)

    // A step and a pick in one action: the same, and the playhead is at the step.
    await applyUiAction({ type: 'playback', do: 'seek', beat: 1, pick: 'Coding agent' })
    await stage.drawn(FIT.frames + 6)
    expect(fits.at(-1)).toEqual(['agent'])
    expect(stage.pose().target[0]).toBeCloseTo(from + 2 * FIT.by, 6)
    expect([run().beat, run().cameraHeld, stage.downBeforeFit.at(-1)]).toEqual([1, true, true])
    // The presenter's own next step finds the hold there to follow it.
    run().stepForward()
    await stage.drawn(6)
    expect([run().beat, run().cameraHeld]).toEqual([2, true])

    // A presenter who took the camera (a pan, a zoom) has it: a pick then frames the shape and takes no hold.
    run().holdCamera(false)
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    await stage.drawn(FIT.frames + 4)
    expect([fits.at(-1), run().cameraHeld]).toEqual([['reviewer'], false])
  })

  it('stays framed beside a piece of work that is followed in time, while the tab is presenting: the hold is taken up again at the presenter’s next step (lead-addenda 31 d)', async () => {
    const stage = cameraOnStage()
    // A view that moves in time, its load, and one piece of work followed with the camera at a moment it is on the stage.
    await applyUiAction({ type: 'factory', view: 'simulate', part: 'load', present: true })
    await ready()
    await applyUiAction({ type: 'playback', do: 'pause', follow: 3 })
    const third = cases()[2]
    const middle = (third.born + (third.ended ?? run().run!.ended)) / 2
    await applyUiAction({ type: 'playback', do: 'seek', time: middle })
    // The hold brings the camera to that piece of work, and rests there.
    await stage.drawn(150)
    expect([ui().presenting, run().motion, run().playing, run().followCase, run().cameraHeld]).toEqual([true, 'time', false, third.case, true])
    const onWork = stage.pose().target[0]
    await stage.drawn(10)
    expect(stage.pose().target[0]).toBe(onWork)

    // A pick alone, with no moment: the shape is framed, and the frame stands. A camera held on the work would be
    // back on it before the fit was over.
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    await stage.drawn(FIT.frames + 40)
    expect(fits.at(-1)).toEqual(['reviewer'])
    expect(stage.pose().target[0]).toBeCloseTo(onWork + FIT.by, 6)
    expect([run().followCase, ui().selection.nodeIds, stage.downBeforeFit.at(-1)]).toEqual([third.case, [], true])
    // A second pick meanwhile is framed too, and the hold still waits for the step.
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Coding agent' })
    await stage.drawn(FIT.frames + 40)
    expect(fits.at(-1)).toEqual(['agent'])
    expect(stage.pose().target[0]).toBeCloseTo(onWork + 2 * FIT.by, 6)

    // The presenter's next step: the hold is on again, and the camera goes back to the piece of work.
    run().seek(middle + 1)
    expect(run().cameraHeld).toBe(true)
    await stage.drawn(150)
    expect(run().cameraHeld).toBe(true)
    expect(Math.abs(stage.pose().target[0] - (onWork + 2 * FIT.by))).toBeGreaterThan(FIT.by)

    // Presenting ends while a hold waits: nothing takes the camera afterwards.
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    await stage.drawn(FIT.frames + 4)
    await applyUiAction({ type: 'factory', present: false })
    run().seek(middle + 2)
    await stage.drawn(6)
    expect([ui().presenting, run().cameraHeld]).toEqual([false, false])
  })

  it('opens the diagram the shape is in', async () => {
    const spec = doorway()
    const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    useDoc.getState().setDocument(doc)
    // Going into a shape moves the camera by its own rules (§4.10): no camera here, as before a scene is up.
    bridge.camera = null
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'test' })
    expect(useDoc.getState().doc.openDiagramId).toBe('in')
    expect(ui().selection.nodeIds).toEqual(['test'])
    expect(currentViewState()).toMatchObject({ openDiagram: 'in', selection: { shapes: ['test'] } })
    // and back out for a shape of the main diagram
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Shipped' })
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['ok'])
  })

  it.each<[string, () => Promise<boolean>]>([
    ['the action that opens the diagram inside a shape', () => applyUiAction({ type: 'openDiagram', shape: 'first' })],
    ['the way a list of actions is taken to its diagram', () => showDiagram('in')],
  ])('%s leaves the stage’s mode and asks the camera for no pose where that diagram has a start view in 3D: the view is for a person’s own press', async (_way, enter) => {
    const spec = doorway()
    const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    subDiagramsOf(doc).in.views.push({ id: 'v_start', name: 'Start view', start: true, pose: { position: [300, 200, 300], target: [0, 0, 0], projection: 'perspective', zoom: 1 } })
    useDoc.getState().setDocument(doc)
    useUI.setState({ viewMode: '2d' })
    const poses: CameraPose[] = []
    bridge.camera = { fit: () => {}, getPose: () => ({ position: [0, 1000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }), setPose: async (pose: CameraPose) => void poses.push(pose) } as unknown as CameraApi
    expect(await enter()).toBe(true)
    expect(useDoc.getState().doc.openDiagramId).toBe('in')
    expect([ui().viewMode, poses]).toEqual(['2d', []])
  })
})

describe('what is said when an action opens another scenario or another view (5.6)', () => {
  it('is one toast, with the scenario in hand and the view', async () => {
    await applyUiAction({ type: 'factory', view: 'story', scenario: 'One ticket', part: 'lead', lens: 'memory' })
    expect(said()).toEqual(['The agent opened One ticket in Story.'])
  })

  it('is said for a view alone and for a scenario alone, and not when neither changed', async () => {
    await applyUiAction({ type: 'factory', view: 'observe' })
    expect(said()).toEqual(['The agent opened Month-end close in Observe.'])
    useUI.setState({ toasts: [] })
    await applyUiAction({ type: 'factory', scenario: 's_one' })
    expect(said()).toEqual(['The agent opened One ticket in Observe.'])
    useUI.setState({ toasts: [] })
    // the same view and the same scenario again, a lens, a part, a what-if: nothing was opened
    await applyUiAction({ type: 'factory', view: 'observe', scenario: 'One ticket' })
    await applyUiAction({ type: 'factory', lens: 'cost' })
    await applyUiAction({ type: 'factory', part: 'lead', whatIf: null })
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'lead' })
    expect(said()).toEqual([])
  })

  it('is said once for the list of one request, after its last action, of what is open then', async () => {
    // To a view, then a scenario taken in hand: one toast, and not one that names the scenario the agent did not open.
    expect(await applyUiActions([{ type: 'factory', view: 'story' }, { type: 'factory', scenario: 's_one' }])).toEqual([true, true])
    expect(said()).toEqual(['The agent opened One ticket in Story.'])
    useUI.setState({ toasts: [] })
    // There and back in one list, with other actions between, one of them not understood: nothing was opened.
    expect(await applyUiActions([{ type: 'factory', scenario: 's_close' }, { type: 'toast', message: 'Hello' }, { type: 'nothing' }, { type: 'factory', scenario: 's_one', lens: 'cost' }])).toEqual([true, true, false, true])
    expect(said()).toEqual(['Hello'])
    expect([ui().scenarioId, ui().lens.story]).toEqual(['s_one', 'cost'])
    useUI.setState({ toasts: [] })
    // An empty list says nothing, and an action by itself says it as it did.
    expect(await applyUiActions([])).toEqual([])
    expect(said()).toEqual([])
    await applyUiAction({ type: 'factory', view: 'build', scenario: 's_close', present: false })
    expect(said()).toEqual(['The agent opened Month-end close in Build.'])
  })

  it('is said when the action comes over from Basic, and not when it goes there', async () => {
    useUI.setState({ appMode: 'basic' })
    await applyUiAction({ type: 'factory', mode: 'factory' })
    expect(said()).toEqual(['The agent opened Month-end close in Build.'])
    useUI.setState({ toasts: [] })
    await applyUiAction({ type: 'factory', mode: 'basic', scenario: 's_one' })
    expect(ui().appMode).toBe('basic')
    expect(said()).toEqual([])
  })

  it('leaves everything else as it was in Basic when an action only switches the interface', async () => {
    useUI.setState({ appMode: 'basic' })
    const before = { view: ui().factoryView, scenario: ui().scenarioId, lens: ui().lens, part: run().part, whatIf: run().whatIf, presenting: ui().presenting }
    await applyUiAction({ type: 'factory', mode: 'factory' })
    expect(ui().appMode).toBe('factory')
    expect({ view: ui().factoryView, scenario: ui().scenarioId, lens: ui().lens, part: run().part, whatIf: run().whatIf, presenting: ui().presenting }).toEqual(before)
  })
})

describe('a step that is not there', () => {
  it('is the last step, and the tab reports where the playhead is', async () => {
    expect(await applyUiAction({ type: 'playback', do: 'seek', beat: 99 })).toBe(true)
    const last = run().beats - 1
    expect(last).toBeGreaterThan(0)
    expect(run().beat).toBe(last)
    expect(currentViewState()).toMatchObject({ beat: last, steps: last + 1 })
    expect(describeView(currentViewState(), useDoc.getState().doc)).toMatch(new RegExp(`^Playback: paused at .*, step ${last + 1} of ${last + 1}$`, 'm'))
  })
})

describe('where the playhead is, as the tab’s report is said in words', () => {
  it('is a step in the views whose playhead the store moves in steps, and the clock alone in the views it moves in time', async () => {
    run().ensure()
    await ready()
    const playback = (): string =>
      describeView(currentViewState(), useDoc.getState().doc)
        .split('\n')
        .find((line) => line.startsWith('Playback:')) ?? ''
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
      // The store sets the motion as the view opens (2.3): `view.ts` keeps the same rule of its own, on the server.
      await applyUiAction({ type: 'factory', view, part: 'lead' })
      await ready()
      await applyUiAction({ type: 'playback', do: 'seek', beat: 1 })
      expect([view, / step \d+ of \d+$/.test(playback())]).toEqual([view, run().motion === 'beats'])
      await applyUiAction({ type: 'playback', do: 'restart' })
      expect([view, playback()]).toEqual([view, run().motion === 'beats' ? `Playback: paused at the start, ${run().beats} steps` : 'Playback: paused at Mon 09:00, at the start'])
    }
    expect(run().motion).toBe('time')
  })
})

describe('the run in one line, as the tab reports it', () => {
  it('is the headline the strip shows: one piece of work for the lead, how many were done for the load', async () => {
    run().ensure()
    await ready()
    expect(currentViewState().run).toEqual({ status: 'ready', headline: chipWords({ ...chip(), now: Date.now() }).text })
    expect(currentViewState().run.headline).toMatch(/^Done in /)
    await applyUiAction({ type: 'factory', part: 'load' })
    await ready()
    expect(currentViewState().run.headline).toMatch(/^6 of 6 done in /)
    expect(currentViewState().run.headline).toBe(chipWords({ ...chip(), now: Date.now() }).text)
  })

  it('is the strip’s own row for a tour, which has no lead: nothing travels, and nothing is followed', async () => {
    const tour: Scenario = scenarioOf({
      id: 's_tour',
      name: 'The line, part by part',
      steps: [
        { id: 'st1', hops: [], say: 'Tickets come in here.', at: { node: 'tickets' } },
        { id: 'st2', hops: [], say: 'A person reads every change.', at: { node: 'reviewer' } },
      ],
    })
    useDoc.getState().addScenario(tour)
    const id = useDoc.getState().doc.factory!.scenarios.find((one) => one.name === tour.name)!.id
    await applyUiAction({ type: 'factory', view: 'story', scenario: id })
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'lead' })
    expect(run().followCase).toBeNull()
    expect(run().run).not.toBeNull()
    expect(currentViewState().run.headline).toBe('A tour in 2 steps: nothing travels')
    expect(currentViewState().following).toBeNull()
    expect(describeView(currentViewState(), useDoc.getState().doc)).toContain('Run: on the stage: A tour in 2 steps: nothing travels')
  })
})

describe('what is picked, as the tab reports it', () => {
  it('is in Build the plate Build pins for the open finding, its title and its text in one line', () => {
    expect(currentViewState().picked).toBeNull()
    run().setCallouts('build', [
      { id: 'build:badEndsHere:reviewer:rejected', at: { node: 'reviewer' }, title: 'Reviewer', text: 'Reviewer can end as rejected,\n and rejected work has no way on.' },
      { id: 'other', at: { node: 'agent' }, text: 'Second plate' },
    ])
    expect(currentViewState().picked).toBe('Reviewer: Reviewer can end as rejected, and rejected work has no way on.')
    expect(describeView(currentViewState(), useDoc.getState().doc)).toContain('Open finding: Reviewer: Reviewer can end as rejected, and rejected work has no way on.')
    // a plate with no title is its text
    run().setCallouts('build', [{ id: 'build:noSource', at: { node: 'reviewer' }, text: 'Nothing starts work here.' }])
    expect(currentViewState().picked).toBe('Nothing starts work here.')
    // Build's plate is not Observe's: with Observe open and no row picked, nothing is picked
    useUI.setState({ factoryView: 'observe' })
    expect(currentViewState().picked).toBeNull()
    run().setCallouts('build', [])
  })

  it('is in Observe the plate that view pins for the picked row, and never the plate of a look or of a finding that is shown', () => {
    useUI.setState({ factoryView: 'observe' })
    const row = { station: 'reviewer', title: 'Reviewer', lines: ['20 min, approved', 'Lap 2.'], tone: 'good' as const }
    const look = { station: 'agent', title: 'Coding agent', lines: ['Waited 2 h in all'], tone: 'warn' as const }
    const shown = { station: 'model', title: 'Model', lines: ['Held for 40 min'], tone: 'warn' as const }
    // The plates as Observe itself makes them (`calloutsFor`): the picked row's first, then a finding's, then a look's.
    run().setCallouts('observe', calloutsFor({ scope: '', picked: row, finding: shown, look: [look] }))
    expect(run().callouts.map((plate) => plate.owner)).toEqual(['observe', 'observe', 'observe'])
    // its two lines are two facts: in one line each ends as a sentence does
    expect(run().callouts[0]).toMatchObject({ id: 'observe:row', title: 'Reviewer', text: '20 min, approved\nLap 2' })
    expect(currentViewState().picked).toBe('Reviewer: 20 min, approved. Lap 2')
    expect(describeView(currentViewState(), useDoc.getState().doc)).toContain('Picked row: Reviewer: 20 min, approved. Lap 2')
    // no row is picked: the plates of a look and of a finding are on the stage, and nothing is said to be picked
    run().setCallouts('observe', calloutsFor({ scope: '', picked: null, finding: shown, look: [look] }))
    expect(run().callouts.length).toBe(2)
    expect(currentViewState().picked).toBeNull()
    expect(describeView(currentViewState(), useDoc.getState().doc)).not.toMatch(/Picked row|Open finding/)
    run().setCallouts('observe', [])
  })

  it('is nothing in Story and in Simulate, whose plates say other things, and in Basic', () => {
    run().setCallouts('story', [{ id: 'step', at: { node: 'reviewer' }, text: 'The reviewer reads it.' }])
    for (const view of ['story', 'simulate'] as const) {
      useUI.setState({ factoryView: view })
      expect(currentViewState().picked).toBeNull()
    }
    useUI.setState({ factoryView: 'build', appMode: 'basic' })
    expect(currentViewState().picked).toBeNull()
    run().setCallouts('story', [])
  })
})

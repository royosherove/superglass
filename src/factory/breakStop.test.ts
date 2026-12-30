import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The way into and out of a shape's diagram is the stage's, with its veil and its camera; here it is the bare
// move, at once or, as on the real stage, after `transition.ms` of travelling.
const transition = vi.hoisted(() => ({ ms: 0 }))
vi.mock('../scene/diagramTransition', async () => {
  const { useDoc: docs } = await import('../store/docStore')
  const travel = async (): Promise<void> => {
    if (transition.ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, transition.ms))
  }
  return {
    openDiagramOf: async (nodeId: string) => {
      await travel()
      return docs.getState().enterDiagram(nodeId)
    },
    closeTo: async (depth: number) => {
      await travel()
      while ((docs.getState().doc.trail?.length ?? 0) > depth) docs.getState().exitDiagram()
      return true
    },
  }
})

import { DEFAULT_FACTORY_DOC } from '../model/factory'
import type { ArchDocument, Scenario } from '../model/types'
import { arrivalsAt, arrivalsOfBeat, arrivalsThatStop } from '../runDebug/arrivals'
import type { Arrival } from '../runDebug/arrivals'
import { useDoc } from '../store/docStore'
import { breakpointsNow, clearAllBreakpoints, setBreakpoints, useRunDebug } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import { installBreakStops, sentenceOf } from '../ui/breakpoints/onStop'
import { breakNumber, breaksOutOfFlow, breaksOutOfRun, breaksOutOfTelling, canGoBackToBreak, goBackToBreak, goToNextBreak, jumpToNextBreak, pauseFlowAtBreak, runStandsAtStop, whyNoBreakToGoBackTo } from './breakStop'
import { doorway } from './engine/testcases'
import { factoryDoc, scenario } from './engine/testkit'
import { advancePlayback } from './playback'
import { BEAT_SECONDS, factoryGraph, playhead, runBeats, runInternals, showDiagram, stageScope, useRun } from './runStore'

/**
 * The clock and the breakpoints (the brief's rules 3 to 6), on the product's engine and by the playback's own
 * means: a document on the stage, a view opened, and `advancePlayback` called frame by frame.
 *
 * A line of five shapes. The story tells one ticket through it, step by step; the load sends three.
 */
function told(): Scenario {
  return scenario({
    id: 's_told',
    name: 'One ticket',
    steps: [
      { id: 's1', hops: [{ edge: 'e1' }], say: 'A ticket reaches the agent.' },
      { id: 's2', hops: [{ edge: 'e2' }], say: 'CI runs.' },
      { id: 's3', hops: [{ edge: 'e3' }], say: 'A person reads it.' },
      { id: 's4', hops: [{ edge: 'e4' }], say: 'Done.' },
    ],
  })
}

function three(): Scenario {
  return scenario({
    id: 's_three',
    name: 'Three tickets',
    starts: [
      { at: { node: 'tickets' }, when: 0, count: 1 },
      { at: { node: 'tickets' }, when: 40, count: 1 },
      { at: { node: 'tickets' }, when: 90, count: 1 },
    ],
  })
}

/** Two tickets in the run’s first moment, and one later. */
function pair(): Scenario {
  return scenario({
    id: 's_pair',
    name: 'Two tickets at once',
    starts: [
      { at: { node: 'tickets' }, when: 0, count: 2 },
      { at: { node: 'tickets' }, when: 40, count: 1 },
    ],
  })
}

/** A telling whose first step shows two hops: the ticket reaches the agent and goes on to CI in one step. */
function twoHops(): Scenario {
  return scenario({
    id: 's_two_hops',
    name: 'One ticket, two hops in a step',
    steps: [
      { id: 's1', hops: [{ edge: 'e1' }, { edge: 'e2' }], say: 'A ticket reaches the agent, and CI runs.' },
      { id: 's2', hops: [{ edge: 'e3' }], say: 'A person reads it.' },
      { id: 's3', hops: [{ edge: 'e4' }], say: 'Done.' },
    ],
  })
}

function line(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', every: 600 },
      { id: 'agent', label: 'Agent', takes: 100, workers: 3 },
      { id: 'ci', label: 'CI', takes: 200, workers: 3 },
      { id: 'review', label: 'Review', takes: 300, workers: 3 },
      { id: 'done', label: 'Done' },
      // No work reaches the diagram inside the notes.
      { id: 'notes', label: 'Notes', role: 'none', inside: 'aside' },
    ],
    [
      { id: 'e1', from: 'tickets', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'ci' },
      { id: 'e3', from: 'ci', to: 'review' },
      { id: 'e4', from: 'review', to: 'done' },
    ],
    { aside: { shapes: [{ id: 'start', role: 'source' }, { id: 'step', takes: 10 }], connectors: [{ id: 'a1', from: 'start', to: 'step' }] } },
  )
  doc.factory = { scenarios: [told(), three()], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  return doc
}

const FRAME = 1 / 60
const run = () => useRun.getState()
const ui = () => useUI.getState()
const doc = () => useDoc.getState().doc
const stopped = () => useRunDebug.getState().stopped

/** Another view, as the views' lifecycle opens it: the scenario in hand, the part the view plays, and its run. */
function open(view: 'story' | 'simulate', scenarioId: string): void {
  useUI.setState({ scenarioId })
  ui().setFactoryView(view)
  run().wantPart(view === 'simulate' ? 'load' : 'lead')
  run().ensure()
}

/** Frames until the playback stops playing by itself; fails when it never does. */
function playOn(most = 60 * 240): number {
  let frames = 0
  while (run().playing && frames < most) {
    advancePlayback(FRAME, true)
    frames++
  }
  expect(run().playing, 'the playback stopped by itself').toBe(false)
  return frames
}

/** The arrivals at the breakpoints as the record has them, by the pure reading. */
function arrivals(): readonly Arrival[] {
  const record = run().run
  if (!record) throw new Error('no run is on the stage')
  return arrivalsAt(record, factoryGraph(), breakpointsNow(doc()))
}

beforeAll(() => {
  installBreakStops()
})

beforeEach(() => {
  vi.useFakeTimers()
  transition.ms = 0
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], presenting: false, exporting: false, shownNodeIds: null, shownBy: null })
  useRunDebug.setState({ kept: [], stopped: null, byStop: null })
  useDoc.getState().setDocument(line())
  useRun.setState({ speed: 1, caption: null })
  run().follow(null)
})

afterEach(() => {
  run().pause()
  useUI.setState({ presenting: false, exporting: false })
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('in time the playhead never passes an arrival at a breakpoint', () => {
  it.each([1, 16])('at %ix it stands exactly at the first arrival, not playing', (speed) => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    const [first] = arrivals()
    expect(first.time).toBeGreaterThan(0)
    run().setSpeed(speed)
    run().play()
    playOn()
    expect(playhead().time).toBe(first.time)
    expect(run().time).toBe(first.time)
    expect(stopped()).toMatchObject({ why: 'breakpoint', shape: 'ci', station: 'ci', scope: '', case: first.case, item: first.item, time: first.time, beat: null, does: 'stays' })
    expect(runStandsAtStop()).toBe(true)
  })

  it('takes the piece that arrived in hand, and going on stops at the NEXT arrival, of whichever piece: the stop’s own taking narrows nothing', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    const [first, second] = arrivals()
    expect(second.case).not.toBe(first.case)
    run().play()
    playOn()
    expect(run().followCase).toBe(first.case)
    expect(useRunDebug.getState().byStop).toBe(first.case)
    run().play()
    const frames = playOn()
    // It did not stop again where it stood: it played on to the next arrival.
    expect(frames).toBeGreaterThan(1)
    expect(playhead().time).toBe(second.time)
    expect(stopped()).toMatchObject({ case: second.case, time: second.time })
    expect(run().followCase).toBe(second.case)
  })

  it('with a piece the person follows, only that piece’s arrivals stop the run; after “Stop following” every piece’s again', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci', 'review'], true)
    const all = arrivals()
    const last = all[all.length - 1].case
    const own = all.filter((arrival) => arrival.case === last)
    expect(all[0].case).not.toBe(last)
    run().follow(last)
    run().play()
    playOn()
    expect(playhead().time).toBe(own[0].time)
    expect(stopped()?.case).toBe(last)
    // The person lets go: the next arrival of any piece stops it.
    run().follow(null)
    const next = all.find((arrival) => arrival.time > own[0].time)
    run().play()
    playOn()
    expect(playhead().time).toBe(next?.time)
  })

  it('hands the picture no glide at the stop; once the run goes on the glide is the time gone since, then whole again', () => {
    open('simulate', 's_three')
    const whole = playhead().cursor
    if (whole.at !== 'time') throw new Error('Simulate goes in time')
    expect(whole.glide).toBeGreaterThan(0)
    setBreakpoints(doc(), ['ci'], true)
    const [first] = arrivals()
    run().play()
    playOn()
    expect(playhead().cursor).toMatchObject({ at: 'time', glide: 0 })
    run().play()
    advancePlayback(FRAME, true)
    const gone = playhead().time - first.time
    expect(gone).toBeGreaterThan(0)
    expect(gone).toBeLessThan(whole.glide)
    expect(playhead().cursor).toMatchObject({ at: 'time', glide: gone })
    // A whole glide later it is as it was.
    while (playhead().time - first.time < whole.glide && run().playing) advancePlayback(FRAME, true)
    expect(playhead().cursor).toMatchObject({ at: 'time', glide: whole.glide })
  })

  it('a pause on the way on keeps the picture; a stop that is over shortens no glide: a seek from it and the run played through its moment again hand it whole', () => {
    open('simulate', 's_three')
    const whole = playhead().cursor
    if (whole.at !== 'time') throw new Error('Simulate goes in time')
    const glide = (): number => {
      const { cursor } = playhead()
      return cursor.at === 'time' ? cursor.glide : Number.NaN
    }
    setBreakpoints(doc(), ['ci'], true)
    const [first] = arrivals()
    run().play()
    playOn()
    clearAllBreakpoints(doc())
    // Gone on for two frames and paused: the work that stood at the shape still stands there.
    run().play()
    advancePlayback(FRAME, true)
    advancePlayback(FRAME, true)
    run().pause()
    const gone = playhead().time - first.time
    expect(gone).toBeGreaterThan(0)
    expect(glide()).toBe(gone)
    // The scrubber puts the playhead elsewhere within a glide of the old stop: nothing went on from it to there.
    run().seek(first.time + whole.glide / 2)
    expect(glide()).toBe(whole.glide)
    // Played through the old stop's moment again, with no breakpoint left: every frame is as it was.
    run().seek(first.time - whole.glide / 8)
    run().play()
    while (playhead().time < first.time + whole.glide / 2) {
      advancePlayback(FRAME, true)
      expect(run().playing).toBe(true)
      expect(glide()).toBe(whole.glide)
    }
  })

  it('stops for nothing while a picture or a film is made', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    useUI.setState({ exporting: true })
    run().setSpeed(16)
    run().play()
    playOn()
    expect(stopped()).toBeNull()
    expect(playhead().time).toBe(runInternals.limit())
  })

  it('stops before a room as anywhere: a breakpoint that was prepared holds while presenting', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    const [first] = arrivals()
    useUI.setState({ presenting: true })
    run().setSpeed(16)
    run().play()
    playOn()
    expect(stopped()).toMatchObject({ why: 'breakpoint', shape: 'ci', time: first.time })
    expect(playhead().time).toBe(first.time)
  })

  it('a seek and a step by hand stop nowhere', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    const [first] = arrivals()
    run().seek(first.time + 1)
    run().stepForward()
    run().stepBack()
    expect(stopped()).toBeNull()
  })

  it('a breakpoint inside a diagram that is not open stops the run, and the stage goes into that diagram', async () => {
    const spec = doorway()
    const inside = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    inside.factory = { scenarios: [scenario({ id: 's_in', name: 'Changes', starts: [{ at: { node: 'src' }, when: 0, count: 3 }] })], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
    useDoc.getState().setDocument(inside)
    open('simulate', 's_in')
    setBreakpoints({ ...doc(), nodes: doc().diagrams!.in.nodes, openDiagramId: 'in' }, ['build'], true)
    expect(stageScope()).toBe('')
    // The first arrival, in the run's first moment here: work that is at a breakpoint as the run begins stops it there.
    const [first] = arrivals()
    expect(first.time).toBe(0)
    expect(first.scope).not.toBe('')
    run().play()
    playOn()
    expect(stopped()).toMatchObject({ shape: 'build', station: first.station, scope: first.scope, time: first.time })
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe(first.scope)
  })
})

describe('in time, work that is at a breakpoint as the run begins stops the run at its first moment, once', () => {
  it('stops at 0, not playing, for the work that is there, and says where as every stop does', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    const [first] = arrivals()
    expect(first.time).toBe(0)
    run().play()
    expect(playOn()).toBe(1)
    expect(playhead().time).toBe(0)
    expect(stopped()).toMatchObject({ why: 'breakpoint', shape: 'tickets', case: first.case, item: first.item, time: 0, beat: null })
    expect(runStandsAtStop()).toBe(true)
    expect(sentenceOf(stopped()!)).toBe('Work begins at Tickets: task 1.')
  })

  it('Play at that stop always moves the clock: it goes on, and stops next at the next arrival, never there again for the same work', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    const [, second] = arrivals()
    expect(second.time).toBeGreaterThan(0)
    run().play()
    playOn()
    run().play()
    advancePlayback(FRAME, true)
    expect(playhead().time).toBeGreaterThan(0)
    expect(run().playing).toBe(true)
    playOn()
    expect(playhead().time).toBe(second.time)
    expect(stopped()).toMatchObject({ case: second.case, time: second.time })
  })

  it('two pieces of work at one shape in the first moment: ONE stop, which names the first, as a later stop does', () => {
    const drawing = line()
    drawing.factory!.scenarios.push(pair())
    useDoc.getState().setDocument(drawing)
    open('simulate', 's_pair')
    setBreakpoints(doc(), ['tickets'], true)
    const [first, second, third] = arrivals()
    expect([first.time, second.time]).toEqual([0, 0])
    expect(second.case).not.toBe(first.case)
    run().play()
    playOn()
    expect(stopped()).toMatchObject({ case: first.case, time: 0 })
    run().play()
    playOn()
    expect(playhead().time).toBe(third.time)
    expect(third.time).toBeGreaterThan(0)
  })

  it('a run that is played again from its start stops there again', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    run().play()
    playOn()
    const before = stopped()
    run().play()
    advancePlayback(FRAME, true)
    run().restart()
    run().play()
    expect(playOn()).toBe(1)
    expect(playhead().time).toBe(0)
    expect(stopped()).not.toBe(before)
    expect(stopped()).toMatchObject({ shape: 'tickets', time: 0 })
  })

  it('with a piece the person follows, only that piece stops the run at its first moment', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    const all = arrivals()
    const later = all[all.length - 1]
    expect(later.time).toBeGreaterThan(0)
    run().follow(later.case)
    run().play()
    playOn()
    expect(playhead().time).toBe(later.time)
  })

  it('stops for nothing there while a picture or a film is made', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    useUI.setState({ exporting: true })
    run().play()
    advancePlayback(FRAME, true)
    expect(run().playing).toBe(true)
    expect(playhead().time).toBeGreaterThan(0)
    expect(stopped()).toBeNull()
  })
})

describe('in steps the telling stops on the step whose work arrived at a breakpoint', () => {
  /** Plays until the playback stops, and says on which step and after how many frames of that step. */
  function playToStop(): { beat: number; framesOfStep: number } {
    let framesOfStep = 0
    let beat = run().beat
    for (let frames = 0; run().playing && frames < 60 * 60; frames++) {
      advancePlayback(FRAME, true)
      if (run().beat !== beat) {
        beat = run().beat
        framesOfStep = 0
      }
      framesOfStep++
    }
    expect(run().playing).toBe(false)
    return { beat, framesOfStep }
  }

  it('when the step’s glide has ended, and nothing is followed', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci'], true)
    const steps = runBeats()
    run().play()
    const { beat, framesOfStep } = playToStop()
    // "CI runs." is the second step: its own hop reaches CI.
    expect(beat).toBe(1)
    expect(runInternals.head.progress).toBe(1)
    expect(Math.abs(framesOfStep * FRAME - BEAT_SECONDS)).toBeLessThan(3 * FRAME)
    expect(stopped()).toMatchObject({ why: 'breakpoint', shape: 'ci', beat: 1, time: playhead().time })
    expect(runStandsAtStop()).toBe(true)
    expect(run().followCase).toBeNull()
    expect(runBeats()).toBe(steps)
  })

  it('with less motion asked, at once: a step lands with no glide', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    open('story', 's_told')
    setBreakpoints(doc(), ['ci'], true)
    run().play()
    const { beat, framesOfStep } = playToStop()
    expect(beat).toBe(1)
    expect(framesOfStep).toBeLessThanOrEqual(2)
  })

  it('going on rests and leaves as ever, and a telling that comes back to the step stops there again', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci'], true)
    run().play()
    playToStop()
    run().play()
    for (let frames = 0; run().beat < 2 && frames < 60 * 30; frames++) advancePlayback(FRAME, true)
    // It left the step by itself: it was playing all the way.
    expect(run().beat).toBe(2)
    expect(run().playing).toBe(true)
    run().pause()
    run().seekBeat(0)
    run().play()
    expect(playToStop().beat).toBe(1)
  })

  it('Play on a step that was reached by hand plays on: its work had arrived already', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci'], true)
    run().seekBeat(1)
    run().play()
    for (let frames = 0; run().beat < 2 && frames < 60 * 30; frames++) advancePlayback(FRAME, true)
    expect(run().beat).toBe(2)
    expect(stopped()).toBeNull()
  })

  it('stops for nothing while a picture or a film is made', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci'], true)
    useUI.setState({ exporting: true })
    run().play()
    for (let frames = 0; run().playing && frames < 60 * 60; frames++) advancePlayback(FRAME, true)
    expect(run().beat).toBe(runBeats().length - 1)
    expect(stopped()).toBeNull()
  })

  it('stops a telling that is presented too: on the step whose work arrives at a breakpoint that was prepared', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci'], true)
    useUI.setState({ presenting: true })
    run().play()
    expect(playToStop().beat).toBe(1)
    expect(stopped()).toMatchObject({ why: 'breakpoint', shape: 'ci', beat: 1 })
  })
})

describe('Basic’s data flow asks after each step it played', () => {
  /** A flow as its engine answers: the clock as it stands, and the clock at the last arrival at each shape. */
  const flow = (time: number, arrivals: Record<string, number>) => ({ stats: { time }, arrivedAt: (shape: string) => arrivals[shape] })
  const flowStopped = () => useRunDebug.getState().flowStopped

  const pause = vi.fn()

  beforeEach(() => {
    useRunDebug.setState({ flowStopped: null })
    pause.mockClear()
  })

  it('pauses the flow where a packet reached a shape that has a breakpoint in the step just played, and then writes the stop', () => {
    setBreakpoints(doc(), ['ci', 'review'], true)
    const pausedWhenWritten: boolean[] = []
    const off = useRunDebug.subscribe(() => pausedWhenWritten.push(pause.mock.calls.length === 1))
    pauseFlowAtBreak(flow(2.5, { agent: 2.5, ci: 2.5, review: 1 }), pause)
    off()
    expect(pause).toHaveBeenCalledTimes(1)
    expect(flowStopped()).toEqual({ shape: 'ci', time: 2.5 })
    expect(pausedWhenWritten).toEqual([true])
  })

  it('pauses for no arrival of an earlier step, for no shape without a breakpoint, and for nothing with none set', () => {
    pauseFlowAtBreak(flow(2.5, { ci: 2.5 }), pause)
    setBreakpoints(doc(), ['ci'], true)
    pauseFlowAtBreak(flow(2.5, { agent: 2.5, ci: 2.4 }), pause)
    pauseFlowAtBreak(flow(2.5, {}), pause)
    expect(pause).not.toHaveBeenCalled()
    expect(flowStopped()).toBeNull()
  })

  it('pauses for nothing while a picture or a film is made, and before a room as anywhere', () => {
    setBreakpoints(doc(), ['ci'], true)
    useUI.setState({ exporting: true })
    pauseFlowAtBreak(flow(2.5, { ci: 2.5 }), pause)
    expect(pause).not.toHaveBeenCalled()
    useUI.setState({ exporting: false, presenting: true })
    pauseFlowAtBreak(flow(2.5, { ci: 2.5 }), pause)
    expect(pause).toHaveBeenCalledTimes(1)
  })
})

describe('the breakpoints Basic’s data flow never pauses at', () => {
  /** A flow graph as the flow's engine has it: the shapes that send by themselves, and each connector from its shape to the one it leads to. */
  function graph(sources: string[], connectors: Record<string, readonly [from: string, to: string]>) {
    const nodes = new Map<string, { out: string[] }>()
    for (const [id, [from]] of Object.entries(connectors)) nodes.set(from, { out: [...(nodes.get(from)?.out ?? []), id] })
    return { sources, nodes, edges: new Map(Object.entries(connectors).map(([id, [, to]]) => [id, { to }])) }
  }
  /** Tickets send to the agent, the agent to CI. */
  const sends = { e1: ['tickets', 'agent'], e2: ['agent', 'ci'] } as const

  it('are the one where the flow begins, one that no connector leads to from a shape that sends, and one in a diagram that is not open', () => {
    setBreakpoints(doc(), ['tickets', 'ci', 'review', 'notes'], true)
    // "step" is a shape of the diagram inside the notes: set while that diagram was the open one.
    setBreakpoints({ ...doc(), nodes: doc().diagrams!.aside.nodes, openDiagramId: 'aside' }, ['step'], true)
    // The notes send nothing, so their connector brings no packet to the review.
    expect(breaksOutOfFlow(graph(['tickets'], { ...sends, e9: ['notes', 'review'] }))).toEqual(['tickets', 'review', 'notes', 'aside/step'])
  })

  it('are not the shape the flow begins at where a connector leads back to it', () => {
    setBreakpoints(doc(), ['tickets'], true)
    expect(breaksOutOfFlow(graph(['tickets'], { ...sends, back: ['ci', 'tickets'] }))).toEqual([])
  })

  it('are none with no breakpoint set, and none while a picture or a film is made', () => {
    expect(breaksOutOfFlow(graph([], {}))).toEqual([])
    setBreakpoints(doc(), ['tickets'], true)
    useUI.setState({ exporting: true })
    expect(breaksOutOfFlow(graph([], {}))).toEqual([])
  })
})

describe('the breakpoints no step of a telling stops at', () => {
  it('are the one where its work begins and the one its work never comes to; none in a run that goes in time', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['tickets', 'ci', 'notes'], true)
    expect(breaksOutOfTelling()).toEqual(['tickets', 'notes'])
    open('simulate', 's_three')
    expect(breaksOutOfTelling()).toEqual([])
  })
})

describe('the breakpoints a run in time never stops at (said in Simulate and Observe as Story says its own)', () => {
  const warning = (): string[] => ui().toasts.map((toast) => toast.message).filter((message) => /will not stop this run/.test(message))

  it('are those no work arrives at in the whole record; none in a telling, none while a picture or a film is made, none with none set', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['notes', 'ci'], true)
    expect(breaksOutOfRun()).toEqual(['notes'])
    useUI.setState({ exporting: true })
    expect(breaksOutOfRun()).toEqual([])
    useUI.setState({ exporting: false })
    open('story', 's_told')
    expect(breaksOutOfRun()).toEqual([])
    clearAllBreakpoints(doc())
    open('simulate', 's_three')
    expect(breaksOutOfRun()).toEqual([])
  })

  it('are said once as the run starts to play, in the run’s own words, where one was set before the run was in hand; not again for the same run and the same breakpoints', () => {
    setBreakpoints(doc(), ['notes'], true)
    open('simulate', 's_three')
    expect(warning()).toEqual([])
    run().play()
    expect(warning()).toEqual(['A breakpoint on Notes will not stop this run: no work arrives there.'])
    run().pause()
    useUI.setState({ toasts: [] })
    run().play()
    expect(warning()).toEqual([])
  })

  it('are said when one is set while the run is in hand, and nothing is said of one that work arrives at', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    expect(warning()).toEqual([])
    setBreakpoints(doc(), ['notes'], true)
    expect(warning()).toEqual(['A breakpoint on Notes will not stop this run: no work arrives there.'])
  })
})

describe('the jump to the next breakpoint puts the run at the next arrival, playing nothing', () => {
  it('in time, also with less motion asked, where nothing plays by itself', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    const all = arrivals()
    for (const arrival of all) {
      expect(goToNextBreak()).toBe(true)
      expect(run().playing).toBe(false)
      expect(playhead().time).toBe(arrival.time)
      expect(stopped()).toMatchObject({ case: arrival.case, time: arrival.time, why: 'breakpoint' })
    }
    // No work arrives at one after the last: nothing moves.
    expect(goToNextBreak()).toBe(false)
    expect(playhead().time).toBe(all[all.length - 1].time)
  })

  it('in time, from the start of a run whose work is at a breakpoint in its first moment: it makes that stop, once, as Play does; Play then moves the clock, and the next jump lands on the next arrival', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    const [first, second, third] = arrivals()
    expect(first.time).toBe(0)
    expect(goToNextBreak()).toBe(true)
    expect(playhead().time).toBe(0)
    expect(stopped()).toMatchObject({ why: 'breakpoint', shape: 'tickets', case: first.case, time: 0 })
    expect(runStandsAtStop()).toBe(true)
    // Play goes on from that stop as from any other: it does not stop there a second time.
    run().play()
    advancePlayback(FRAME, true)
    expect(playhead().time).toBeGreaterThan(0)
    playOn()
    expect(playhead().time).toBe(second.time)
    expect(goToNextBreak()).toBe(true)
    expect(playhead().time).toBe(third.time)
    // Back at its start, the run has not stood there since it was played on: the jump makes the first stop again.
    run().seek(0)
    expect(goToNextBreak()).toBe(true)
    expect(playhead().time).toBe(0)
    expect(goToNextBreak()).toBe(true)
    expect(playhead().time).toBe(second.time)
  })

  it('in time, where Play stopped the run at its first moment, the jump from that stop lands on the next arrival', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    const [, second] = arrivals()
    run().play()
    playOn()
    expect(playhead().time).toBe(0)
    expect(goToNextBreak()).toBe(true)
    expect(playhead().time).toBe(second.time)
  })

  it('in steps, on the next step that shows one, at rest; Play then plays on', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci'], true)
    expect(goToNextBreak()).toBe(true)
    expect(run().beat).toBe(1)
    expect(runInternals.head.progress).toBe(1)
    expect(stopped()).toMatchObject({ beat: 1, shape: 'ci' })
    expect(goToNextBreak()).toBe(false)
    expect(run().beat).toBe(1)
    run().play()
    for (let frames = 0; run().beat < 2 && frames < 60 * 30; frames++) advancePlayback(FRAME, true)
    expect(run().beat).toBe(2)
  })
})

describe('from the end of a run the jump to the next breakpoint starts over: it lands on the first stop, playing nothing', () => {
  /** Puts the run on the stage at its end by hand, as the scrubber does. */
  function toEnd(): void {
    if (run().motion === 'time') run().seek(runInternals.limit())
    else run().seekBeat(runBeats().length - 1)
    expect(runInternals.standsAtEnd()).toBe(true)
  }

  it('in time: one press lands on the first arrival and answers that it started over; Play from that stop moves the clock on to the second, and the next press lands on the third', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    const [first, second, third] = arrivals()
    toEnd()
    expect(jumpToNextBreak()).toBe('startedOver')
    expect(run().playing).toBe(false)
    expect(playhead().time).toBe(first.time)
    expect(stopped()).toMatchObject({ case: first.case, time: first.time, why: 'breakpoint' })
    expect(breakNumber()).toEqual({ which: 1, of: arrivalsThatStop(arrivals()).length })
    run().play()
    playOn()
    expect(playhead().time).toBe(second.time)
    expect(jumpToNextBreak()).toBe('landed')
    expect(playhead().time).toBe(third.time)
  })

  it('in time, with work at a breakpoint in the first moment: the jump from the end makes that first stop, and makes it again for a run that stood there and was brought to its end by hand; the next press lands on the second', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    const [first, second] = arrivals()
    toEnd()
    expect(jumpToNextBreak()).toBe('startedOver')
    expect(playhead().time).toBe(0)
    expect(stopped()).toMatchObject({ shape: 'tickets', case: first.case, time: 0, why: 'breakpoint' })
    toEnd()
    expect(jumpToNextBreak()).toBe('startedOver')
    expect(playhead().time).toBe(0)
    expect(breakNumber()).toEqual({ which: 1, of: 3 })
    expect(jumpToNextBreak()).toBe('landed')
    expect(playhead().time).toBe(second.time)
  })

  it('in steps, from the last step at rest: the first step that shows an arrival, the first step of the telling among them; after the last stop and before the end nothing moves; on the last step while it glides in the run is not at its end', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['agent', 'ci'], true)
    toEnd()
    expect(jumpToNextBreak()).toBe('startedOver')
    expect(run().beat).toBe(0)
    expect(run().playing).toBe(false)
    expect(runInternals.head.progress).toBe(1)
    expect(stopped()).toMatchObject({ beat: 0, shape: 'agent', why: 'breakpoint' })
    expect(breakNumber()).toEqual({ which: 1, of: 2 })
    expect(jumpToNextBreak()).toBe('landed')
    expect(run().beat).toBe(1)
    expect(jumpToNextBreak()).toBe('noneAhead')
    expect(run().beat).toBe(1)
    toEnd()
    runInternals.head.progress = 0.5
    expect(jumpToNextBreak()).toBe('noneAhead')
    expect(run().beat).toBe(runBeats().length - 1)
  })

  it('the last of several stops stands on the last step of a telling: the next press starts over and lands on stop 1', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci', 'done'], true)
    expect(jumpToNextBreak()).toBe('landed')
    expect(jumpToNextBreak()).toBe('landed')
    expect(stopped()).toMatchObject({ beat: runBeats().length - 1, shape: 'done' })
    expect(breakNumber()).toEqual({ which: 2, of: 2 })
    expect(jumpToNextBreak()).toBe('startedOver')
    expect(stopped()).toMatchObject({ beat: 1, shape: 'ci' })
    expect(breakNumber()).toEqual({ which: 1, of: 2 })
  })

  it('where the one stop of a run is at its end: a run brought there by hand lands on it and has not started over; a run that stands at that stop writes nothing anew and answers that nothing is ahead', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['done'], true)
    toEnd()
    expect(stopped()).toBeNull()
    expect(jumpToNextBreak()).toBe('landed')
    const stop = stopped()
    expect(stop).toMatchObject({ beat: runBeats().length - 1, shape: 'done', why: 'breakpoint' })
    expect(jumpToNextBreak()).toBe('noneAhead')
    expect(stopped()).toBe(stop)
    expect(run().beat).toBe(runBeats().length - 1)
  })

  it('after the jump started over the way back is to that first stop: none while the run stands at it, and after a seek away the run is put back there', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    const all = arrivals()
    for (const arrival of all) {
      jumpToNextBreak()
      expect(playhead().time).toBe(arrival.time)
    }
    toEnd()
    expect(canGoBackToBreak()).toBe(true)
    expect(jumpToNextBreak()).toBe('startedOver')
    expect(whyNoBreakToGoBackTo()).toBe('atIt')
    run().seek(all[0].time + 1)
    expect(goBackToBreak()).toBe(true)
    expect(playhead().time).toBe(all[0].time)
    expect(breakNumber()).toEqual({ which: 1, of: arrivalsThatStop(all).length })
  })

  it('with less motion asked, where nothing plays by itself, the jump from the end lands as without', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    toEnd()
    expect(jumpToNextBreak()).toBe('startedOver')
    expect(run().playing).toBe(false)
    expect(playhead().time).toBe(arrivals()[0].time)
  })

  it('with a piece of work that the person follows, the first stop is the first of that piece', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    const all = arrivals()
    const later = all.find((arrival) => arrival.case !== all[0].case)!
    run().follow(later.case)
    toEnd()
    expect(jumpToNextBreak()).toBe('startedOver')
    expect(playhead().time).toBe(later.time)
    expect(stopped()).toMatchObject({ case: later.case, why: 'breakpoint' })
  })

  it('while a picture or a film is made no breakpoint stops a run: the jump from the end moves nothing', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    toEnd()
    useUI.setState({ exporting: true })
    expect(jumpToNextBreak()).toBe('noneAhead')
    expect(playhead().time).toBe(runInternals.limit())
    expect(stopped()).toBeNull()
  })

  it('asks the run store whether the run stands at its end: where it answers no, as for a run that is still being worked out, nothing starts over', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    toEnd()
    const answer = vi.spyOn(runInternals, 'standsAtEnd').mockReturnValue(false)
    expect(jumpToNextBreak()).toBe('noneAhead')
    answer.mockRestore()
    expect(playhead().time).toBe(runInternals.limit())
    expect(stopped()).toBeNull()
  })
})

describe('where work never arrives at any breakpoint that is set, the jump to the next breakpoint moves nothing and answers never', () => {
  it('in time, from the start and from the end of the run', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['notes'], true)
    expect(jumpToNextBreak()).toBe('never')
    expect(playhead().time).toBe(0)
    run().seek(runInternals.limit())
    expect(jumpToNextBreak()).toBe('never')
    expect(playhead().time).toBe(runInternals.limit())
    expect(stopped()).toBeNull()
  })

  it('in steps, from before the first step and from the last step at rest: the shape where the work begins, and a shape inside a diagram that the story does not go into', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['tickets', 'notes'], true)
    expect(jumpToNextBreak()).toBe('never')
    expect(run().beat).toBe(-1)
    run().seekBeat(runBeats().length - 1)
    expect(jumpToNextBreak()).toBe('never')
    expect(run().beat).toBe(runBeats().length - 1)
    expect(stopped()).toBeNull()
  })

  it('where one breakpoint of several gets no work and another does, the jump lands on the stops of the other, and past the last of them nothing is ahead', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['notes', 'ci'], true)
    for (const arrival of arrivals()) {
      expect(jumpToNextBreak()).toBe('landed')
      expect(playhead().time).toBe(arrival.time)
    }
    expect(jumpToNextBreak()).toBe('noneAhead')
  })

  it('while the record is still being worked out work may yet arrive: nothing is ahead', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['notes'], true)
    const working = vi.spyOn(runInternals, 'isWorking').mockReturnValue(true)
    expect(jumpToNextBreak()).toBe('noneAhead')
    working.mockRestore()
    expect(jumpToNextBreak()).toBe('never')
  })

  it('while a picture or a film is made no breakpoint stops a run: nothing is ahead', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['notes'], true)
    useUI.setState({ exporting: true })
    expect(jumpToNextBreak()).toBe('noneAhead')
  })
})

describe('showDiagram takes the stage to a diagram of the run', () => {
  function inside(): void {
    const spec = doorway()
    const withDiagrams = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    withDiagrams.factory = { scenarios: [scenario({ id: 's_in', name: 'Changes', starts: [{ at: { node: 'src' }, when: 0, count: 3 }] })], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
    useDoc.getState().setDocument(withDiagrams)
    open('simulate', 's_in')
  }

  it('into the diagram inside a shape, and back out to the main one', async () => {
    inside()
    showDiagram('first')
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('first')
    showDiagram('')
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('')
  })

  it('of two asks before the first has arrived, the stage ends in the second’s', async () => {
    inside()
    transition.ms = 50
    showDiagram('first')
    showDiagram('second')
    expect(runInternals.isTravelling()).toBe(true)
    await vi.advanceTimersByTimeAsync(500)
    expect(runInternals.isTravelling()).toBe(false)
    expect(stageScope()).toBe('second')
  })

  it('does nothing for a run of the open diagram alone: the main diagram would close the diagram the run is of', async () => {
    useDoc.getState().enterDiagram('notes')
    open('simulate', 's_three')
    expect(run().alone).toBe(true)
    showDiagram('')
    await vi.advanceTimersByTimeAsync(10)
    expect(runInternals.isTravelling()).toBe(false)
    expect(stageScope()).toBe('notes')
  })
})

describe('which stop at a breakpoint the run stands at, and how many there are, in a run that goes in time', () => {
  /** Plays on from where the run stands, and says the number of every stop it comes to, up to the end of the run. */
  function played(): Array<ReturnType<typeof breakNumber>> {
    const said: Array<ReturnType<typeof breakNumber>> = []
    for (run().play(), playOn(); runStandsAtStop(); run().play(), playOn()) said.push(breakNumber())
    return said
  }

  /** Jumps on from where the run stands, and says the number of every stop it lands on, until no stop is ahead. */
  function jumped(): Array<ReturnType<typeof breakNumber>> {
    const said: Array<ReturnType<typeof breakNumber>> = []
    while (goToNextBreak()) said.push(breakNumber())
    return said
  }

  it('two pieces of work that arrive together are one stop: three arrivals, two stops', () => {
    const drawing = line()
    drawing.factory!.scenarios.push(pair())
    useDoc.getState().setDocument(drawing)
    open('simulate', 's_pair')
    setBreakpoints(doc(), ['tickets'], true)
    expect(arrivals()).toHaveLength(3)
    expect(played()).toEqual([
      { which: 1, of: 2 },
      { which: 2, of: 2 },
    ])
  })

  it('work that is at a breakpoint as the run begins: Play stops there, at stop 1, and so does the jump from the start; each goes on to stops 2 and 3', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    expect(arrivals().map((arrival) => arrival.time)).toEqual([0, 40, 90])
    const every = [1, 2, 3].map((which) => ({ which, of: 3 }))
    expect(goToNextBreak()).toBe(true)
    expect(playhead().time).toBe(0)
    expect(breakNumber()).toEqual(every[0])
    expect(goToNextBreak()).toBe(true)
    expect(playhead().time).toBe(40)
    expect(breakNumber()).toEqual(every[1])
    expect(jumped()).toEqual([every[2]])
    expect(playhead().time).toBe(90)
    run().seek(0)
    run().play()
    playOn()
    expect(playhead().time).toBe(0)
    expect(breakNumber()).toEqual(every[0])
    expect(played()).toEqual(every.slice(1))
  })

  it('every stop of a run that is played from its start to its end says the next number and the same total, and so does every stop the jump lands on', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci', 'review'], true)
    const total = arrivalsThatStop(arrivals()).length
    expect(total).toBeGreaterThan(3)
    const every = Array.from({ length: total }, (_, index) => ({ which: index + 1, of: total }))
    expect(played()).toEqual(every)
    run().seek(0)
    expect(jumped()).toEqual(every)
  })

  it('with the piece of the stop followed by the person it counts the stops of that piece; let go, those of every piece; with another piece followed, nothing', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci', 'review'], true)
    const all = arrivalsThatStop(arrivals())
    const fifth = all[4]
    const own = all.filter((arrival) => arrival.case === fifth.case)
    expect(own.length).toBeLessThan(all.length)
    while (playhead().time < fifth.time) expect(goToNextBreak()).toBe(true)
    // The stop took its piece in hand, which narrows nothing.
    expect(run().followCase).toBe(fifth.case)
    expect(breakNumber()).toEqual({ which: 5, of: all.length })
    // The person lets go and follows that piece themselves: the run stops for that piece alone.
    run().follow(null)
    expect(breakNumber()).toEqual({ which: 5, of: all.length })
    run().follow(fifth.case)
    expect(breakNumber()).toEqual({ which: own.indexOf(fifth) + 1, of: own.length })
    run().follow(all[0].case)
    expect(all[0].case).not.toBe(fifth.case)
    expect(breakNumber()).toBeNull()
    run().follow(null)
    expect(breakNumber()).toEqual({ which: 5, of: all.length })
  })

  it('answers nothing for a stop that is not one of them: its breakpoint cleared, a stop that a debugger’s step wrote, a picture being made, the playhead moved off', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci', 'review'], true)
    // No stop yet.
    expect(breakNumber()).toBeNull()
    expect(goToNextBreak()).toBe(true)
    const stop = stopped()!
    const number = { which: 1, of: arrivalsThatStop(arrivals()).length }
    expect(breakNumber()).toEqual(number)
    // The breakpoint of the shape of the stop is cleared, and set again.
    expect(stop.shape).toBe('ci')
    setBreakpoints(doc(), ['ci'], false)
    expect(runStandsAtStop()).toBe(true)
    expect(breakNumber()).toBeNull()
    setBreakpoints(doc(), ['ci'], true)
    expect(breakNumber()).toEqual(number)
    // Every breakpoint cleared.
    clearAllBreakpoints(doc())
    expect(breakNumber()).toBeNull()
    setBreakpoints(doc(), ['ci', 'review'], true)
    expect(breakNumber()).toEqual(number)
    // The same stop as a debugger’s step writes it.
    useRunDebug.setState({ stopped: { ...stop, why: 'step' } })
    expect(runStandsAtStop()).toBe(true)
    expect(breakNumber()).toBeNull()
    useRunDebug.setState({ stopped: stop })
    expect(breakNumber()).toEqual(number)
    useUI.setState({ exporting: true })
    expect(breakNumber()).toBeNull()
    useUI.setState({ exporting: false })
    expect(breakNumber()).toEqual(number)
    run().seek(stop.time + 1)
    expect(breakNumber()).toBeNull()
  })
})

describe('which stop at a breakpoint the run stands at, and how many there are, in a telling', () => {
  it('the stops are the steps that stop: with a breakpoint on every shape of the line, four, and none for the shape where the work begins', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['tickets', 'agent', 'ci', 'review', 'done'], true)
    expect(breaksOutOfTelling()).toEqual(['tickets'])
    const every = [1, 2, 3, 4].map((which) => ({ which, of: 4 }))
    // Four presses, counted: the fourth stop stands on the last step, where one more press would start over.
    const said = every.map(() => (goToNextBreak() ? breakNumber() : null))
    expect(said).toEqual(every)
    // Played from before the first step, the telling stops on the same steps and says the same.
    while (run().beat > -1) run().stepBack()
    expect(breakNumber()).toBeNull()
    for (const number of every) {
      run().play()
      playOn()
      expect(stopped()?.beat).toBe(number.which - 1)
      expect(breakNumber()).toEqual(number)
    }
  })

  it('a step that brings two arrivals is one stop', () => {
    const drawing = line()
    drawing.factory!.scenarios.push(twoHops())
    useDoc.getState().setDocument(drawing)
    open('story', 's_two_hops')
    setBreakpoints(doc(), ['agent', 'ci', 'review'], true)
    const record = run().run!
    expect(runBeats().map((beat) => arrivalsOfBeat(record, factoryGraph(), beat, breakpointsNow(doc())).length)).toEqual([2, 1, 0])
    expect(goToNextBreak()).toBe(true)
    expect(stopped()).toMatchObject({ beat: 0, shape: 'agent' })
    expect(breakNumber()).toEqual({ which: 1, of: 2 })
    expect(goToNextBreak()).toBe(true)
    expect(breakNumber()).toEqual({ which: 2, of: 2 })
  })

  it('answers nothing once the telling was stepped on by hand, and for a breakpoint that was cleared at the stop', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci', 'review'], true)
    expect(goToNextBreak()).toBe(true)
    expect(breakNumber()).toEqual({ which: 1, of: 2 })
    setBreakpoints(doc(), ['ci'], false)
    expect(breakNumber()).toBeNull()
    setBreakpoints(doc(), ['ci'], true)
    expect(breakNumber()).toEqual({ which: 1, of: 2 })
    run().stepForward()
    expect(breakNumber()).toBeNull()
  })
})

describe('asked again while nothing that it reads has turned, the number of the stop is handed back and no list is walked', () => {
  it('in time: the very answer again; a breakpoint set elsewhere, or a piece followed, is worked out anew', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci'], true)
    expect(goToNextBreak()).toBe(true)
    const first = breakNumber()
    expect(first).toEqual({ which: 1, of: 3 })
    expect(breakNumber()).toBe(first)
    setBreakpoints(doc(), ['review'], true)
    const wider = breakNumber()
    expect(wider).toEqual({ which: 1, of: 6 })
    expect(breakNumber()).toBe(wider)
    run().follow(null)
    run().follow(stopped()!.case)
    const own = breakNumber()
    expect(own).toEqual({ which: 1, of: 2 })
    expect(breakNumber()).toBe(own)
  })

  it('in steps: the very answer again; a list of steps that was made anew under the same record is walked anew', () => {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci', 'review'], true)
    expect(goToNextBreak()).toBe(true)
    const first = breakNumber()
    expect(first).toEqual({ which: 1, of: 2 })
    expect(breakNumber()).toBe(first)
    const record = run().run
    const steps = runBeats()
    run().follow(stopped()!.case)
    expect(run().run).toBe(record)
    expect(runBeats()).not.toBe(steps)
    expect(runStandsAtStop()).toBe(true)
    const again = breakNumber()
    expect(again).toEqual(first)
    expect(again).not.toBe(first)
    expect(breakNumber()).toBe(again)
  })
})

describe('a run that left the stop a breakpoint made can be put back at it', () => {
  /** The three tickets with breakpoints on CI and Review, played to the second stop, which is handed back. */
  function atSecondStop() {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci', 'review'], true)
    run().play()
    playOn()
    run().play()
    playOn()
    expect(breakNumber()).toEqual({ which: 2, of: 6 })
    return stopped()!
  }

  /** A drawing whose inner diagrams the run reaches, with a breakpoint on a shape of the main one, played to its first stop. */
  function atStopOutside() {
    const spec = doorway()
    const withDiagrams = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    withDiagrams.factory = { scenarios: [scenario({ id: 's_in', name: 'Changes', starts: [{ at: { node: 'src' }, when: 0, count: 3 }] })], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
    useDoc.getState().setDocument(withDiagrams)
    open('simulate', 's_in')
    setBreakpoints(doc(), ['ok'], true)
    run().play()
    playOn()
    expect(stopped()).toMatchObject({ shape: 'ok', scope: '' })
    return stopped()!
  }

  /** The telling of four steps with a breakpoint on CI, played to its stop, which is handed back. */
  function atStopOfTelling() {
    open('story', 's_told')
    setBreakpoints(doc(), ['ci'], true)
    run().play()
    playOn()
    expect(stopped()).toMatchObject({ shape: 'ci', beat: 1 })
    return stopped()!
  }

  it('there is one to go back to once the run was stepped on by hand, sought far on or stepped back once, and none while it stands at the stop', () => {
    const stop = atSecondStop()
    expect(canGoBackToBreak()).toBe(false)
    run().stepForward()
    expect(playhead().time).toBeGreaterThan(stop.time)
    expect(canGoBackToBreak()).toBe(true)
    run().seek(runInternals.limit())
    expect(canGoBackToBreak()).toBe(true)
    run().seek(stop.time)
    expect(canGoBackToBreak()).toBe(false)
    run().stepBack()
    expect(playhead().time).toBeLessThan(stop.time)
    expect(canGoBackToBreak()).toBe(true)
  })

  it('there is one once a debugger’s step wrote its own stop over the one of the breakpoint, also at the very moment of that stop', () => {
    const stop = atSecondStop()
    useRunDebug.setState({ stopped: { ...stop, why: 'step' } })
    expect(runStandsAtStop()).toBe(true)
    expect(canGoBackToBreak()).toBe(true)
    run().stepForward()
    useRunDebug.setState({ stopped: { ...stop, time: playhead().time, why: 'step' } })
    expect(runStandsAtStop()).toBe(true)
    expect(canGoBackToBreak()).toBe(true)
  })

  it('there is one once the stage went into the diagram inside a shape while the run stands at the stop, and none once the stage shows the diagram of the stop again', async () => {
    atStopOutside()
    expect(canGoBackToBreak()).toBe(false)
    showDiagram('first')
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('first')
    expect(runStandsAtStop()).toBe(true)
    expect(canGoBackToBreak()).toBe(true)
    showDiagram('')
    await vi.advanceTimersByTimeAsync(10)
    expect(canGoBackToBreak()).toBe(false)
  })

  it('another run on the stage has none: what is remembered is of one run', () => {
    const stop = atSecondStop()
    run().stepForward()
    expect(canGoBackToBreak()).toBe(true)
    // The same drawing laid anew, with the same breakpoints: its run is worked out anew.
    useDoc.getState().setDocument(line())
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci', 'review'], true)
    expect(run().run).not.toBeNull()
    expect(run().run).not.toBe(stop.run)
    expect(canGoBackToBreak()).toBe(false)
  })

  it('there is none once the breakpoint of the shape was cleared, or every breakpoint, and none while a picture or a film is made; set again, there is one', () => {
    const stop = atSecondStop()
    run().stepForward()
    expect(canGoBackToBreak()).toBe(true)
    setBreakpoints(doc(), [stop.shape], false)
    expect(canGoBackToBreak()).toBe(false)
    setBreakpoints(doc(), [stop.shape], true)
    expect(canGoBackToBreak()).toBe(true)
    clearAllBreakpoints(doc())
    expect(canGoBackToBreak()).toBe(false)
    setBreakpoints(doc(), ['ci', 'review'], true)
    expect(canGoBackToBreak()).toBe(true)
    useUI.setState({ exporting: true })
    expect(canGoBackToBreak()).toBe(false)
    useUI.setState({ exporting: false })
    expect(canGoBackToBreak()).toBe(true)
  })

  it('a stop of a run in time is none of a telling, and a stop of a telling none of a run in time', () => {
    atSecondStop()
    run().stepForward()
    expect(canGoBackToBreak()).toBe(true)
    run().setMotion('beats')
    expect(canGoBackToBreak()).toBe(false)
    run().setMotion('time')
    expect(canGoBackToBreak()).toBe(true)
    atStopOfTelling()
    run().stepForward()
    expect(canGoBackToBreak()).toBe(true)
    run().setMotion('time')
    expect(canGoBackToBreak()).toBe(false)
  })

  it('in steps there is one once the telling was stepped on by hand or stepped back, and none while it stands on the step of the stop', () => {
    atStopOfTelling()
    expect(canGoBackToBreak()).toBe(false)
    run().stepForward()
    expect(run().beat).toBe(2)
    expect(canGoBackToBreak()).toBe(true)
    run().stepBack()
    expect(canGoBackToBreak()).toBe(false)
    run().stepBack()
    expect(run().beat).toBe(0)
    expect(canGoBackToBreak()).toBe(true)
  })

  it('after a step on by hand, and after a seek far on, the run is put back at the stop: a new stop of the breakpoint with the values of the one it left, and the same number', () => {
    const stop = atSecondStop()
    const number = breakNumber()
    for (const leave of [() => run().stepForward(), () => run().seek(runInternals.limit())]) {
      leave()
      expect(playhead().time).toBeGreaterThan(stop.time)
      expect(goBackToBreak()).toBe(true)
      expect(run().playing).toBe(false)
      expect(playhead().time).toBe(stop.time)
      expect(stopped()).not.toBe(stop)
      expect(stopped()).toEqual(stop)
      expect(runStandsAtStop()).toBe(true)
      expect(breakNumber()).toEqual(number)
      expect(canGoBackToBreak()).toBe(false)
    }
  })

  it('after one step back by hand it lands on the stop that was left, not on the one before it', () => {
    const stop = atSecondStop()
    run().stepBack()
    expect(playhead().time).toBeLessThan(stop.time)
    expect(goBackToBreak()).toBe(true)
    expect(playhead().time).toBe(stop.time)
    expect(stopped()).toEqual(stop)
    expect(breakNumber()).toEqual({ which: 2, of: 6 })
  })

  it('after a debugger’s step wrote its own stop, also at the very moment of the stop, the stop of the breakpoint is written again', () => {
    const stop = atSecondStop()
    for (const leave of [() => {}, () => run().stepForward()]) {
      leave()
      useRunDebug.setState({ stopped: { ...stop, time: playhead().time, why: 'step' } })
      expect(goBackToBreak()).toBe(true)
      expect(playhead().time).toBe(stop.time)
      expect(stopped()).not.toBe(stop)
      expect(stopped()).toEqual(stop)
      expect(breakNumber()).toEqual({ which: 2, of: 6 })
    }
  })

  it('after the stage went into the diagram inside a shape while the run stands at the stop, the playhead stays and the stage comes back to the diagram of the stop', async () => {
    const stop = atStopOutside()
    showDiagram('first')
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('first')
    expect(goBackToBreak()).toBe(true)
    expect(playhead().time).toBe(stop.time)
    expect(stopped()).not.toBe(stop)
    expect(stopped()).toEqual(stop)
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('')
    expect(canGoBackToBreak()).toBe(false)
  })

  it('where there is none to go back to, nothing moves and nothing is written: at the stop with its diagram on the stage, and in another run', () => {
    const stop = atSecondStop()
    expect(goBackToBreak()).toBe(false)
    expect(stopped()).toBe(stop)
    run().stepForward()
    expect(canGoBackToBreak()).toBe(true)
    useDoc.getState().setDocument(line())
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci', 'review'], true)
    run().seek(7)
    expect(goBackToBreak()).toBe(false)
    expect(playhead().time).toBe(7)
    expect(stopped()).toBe(stop)
  })

  it('after the run went on to a later stop, by Play and by the jump, the later stop is the one it goes back to', () => {
    atSecondStop()
    run().play()
    playOn()
    const third = stopped()!
    expect(breakNumber()).toEqual({ which: 3, of: 6 })
    run().seek(0)
    expect(goBackToBreak()).toBe(true)
    expect(playhead().time).toBe(third.time)
    expect(breakNumber()).toEqual({ which: 3, of: 6 })
    expect(goToNextBreak()).toBe(true)
    const fourth = stopped()!
    expect(breakNumber()).toEqual({ which: 4, of: 6 })
    run().stepBack()
    run().stepBack()
    expect(playhead().time).toBeLessThan(fourth.time)
    expect(goBackToBreak()).toBe(true)
    expect(playhead().time).toBe(fourth.time)
    expect(breakNumber()).toEqual({ which: 4, of: 6 })
  })

  it('while the run plays on from the stop, going back pauses it at the stop; Play then goes on from it and stops next at the next arrival', () => {
    const stop = atSecondStop()
    run().play()
    for (let frames = 0; frames < 3; frames++) advancePlayback(FRAME, true)
    expect(run().playing).toBe(true)
    expect(playhead().time).toBeGreaterThan(stop.time)
    expect(goBackToBreak()).toBe(true)
    expect(run().playing).toBe(false)
    expect(playhead().time).toBe(stop.time)
    expect(runStandsAtStop()).toBe(true)
    run().play()
    playOn()
    expect(breakNumber()).toEqual({ which: 3, of: 6 })
  })

  it('back at a stop of the run’s first moment, Play moves the clock: it does not stop there a second time, and stops next at the second arrival', () => {
    open('simulate', 's_three')
    setBreakpoints(doc(), ['tickets'], true)
    const [, second] = arrivals()
    run().play()
    expect(playOn()).toBe(1)
    expect(playhead().time).toBe(0)
    // One frame of the clock: it has let that stop go, and the run has not come to the next.
    run().play()
    advancePlayback(FRAME, true)
    run().pause()
    expect(playhead().time).toBeGreaterThan(0)
    expect(playhead().time).toBeLessThan(second.time)
    expect(goBackToBreak()).toBe(true)
    expect(playhead().time).toBe(0)
    expect(breakNumber()).toEqual({ which: 1, of: 3 })
    run().play()
    advancePlayback(FRAME, true)
    expect(playhead().time).toBeGreaterThan(0)
    expect(run().playing).toBe(true)
    playOn()
    expect(playhead().time).toBe(second.time)
    expect(stopped()).toMatchObject({ case: second.case, time: second.time })
  })

  it('in steps, after a step on and after one step back by hand, the telling stands on the step of the stop again, at rest; Play then plays on', () => {
    const stop = atStopOfTelling()
    for (const leave of [() => run().stepForward(), () => run().stepBack()]) {
      leave()
      expect(run().beat).not.toBe(1)
      expect(goBackToBreak()).toBe(true)
      expect(run().playing).toBe(false)
      expect(run().beat).toBe(1)
      expect(runInternals.head.progress).toBe(1)
      expect(stopped()).not.toBe(stop)
      expect(stopped()).toEqual(stop)
      expect(breakNumber()).toEqual({ which: 1, of: 1 })
    }
    run().play()
    for (let frames = 0; run().beat < 2 && frames < 60 * 30; frames++) advancePlayback(FRAME, true)
    expect(run().beat).toBe(2)
    expect(run().playing).toBe(true)
  })

  it('in steps the step is asked again: where the list of steps was made anew and that step no longer shows the work arriving there, there is none to go back to and nothing moves', () => {
    const drawing = line()
    drawing.factory!.scenarios.push(twoHops())
    useDoc.getState().setDocument(drawing)
    open('story', 's_two_hops')
    setBreakpoints(doc(), ['ci'], true)
    expect(goToNextBreak()).toBe(true)
    const stop = stopped()!
    expect(stop).toMatchObject({ beat: 0, shape: 'ci' })
    run().stepForward()
    expect(canGoBackToBreak()).toBe(true)
    // The piece of work is followed: each hop is a step of its own now, and the first no longer reaches CI.
    const steps = runBeats()
    run().follow(stop.case)
    expect(runBeats()).not.toBe(steps)
    expect(runBeats()).toHaveLength(4)
    const stood = run().beat
    expect(canGoBackToBreak()).toBe(false)
    expect(goBackToBreak()).toBe(false)
    expect(run().beat).toBe(stood)
    // Let go, the steps are those of the stop again, and so is the way back.
    run().follow(null)
    expect(goBackToBreak()).toBe(true)
    expect(run().beat).toBe(0)
    expect(stopped()).toEqual(stop)
  })

  it('says why there is none to go back to, and nothing while there is one: none remembered before a stop and in another run, at the stop, and the breakpoint of the stop cleared, alone or with every other', () => {
    useDoc.getState().setDocument(line())
    open('simulate', 's_three')
    expect(whyNoBreakToGoBackTo()).toBe('none')
    const stop = atSecondStop()
    expect(whyNoBreakToGoBackTo()).toBe('atIt')
    run().stepForward()
    expect(whyNoBreakToGoBackTo()).toBeNull()
    setBreakpoints(doc(), [stop.shape], false)
    expect(whyNoBreakToGoBackTo()).toBe('cleared')
    clearAllBreakpoints(doc())
    expect(whyNoBreakToGoBackTo()).toBe('cleared')
    setBreakpoints(doc(), ['ci', 'review'], true)
    expect(whyNoBreakToGoBackTo()).toBeNull()
    // While a picture or a film is made no breakpoint stops a run: there is none, and its breakpoint is not said to be cleared.
    useUI.setState({ exporting: true })
    expect(whyNoBreakToGoBackTo()).toBe('none')
    useUI.setState({ exporting: false })
    expect(whyNoBreakToGoBackTo()).toBeNull()
    // Back on the stop by hand: the run stands at it, and its breakpoint cleared there says that first.
    run().seek(stop.time)
    expect(whyNoBreakToGoBackTo()).toBe('atIt')
    setBreakpoints(doc(), [stop.shape], false)
    expect(whyNoBreakToGoBackTo()).toBe('cleared')
    // The same drawing laid anew: its run is another run.
    useDoc.getState().setDocument(line())
    open('simulate', 's_three')
    setBreakpoints(doc(), ['ci', 'review'], true)
    expect(whyNoBreakToGoBackTo()).toBe('none')
  })

  it('says that none is remembered where the run goes another way than at the stop: a stop in time asked in steps, and a stop of a telling asked in time', () => {
    atSecondStop()
    run().stepForward()
    run().setMotion('beats')
    expect(whyNoBreakToGoBackTo()).toBe('none')
    run().setMotion('time')
    expect(whyNoBreakToGoBackTo()).toBeNull()
    atStopOfTelling()
    expect(whyNoBreakToGoBackTo()).toBe('atIt')
    run().stepForward()
    expect(whyNoBreakToGoBackTo()).toBeNull()
    run().setMotion('time')
    expect(whyNoBreakToGoBackTo()).toBe('none')
  })

  it('in steps it says that the steps are other steps where that step no longer shows the work arriving there: with the piece of the stop followed since, and with a followed piece let go since; nothing once the steps are those of the stop again', () => {
    const drawing = line()
    drawing.factory!.scenarios.push(twoHops())
    useDoc.getState().setDocument(drawing)
    open('story', 's_two_hops')
    setBreakpoints(doc(), ['ci'], true)
    expect(goToNextBreak()).toBe(true)
    const piece = stopped()!.case
    run().stepForward()
    expect(whyNoBreakToGoBackTo()).toBeNull()
    run().follow(piece)
    expect(whyNoBreakToGoBackTo()).toBe('otherSteps')
    expect(canGoBackToBreak()).toBe(false)
    run().follow(null)
    expect(whyNoBreakToGoBackTo()).toBeNull()
    // The other way round: the stop is made while the piece is followed, on a later step than the one that shows CI with none followed.
    run().follow(piece)
    run().seekBeat(0)
    expect(goToNextBreak()).toBe(true)
    expect(stopped()!.beat).toBeGreaterThan(0)
    run().stepForward()
    expect(whyNoBreakToGoBackTo()).toBeNull()
    run().follow(null)
    expect(whyNoBreakToGoBackTo()).toBe('otherSteps')
    expect(goBackToBreak()).toBe(false)
    run().follow(piece)
    expect(whyNoBreakToGoBackTo()).toBeNull()
  })
})

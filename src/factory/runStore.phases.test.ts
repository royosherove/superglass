import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FactoryRun, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { clearAllBreakpoints, setBreakpoints } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import type { FactoryView } from '../store/uiStore'
import { breaksOutOfRun, breaksOutOfTelling } from './breakStop'
import { graphOfRun, openScenario, REDO_DELAY, runNamesGraph, useRun } from './runStore'
import { hold, LATER, NEXT, TODAY, twoPhases } from './runStore.phasesTestkit'

/*
 * A run where a phase holds the stage is of the drawing as of that phase. The product's own engine works these
 * records out, on a drawing of two phases: a source, a step, a shape with a diagram inside, and a last shape. The last
 * shape, the connector to it, and the second shape inside with its connector come in with the second phase.
 */

const run = () => useRun.getState()
const record = (): FactoryRun => run().run!
/** Everywhere the record has work: the shapes and the connectors of its spans. */
const places = (): string[] => [...new Set(record().spans.map((span) => span.at))]
const stations = (): string[] => [...graphOfRun().stations.keys()]
const moment = (): void => {
  vi.advanceTimersByTime(REDO_DELAY)
}

/** The views in which a phase holds the stage. The phase is laid on the stage by hand here, so no view decides. */
const VIEWS: FactoryView[] = ['phases', 'build', 'story', 'simulate', 'observe']

beforeEach(() => {
  vi.useFakeTimers()
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'phases', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  hold(null)
  useDoc.getState().setDocument(twoPhases())
})

afterEach(() => {
  hold(null)
  vi.useRealTimers()
})

describe.each(VIEWS)('what a run is of where a phase holds the stage, in the view %s', (view) => {
  beforeEach(() => {
    useUI.setState({ factoryView: view })
  })

  it('with no phase holding, the graph and a played run are of the whole drawing', () => {
    expect(stations()).toEqual(expect.arrayContaining(['late', 'w/in2']))
    run().play()
    expect(places()).toEqual(expect.arrayContaining(LATER))
  })

  it('with the first phase holding, the graph has no shape that comes in later and no work of a played run is there, inside a shape too', () => {
    hold(TODAY)
    expect(stations()).toEqual(expect.arrayContaining(['src', 'w', 'w/in1']))
    expect(stations().filter((id) => LATER.includes(id))).toEqual([])
    run().play()
    expect(run().status).toBe('ready')
    expect(places()).toEqual(expect.arrayContaining(['w/in1']))
    expect(places().filter((at) => LATER.includes(at))).toEqual([])
    expect(Object.keys(record().stations).filter((id) => LATER.includes(id))).toEqual([])
  })

  it('with the second phase holding, the work goes on to what came in with it', () => {
    hold(NEXT)
    run().play()
    expect(places()).toEqual(expect.arrayContaining(LATER))
  })

  it('runs the diagram inside a shape alone as of the phase too', () => {
    // No work reaches the shape: its diagram, once open, is run alone.
    useDoc.getState().apply((doc) => {
      delete doc.edges.toW
    })
    useDoc.getState().enterDiagram('w')
    run().play()
    expect(places()).toEqual(expect.arrayContaining(['in1', 'in2', 'i1']))
    hold(TODAY)
    moment()
    expect(places()).toContain('in1')
    expect(places().filter((at) => ['in2', 'i1'].includes(at))).toEqual([])
  })

  it('hands a view the graph that the run names its shapes in: as of the phase, for the whole drawing and for the open diagram run alone', () => {
    const named = (): string[] => [...runNamesGraph().stations.keys(), ...runNamesGraph().links.keys()]
    hold(TODAY)
    run().play()
    expect(named()).toEqual(expect.arrayContaining(['src', 'w/in1']))
    expect(named().filter((id) => LATER.includes(id))).toEqual([])
    hold(null)
    useDoc.getState().apply((doc) => {
      delete doc.edges.toW
    })
    useDoc.getState().enterDiagram('w')
    run().play()
    moment()
    expect(run().alone).toBe(true)
    expect(named()).toEqual(expect.arrayContaining(['in1', 'in2', 'i1']))
    hold(TODAY)
    moment()
    expect(named()).toContain('in1')
    expect(named().filter((id) => ['in2', 'i1'].includes(id))).toEqual([])
  })

  it('runs the scenario as the drawing of the phase has it, and leaves the scenario as it is written', () => {
    const id = useDoc.getState().addScenario({ name: 'Two starts', starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'late' }, when: 60 }] })
    useUI.getState().setScenario(id)
    hold(TODAY)
    run().play()
    expect(record().scenario.starts.map((start) => start.at)).toEqual([{ node: 'src' }])
    expect(openScenario().starts).toHaveLength(2)
    expect(places().filter((at) => LATER.includes(at))).toEqual([])
    hold(null)
    moment()
    expect(record().scenario.starts).toHaveLength(2)
  })
})

describe('a press on another phase with a run on the stage', () => {
  it.each(['phases', 'story'] as const)('in the view %s it goes on playing: the run is called old, then is of the phase now shown a moment later, the playhead kept', (view) => {
    useUI.setState({ factoryView: view })
    hold(TODAY)
    run().play()
    run().seekBeat(1)
    run().play()
    const first = record()
    hold(NEXT)
    expect(run().status).toBe('old')
    expect(run().run).toBe(first)
    moment()
    expect(run().status).toBe('ready')
    expect(run().run).not.toBe(first)
    expect(places()).toEqual(expect.arrayContaining(LATER))
    expect(run().playing).toBe(true)
    expect(run().beat).toBe(1)
  })

  it('goes on playing where it stood when the story that fits the phase is taken in hand with the press, and starts over for a story chosen later', async () => {
    const story = (name: string): ID => useDoc.getState().addScenario({ name })
    const [one, other, third] = [story('One'), story('Other'), story('Third')]
    useUI.getState().setScenario(one)
    hold(TODAY)
    run().play()
    run().seekBeat(1)
    run().play()
    // As the phases' window does it: the phase first, the story in the same press.
    hold(NEXT)
    useUI.getState().setScenario(other)
    moment()
    expect(record().scenario.id).toBe(other)
    expect(run().playing).toBe(true)
    expect(run().beat).toBe(1)
    await Promise.resolve()
    useUI.getState().setScenario(third)
    expect(run().playing).toBe(false)
    expect(run().beat).toBe(-1)
  })

  it('stays paused where it stood when it was paused', () => {
    hold(NEXT)
    run().play()
    run().pause()
    run().seekBeat(2)
    hold(TODAY)
    moment()
    expect(run().status).toBe('ready')
    expect(places().filter((at) => LATER.includes(at))).toEqual([])
    expect(run().playing).toBe(false)
    expect(run().beat).toBeLessThanOrEqual(2)
  })

  it('from a phase to all phases at once and back: the run follows', () => {
    hold(TODAY)
    run().play()
    hold(null)
    moment()
    expect(places()).toEqual(expect.arrayContaining(LATER))
    hold(TODAY)
    moment()
    expect(places().filter((at) => LATER.includes(at))).toEqual([])
  })

  it('makes no run where none is on the stage', () => {
    hold(TODAY)
    hold(NEXT)
    moment()
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
  })

  it('the same phase told again leaves the run as it is', () => {
    hold(TODAY)
    run().play()
    const first = record()
    hold(TODAY)
    moment()
    expect(run().run).toBe(first)
    expect(run().status).toBe('ready')
  })
})

describe('a breakpoint on a shape that the phase on the stage lacks', () => {
  afterEach(() => {
    clearAllBreakpoints(useDoc.getState().doc)
  })

  it.each([
    ['story', breaksOutOfTelling],
    ['simulate', breaksOutOfRun],
  ] as const)('in the view %s stops nothing: it is among the breakpoints that the run never comes to, and is met again with all phases at once', (view, never) => {
    useUI.setState({ factoryView: view })
    setBreakpoints(useDoc.getState().doc, ['late'], true)
    hold(TODAY)
    run().play()
    expect(never()).toEqual(['late'])
    hold(null)
    moment()
    expect(never()).toEqual([])
  })
})

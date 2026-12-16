import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryOf } from '../model/factory'
import type { FactoryRun, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { clearAllBreakpoints, setBreakpoints } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import type { FactoryView } from '../store/uiStore'
import { breaksOutOfRun, breaksOutOfTelling } from './breakStop'
import { graphOfRun, openScenario, phaseOfRun, REDO_DELAY, runNamesGraph, useRun } from './runStore'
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

describe('which phase the run on the stage is of', () => {
  const of = (): ID | null => phaseOfRun()?.id ?? null

  beforeEach(() => {
    useUI.setState({ factoryView: 'simulate' })
  })

  afterEach(() => {
    useUI.setState({ phaseAt: null })
  })

  it('is none with all phases at once, and none while no run is on the stage', () => {
    hold(TODAY)
    expect(of()).toBeNull()
    hold(null)
    run().play()
    expect(run().status).toBe('ready')
    expect(of()).toBeNull()
  })

  it('is each phase once its run stands, as the drawing holds it: its id and its name', () => {
    hold(TODAY)
    run().play()
    expect(phaseOfRun()).toEqual({ id: TODAY, name: 'Today' })
    hold(NEXT)
    moment()
    expect(phaseOfRun()).toEqual({ id: NEXT, name: 'Next' })
  })

  it('is none in the moment after a press on another phase, while the run of the phase before still stands, and the phase now shown once the run is worked out again', () => {
    hold(TODAY)
    run().play()
    hold(NEXT)
    expect(run().status).toBe('old')
    expect(of()).toBeNull()
    moment()
    expect(run().status).toBe('ready')
    expect(of()).toBe(NEXT)
  })

  it('is none while a run is being worked out', () => {
    hold(TODAY)
    run().play()
    expect(of()).toBe(TODAY)
    useRun.setState({ status: 'working' })
    expect(of()).toBeNull()
  })

  it('is the phase while its run plays', () => {
    hold(TODAY)
    run().play()
    run().seekBeat(1)
    run().play()
    expect(run().playing).toBe(true)
    expect(of()).toBe(TODAY)
  })

  it('is the phase for the diagram inside a shape run alone', () => {
    useDoc.getState().apply((doc) => {
      delete doc.edges.toW
    })
    useDoc.getState().enterDiagram('w')
    hold(TODAY)
    run().play()
    expect(run().alone).toBe(true)
    expect(of()).toBe(TODAY)
  })

  it('is none for a recorded run', () => {
    hold(TODAY)
    run().play()
    expect(of()).toBe(TODAY)
    useRun.setState({ run: { ...record(), source: 'recorded' } })
    expect(of()).toBeNull()
  })

  it('is none in Bottleneck, where no phase holds the stage whatever is in hand', () => {
    useUI.setState({ factoryView: 'bottleneck', phaseAt: TODAY })
    run().play()
    expect(run().status).toBe('ready')
    expect(of()).toBeNull()
  })

  it('is none in Basic, where a phase holds the stage and a run is of the whole document', () => {
    hold(TODAY)
    run().play()
    expect(of()).toBe(TODAY)
    useUI.setState({ appMode: 'basic' })
    expect(useUI.getState().phaseHolds?.phase).toBe(TODAY)
    expect(of()).toBeNull()
  })
})

describe('the name of a run that is kept', () => {
  const kept = (): string[] => factoryOf(useDoc.getState().doc).kept.map((one) => one.name)

  beforeEach(() => {
    useUI.setState({ factoryView: 'simulate' })
  })

  it('with all phases at once is its count alone, and with a phase holding ends with the name of the phase in round brackets', () => {
    run().play()
    run().keep()
    hold(TODAY)
    moment()
    run().keep()
    hold(NEXT)
    moment()
    run().keep()
    expect(kept()).toEqual(['Run 1', 'Run 2 (Today)', 'Run 3 (Next)'])
  })

  it('in the moment after a press on another phase names no phase: never the phase that only holds now', () => {
    hold(TODAY)
    run().play()
    hold(NEXT)
    run().keep()
    expect(kept()).toEqual(['Run 1'])
  })

  it('is the name that is handed in, as it is handed', () => {
    hold(TODAY)
    run().play()
    run().keep('Before the pilot')
    expect(kept()).toEqual(['Before the pilot'])
  })

  it('has the name of the phase on one line, with no mark that is not seen', () => {
    const [BREAK, TURNS] = [0x0a, 0x202e].map((code) => String.fromCodePoint(code))
    useDoc.getState().apply((doc) => {
      doc.phases![0].name = `Pi${BREAK}lot${TURNS}`
    })
    hold(TODAY)
    run().play()
    run().keep()
    const [name] = kept()
    expect(name.startsWith('Run 1 (Pi lot')).toBe(true)
    expect(name.endsWith(')')).toBe(true)
    expect(name).not.toContain(BREAK)
    expect(name).not.toContain(TURNS)
  })

  it('cuts a long name of a phase inside the brackets: the name has forty letters at the most and its bracket closes', () => {
    useDoc.getState().apply((doc) => {
      doc.phases![0].name = 'P'.repeat(45)
    })
    hold(TODAY)
    run().play()
    run().keep()
    expect(kept()).toEqual([`Run 1 (${'P'.repeat(31)}${String.fromCharCode(0x2026)})`])
    expect(kept()[0]).toHaveLength(40)
  })
})

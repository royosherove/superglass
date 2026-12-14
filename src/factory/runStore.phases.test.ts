import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { docAsOf } from '../model/phases'
import type { ArchDocument, FactoryRun, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { factoryDoc } from './engine/testkit'
import { factoryGraph, openScenario, REDO_DELAY, useRun } from './runStore'

/*
 * A run where a phase holds the stage is of the drawing as of that phase. The product's own engine works these
 * records out, on a drawing of two phases: a source, a step, a shape with a diagram inside, and a last shape. The last
 * shape, the connector to it, and the second shape inside with its connector come in with the second phase.
 */

const TODAY = 'today'
const NEXT = 'next'
/** The stations and connectors that are there from the second phase on, as a run names them. */
const LATER = ['late', 'toLate', 'w/in2', 'w/i1']

function drawing(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'src', role: 'source', by: 'system' }, { id: 'mid', takes: 5 }, { id: 'w', inside: 'in' }, { id: 'late', takes: 30 }],
    [
      { id: 'toMid', from: 'src', to: 'mid' },
      { id: 'toW', from: 'mid', to: 'w' },
      { id: 'toLate', from: 'w', to: 'late' },
    ],
    { in: { shapes: [{ id: 'in1', takes: 10 }, { id: 'in2', takes: 20 }], connectors: [{ id: 'i1', from: 'in1', to: 'in2' }] } },
  )
  doc.phases = [
    { id: TODAY, name: 'Today' },
    { id: NEXT, name: 'Next' },
  ]
  doc.nodes.late.phase = NEXT
  doc.edges.toLate.phase = NEXT
  doc.diagrams!.in.nodes.in2.phase = NEXT
  doc.diagrams!.in.edges.i1.phase = NEXT
  return doc
}

const run = () => useRun.getState()
const record = (): FactoryRun => run().run!
/** Everywhere the record has work: the shapes and the connectors of its spans. */
const places = (): string[] => [...new Set(record().spans.map((span) => span.at))]
const stations = (): string[] => [...factoryGraph().stations.keys()]
const moment = (): void => {
  vi.advanceTimersByTime(REDO_DELAY)
}

/** A phase holds the stage, as the view Phases makes it hold; null: all phases at once. */
function hold(phase: ID | null): void {
  const { doc } = useDoc.getState()
  useUI.getState().holdPhase(phase === null ? null : { phase, shapes: Object.keys(docAsOf(doc, phase).nodes), gone: [] })
}

beforeEach(() => {
  vi.useFakeTimers()
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'phases', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  hold(null)
  useDoc.getState().setDocument(drawing())
})

afterEach(() => {
  hold(null)
  vi.useRealTimers()
})

describe('what a run is of where a phase holds the stage', () => {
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
  it('goes on playing: the run is called old, then is of the phase now shown a moment later, the playhead kept', () => {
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

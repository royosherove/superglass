import { describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../factory/engine'
import type { FactoryGraph } from '../factory/engine'
import { doorway, ticketToPr, toldTicketSteps, waitingPlace } from '../factory/engine/testcases'
import { factory, factoryDoc, scenario, spansOf } from '../factory/engine/testkit'
import { factoryOf } from '../model/factory'
import type { FactoryRun, RunItem, RunSpan } from '../model/types'
import { loadSample } from '../samples'
import { arrivalsAt, arrivalsOfBeat, arrivalsThatStop, nextArrival } from './arrivals'
import type { Arrival } from './arrivals'

/**
 * Where work arrives in a record (the brief's rules 2 and 3): on a record written by hand, where every moment
 * is in sight, and on the engine's fixtures and the example "Ticket to merged pull request", where the record
 * is the product's own.
 */

const at = (...shapes: string[]): ReadonlySet<string> => new Set(shapes)
const said = (list: readonly Arrival[]): string[] => list.map((a) => `${a.time} ${a.station} item ${a.item} ${a.does}`)

/* ------------------------------------------------------------- a record by hand */

/** source > agent > (calls gateway) > pr (takes no time) > review > done, and review may send work back to agent. */
function line(): FactoryGraph {
  return factory(
    [
      { id: 'source', role: 'source' },
      { id: 'agent', takes: 100 },
      { id: 'gateway', takes: 1 },
      { id: 'pr' },
      { id: 'review', takes: 50 },
      { id: 'done' },
    ],
    [
      { id: 'e1', from: 'source', to: 'agent' },
      { id: 'call', from: 'agent', to: 'gateway', role: 'call' },
      { id: 'e2', from: 'agent', to: 'pr' },
      { id: 'e3', from: 'pr', to: 'review' },
      { id: 'e4', from: 'review', to: 'done', on: 'approved' },
      { id: 'back', from: 'review', to: 'agent', on: 'changed' },
    ],
  )
}

function item(id: number, over: Partial<RunItem> = {}): RunItem {
  return { id, case: id, parent: null, call: false, kinds: [[0, 'task']], born: 0, ended: null, fate: 'open', into: null, outcome: '', count: 1, cost: 0, tokens: 0, ...over }
}

let spanId = 0
function span(of: number, kind: RunSpan['kind'], where: string, start: number, end = start, over: Partial<RunSpan> = {}): RunSpan {
  return { id: spanId++, item: of, case: over.case ?? of, kind, at: where, start, end, ...over }
}

/** One piece of work (item 0) with one call (item 1), sent back once by the review; a second piece (item 2) behind it. */
function record(): FactoryRun {
  spanId = 0
  const spans = [
    span(0, 'work', 'source', 0, 10),
    span(0, 'move', 'e1', 10),
    span(0, 'wait', 'agent', 10, 20, { lap: 1 }),
    span(0, 'work', 'agent', 20, 120, { lap: 1 }),
    span(1, 'move', 'call', 30, 30, { case: 0 }),
    span(1, 'work', 'gateway', 30, 31, { case: 0 }),
    span(1, 'move', 'call', 31, 31, { case: 0, back: true }),
    span(2, 'work', 'source', 40, 50),
    span(2, 'move', 'e1', 50),
    span(2, 'wait', 'agent', 50, 300, { lap: 1 }),
    span(0, 'move', 'e2', 120),
    span(0, 'move', 'e3', 120),
    span(0, 'work', 'review', 120, 170, { lap: 1 }),
    span(0, 'move', 'back', 170),
    span(0, 'work', 'agent', 170, 270, { lap: 2 }),
    span(0, 'move', 'e2', 270),
    span(0, 'move', 'e3', 270),
    span(0, 'work', 'review', 270, 320, { lap: 2 }),
    span(0, 'move', 'e4', 320),
  ]
  const run = simulate(line(), scenario())
  return { ...run, items: [item(0), item(1, { case: 0, parent: 0, call: true }), item(2)], spans }
}

describe('an arrival is a hop into a shape', () => {
  it('is at the moment of the hop, never at the start of a span: work that waited first has arrived when it came', () => {
    const run = record()
    // Item 0 waits at the agent from 10 and is worked on from 20: it arrived at 10, once.
    expect(said(arrivalsAt(run, line(), at('agent'))).filter((line) => line.includes('item 0')).slice(0, 1)).toEqual(['10 agent item 0 stays'])
    expect(arrivalsAt(run, line(), at('agent')).some((a) => a.time === 20)).toBe(false)
  })

  it('a call arrives where it is sent, and its answer on the way back arrives nowhere', () => {
    const run = record()
    expect(said(arrivalsAt(run, line(), at('gateway')))).toEqual(['30 gateway item 1 stays'])
    // The answer comes back along the same connector at 31: nothing arrives at the agent then.
    expect(arrivalsAt(run, line(), at('agent')).some((a) => a.time === 31)).toBe(false)
    expect(arrivalsAt(run, line(), at('gateway'))[0].case).toBe(0)
  })

  it('work that comes a second time arrives again, on its second lap', () => {
    const run = record()
    const own = arrivalsAt(run, line(), at('agent')).filter((a) => a.item === 0)
    expect(own.map((a) => [a.time, a.lap])).toEqual([
      [10, 1],
      [170, 2],
    ])
  })

  it('says what the work does there: it stays, it passes a shape that takes no time, it ends', () => {
    const run = record()
    expect(said(arrivalsAt(run, line(), at('review')))).toEqual(['120 review item 0 stays', '270 review item 0 stays'])
    // The pull request takes no time: the work hops on in the moment it came, and leaves no span there.
    expect(spansOf(run, { at: 'pr' })).toHaveLength(0)
    expect(said(arrivalsAt(run, line(), at('pr')))).toEqual(['120 pr item 0 passes', '270 pr item 0 passes'])
    expect(said(arrivalsAt(run, line(), at('done')))).toEqual(['320 done item 0 ends'])
  })

  it('a span of no length at the shape is no stay: the work passes when it hops on in the same moment, and ends when nothing follows', () => {
    const run = record()
    // The pull request leaves a span of no length at each visit; the end one too.
    const at = (index: number): number => run.spans.findIndex((s, i) => i >= index && s.kind === 'move' && s.at === 'e3')
    const first = at(0)
    run.spans.splice(first, 0, span(0, 'work', 'pr', 120, 120, { lap: 1 }))
    const second = at(first + 2)
    run.spans.splice(second, 0, span(0, 'work', 'pr', 270, 270, { lap: 2 }))
    run.spans.push(span(0, 'work', 'done', 320, 320))
    expect(said(arrivalsAt(run, line(), new Set(['pr', 'done'])))).toEqual(['120 pr item 0 passes', '270 pr item 0 passes', '320 done item 0 ends'])
    expect(arrivalsAt(run, line(), new Set(['pr', 'done'])).map((a) => a.lap)).toEqual([1, 2, 1])
  })

  it('work has arrived where it enters, though no hop brought it', () => {
    const run = record()
    expect(said(arrivalsAt(run, line(), at('source')))).toEqual(['0 source item 0 enters', '40 source item 2 enters'])
  })

  it('lists the arrivals at every shape asked for in the order of time, and those of no other shape', () => {
    const run = record()
    const list = arrivalsAt(run, line(), at('agent', 'done'))
    expect(said(list)).toEqual(['10 agent item 0 stays', '50 agent item 2 stays', '170 agent item 0 stays', '320 done item 0 ends'])
    expect(arrivalsAt(run, line(), at())).toEqual([])
  })

  it('is remembered for the record and the set, and a record that has grown is read on', () => {
    const run = record()
    const graph = line()
    const shapes = at('agent', 'review')
    const first = arrivalsAt(run, graph, shapes)
    expect(arrivalsAt(run, graph, shapes)).toBe(first)
    // The record grows by a second visit of the second piece: the same list, longer.
    run.spans.push(span(2, 'work', 'agent', 300, 400, { lap: 1 }), span(2, 'move', 'e2', 400), span(2, 'move', 'e3', 400))
    const grown = arrivalsAt(run, graph, shapes)
    expect(grown).toBe(first)
    expect(said(grown).slice(-1)).toEqual(['400 review item 2 ends'])
    // What followed says what the work does there: one span more, and it stays.
    run.spans.push(span(2, 'work', 'review', 400, 450, { lap: 1 }))
    expect(said(arrivalsAt(run, graph, shapes)).slice(-1)).toEqual(['400 review item 2 stays'])
    // Another set is another answer.
    expect(said(arrivalsAt(run, graph, at('done')))).toEqual(['320 done item 0 ends'])
  })
})

describe('the next arrival', () => {
  it('is the first one strictly after a moment: a run that goes on from an arrival does not stop at it again', () => {
    const list = arrivalsAt(record(), line(), at('agent'))
    expect(nextArrival(list, 0, 1000)?.time).toBe(10)
    expect(nextArrival(list, 10, 1000)?.time).toBe(50)
    expect(nextArrival(list, 9.999, 1000)?.time).toBe(10)
    expect(nextArrival(list, 170, 1000)).toBeUndefined()
  })

  it('is none past the moment the clock goes up to, and one that is exactly there', () => {
    const list = arrivalsAt(record(), line(), at('agent'))
    expect(nextArrival(list, 10, 49.9)).toBeUndefined()
    expect(nextArrival(list, 10, 50)?.time).toBe(50)
  })

  it('keeps to one piece of work when one is named: a call of it counts, another piece does not', () => {
    const run = record()
    const list = arrivalsAt(run, line(), at('agent', 'gateway'))
    expect(nextArrival(list, 10, 1000, { case: 0 })?.station).toBe('gateway')
    expect(nextArrival(list, 30, 1000, { case: 0 })?.time).toBe(170)
    expect(nextArrival(list, 10, 1000, { case: 2 })?.time).toBe(50)
    expect(nextArrival(list, 50, 1000, { case: 2 })).toBeUndefined()
  })
})

describe('the arrivals that a run in time stops for', () => {
  /** The record by hand with a third piece of work (item 3) that enters in the moment in which item 2 does. */
  function withTwoTogether(): FactoryRun {
    const run = record()
    const after = run.spans.findIndex((s) => s.item === 2 && s.at === 'source')
    run.spans.splice(after + 1, 0, span(3, 'work', 'source', 40, 50))
    run.items.push(item(3))
    return run
  }

  /** The record of twenty pieces of work that enter the engine's doorway in one moment. */
  function twentyAtOnce(): { run: FactoryRun; graph: FactoryGraph; all: ReadonlySet<string> } {
    const spec = doorway()
    const graph = factory(spec.shapes, spec.connectors, spec.inner)
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 20 }] }))
    return { run, graph, all: new Set([...graph.stations.values()].map((station) => station.nodeId)) }
  }

  /** The list walked by the next arrival alone: from before its first moment, then from each answer on. */
  function walked(list: readonly Arrival[], only: { case?: number } = {}): Arrival[] {
    const met: Arrival[] = []
    for (let next = nextArrival(list, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, only); next; next = nextArrival(list, next.time, Number.POSITIVE_INFINITY, only)) met.push(next)
    return met
  }

  it('two pieces of work that arrive in one moment are one stop, named for the first of them', () => {
    const list = arrivalsAt(withTwoTogether(), line(), at('source'))
    expect(said(list)).toEqual(['0 source item 0 enters', '40 source item 2 enters', '40 source item 3 enters'])
    expect(said(arrivalsThatStop(list))).toEqual(['0 source item 0 enters', '40 source item 2 enters'])
    // On a record of the engine: twenty pieces enter together, and the run stops there once.
    const { run, graph } = twentyAtOnce()
    const entered = arrivalsAt(run, graph, at('src'))
    expect(entered).toHaveLength(20)
    expect(arrivalsThatStop(entered)).toEqual([entered[0]])
  })

  it('work that a shape passes on in the same moment to another shape of the list is one stop, named for the shape it came to first', () => {
    const list = arrivalsAt(record(), line(), at('pr', 'review'))
    expect(said(list)).toEqual(['120 pr item 0 passes', '120 review item 0 stays', '270 pr item 0 passes', '270 review item 0 stays'])
    expect(said(arrivalsThatStop(list))).toEqual(['120 pr item 0 passes', '270 pr item 0 passes'])
  })

  it('with one piece of work named, only its arrivals stop: its first of a moment, though another piece came before it there', () => {
    const run = record()
    const list = arrivalsAt(run, line(), at('agent', 'gateway'))
    expect(arrivalsThatStop(list).map((a) => a.time)).toEqual([10, 30, 50, 170])
    expect(arrivalsThatStop(list, { case: 0 }).map((a) => a.time)).toEqual([10, 30, 170])
    expect(arrivalsThatStop(list, { case: 2 }).map((a) => a.time)).toEqual([50])
    expect(said(arrivalsThatStop(arrivalsAt(withTwoTogether(), line(), at('source')), { case: 3 }))).toEqual(['40 source item 3 enters'])
  })

  it('are none where no work arrives, and none of a piece that arrives nowhere', () => {
    expect(arrivalsThatStop([])).toEqual([])
    expect(arrivalsThatStop(arrivalsAt(record(), line(), at('nowhere')))).toEqual([])
    expect(arrivalsThatStop(arrivalsAt(record(), line(), at('agent')), { case: 7 })).toEqual([])
  })

  it('are what the next arrival answers from before the first moment and then from each answer on: one for each moment, its first', () => {
    const everywhere = at('source', 'agent', 'gateway', 'pr', 'review', 'done')
    const { run, graph, all } = twentyAtOnce()
    const lists = [arrivalsAt(withTwoTogether(), line(), everywhere), arrivalsAt(run, graph, all)]
    for (const list of lists) {
      expect(list.length).toBeGreaterThan(new Set(list.map((a) => a.time)).size)
      for (const piece of [undefined, list[list.length - 1].case]) {
        const own = list.filter((a) => piece === undefined || a.case === piece)
        const stops = arrivalsThatStop(list, { case: piece })
        expect(stops).toEqual(walked(list, { case: piece }))
        // One for each moment at which the piece arrives, and each the first of its moment.
        expect(stops.map((a) => a.time)).toEqual([...new Set(own.map((a) => a.time))])
        for (const stop of stops) expect(stop).toBe(own.find((a) => a.time === stop.time))
      }
    }
  })
})

/* ---------------------------------------------------------- the engine's fixtures */

describe('on the engine’s own records', () => {
  it('a waiting place that has room hands work straight on and leaves no span: the work arrived all the same', () => {
    const spec = waitingPlace()
    const graph = factory(spec.shapes, spec.connectors)
    const run = simulate(graph, scenario(spec.scenario))
    const places = spec.shapes.filter((shape) => shape.role === 'wait').map((shape) => shape.id)
    expect(places.length).toBeGreaterThan(0)
    const arrivals = arrivalsAt(run, graph, new Set(places))
    expect(arrivals.length).toBeGreaterThan(0)
    // At least one of them left no span of its own at the place it came to.
    const passed = arrivals.filter((a) => a.does === 'passes')
    expect(passed.length).toBeGreaterThan(0)
    for (const a of passed) expect(spansOf(run, { item: a.item, at: a.station }).filter((s) => s.via === undefined && s.start === a.time && s.kind !== 'move')).toHaveLength(0)
  })

  it('a breakpoint on a shape of a diagram that two shapes use is met through each of the two', () => {
    const spec = doorway()
    const graph = factory(spec.shapes, spec.connectors, spec.inner)
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 20 }] }))
    // "Compile" is one shape of the diagram that "Build" and "Build again" both hold.
    const arrivals = arrivalsAt(run, graph, new Set(['in/build']))
    expect(new Set(arrivals.map((a) => a.station))).toEqual(new Set(['first/build', 'second/build']))
    // The station is named through the shape that holds the diagram; the shape is its own id, the diagram that shape's.
    for (const a of arrivals) {
      expect(a.shape).toBe('build')
      expect(a.station).toBe(`${a.scope}/build`)
    }
  })

  it('every hop of the engine’s told case that leads to a shape is one arrival there, at the hop’s own moment', () => {
    const { shapes, connectors } = ticketToPr()
    const graph = readFactory(factoryDoc(shapes, connectors))
    const run = simulate(graph, scenario({ steps: [...toldTicketSteps] }), { part: 'lead' })
    const all = new Set(shapes.map((shape) => shape.id))
    const hops = arrivalsAt(run, graph, all).filter((a) => a.does !== 'enters')
    // An answer on its way back is a move span too, and arrives nowhere: fewer arrivals than hops.
    const moves = run.spans.filter((s) => s.kind === 'move')
    const answers = moves.filter((s) => s.back && run.items[s.item].call)
    expect(answers.length).toBeGreaterThan(0)
    expect(hops).toHaveLength(moves.length - answers.length)
    for (const a of hops) expect(run.spans[a.span].start).toBe(a.time)
  })
})

/* ------------------------------------------------- in steps, on T1's example */

describe('in steps an arrival belongs to the step whose own hops reach the shape', () => {
  function told() {
    const doc = loadSample('ticket-to-pull-request')
    if (!doc) throw new Error('the sample is gone')
    const graph = readFactory(doc)
    const [story] = factoryOf(doc).scenarios
    const run = simulate(graph, story, { part: 'lead' })
    const beats = readRun(run, graph).beats()
    const shapeNamed = (label: string): string => {
      const found = Object.values(doc.nodes).find((node) => node.label === label)
      if (!found) throw new Error(`no shape is called ${label}`)
      return found.id
    }
    /** The steps, from 1, whose own hops bring work to the shape. */
    const stepsAt = (label: string): number[] => {
      const shapes = new Set([shapeNamed(label)])
      return beats.filter((beat) => arrivalsOfBeat(run, graph, beat, shapes).length > 0).map((beat) => beat.index + 1)
    }
    return { run, graph, beats, shapeNamed, stepsAt }
  }

  it('“Coding agent” is the first step’s: the story plays one step and the work has arrived there', () => {
    expect(told().stepsAt('Coding agent')[0]).toBe(1)
  })

  it('“Pull request”, which takes no time, is the arrival of ONE step, the one that tells it', () => {
    const { stepsAt, beats } = told()
    const steps = stepsAt('Pull request')
    expect(steps).toHaveLength(1)
    expect(beats[steps[0] - 1].title).toMatch(/pull request/i)
    // That step begins and ends in one moment: by its time the arrival would be the next step's as well.
    expect(beats[steps[0] - 1].end).toBe(beats[steps[0] - 1].start)
  })

  it('“Main branch”, where the work ends, is the arrival of the last step alone', () => {
    const { stepsAt, beats } = told()
    expect(stepsAt('Main branch')).toEqual([beats.length])
  })

  it('in time the same record says what the work does at each: it stays at “Coding agent”, passes “Pull request”, ends at “Main branch”', () => {
    const { run, graph, shapeNamed } = told()
    const does = (label: string) => arrivalsAt(run, graph, new Set([shapeNamed(label)])).map((a) => a.does)
    expect(does('Coding agent')[0]).toBe('stays')
    expect(new Set(does('Pull request'))).toEqual(new Set(['passes']))
    expect(does('Main branch')).toEqual(['ends'])
  })

  it('where the work enters is no arrival of a step: the telling starts there', () => {
    const { run, graph, beats } = told()
    const entered = arrivalsAt(run, graph, new Set(graph.entries.map((id) => graph.stations.get(id)?.nodeId ?? ''))).filter((a) => a.does === 'enters')
    expect(entered.length).toBeGreaterThan(0)
    const shapes = new Set(entered.map((a) => a.shape))
    for (const beat of beats) expect(arrivalsOfBeat(run, graph, beat, shapes).every((a) => a.does !== 'enters')).toBe(true)
  })
})

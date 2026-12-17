import { describe, expect, it } from 'vitest'
import type { FactoryRun, ScenarioStep, StepHop } from '../../model/types'
import { itByTheClock, quickestAndLast } from '../../testing/time'
import { checkScenario } from './graph'
import { SINGLE_LAPS, simulate, startSimulation } from './simulate'
import { factory, recordFaults, scenario, spansOf, story } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

/**
 * The rules once more, on what a second independent check of the engine found: a run that did not return, the
 * guard against copies inside one another, work that gave up and is handed back, and told stories the drawing
 * allows that the engine refused (a chain of calls told twice, a step inside a diagram that several shapes
 * share, the step an answer carries).
 */

const src: ShapeSpec = { id: 'src', role: 'source', by: 'system' }
const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const call = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, role: 'call', carries: 'tool-call', ...more })
const at = (node: string, when = 0, count = 1) => ({ at: { node }, when, count })
const step = (id: string, ...hops: Array<string | StepHop>): ScenarioStep => ({ id, say: id, hops: hops.map((hop) => (typeof hop === 'string' ? { edge: hop } : hop)) })
/** Every hop of a run in the order of the record: the connector, "<" for an answer on its way back, the moment and the step. */
const moves = (run: FactoryRun): string[] => spansOf(run, { kind: 'move' }).map((span) => `${span.at}${span.back ? '<' : ''} ${span.start} ${span.step ?? '-'}`)
const says = (run: FactoryRun): string[] => run.marks.map((mark) => mark.say)
const ENDED_AT_A = 'The work gave up at a and was handed back to it, so it ended there: lead the hand-off for work that gave up out of the loop.'
const CIRCLE = 'This run is too big to work out whole: calls or copies lead round in a circle without taking any time. It stopped here. Try a shorter time, or fewer arrivals.'
const ROUND = 'This run is too big to work out whole: a piece of work goes round in a circle without taking any time. It stopped here. Give a shape in the circle a time, or the circle a way out.'

/** Work that gave up at `a` is sent back into `a`, two copies at a time: nothing in it ever takes time or a worker. */
const copiesInsideCopies = () => factory([src, { id: 'a', laps: 1, sends: 'all' }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'a'), flow('g1', 'a', 'a', { on: 'gaveUp' }), flow('g2', 'a', 'a', { on: 'gaveUp' })])
// Two pieces of work: the first is the scenario's lead, which goes by the rules of a single piece of work in every
// run (4.3) and so leaves any circle; the second goes by the rules of a load, which is what these tests are about.
const once = scenario({ load: 'stream', starts: [at('src', 0, 2)] })

// The first test of this file is the first thing the engine does in its process: the code is as cold as it gets.
describe('R17: the guard against calls and copies that start inside one another', () => {
  it('R17: copies made inside one another without end, in no time, stop as tooBig and say why, on the first call in a new process', () => {
    const graph = copiesInsideCopies()
    const run = simulate(graph, once)
    expect([run.stopped, run.ended]).toEqual(['tooBig', 0])
    expect(run.items.length).toBeLessThan(100)
    // The lead left the circle by the rules of a single piece of work (R19); the second piece of work is what outgrew the run.
    expect(says(run)).toEqual([ENDED_AT_A, ENDED_AT_A, CIRCLE])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('R17: the same from deep in the stack, and a piece at a time: it never throws, and the record is done', () => {
    const graph = copiesInsideCopies()
    const deep = (depth: number, make: () => FactoryRun): FactoryRun => (depth <= 0 ? make() : ((run) => run)(deep(depth - 1, make)))
    for (const depth of [0, 500, 2000, 4000]) expect(deep(depth, () => simulate(graph, once)).stopped).toBe('tooBig')
    const sim = startSimulation(graph, once)
    sim.advance(Infinity)
    expect([sim.done, sim.run.stopped, says(sim.run)]).toEqual([true, 'tooBig', [ENDED_AT_A, ENDED_AT_A, CIRCLE]])
  })

  // Each round leaves a copy behind (one that ends at once, one that is still at work): what the work remembers
  // of its splits must not grow with the rounds. Before, 160,000 spans of this took 36 seconds.
  const roundsThatSplit = () => [
    factory([src, { id: 'a', sends: 'all' }, { id: 'end' }], [flow('e1', 'src', 'a'), flow('aa', 'a', 'a'), flow('ae', 'a', 'end')]),
    factory([src, { id: 'a', sends: 'all' }, { id: 'slow', takes: 500 }], [flow('e1', 'src', 'a'), flow('aa', 'a', 'a'), flow('as', 'a', 'slow')]),
  ]

  it('R17: work that goes round a loop that splits is stopped at the limit of spans, and with no limit of its own as a circle', () => {
    for (const graph of roundsThatSplit()) {
      const run = simulate(graph, once, { limits: { spans: 150_000 } })
      expect([run.stopped, run.ended, run.spans.length]).toEqual(['tooBig', 0, 150_000])
      // With no limit of its own the run is stopped where the work has gone round fifty thousand times within the
      // moment (four spans a round, and the lead's fifteen), and says that it is a circle: not at a size limit.
      const whole = simulate(graph, once)
      expect([whole.stopped, whole.ended, whole.spans.length]).toEqual(['tooBig', 0, 200_016])
      expect(says(whole)[says(whole).length - 1]).toBe(ROUND)
      expect(recordFaults(whole, graph)).toEqual([])
    }
  })

  itByTheClock('R17: work that goes round a loop that splits, in no time: the time grows with the limit and not faster', () => {
    for (const graph of roundsThatSplit()) {
      const before = performance.now()
      simulate(graph, once, { limits: { spans: 150_000 } })
      expect(performance.now() - before).toBeLessThan(10_000)
    }
  })
})

describe('R19: work that gave up and is handed back to where it gave up', () => {
  const quick = (make: () => ReturnType<typeof factory>): FactoryRun => {
    // A graph of its own each run: none has been asked about before its clock starts.
    const graphs = Array.from({ length: 5 }, () => make())
    const { ms, last: run } = quickestAndLast(graphs.length, (go) => simulate(graphs[go], scenario()))
    expect(ms).toBeLessThan(200)
    expect(recordFaults(run, graphs[graphs.length - 1])).toEqual([])
    return run
  }
  const gaveUpAt = (name: string) => `The work came to ${name} a fourth time and gave up: give ${name} a number of laps, or the loop a way out.`
  const endedAt = (name: string) => `The work gave up at ${name} and was handed back to it, so it ended there: lead the hand-off for work that gave up out of the loop.`

  it('R19: gaveUp handed to and fro between two shapes: the work ends at the shape it gave up at before, failed, with one mark', () => {
    const run = quick(() => factory([src, { id: 'a' }, { id: 'b' }], [flow('e1', 'src', 'a'), flow('ab', 'a', 'b'), flow('ba', 'b', 'a'), flow('gab', 'a', 'b', { on: 'gaveUp' }), flow('gba', 'b', 'a', { on: 'gaveUp' })]))
    expect(story(run).split(' > ').slice(-6).join(' > ')).toBe('move ba 0 > wait a 0 gaveUp > move gab 0 > wait b 0 gaveUp > move gba 0 > wait a 0 gaveUp')
    expect([run.stopped, run.ended, run.items.length, run.spans.length]).toEqual(['finished', 0, 1, 19])
    expect([run.items[0].fate, run.items[0].outcome, run.totals.failed]).toEqual(['failed', 'gaveUp', 1])
    expect(says(run)).toEqual([gaveUpAt('a'), gaveUpAt('b'), endedAt('a')])
  })

  it('R19: gaveUp handed back into the same shape', () => {
    const run = quick(() => factory([src, { id: 'a', takes: 1 }], [flow('e1', 'src', 'a'), flow('aa', 'a', 'a'), flow('ga', 'a', 'a', { on: 'gaveUp' })]))
    expect(story(run)).toBe('work src 0 > move e1 0 > work a 0-1 done > move aa 1 > work a 1-2 done > move aa 2 > work a 2-3 done > move aa 3 > wait a 3 gaveUp > move ga 3 > wait a 3 gaveUp')
    expect([run.stopped, run.ended, run.items[0].fate]).toEqual(['finished', 3, 'failed'])
    expect(says(run)).toEqual([gaveUpAt('a'), endedAt('a')])
  })

  it('R19, R17: gaveUp fanned back, the work itself into the shape that gave up: the run returns (it did not, with default limits)', () => {
    const run = quick(() => factory([src, { id: 'a', sends: 'all' }, { id: 'b' }], [flow('e1', 'src', 'a'), flow('ab', 'a', 'b'), flow('ba', 'b', 'a'), flow('g1', 'a', 'a', { on: 'gaveUp' }), flow('g2', 'a', 'b', { on: 'gaveUp' })]))
    expect([run.stopped, run.ended, run.items.length]).toEqual(['finished', 0, 2])
    expect(story(run, 1)).toBe('move g2 0 > wait b 0 gaveUp')
    expect(run.items.map((item) => item.fate)).toEqual(['failed', 'failed'])
    expect(says(run)).toEqual([gaveUpAt('a'), gaveUpAt('b'), endedAt('a')])
  })

  it('R19, R12: the same where the number of laps is the shape`s own: a copy has given up where the work it is a copy of has', () => {
    const run = quick(copiesInsideCopies)
    expect([run.stopped, run.ended, run.items.length]).toEqual(['finished', 0, 2])
    expect(story(run)).toBe('work src 0 > move e1 0 > work a 0 done > move e2 0 > wait a 0 gaveUp > move g1 0 > wait a 0 gaveUp')
    expect(story(run, 1)).toBe('move g2 0 > wait a 0 gaveUp')
    expect(says(run)).toEqual([endedAt('a'), endedAt('a')])
  })

  it('R19: work inside a shape with a diagram comes out as gaveUp, and the shape hands it on', () => {
    const graph = factory([src, { id: 'door', inside: 'in' }, { id: 'help', takes: 4 }], [flow('e1', 'src', 'door'), flow('g', 'door', 'help', { on: 'gaveUp' })], {
      in: { shapes: [{ id: 'v' }, { id: 'w', takes: 1 }], connectors: [flow('vw', 'v', 'w'), flow('ww', 'w', 'w'), flow('gw', 'w', 'w', { on: 'gaveUp' })] },
    })
    const run = simulate(graph, scenario())
    expect(story(run)).toBe(
      'work src 0 > move e1 0 > work door 0-3 gaveUp > work door/v 0 done > move door/vw 0 > work door/w 0-1 done > move door/ww 1 > work door/w 1-2 done > move door/ww 2 > work door/w 2-3 done > move door/ww 3 > wait door/w 3 gaveUp > move door/gw 3 > wait door/w 3 gaveUp > move g 3 > work help 3-7 done',
    )
    expect([run.stopped, run.ended, run.items[0].fate]).toEqual(['finished', 7, 'done'])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('R12: in a stream nothing changes: work that gave up is handed on as the drawing says, and the limit stops it', () => {
    const graph = factory([src, { id: 'a', takes: 1, laps: 1 }], [flow('e1', 'src', 'a'), flow('aa', 'a', 'a'), flow('ga', 'a', 'a', { on: 'gaveUp' })])
    const run = simulate(graph, once, { limits: { spans: 2000 } })
    expect([run.stopped, run.ended, run.spans.length]).toEqual(['tooBig', 1, 2000])
    expect(spansOf(run, { at: 'a', kind: 'wait' }).length).toBeGreaterThan(900)
  })

  it('R19: the mark says which arrival it was from SINGLE_LAPS', () => {
    expect(SINGLE_LAPS).toBe(3)
    const ring = factory([src, { id: 'a', label: 'Planning' }], [flow('e1', 'src', 'a'), flow('aa', 'a', 'a')])
    expect(says(simulate(ring, scenario()))).toEqual(['The work came to Planning a fourth time and gave up: give Planning a number of laps, or the loop a way out.'])
    const calls = factory([src, { id: 'a', label: 'Agent', takes: 4 }], [flow('e1', 'src', 'a'), call('aa', 'a', 'a')])
    expect(says(simulate(calls, scenario()))).toEqual(['Calls lead round in a circle back to Agent: the fourth in a row gave up. Take one call out of the circle.'])
  })
})

describe('R13: the last part of a split', () => {
  const reviewers = (slow: number) =>
    factory(
      [{ ...src, sends: 'all' }, { id: 'r1', takes: 5, outcomes: { approved: 1 } }, { id: 'r2', takes: slow, outcomes: { failed: 1 } }, { id: 'j', joins: true }, { id: 'ok', takes: 1 }, { id: 'other', takes: 1 }],
      // The second reviewer has a way to the join for an approval only: it fails, and its part ends there.
      [flow('s1', 'src', 'r1'), flow('s2', 'src', 'r2'), flow('rj', 'r1', 'j'), flow('r2j', 'r2', 'j', { on: 'approved' }), flow('jok', 'j', 'ok', { on: 'approved' }), flow('jo', 'j', 'other')],
    )

  it('R13, R10: a part whose other part ended elsewhere before it reached the join brings its own verdict there', () => {
    const run = simulate(reviewers(1), scenario())
    expect(story(run)).toBe('work src 0 > move s1 0 > work r1 0-5 approved > move rj 5 > work j 5 approved > move jok 5 > work ok 5-6 done')
    expect(story(run, 1)).toBe('move s2 0 > work r2 0-1 failed')
    expect(run.items.map((item) => item.fate)).toEqual(['done', 'failed'])
  })

  it('R13, R10: and the same when the other part ends while it is held at the join', () => {
    const run = simulate(reviewers(9), scenario())
    expect(story(run)).toBe('work src 0 > move s1 0 > work r1 0-5 approved > move rj 5 > hold j 5-9 parts > work j 9 approved > move jok 9 > work ok 9-10 done')
  })
})

describe('T3: the same chain of calls told twice', () => {
  const graph = () =>
    factory(
      [src, { id: 'a', takes: 30 }, { id: 'gw', takes: 2 }, { id: 'm', takes: 6 }, { id: 'b', takes: 5 }],
      [flow('e1', 'src', 'a'), call('c1', 'a', 'gw'), call('c2', 'gw', 'm'), flow('e2', 'a', 'b'), flow('e3', 'b', 'a')],
    )

  it('T3: "the agent asks the gateway, the gateway asks the model", twice in one visit: each step has a call of its own, in their order; the one more than the connector asks for is made all the same', () => {
    const steps = [step('s1', 'e1'), step('s2', 'c1'), step('s3', 'c2'), step('s4', 'c1'), step('s5', 'c2'), step('s6', 'e2')]
    const run = simulate(graph(), scenario({ steps }))
    // The agent's 30 s in two parts around the one call its connector asks for (4.6: the time is spread over the plan);
    // the call the second pair of steps names is made when the first is back, in no time of the visit's own.
    // The gateway's 2 s around its one call, each time.
    expect(moves(run)).toEqual(['e1 0 s1', 'c1 15 s2', 'c2 16 s3', 'c2< 22 s3', 'c1< 23 s3', 'c1 23 s4', 'c2 24 s5', 'c2< 30 s5', 'c1< 31 s5', 'e2 46 s6'])
    expect(story(run)).toBe('work src 0 > move e1 0 > work a 0-46 done > move e2 46 > work b 46-51 done')
    expect(run.items.filter((item) => item.call).map((item) => item.parent)).toEqual([0, 1, 0, 3])
    expect(run.marks).toEqual([])
    expect(checkScenario(graph(), scenario({ steps }))).toEqual([])
    expect(recordFaults(run, graph())).toEqual([])
  })

  it('T3: and in two visits, with the work going away and coming back in between', () => {
    const steps = [step('s1', 'e1'), step('s2', 'c1'), step('s3', 'c2'), step('s4', 'e2'), step('s5', 'e3'), step('s6', 'c1'), step('s7', 'c2'), step('s8', 'e2')]
    const run = simulate(graph(), scenario({ steps }))
    expect(moves(run)).toEqual(['e1 0 s1', 'c1 15 s2', 'c2 16 s3', 'c2< 22 s3', 'c1< 23 s3', 'e2 38 s4', 'e3 43 s5', 'c1 58 s6', 'c2 59 s7', 'c2< 65 s7', 'c1< 66 s7', 'e2 81 s8'])
    expect(story(run)).toBe('work src 0 > move e1 0 > work a 0-38 done > move e2 38 > work b 38-43 done > move e3 43 > work a 43-81 done > move e2 81 > work b 81-86 done')
    expect(run.marks).toEqual([])
    expect(checkScenario(graph(), scenario({ steps }))).toEqual([])
  })
})

describe('T3: the step an answer comes back in', () => {
  it('T3: the answer to an outer call is in the step the call under it came back in: no hop carries an earlier step than one before it', () => {
    const graph = factory(
      [src, { id: 'lead', takes: 20 }, { id: 'ask', takes: 2 }, { id: 'inbox', role: 'wait' }, { id: 'rev', takes: 60, workers: 1, outcomes: { approved: 1 } }, { id: 'app', takes: 4 }],
      [flow('e1', 'src', 'lead'), call('c1', 'lead', 'ask'), call('c2', 'ask', 'inbox'), flow('e', 'inbox', 'rev'), call('c3', 'rev', 'app')],
    )
    const steps = [step('s1', 'e1'), step('s2', 'c1'), step('s3', 'c2'), step('s4', 'e'), step('s5', 'c3')]
    const run = simulate(graph, scenario({ steps }))
    expect(moves(run)).toEqual(['e1 0 s1', 'c1 10 s2', 'c2 11 s3', 'e 11 s4', 'c3 41 s5', 'c3< 45 s5', 'e< 75 s5', 'c2< 75 s5', 'c1< 76 s5'])
    const order = spansOf(run, { kind: 'move' }).map((span) => steps.findIndex((one) => one.id === span.step))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(run.marks).toEqual([])
    expect(checkScenario(graph, scenario({ steps }))).toEqual([])
  })

  it('T3, T5: a step that sends new work begins when the answer of the step before it is back, not while the call is out', () => {
    const graph = factory(
      [src, { id: 'a', takes: 30 }, { id: 'm', takes: 5 }, { id: 'b', takes: 5 }, { id: 'src2', role: 'source', x: 0, z: 300 }, { id: 'z', takes: 40, x: 300, z: 300 }],
      [flow('e1', 'src', 'a'), call('c', 'a', 'm'), flow('e2', 'a', 'b'), flow('e9', 'src2', 'z')],
    )
    const run = simulate(graph, scenario({ steps: [step('s1', 'e1'), step('s2', 'c'), step('s3', 'e9'), step('s4', 'c'), step('s5', 'e2')] }))
    // The call is out from 15 to 20; the second person steps in at 20, and the call the story names again is made then.
    expect(moves(run)).toEqual(['e1 0 s1', 'c 15 s2', 'c< 20 s2', 'e9 20 s3', 'c 20 s4', 'c< 25 s4', 'e2 40 s5'])
    expect(run.items.filter((item) => item.parent === null).map((item) => item.born)).toEqual([0, 20])
    expect(run.marks).toEqual([])
  })

  it('T3: a call`s visit that has a later call of its own still lets the story go on in between', () => {
    // The agent asks the gateway; a second person steps in; then the gateway asks the model.
    const graph = factory(
      [src, { id: 'a', takes: 30 }, { id: 'gw', takes: 2 }, { id: 'm', takes: 6 }, { id: 'src2', role: 'source', x: 0, z: 300 }, { id: 'z', takes: 40, x: 300, z: 300 }],
      [flow('e1', 'src', 'a'), call('c1', 'a', 'gw'), call('c2', 'gw', 'm'), flow('e9', 'src2', 'z')],
    )
    const steps = [step('s1', 'e1'), step('s2', 'c1'), step('s3', 'e9'), step('s4', 'c2')]
    const run = simulate(graph, scenario({ steps }))
    expect(moves(run)).toEqual(['e1 0 s1', 'c1 15 s2', 'e9 15 s3', 'c2 16 s4', 'c2< 22 s4', 'c1< 23 s4'])
    expect(run.marks).toEqual([])
    expect(checkScenario(graph, scenario({ steps }))).toEqual([])
  })
})

describe('I4, I5: a told step inside a diagram that the work passes more than once', () => {
  const inner = { in: { shapes: [{ id: 'w1', takes: 10 }, { id: 'w2', takes: 3 }], connectors: [flow('i1', 'w1', 'w2')] } }
  const inside = (edge: string): StepHop => ({ edge, diagram: 'in' })

  it('I4, I5, T7 (test 20): in a diagram that two shapes share, the step is told in the copy the work is in at that point of the story, and the first runs by itself', () => {
    const graph = factory([src, { id: 'd1', inside: 'in' }, { id: 'mid', takes: 5 }, { id: 'd2', inside: 'in' }], [flow('e1', 'src', 'd1'), flow('e2', 'd1', 'mid'), flow('e3', 'mid', 'd2')], inner)
    const steps = [step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3'), step('s4', inside('i1'))]
    const run = simulate(graph, scenario({ steps }))
    // T7: the story is at s2 when the work goes into d1, and s2 is no connector of the inside: the inside runs by
    // itself, whole (it ended at the entry shape before, after 10 s), in the beat of the step that brought the work.
    expect(moves(run)).toEqual(['e1 0 s1', 'd1/i1 10 s1', 'e2 13 s2', 'e3 18 s3', 'd2/i1 28 s4'])
    expect(story(run)).toBe('work src 0 > move e1 0 > work d1 0-13 done > work d1/w1 0-10 done > move d1/i1 10 > work d1/w2 10-13 done > move e2 13 > work mid 13-18 done > move e3 18 > work d2 18-31 done > work d2/w1 18-28 done > move d2/i1 28 > work d2/w2 28-31 done')
    expect(run.marks).toEqual([])
    expect(checkScenario(graph, scenario({ steps }))).toEqual([])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('I5 (test 17): a told path through an inner diagram runs with no step that cannot happen, and a first pass through the shape is not held inside by a step of a later pass', () => {
    const graph = factory([src, { id: 'door', inside: 'in' }, { id: 'after', takes: 5 }], [flow('e1', 'src', 'door'), flow('e2', 'door', 'after'), flow('e3', 'after', 'door')], inner)
    const steps = [step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3'), step('s4', inside('i1')), step('s5', 'e2')]
    const run = simulate(graph, scenario({ steps }))
    // T7: the first pass runs the inside by itself; the second is told there.
    expect(moves(run)).toEqual(['e1 0 s1', 'door/i1 10 s1', 'e2 13 s2', 'e3 18 s3', 'door/i1 28 s4', 'e2 31 s5'])
    expect(run.marks).toEqual([])
    expect(checkScenario(graph, scenario({ steps }))).toEqual([])
  })

  it('I5: nor is a call that went into a shape with a diagram held there by a later step', () => {
    const graph = factory([src, { id: 'a', takes: 20 }, { id: 'door', inside: 'in' }, { id: 'b', takes: 1 }], [flow('e1', 'src', 'a'), call('c', 'a', 'door'), flow('e2', 'a', 'b'), flow('e3', 'b', 'a')], inner)
    // The second call goes one hop further inside than the first.
    const steps = [step('s1', 'e1'), step('s2', 'c'), step('s3', 'e2'), step('s4', 'e3'), step('s5', 'c'), step('s6', inside('i1'))]
    const run = simulate(graph, scenario({ steps }))
    // T7: the first call runs the inside by itself and its answer comes back when it has; the second is told there.
    expect(moves(run)).toEqual(['e1 0 s1', 'c 10 s2', 'door/i1 20 s2', 'c< 23 s2', 'e2 33 s3', 'e3 34 s4', 'c 44 s5', 'door/i1 54 s6', 'c< 57 s6'])
    expect(run.marks).toEqual([])
    expect(checkScenario(graph, scenario({ steps }))).toEqual([])
  })

  it('T4, I5: after a split, the part that went to a shape with a diagram takes the first step inside it', () => {
    const graph = factory([src, { id: 's', takes: 1 }, { id: 'door', inside: 'in' }, { id: 'x', takes: 50 }], [flow('e1', 'src', 's'), flow('sd', 's', 'door'), flow('sx', 's', 'x')], inner)
    const steps = [step('s1', 'e1'), step('s2', 'sd', 'sx'), step('s3', inside('i1'))]
    const run = simulate(graph, scenario({ steps }))
    expect(moves(run)).toEqual(['e1 0 s1', 'sx 1 s2', 'sd 1 s2', 'door/i1 11 s3'])
    expect(story(run)).toBe('work src 0 > move e1 0 > work s 0-1 done > move sd 1 > work door 1-14 done > work door/w1 1-11 done > move door/i1 11 > work door/w2 11-14 done')
    expect(story(run, 1)).toBe('move sx 1 > work x 1-51 done')
    expect(run.marks).toEqual([])
    expect(checkScenario(graph, scenario({ steps }))).toEqual([])
  })

  it('T5: a step inside a diagram that the work has left again is still passed over and reported', () => {
    const graph = factory([src, { id: 'door', inside: 'in' }, { id: 'after', takes: 5 }], [flow('e1', 'src', 'door'), flow('e2', 'door', 'after')], inner)
    const steps = [step('s1', 'e1'), step('s2', 'e2'), step('s3', inside('i1'))]
    const run = simulate(graph, scenario({ steps }))
    // T7: the inside ran by itself on the way through; the step that names it after the work has left still cannot happen.
    expect(moves(run)).toEqual(['e1 0 s1', 'door/i1 10 s1', 'e2 13 s2'])
    expect(says(run)).toEqual(['Step 3 cannot happen: the work has not reached w1.'])
    expect(checkScenario(graph, scenario({ steps })).map((problem) => problem.code)).toEqual(['stepCannotHappen'])
  })
})

describe('T3, T5: two pieces of told work at one shape', () => {
  it('T3: a call step is one call, whichever of them makes it; the other visit makes the call its connector asks for as one no step names', () => {
    const graph = factory(
      [src, { id: 'a', takes: 30, workers: 2 }, { id: 'm', takes: 6 }, { id: 'src2', role: 'source', x: 0, z: 300 }],
      [flow('e1', 'src', 'a'), flow('e9', 'src2', 'a'), call('c', 'a', 'm')],
    )
    const steps = [step('s1', 'e1'), step('s2', 'e9'), step('s3', 'c')]
    const run = simulate(graph, scenario({ steps }))
    // Both ask half-way through their 30 s. The step's call is the one that is asked first (here by the work that came second);
    // the other rides in the step that brought its work there.
    expect(moves(run).sort()).toEqual(['c 15 s1', 'c 15 s3', 'c< 21 s1', 'c< 21 s3', 'e1 0 s1', 'e9 0 s2'])
    expect(run.items.filter((item) => item.call).length).toBe(2)
    expect(spansOf(run, { at: 'c', kind: 'move' }).filter((span) => span.step === 's3').length).toBe(2)
    // Both visits take the shape's 30 s and the 6 s of the call, as each would with no story.
    expect(spansOf(run, { at: 'a', kind: 'work' }).map((span) => span.end - span.start).sort((a, b) => a - b)).toEqual([36, 36])
    expect(run.marks).toEqual([])
    expect(checkScenario(graph, scenario({ steps }))).toEqual([])
  })
})

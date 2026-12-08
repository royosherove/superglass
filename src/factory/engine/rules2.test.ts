import { describe, expect, it } from 'vitest'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { FactoryRun, ScenarioStep } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { quickestAndLast } from '../../testing/time'
import { checkScenario, readFactory } from './graph'
import { readRun } from './reader'
import { simulate, startSimulation } from './simulate'
import { DAY, factory, HOUR, recordFaults, scenario, spansOf, story } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

/**
 * The rules again, on the cases an independent check of the engine found wrong or untested: steps taken in turn
 * by the parts of a told split, a split inside a split, where a run ends, calls that go round, a shape that is
 * closed for good, a record cut in the middle of a moment, a scenario that names what is not there.
 */

const src: ShapeSpec = { id: 'src', role: 'source', by: 'system' }
const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const call = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, role: 'call', carries: 'tool-call', ...more })
const at = (node: string, when = 0, count = 1) => ({ at: { node }, when, count })
const step = (id: string, ...edges: string[]): ScenarioStep => ({ id, say: id, hops: edges.map((edge) => ({ edge })) })
/** The steps in the order their hops were travelled. */
const stepsTaken = (run: FactoryRun): string[] => [...new Set(spansOf(run, { kind: 'move' }).map((span) => span.step).filter((id): id is string => id !== undefined))]
const callsMade = (run: FactoryRun): string[] => run.items.filter((item) => item.call).map((item) => `${spansOf(run, { item: item.id, kind: 'move' })[0].at} ${item.born}`)
const ends = (run: FactoryRun): Array<[number, string, number | null, number | null]> => run.items.map((item) => [item.id, item.fate, item.into, item.ended])

describe('T1, T3, T4: after a told split, the parts take their steps in turn', () => {
  // T3 (4.6): a told visit makes every call its connectors ask for. So a visit to `a` is its 30 s in three
  // stretches around its two calls of 5 s (40 s), and a visit to `b` its 90 s in two around its one call (95 s).
  const graph = () =>
    factory(
      [src, { id: 's' }, { id: 'a', takes: 30 }, { id: 'b', takes: 90 }, { id: 'm', takes: 5 }, { id: 'x', takes: 7 }, { id: 'y', takes: 9 }],
      [flow('e0', 'src', 's'), flow('e1', 's', 'a'), flow('e2', 's', 'b'), call('ca', 'a', 'm'), call('cb', 'b', 'm'), call('ca2', 'a', 'm'), flow('ax', 'a', 'x'), flow('by', 'b', 'y')],
    )
  const tell = (...rest: ScenarioStep[]) => {
    const steps = [step('in', 'e0'), step('split', 'e1', 'e2'), ...rest]
    const run = simulate(graph(), scenario({ steps }))
    expect(recordFaults(run, graph())).toEqual([])
    expect(run.stopped).toBe('finished')
    return { run, problems: checkScenario(graph(), scenario({ steps })) }
  }

  it('T4: the work goes down the first hop, so a step out of that shape is its step: first the one branch moves on, then the other', () => {
    const { run, problems } = tell(step('p', 'ax'), step('q', 'by'))
    expect(story(run, 0)).toBe('work src 0 > move e0 0 > work s 0 done > move e1 0 > work a 0-40 done > move ax 40 > work x 40-47 done')
    expect(story(run, 1)).toBe('move e2 0 > work b 0-95 done > move by 95 > work y 95-104 done')
    // No step names a call: each is made all the same, in the step that brought the work there.
    expect(callsMade(run)).toEqual(['ca 10', 'ca2 25', 'cb 45'])
    expect(run.marks).toEqual([])
    expect(problems).toEqual([])
    expect(stepsTaken(run)).toEqual(['in', 'split', 'p', 'q'])
  })

  it('T1: a part that is ready before its turn waits, and takes its step when its turn comes', () => {
    const { run, problems } = tell(step('q', 'by'), step('p', 'ax'))
    // The lead is ready at 40; the story is at the other branch until 95.
    expect(story(run, 0)).toBe('work src 0 > move e0 0 > work s 0 done > move e1 0 > work a 0-40 done > wait a 40-95 > move ax 95 > work x 95-102 done')
    expect(story(run, 1)).toBe('move e2 0 > work b 0-95 done > move by 95 > work y 95-104 done')
    expect(run.marks).toEqual([])
    expect(problems).toEqual([])
    expect(stepsTaken(run)).toEqual(['in', 'split', 'q', 'p'])
  })

  it('T3: each branch makes the call its step names first, whichever comes first in the story, and then its other calls', () => {
    const first = tell(step('p', 'ca'))
    // The lead asks after a third of its 30 s, and makes its second call, which no step names, a third later; the other branch asks half-way through its 90.
    expect(callsMade(first.run)).toEqual(['ca 10', 'ca2 25', 'cb 45'])
    const lead = tell(step('p', 'ca'), step('q', 'cb'))
    // T3 orders the calls, not the work: while the story is at the lead's call (at 10) the other branch works the
    // first half of its 90 s, and asks at 45, the moment it asks when no step names its call.
    expect(callsMade(lead.run)).toEqual(['ca 10', 'ca2 25', 'cb 45'])
    const copy = tell(step('q', 'cb'), step('p', 'ca'))
    // The lead has worked its first third when the other branch asks (at 45), and asks in the same moment, after it.
    expect(callsMade(copy.run)).toEqual(['cb 45', 'ca 45', 'ca2 60'])
    expect(spansOf(copy.run, { kind: 'move' }).filter((span) => !span.back && copy.run.items[span.item].call).map((span) => `${span.at} ${span.step}`)).toEqual(['cb q', 'ca p', 'ca2 p'])
    for (const told of [first, lead, copy]) {
      expect(told.run.marks).toEqual([])
      expect(told.problems).toEqual([])
    }
  })

  it('T1, T3: calls and hand-offs of both branches, turn by turn', () => {
    const { run, problems } = tell(step('p1', 'ca'), step('q1', 'cb'), step('p2', 'ax'), step('q2', 'by'))
    expect(callsMade(run)).toEqual(['ca 10', 'ca2 25', 'cb 45'])
    // The lead is ready at 40 and leaves when the other branch has asked (at 45); that one after its 95 s, from 0:
    // both branches work at the same time, as they do when no step tells them.
    expect(spansOf(run, { kind: 'move' }).filter((span) => !run.items[span.item].call).map((span) => `${span.at} ${span.start}`)).toEqual(['e0 0', 'e2 0', 'e1 0', 'ax 45', 'by 95'])
    expect(stepsTaken(run)).toEqual(['in', 'split', 'p1', 'q1', 'p2', 'q2'])
    expect(run.marks).toEqual([])
    expect(problems).toEqual([])
  })

  it('T3: a told visit that waits for its turn between two calls makes both', () => {
    const { run, problems } = tell(step('p1', 'ca'), step('q1', 'cb'), step('p2', 'ca2'))
    // a asks at 10 (a third of its 30 s) and has worked its second third by 25; its second call waits for its
    // step, which comes after b's: b asks half-way through its 90 s, at 45, and a asks again in the same moment.
    expect(callsMade(run)).toEqual(['ca 10', 'cb 45', 'ca2 45'])
    expect(run.marks).toEqual([])
    expect(problems).toEqual([])
  })

  it('T5: a second piece of told work that is ready first waits for its turn', () => {
    const two = factory(
      [{ id: 'src1', role: 'source' }, { id: 'a', takes: 10 }, { id: 'x', takes: 3 }, { id: 'src2', role: 'source', x: 0, z: 300 }, { id: 'b', takes: 5, z: 300 }, { id: 'y', takes: 4, z: 300 }],
      [flow('e0', 'src1', 'a'), flow('ax', 'a', 'x'), flow('f0', 'src2', 'b'), flow('by', 'b', 'y')],
    )
    const steps = [step('s1', 'e0'), step('s2', 'f0'), step('s3', 'ax'), step('s4', 'by')]
    const run = simulate(two, scenario({ steps }))
    expect(story(run, 0)).toBe('work src1 0 > move e0 0 > work a 0-10 done > move ax 10 > work x 10-13 done')
    expect(story(run, 1)).toBe('work src2 0 > move f0 0 > work b 0-5 done > wait b 5-10 > move by 10 > work y 10-14 done')
    expect(run.marks).toEqual([])
    expect(checkScenario(two, scenario({ steps }))).toEqual([])
  })
})

describe('R13: more than one split in a case', () => {
  const inner = [flow('e3', 'a', 's2'), flow('e4', 's2', 'c'), flow('e5', 's2', 'd')]
  const shapes: ShapeSpec[] = [src, { id: 's1', sends: 'all' }, { id: 'a', takes: 5 }, { id: 'b', takes: 100 }, { id: 's2', sends: 'all' }, { id: 'c', takes: 10 }, { id: 'd', takes: 20 }]

  it('R13: a split inside a split whose parts have a join of their own: the inner join does not wait for the outer split', () => {
    const graph = factory(
      [...shapes, { id: 'j2', joins: true, takes: 1 }, { id: 'j1', joins: true, takes: 1 }, { id: 'end' }],
      [flow('e0', 'src', 's1'), flow('e1', 's1', 'a'), flow('e2', 's1', 'b'), ...inner, flow('e6', 'c', 'j2'), flow('e7', 'd', 'j2'), flow('e8', 'j2', 'j1'), flow('e9', 'b', 'j1'), flow('e10', 'j1', 'end')],
    )
    const run = simulate(graph, scenario())
    expect(story(run, 0)).toBe(
      'work src 0 > move e0 0 > work s1 0 done > move e1 0 > work a 0-5 done > move e3 5 > work s2 5 done > move e4 5 > work c 5-15 done > move e6 15 > hold j2 15-25 parts > work j2 25-26 done > move e8 26 > hold j1 26-100 parts > work j1 100-101 done > move e10 101 > work end 101 done',
    )
    expect(ends(run)).toEqual([[0, 'done', null, 101], [1, 'merged', 0, 100], [2, 'merged', 0, 25]])
    expect([run.stopped, run.ended]).toEqual(['finished', 101])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('R13: the same when it is the copy that splits again', () => {
    const graph = factory(
      [...shapes, { id: 'j2', joins: true, takes: 1 }, { id: 'j1', joins: true, takes: 1 }, { id: 'end' }],
      [flow('e0', 'src', 's1'), flow('e2', 's1', 'b'), flow('e1', 's1', 'a'), ...inner, flow('e6', 'c', 'j2'), flow('e7', 'd', 'j2'), flow('e8', 'j2', 'j1'), flow('e9', 'b', 'j1'), flow('e10', 'j1', 'end')],
    )
    const run = simulate(graph, scenario())
    // The original goes through b; the copy and its own copy are joined at j2 at 25, and the copy waits at j1 from 26.
    // The original finds it there at 100: a hold of no time leaves no span (R5).
    expect(story(run, 0)).toBe('work src 0 > move e0 0 > work s1 0 done > move e2 0 > work b 0-100 done > move e9 100 > work j1 100-101 done > move e10 101 > work end 101 done')
    expect(story(run, 1)).toBe('move e1 0 > work a 0-5 done > move e3 5 > work s2 5 done > move e4 5 > work c 5-15 done > move e6 15 > hold j2 15-25 parts > work j2 25-26 done > move e8 26 > hold j1 26-100 parts')
    expect(ends(run)).toEqual([[0, 'done', null, 101], [1, 'merged', 0, 100], [2, 'merged', 1, 25]])
    expect(run.stopped).toBe('finished')
  })

  it('R13: all three parts into one join are one piece of work again, as before', () => {
    const graph = factory([...shapes, { id: 'j', joins: true, takes: 1 }, { id: 'end' }], [flow('e0', 'src', 's1'), flow('e1', 's1', 'a'), flow('e2', 's1', 'b'), ...inner, flow('e6', 'c', 'j'), flow('e7', 'd', 'j'), flow('e9', 'b', 'j'), flow('e10', 'j', 'end')])
    const run = simulate(graph, scenario())
    expect(spansOf(run, { item: 0, at: 'j' }).map((span) => `${span.kind} ${span.start}-${span.end}`)).toEqual(['hold 15-25', 'hold 25-100', 'work 100-101'])
    expect(spansOf(run, { at: 'j', kind: 'work' }).length).toBe(1)
    expect(ends(run)).toEqual([[0, 'done', null, 101], [1, 'merged', 0, 100], [2, 'merged', 0, 25]])
  })

  it('R13: two of three parts are joined first, the third further on: the one that goes on is still a part', () => {
    const graph = factory(
      [src, { id: 's', sends: 'all' }, { id: 'a', takes: 5 }, { id: 'b', takes: 10 }, { id: 'c', takes: 100 }, { id: 'j2', joins: true, takes: 1 }, { id: 'j1', joins: true, takes: 1 }, { id: 'end' }],
      [flow('e0', 'src', 's'), flow('e1', 's', 'a'), flow('e2', 's', 'b'), flow('e3', 's', 'c'), flow('e4', 'a', 'j2'), flow('e5', 'b', 'j2'), flow('e6', 'c', 'j1'), flow('e7', 'j2', 'j1'), flow('e8', 'j1', 'end')],
    )
    const run = simulate(graph, scenario())
    expect(story(run, 0)).toBe('work src 0 > move e0 0 > work s 0 done > move e1 0 > work a 0-5 done > move e4 5 > hold j2 5-10 parts > work j2 10-11 done > move e7 11 > hold j1 11-100 parts > work j1 100-101 done > move e8 101 > work end 101 done')
    expect(ends(run)).toEqual([[0, 'done', null, 101], [1, 'merged', 0, 10], [2, 'merged', 0, 100]])
  })

  it('R13, I3: a split inside a doorway that stands on a branch of an outer split', () => {
    const graph = factory(
      [src, { id: 's1', sends: 'all' }, { id: 'door', inside: 'g' }, { id: 'b', takes: 100 }, { id: 'j1', joins: true, takes: 1 }, { id: 'end' }],
      [flow('e0', 'src', 's1'), flow('e1', 's1', 'door'), flow('e2', 's1', 'b'), flow('e3', 'door', 'j1'), flow('e4', 'b', 'j1'), flow('e5', 'j1', 'end')],
      { g: { shapes: [{ id: 'in', role: 'source' }, { id: 's2', sends: 'all' }, { id: 'c', takes: 10 }, { id: 'd', takes: 20 }, { id: 'j2', joins: true, takes: 1 }], connectors: [flow('i0', 'in', 's2'), flow('i1', 's2', 'c'), flow('i2', 's2', 'd'), flow('i3', 'c', 'j2'), flow('i4', 'd', 'j2')] } },
    )
    const run = simulate(graph, scenario())
    expect(spansOf(run, { item: 0 }).filter((span) => span.kind !== 'move' && (span.at === 'door/j2' || span.at === 'j1')).map((span) => `${span.kind} ${span.at} ${span.start}-${span.end}`)).toEqual([
      'hold door/j2 10-20',
      'work door/j2 20-21',
      'hold j1 21-100',
      'work j1 100-101',
    ])
    expect([run.stopped, run.ended, run.totals.done]).toEqual(['finished', 101, 1])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('R12, R19: a copy goes on with the laps of the work it is a copy of, so copies that go round in a circle end', () => {
    const copies = factory([{ ...src, sends: 'all' }, { id: 'a', sends: 'all' }, { id: 'b', sends: 'all' }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'b'), flow('e3', 'a', 'a'), flow('e4', 'b', 'a'), flow('e5', 'b', 'b')])
    const run = simulate(copies, scenario())
    expect(run.stopped).toBe('finished')
    expect(run.items.length).toBeLessThan(200)
    // No line of copies does more than three visits to one shape.
    for (const item of run.items) expect(spansOf(run, { item: item.id, kind: 'work' }).filter((span) => span.at === 'a').length).toBeLessThanOrEqual(3)
    expect(recordFaults(run, copies)).toEqual([])
  })
})

describe('R13 and `patience` where work is gathered', () => {
  it('R13: at a waiting place that gathers, patience is how long it gathers: the full batch waits for whoever serves it as long as it takes', () => {
    const graph = factory([src, { id: 'q', role: 'wait', gathers: 2, patience: 100 }, { id: 'a', workers: 1, takes: 500 }], [flow('e1', 'src', 'q'), flow('e2', 'q', 'a')])
    const run = simulate(graph, scenario({ starts: [at('src', 0, 4)] }))
    // Two batches of two at 0; the second waits 500 s for the one worker, which is longer than the 100 s it would gather for.
    expect(run.items.map((item) => [item.fate, item.count, item.ended])).toEqual([['done', 2, 500], ['merged', 1, 0], ['done', 2, 1000], ['merged', 1, 0]])
    expect(spansOf(run, { at: 'q', kind: 'wait' }).map((span) => [span.start, span.end, span.outcome])).toEqual([[0, 500, undefined]])
    expect(run.totals).toMatchObject({ started: 4, done: 4, failed: 0 })
  })

  it('R13: a batch that does not fill goes on when the first has waited `patience`', () => {
    const graph = factory([src, { id: 'q', role: 'wait', gathers: 5, patience: 100 }, { id: 'a', workers: 1, takes: 10 }], [flow('e1', 'src', 'q'), flow('e2', 'q', 'a')])
    const run = simulate(graph, scenario({ starts: [at('src', 0, 2)] }))
    expect(run.items.map((item) => [item.fate, item.count, item.ended])).toEqual([['done', 2, 110], ['merged', 1, 100]])
    expect([run.stopped, run.ended]).toEqual(['finished', 110])
  })
})

describe('R17: a run stops when no work is left', () => {
  const line = (a: Partial<ShapeSpec>) => factory([src, { id: 'a', workers: 1, takes: 10, ...a }], [flow('e1', 'src', 'a')])

  it('R17 finished: a time-out that was not needed does not keep the run going', () => {
    const run = simulate(line({ patience: 500 }), scenario())
    expect([run.stopped, run.ended]).toEqual(['finished', 10])
  })

  it('R17 finished: nor does the time a batch would have gathered for', () => {
    const graph = factory([src, { id: 'q', role: 'wait', gathers: 2, patience: 900 }, { id: 'a', takes: 10 }], [flow('e1', 'src', 'q'), flow('e2', 'q', 'a')])
    const run = simulate(graph, scenario({ starts: [at('src', 0, 2)] }))
    expect([run.stopped, run.ended]).toEqual(['finished', 10])
  })

  it('R17 finished: a change that would start after the work is over never starts, and leaves no mark', () => {
    const run = simulate(line({}), scenario({ changes: [{ target: { node: 'a' }, set: { takes: 20 }, from: 300, until: 700 }] }))
    expect([run.stopped, run.ended, run.marks.length]).toEqual(['finished', 10, 0])
  })

  it('R17 finished: an ask that would time out after a day, answered in time', () => {
    const graph = factory([src, { id: 'a', takes: 100 }, { id: 'inbox', role: 'wait', patience: DAY }, { id: 'p', takes: 300, workers: 1 }], [flow('e1', 'src', 'a'), call('c', 'a', 'inbox'), flow('h', 'inbox', 'p')])
    const run = simulate(graph, scenario())
    expect([run.stopped, run.ended, run.items[0].ended]).toEqual(['finished', 400, 400])
  })

  it('R17 finished: the next opening of a shape nobody waits at any more', () => {
    // A Saturday: the shape keeps office hours from 5 s to 1000 s, so the two that wait go on when the change ends.
    const run = simulate(line({}), scenario({ clock: { day: 5 }, starts: [at('src', 0, 3)], changes: [{ target: { node: 'a' }, set: { hours: 'office' }, from: 5, until: 1000 }] }))
    expect(run.items.map((item) => item.ended)).toEqual([10, 1010, 1020])
    expect([run.stopped, run.ended]).toEqual(['finished', 1020])
  })

  it('R17: work that is sent later is waited for', () => {
    const run = simulate(line({}), scenario({ starts: [at('src', 0), at('src', 500)] }))
    expect(run.items.map((item) => item.ended)).toEqual([10, 510])
    expect([run.stopped, run.ended]).toEqual(['finished', 510])
  })

  it('R17: a record that grows is done when its work is, whatever timers are left', () => {
    const sim = startSimulation(line({ takes: 100, patience: 5000 }), scenario())
    sim.advance(1000)
    expect([sim.done, sim.computedTo, sim.run.stopped, sim.run.ended]).toEqual([true, 100, 'finished', 100])
  })

  it('R17 timeUp: a stream still lasts its whole length, also when its last arrival falls on its last second', () => {
    const graph = factory([{ ...src, every: 100 }, { id: 'a', takes: 1 }], [flow('e1', 'src', 'a')])
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 1000 } }))
    // The lead and the clock's first at 0 (R3; 3.2, d), then one every 100 s up to 900.
    expect([run.stopped, run.ended, run.totals.started]).toEqual(['timeUp', 1000, 11])
  })

  it('R17 tooBig: the sentence about a run that is too long is true for a limit of days, hours, minutes and seconds', () => {
    const graph = factory([{ ...src, every: 10 }, { id: 'a', takes: 5 }], [flow('e1', 'src', 'a')])
    const said = (seconds: number): string => {
      const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 30 * DAY } }), { limits: { seconds } })
      expect([run.stopped, run.ended]).toEqual(['tooBig', seconds])
      return run.marks[run.marks.length - 1].say
    }
    expect(said(2 * DAY)).toBe('This run is too big to work out whole: it may last 2 days at most. It stopped here. Try a shorter time, or fewer arrivals.')
    expect(said(2 * HOUR)).toMatch(/it may last 2 hours at most/)
    expect(said(1000)).toMatch(/it may last 16\.6 minutes at most/)
    expect(said(30)).toMatch(/it may last 30 seconds at most/)
  })
})

describe('R19: a single piece of work leaves a circle of calls', () => {
  it('R19: a call into itself: the fourth call in a row gives up, the answer travels back and the run ends', () => {
    const graph = factory([src, { id: 'a', takes: 10 }], [flow('e1', 'src', 'a'), call('c', 'a', 'a')])
    const run = simulate(graph, scenario())
    // Each visit asks half-way through its 10 s: at 5, 10 and 15. The call of 15 finds a at work on three of its askers.
    expect(story(run, 3)).toBe('move c 15 > wait a 15 gaveUp > move c 15 back')
    expect(story(run, 0)).toBe('work src 0 > move e1 0 > work a 0-15 gaveUp')
    expect([run.stopped, run.ended, run.items.length, run.items[0].fate]).toEqual(['finished', 15, 4, 'failed'])
    expect(run.marks).toEqual([{ time: 15, kind: 'problem', say: 'Calls lead round in a circle back to a: the fourth in a row gave up. Take one call out of the circle.', at: 'a', item: 3 }])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('R19: the same when the shape takes no time, and when two shapes call each other', () => {
    const quick = simulate(factory([src, { id: 'a' }], [flow('e1', 'src', 'a'), call('c', 'a', 'a')]), scenario())
    expect([quick.stopped, quick.ended, quick.items.length]).toEqual(['finished', 0, 4])
    // A graph of its own each run: none has been asked about before its clock starts.
    const rings = Array.from({ length: 5 }, () => factory([src, { id: 'a', takes: 10 }, { id: 'b', takes: 10 }], [flow('e1', 'src', 'a'), call('c1', 'a', 'b'), call('c2', 'b', 'a')]))
    const { ms, last: run } = quickestAndLast(rings.length, (go) => simulate(rings[go], scenario()))
    expect(ms).toBeLessThan(500)
    expect([run.stopped, run.ended, run.items.length, run.marks.length]).toEqual(['finished', 30, 7, 1])
  })

  it('R19: calls in a row that do not go round are not limited: an agent may ask its model as often as it says', () => {
    const graph = factory([src, { id: 'agent', takes: 90 }, { id: 'model', takes: 1 }], [flow('e1', 'src', 'agent'), call('c', 'agent', 'model', { times: 8 })])
    const run = simulate(graph, scenario())
    expect(run.items.filter((item) => item.call).length).toBe(8)
    expect(run.marks).toEqual([])
    expect(run.items[0].fate).toBe('done')
  })

  it('R17: copies that are made inside one another without end, in no time, stop as tooBig and say why', () => {
    // Work that gave up at a is sent back into a, two copies at a time: nothing in it ever takes time or a worker.
    // In a stream, where the limit is what stops it: a single piece of work ends by R19 (rules3.test.ts, which
    // also runs this first thing in its process and from deep in the stack).
    const graph = factory([src, { id: 'a', laps: 1, sends: 'all' }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'a'), flow('g1', 'a', 'a', { on: 'gaveUp' }), flow('g2', 'a', 'a', { on: 'gaveUp' })])
    // Two pieces of work: the lead leaves the circle by R19, as it does alone; the second goes by the rules of a load.
    const run = simulate(graph, scenario({ load: 'stream', starts: [at('src', 0, 2)] }))
    expect([run.stopped, run.ended]).toEqual(['tooBig', 0])
    expect(run.items.length).toBeLessThan(500)
    expect(run.marks[run.marks.length - 1].say).toBe('This run is too big to work out whole: calls or copies lead round in a circle without taking any time. It stopped here. Try a shorter time, or fewer arrivals.')
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('R17: in a stream, work that goes round a circle of hand-offs that takes no time stops the run there and says why, long before a size limit', () => {
    // a and b hand the work to each other and neither takes any time: time would never pass again. The lead leaves
    // the circle by R19 (a fourth arrival gives up); the source's first piece of work goes by the rules of a load.
    const graph = factory([{ ...src, every: 600 }, { id: 'a', takes: 0 }, { id: 'b', takes: 0 }], [flow('e1', 'src', 'a'), flow('ab', 'a', 'b'), flow('ba', 'b', 'a')])
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } }))
    expect([run.stopped, run.ended]).toEqual(['tooBig', 0])
    expect(run.items.map((item) => [item.fate, item.outcome])).toEqual([['failed', 'gaveUp'], ['open', 'done']])
    // Fifty thousand hops within one moment, each with the visit it led to: not the million and a half spans of the limit.
    expect(spansOf(run, { item: 1, kind: 'move' })).toHaveLength(50_000)
    expect(run.spans.length).toBeLessThan(101_000)
    expect(run.marks.map((mark) => mark.say)).toEqual([
      'The work came to a a fourth time and gave up: give a a number of laps, or the loop a way out.',
      'This run is too big to work out whole: a piece of work goes round in a circle without taking any time. It stopped here. Give a shape in the circle a time, or the circle a way out.',
    ])
    expect(recordFaults(run, graph)).toEqual([])
    // In slices it stops at the same place, as the same record.
    const sliced = startSimulation(graph, scenario({ load: 'stream', clock: { lasts: DAY } }))
    for (let guard = 0; !sliced.done && guard < 10_000; guard++) sliced.advance(sliced.computedTo + 600, 2000)
    expect(sliced.run).toEqual(run)

    // A circle that the work leaves is no such circle, however often it goes round within the moment: by chance
    // (nine in ten go round again), and by the largest number of laps a shape may have (3.3).
    const gate = (b: Partial<ShapeSpec>) => factory([{ ...src, every: 600 }, { id: 'a', takes: 0 }, { id: 'b', takes: 0, ...b }, { id: 'out' }], [flow('e1', 'src', 'a'), flow('ab', 'a', 'b'), flow('ba', 'b', 'a', { on: 'again' }), flow('bo', 'b', 'out', { on: 'done' })])
    const byChance = simulate(gate({ outcomes: { done: 0.1, again: 0.9 } }), scenario({ load: 'stream', clock: { lasts: DAY } }))
    expect(byChance.stopped).toBe('timeUp')
    // The lead and one every ten minutes: all of them leave the circle in the moment they came, after nine rounds on average.
    expect(byChance.totals).toMatchObject({ started: 145, done: 145, open: 0 })
    expect(spansOf(byChance, { at: 'ba', kind: 'move' }).length).toBeGreaterThan(1000)
    const capped = simulate(gate({ outcomes: { again: 1 }, laps: 1000 }), scenario({ load: 'stream', clock: { lasts: 2 * HOUR } }))
    expect(capped.stopped).toBe('timeUp')
    // Every piece of work comes to b a thousand times within its moment and gives up there; the lead at a, after three.
    expect(capped.totals).toMatchObject({ started: 13, done: 0, failed: 13 })
    expect(spansOf(capped, { item: 1, kind: 'move' })).toHaveLength(2002)
  })
})

describe('a shape that is closed for good (hours closed, core 11, row 5)', () => {
  const line = (a: Partial<ShapeSpec>) => factory([src, { id: 'a', workers: 1, takes: 10, ...a }], [flow('e1', 'src', 'a')])

  it('does no work: work that arrives waits in its line', () => {
    const run = simulate(line({ hours: 'closed' }), scenario())
    expect(story(run)).toBe('work src 0 > move e1 0 > wait a 0')
    expect([run.stopped, run.items[0].fate]).toEqual(['stalled', 'open'])
  })

  it('its patience and its room in line apply, as outside office hours', () => {
    const patient = simulate(line({ hours: 'closed', patience: 50 }), scenario())
    expect(story(patient)).toBe('work src 0 > move e1 0 > wait a 0-50 timedOut')
    const full = simulate(line({ hours: 'closed', holds: 1 }), scenario({ starts: [at('src', 0, 2)] }))
    expect(story(full, 1)).toBe('work src 0 > move e1 0 > wait a 0 turnedAway')
  })

  it('a fault written as a change: a visit in progress is finished first, the rest waits until the change ends', () => {
    const run = simulate(line({}), scenario({ starts: [at('src', 0, 3)], changes: [{ target: { node: 'a' }, set: { hours: 'closed' }, from: 5, until: 1000 }] }))
    expect(run.items.map((item) => item.ended)).toEqual([10, 1010, 1020])
    expect(story(run, 1)).toBe('work src 0 > move e1 0 > wait a 0-1000 > work a 1000-1010 done')
    expect(run.marks.map((mark) => [mark.time, mark.kind])).toEqual([[5, 'change']])
    expect([run.stopped, run.ended]).toEqual(['finished', 1020])
  })

  it('a source that is closed sends nothing, and sends again when the change ends', () => {
    const graph = factory([{ ...src, every: 100 }, { id: 'a', takes: 1 }], [flow('e1', 'src', 'a')])
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 1500 }, changes: [{ target: { node: 'src' }, set: { hours: 'closed' }, from: 450, until: 1000 }] }))
    // The lead and the clock's first at 0 (R3; 3.2, d).
    expect(run.items.map((item) => item.born)).toEqual([0, 0, 100, 200, 300, 400, 1100, 1200, 1300, 1400])
  })
})

describe('Simulation.computedTo: the record is complete there', () => {
  it('a slice that has had its count of events finishes the moment in hand, and what waits from then on is in the record', () => {
    const graph = factory([src, { id: 'a', takes: 10, workers: 1 }], [flow('e1', 'src', 'a')])
    const four = scenario({ starts: [at('src', 5, 4)] })
    const whole = simulate(graph, four)
    const sim = startSimulation(graph, four)
    const seen: number[] = []
    for (let i = 0; i < 20 && !sim.done; i++) {
      sim.advance(Infinity, 1)
      seen.push(sim.computedTo)
      const upTo = (run: FactoryRun): string => JSON.stringify(run.spans.filter((span) => span.start <= sim.computedTo).map((span) => [span.id, span.item, span.kind, span.at, span.start]))
      expect(upTo(sim.run)).toBe(upTo(whole))
      for (const span of sim.run.spans) expect(span.end).toBeLessThanOrEqual(sim.computedTo)
    }
    // Four arrive at 5: one works, three wait. Each 10 s the next goes on.
    expect(seen).toEqual([5, 15, 25, 35, 45])
    expect(JSON.stringify(sim.run)).toBe(JSON.stringify(whole))
  })
})

describe('checkScenario: namesNothing (core 11, row 6)', () => {
  const graph = () => factory([src, { id: 'a', takes: 1 }], [flow('e1', 'src', 'a')])

  it('a change or an expectation that names a shape or connector that is not there is reported at the scenario, in words', () => {
    const problems = checkScenario(
      graph(),
      scenario({
        changes: [{ target: { node: 'a' }, set: { workers: 2 } }, { target: { node: 'gone' }, set: { workers: 2 } }, { target: { edge: 'gone' }, set: { share: 2 } }, { target: { concept: 'no-such-concept' }, set: { takes: 2 } }],
        expects: [{ measure: 'line', at: { node: 'a' }, is: 'under', value: 3 }, { measure: 'line', at: { node: 'gone' }, is: 'under', value: 3 }, { measure: 'done', is: 'over', value: 0 }],
      }),
    )
    expect(problems).toEqual([
      { level: 'warning', code: 'namesNothing', at: { scenario: 's' }, say: 'Change 2 of this scenario is to a shape that is not in the diagram any more: choose its shape again, or take the change out.' },
      { level: 'warning', code: 'namesNothing', at: { scenario: 's' }, say: 'Change 3 of this scenario is to a connector that is not in the diagram any more: choose its connector again, or take the change out.' },
      { level: 'warning', code: 'namesNothing', at: { scenario: 's' }, say: 'Change 4 of this scenario is to every shape of a concept the diagram has none of: choose a shape, or take the change out.' },
      { level: 'warning', code: 'namesNothing', at: { scenario: 's' }, say: 'Expectation 2 of this scenario is about a shape that is not in the diagram any more: choose its shape again, or take the expectation out.' },
    ])
  })

  it('a start at a shape that takes no part is still noSource: the shape is there', () => {
    const idle = factory([src, { id: 'a', takes: 1 }, { id: 'note', role: 'none' }], [flow('e1', 'src', 'a')])
    expect(checkScenario(idle, scenario({ starts: [at('note')] })).map((problem) => problem.code)).toEqual(['noSource'])
  })
})

describe('built without a test of its own until now', () => {
  it('R15, 3.6: a budget whose holder stands outside watches the diagram inside a shape', () => {
    const graph = factory(
      [src, { id: 'holder', role: 'none', budget: 5 }, { id: 'd', inside: 'g1', workers: 1 }, { id: 'end' }],
      [flow('e1', 'src', 'd'), flow('e2', 'd', 'end')],
      { g1: { shapes: [{ id: 'in', role: 'source' }, { id: 'w', takes: 10, cost: 3 }], connectors: [flow('i', 'in', 'w')] } },
    )
    const run = simulate(graph, scenario({ starts: [at('src', 0, 4)] }))
    // $3 and $6: the budget of 5 is spent after the second visit inside; the third and fourth do not start.
    expect(spansOf(run, { at: 'd/w', kind: 'work' }).length).toBe(2)
    expect(run.marks.filter((mark) => mark.kind === 'budget').length).toBe(3)
    // The second came out when the budget was spent: its visit to the last shape, which the holder watches too, did not start.
    expect(run.items.map((item) => item.outcome)).toEqual(['done', 'overBudget', 'overBudget', 'overBudget'])
    expect(spansOf(run, { at: 'end' }).map((span) => [span.item, span.kind, span.outcome])).toEqual([[0, 'work', 'done'], [1, 'wait', 'overBudget']])
  })

  it('R9, R14: a crash at a shape whose call is parked', () => {
    const graph = factory(
      [{ ...src, every: 500 }, { id: 'a', takes: 100, workers: 1, fails: 0.7, resumes: true, cost: 1 }, { id: 'a2', takes: 100, workers: 1, fails: 0.7, resumes: false, cost: 1 }, { id: 'm', takes: 50, varies: 0.5 }],
      [flow('e1', 'src', 'a'), call('c', 'a', 'm', { parks: true }), flow('e2', 'a', 'a2'), call('c2', 'a2', 'm', { parks: true })],
    )
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }))
    expect(run.marks.filter((mark) => mark.kind === 'crash').length).toBeGreaterThan(100)
    expect(run.totals.failed).toBe(0)
    expect(recordFaults(run, graph)).toEqual([])
  })
})

describe('R10: a join that is a waiting place', () => {
  const reviews = (second: string) =>
    factory(
      [src, { id: 's', sends: 'all' }, { id: 'r1', takes: 5, outcomes: { approved: 1 } }, { id: 'r2', takes: 9, outcomes: { [second]: 1 } }, { id: 'join', role: 'wait', joins: true }, { id: 'merge', takes: 1 }, { id: 'person', takes: 2 }],
      [flow('e0', 'src', 's'), flow('e1', 's', 'r1'), flow('e2', 's', 'r2'), flow('e3', 'r1', 'join'), flow('e4', 'r2', 'join'), flow('ok', 'join', 'merge', { on: 'approved' }), flow('ask', 'join', 'person', { on: 'mixed' })],
    )

  it('R10: it leaves with what its parts agreed on, so a hand-off that asks for that verdict takes the work', () => {
    const run = simulate(reviews('approved'), scenario())
    expect(story(run, 0)).toBe('work src 0 > move e0 0 > work s 0 done > move e1 0 > work r1 0-5 approved > move e3 5 > hold join 5-9 parts > move ok 9 > work merge 9-10 done')
    expect(run.items[0].fate).toBe('done')
  })

  it('R10: or with mixed when they did not agree', () => {
    const run = simulate(reviews('objected'), scenario())
    expect(spansOf(run, { item: 0, kind: 'move' }).map((span) => span.at)).toEqual(['e0', 'e1', 'e3', 'ask'])
    expect(story(run, 0).endsWith('hold join 5-9 parts > move ask 9 > work person 9-11 done')).toBe(true)
  })

  it('R11: a bad verdict is not carried on by the plain hand-off of a join: the work ends there, failed', () => {
    const graph = factory(
      [src, { id: 's', sends: 'all' }, { id: 'r1', takes: 5, outcomes: { failed: 1 } }, { id: 'r2', takes: 9, outcomes: { failed: 1 } }, { id: 'join', role: 'wait', joins: true }, { id: 'merge', takes: 1 }],
      [flow('e0', 'src', 's'), flow('e1', 's', 'r1', { on: '' }), flow('e2', 's', 'r2'), flow('e3', 'r1', 'join', { on: 'failed' }), flow('e4', 'r2', 'join', { on: 'failed' }), flow('on', 'join', 'merge')],
    )
    const run = simulate(graph, scenario())
    expect(spansOf(run, { at: 'merge' })).toEqual([])
    expect([run.items[0].fate, run.items[0].outcome, run.items[0].ended]).toEqual(['failed', 'failed', 9])
  })
})

describe('R15: the words of a budget', () => {
  it('R15: a budget inside a shape’s diagram is named after that shape; one that watches the whole main diagram is the factory’s, not the holder’s', () => {
    const graph = factory(
      [src, { id: 'd', inside: 'g1', workers: 1, label: 'Agent' }],
      [flow('e1', 'src', 'd')],
      { g1: { shapes: [{ id: 'in', role: 'source' }, { id: 'w', takes: 10, cost: 3 }, { id: 'cap', role: 'none', budget: 5 }], connectors: [flow('i', 'in', 'w')] } },
    )
    const run = simulate(graph, scenario({ starts: [at('src', 0, 2)] }))
    expect(run.marks.map((mark) => [mark.time, mark.at, mark.say])).toEqual([
      [10, 'd/cap', 'Agent has spent 50% of its budget of $5.'],
      [20, 'd/cap', 'Agent has spent 80% of its budget of $5.'],
      [20, 'd/cap', 'Agent has spent its whole budget of $5: no more work starts there.'],
    ])
    const whole = factory([src, { id: 'a', takes: 10, cost: 4 }, { id: 'cap', role: 'none', budget: 10, label: 'Budget' }], [flow('e1', 'src', 'a')])
    expect(simulate(whole, scenario({ starts: [at('src', 0, 3)] })).marks.map((mark) => mark.say)).toEqual([
      'The factory has spent 50% of its budget of $10.',
      'The factory has spent 80% of its budget of $10.',
      'The factory has spent its whole budget of $10: no more work starts there.',
    ])
  })
})

describe('R19: the app’s own examples', () => {
  it('both built-in scenarios end on every example: none is too big, and one piece of work is finished in well under a second', () => {
    expect(SAMPLES.length).toBeGreaterThan(5)
    for (const info of SAMPLES) {
      const doc = loadSample(info.id)
      if (!doc) throw new Error(`The example ${info.id} did not load.`)
      const graph = readFactory(doc)
      for (const builtIn of BUILT_IN_SCENARIOS) {
        const before = performance.now()
        const run = simulate(graph, builtIn)
        const took = performance.now() - before
        const what = `${info.id}, ${builtIn.name}`
        expect(run.stopped, what).not.toBe('tooBig')
        expect(recordFaults(run, graph), what).toEqual([])
        if (builtIn.load !== 'one') continue
        // An example with nothing that takes part has no work to do, and is finished too.
        expect(run.stopped, what).toBe('finished')
        expect(took, what).toBeLessThan(1000)
      }
    }
  })
})

describe('small rules of the first revision (docs/design/ai-factory-spec.md, 4.3 and 3.2)', () => {
  it('K19: work that nothing takes and that ends, done, at a shape that makes a kind ends as that kind; work that fails there does not', () => {
    const graph = factory([{ ...src, makes: 'task' }, { id: 'agent', takes: 5 }, { id: 'release', takes: 2, makes: 'release', outcomes: { done: 0.5, failed: 0.5 } }], [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'release')])
    const run = simulate(graph, scenario())
    expect(run.items[0].kinds).toEqual([[0, 'task'], [7, 'release']])
    expect(run.items[0].fate).toBe('done')
    const failing = factory([{ ...src, makes: 'task' }, { id: 'release', takes: 2, makes: 'release', outcomes: { failed: 1 } }], [flow('e1', 'src', 'release')])
    expect(simulate(failing, scenario()).items[0]).toMatchObject({ fate: 'failed', kinds: [[0, 'task']] })
    // A call is never made into what its callee makes, and a shape that makes nothing leaves the kind alone.
    const called = factory([{ ...src, makes: 'task' }, { id: 'a', takes: 5 }, { id: 'tool', takes: 1, makes: 'release' }], [flow('e1', 'src', 'a'), call('c', 'a', 'tool')])
    expect(simulate(called, scenario()).items.map((item) => item.kinds.map(([, kind]) => kind))).toEqual([['task'], ['tool-call']])
  })

  it('every record says how much of it is there: `detail` is full, or light when it was asked for so', () => {
    const graph = factory([src, { id: 'a', takes: 5 }, { id: 'tool', takes: 1 }], [flow('e1', 'src', 'a'), call('c', 'a', 'tool')])
    expect(simulate(graph, scenario()).detail).toBe('full')
    expect(simulate(graph, scenario(), { detail: 'full' }).detail).toBe('full')
    const light = simulate(graph, scenario(), { detail: 'light' })
    expect([light.detail, light.items.length]).toEqual(['light', 1])
    expect(startSimulation(graph, scenario(), { detail: 'light' }).run.detail).toBe('light')
  })

  it('a light record that stops while a visit is under way says what its answered calls cost, as the full record does', () => {
    // An agent's visit of 600 s asks a model at 150, 306 and 462 (6 s, $0.03 and 4,000 tokens each); the run is cut
    // at 400, with two answers in. In a light record a call leaves no item: what the two came to is on the visit's
    // item and, so far, on its open span. (measures.ts counts what a span under way carries when the record ends.)
    for (const parks of [false, true]) {
      const graph = factory(
        [src, { id: 'agent', workers: 1, takes: 600, cost: 0.9, tokens: 60_000 }, { id: 'model', takes: 6, cost: 0.03, tokens: 4000 }],
        [flow('e1', 'src', 'agent'), call('ask', 'agent', 'model', { times: 3, parks })],
      )
      const cut = scenario({ load: 'stream', clock: { lasts: 400 } })
      const [full, light] = [simulate(graph, cut), simulate(graph, cut, { detail: 'light' })]
      expect([full.stopped, full.ended, full.items.length, light.stopped, light.ended, light.items.length]).toEqual(['timeUp', 400, 3, 'timeUp', 400, 1])
      expect([full.totals.cost, full.totals.tokens].map((n) => Math.round(n * 100) / 100)).toEqual([0.06, 8000])
      expect([light.totals.cost, light.totals.tokens].map((n) => Math.round(n * 100) / 100)).toEqual([0.06, 8000])
      expect([light.items[0].cost, light.items[0].tokens].map((n) => Math.round(n * 100) / 100)).toEqual([0.06, 8000])
      // The span under way carries what its calls came to since it began: both calls. Where the caller let go,
      // each hold for an answer keeps what its call came to, and the stretches of work carry none of it.
      const open = spansOf(light, { at: 'agent', kind: 'work' }).filter((span) => span.end === 400)
      expect(open.map((span) => [span.start, span.cost, span.tokens])).toEqual(parks ? [[312, undefined, undefined]] : [[0, 0.06, 8000]])
      expect(spansOf(light, { at: 'agent', kind: 'hold' }).map((span) => [span.start, span.end, span.cost, span.tokens])).toEqual(parks ? [[150, 156, 0.03, 4000], [306, 312, 0.03, 4000]] : [])
      // Worked out to its end, the visit comes to what it always did, in both: its own $0.90 and three calls.
      const [whole, lightWhole] = [simulate(graph, scenario()), simulate(graph, scenario(), { detail: 'light' })]
      expect([whole.ended, Math.round(whole.totals.cost * 100), whole.totals.tokens]).toEqual([618, 99, 72_000])
      expect([lightWhole.ended, Math.round(lightWhole.totals.cost * 100), lightWhole.totals.tokens]).toEqual([618, 99, 72_000])
      expect([Math.round(lightWhole.items[0].cost * 100), lightWhole.items[0].tokens]).toEqual([99, 72_000])
    }
  })

  it('a light record says what a call that is still out has spent so far: an answer inside it counts the moment it is in', () => {
    // An agent (600 s, $0.90) asks a tool at 300; the tool (100 s, $0.05) asks a model at 350 (6 s, $0.03 and 4,000
    // tokens) and is done at 406. Cut at 380 the model's answer is in and the tool is still at work: the full record
    // has the model's $0.03; the light one has it on the agent's open span and on its item. Cut at 420, the tool's too.
    const graph = factory(
      [src, { id: 'agent', workers: 1, takes: 600, cost: 0.9, tokens: 60_000 }, { id: 'tool', takes: 100, cost: 0.05 }, { id: 'model', takes: 6, cost: 0.03, tokens: 4000 }],
      [flow('e1', 'src', 'agent'), call('use', 'agent', 'tool'), call('ask', 'tool', 'model')],
    )
    const sums = (lasts: number, detail: 'full' | 'light') => {
      const run = simulate(graph, scenario({ load: 'stream', clock: { lasts } }), { detail })
      const open = spansOf(run, { at: 'agent', kind: 'work' }).filter((span) => span.end === lasts)
      return { stopped: run.stopped, items: run.items.length, cents: Math.round(run.totals.cost * 100), tokens: run.totals.tokens, item: Math.round(run.items[0].cost * 100), open: open.map((span) => [span.start, span.cost, span.tokens]) }
    }
    expect(sums(380, 'full')).toEqual({ stopped: 'timeUp', items: 3, cents: 3, tokens: 4000, item: 0, open: [[0, undefined, undefined]] })
    expect(sums(380, 'light')).toEqual({ stopped: 'timeUp', items: 1, cents: 3, tokens: 4000, item: 3, open: [[0, 0.03, 4000]] })
    expect(sums(349, 'light')).toMatchObject({ cents: 0, tokens: 0, item: 0, open: [[0, undefined, undefined]] })
    expect(sums(420, 'full')).toMatchObject({ cents: 8, tokens: 4000 })
    expect(sums(420, 'light')).toMatchObject({ cents: 8, tokens: 4000, item: 8, open: [[0, 0.08, 4000]] })
    // Worked out to its end, both come to the agent's $0.90, the tool's $0.05 and the model's $0.03.
    const [whole, lightWhole] = [simulate(graph, scenario()), simulate(graph, scenario(), { detail: 'light' })]
    expect([whole.ended, Math.round(whole.totals.cost * 100), whole.totals.tokens]).toEqual([706, 98, 64_000])
    expect([lightWhole.ended, Math.round(lightWhole.totals.cost * 100), lightWhole.totals.tokens]).toEqual([706, 98, 64_000])
    expect([Math.round(lightWhole.items[0].cost * 100), lightWhole.items[0].tokens]).toEqual([98, 64_000])
    expect(spansOf(lightWhole, { at: 'agent', kind: 'work' }).map((span) => [span.start, span.end, Math.round((span.cost ?? 0) * 100), span.tokens])).toEqual([[0, 706, 98, 64_000]])
  })

  it('a light record keeps what a call came to on the hold of the caller that let go: it is there while the caller waits for a machine again', () => {
    // Two pieces of work at an agent with two workers and one computer. The first works 0 to 300 on the computer,
    // asks a model and lets go (300 to 306); the second has the computer from 300. Back at 306 the first waits for
    // the computer until 600. Cut at 400, in that wait: the model's $0.03 is in the full record, and in the light
    // one on the hold for the answer, which is over.
    const graph = factory(
      [src, { id: 'agent', workers: 2, takes: 600, cost: 0.9 }, { id: 'computer', workers: 1 }, { id: 'model', takes: 6, cost: 0.03, tokens: 4000 }],
      [flow('e1', 'src', 'agent'), { id: 'on', from: 'agent', to: 'computer', role: 'uses' }, call('ask', 'agent', 'model', { parks: true })],
    )
    const cut = scenario({ starts: [at('src', 0, 2)], clock: { lasts: 400 } })
    const [full, light] = [simulate(graph, cut), simulate(graph, cut, { detail: 'light' })]
    expect([full.stopped, full.ended, light.stopped, light.ended]).toEqual(['timeUp', 400, 'timeUp', 400])
    expect([Math.round(full.totals.cost * 100), full.totals.tokens]).toEqual([3, 4000])
    expect([Math.round(light.totals.cost * 100), light.totals.tokens]).toEqual([3, 4000])
    expect(spansOf(light, { item: 0 }).filter((span) => span.at === 'agent').map((span) => `${span.kind} ${span.start}-${span.end} ${span.reason ?? ''} ${span.cost ?? '-'}`)).toEqual([
      'work 0-300  0',
      'hold 300-306 answer 0.03',
      'hold 306-400 machine -',
    ])
    expect([Math.round(light.items[0].cost * 100), light.items[0].tokens]).toEqual([3, 4000])
    expect(recordFaults(light, graph)).toEqual([])
  })

  it('R12: each arrival at the entry of a diagram inside a shape is a lap, as at any shape', () => {
    const graph = factory([src, { id: 'door', inside: 'in' }, { id: 'after', takes: 5 }], [flow('e1', 'src', 'door'), flow('e2', 'door', 'after'), flow('e3', 'after', 'door')], {
      in: { shapes: [{ id: 'start', role: 'source', by: 'system' }, { id: 'w', takes: 10 }], connectors: [flow('i1', 'start', 'w')] },
    })
    const run = simulate(graph, scenario())
    // A single piece of work comes to the doorway three times (R19): the entry inside counts its laps like the doorway.
    expect(spansOf(run, { at: 'door', kind: 'work' }).map((span) => span.lap)).toEqual([1, 2, 3])
    expect(spansOf(run, { at: 'door/start', kind: 'work' }).map((span) => span.lap)).toEqual([1, 2, 3])
    expect(spansOf(run, { at: 'door/w', kind: 'work' }).map((span) => span.lap)).toEqual([1, 2, 3])
  })

  it('R9: a call into a shape that is a source is answered by it, and handed on to nobody ("a user and an agent with a connector each way")', () => {
    // User to agent is a hand-off, agent to user a call: the connector straight back is the agent's answer.
    const graph = factory([{ id: 'user', role: 'source', by: 'person', takes: 30 }, { id: 'agent', workers: 1, takes: 60 }], [flow('ask', 'user', 'agent'), call('reply', 'agent', 'user', { carries: 'message' })])
    for (const options of [{}, { part: 'lead' as const }]) {
      const run = simulate(graph, scenario(), options)
      // Before, the call was handed on along the user's own hand-off, back to the agent, and waited there for the
      // one worker that the lead held while it waited for this very answer: started 1, done 0, open 1.
      expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0, open: 0 })
      expect(run.stopped).toBe('finished')
      // The user takes its time as whoever works the call, and the answer goes back along the call.
      expect(story(run, 1)).toBe('move reply 30 > work user 30-60 done > move reply 60 back')
      expect(story(run)).toBe('work user 0 > move ask 0 > work agent 0-90 done')
      // It starts nothing: one piece of work entered, and one call was made.
      expect(run.items.map((item) => [item.call, item.fate])).toEqual([[false, 'done'], [true, 'done']])
    }
    // In a stream the same holds for every piece of work.
    const day = simulate(graph, scenario({ load: 'stream', starts: [at('user', 0, 3)], clock: { lasts: HOUR } }))
    expect(day.totals).toMatchObject({ started: 3, done: 3, open: 0 })
  })

  it('R3: a shape that stands in as the start works on what it starts, whether or not it hands the work on ("an agent and a model with a connector each way" plays)', () => {
    // No shape starts work, so the agent stands in (the model is only ever called). The model's connector back is its answer.
    const shapes: ShapeSpec[] = [{ id: 'model', takes: 6, cost: 0.03, x: 0 }, { id: 'agent', workers: 1, takes: 600, cost: 0.9, x: 240 }]
    const graph = factory(shapes, [call('ask', 'agent', 'model', { carries: 'model-call' }), flow('answer', 'model', 'agent')])
    expect(graph.entries).toEqual(['agent'])
    expect(graph.stations.get('agent')?.role).toBe('source')
    expect(graph.problems.map((problem) => problem.code)).toContain('noSource')
    for (const options of [{}, { part: 'lead' as const }]) {
      const run = simulate(graph, scenario(), options)
      // Before, its one piece of work ended where it began, at 0 s and no cost, and the model was never asked.
      expect(story(run)).toBe('work agent 0-606 done')
      expect(story(run, 1)).toBe('move ask 300 > work model 300-306 done > move ask 306 back')
      expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0, open: 0 })
      expect(run.totals.cost).toBeCloseTo(0.93, 6)
      expect(recordFaults(run, graph)).toEqual([])
      // It is still the lead, and it entered where it stands in.
      expect(readRun(run, graph).cases().map((one) => [one.lead, one.source, one.born, one.fate])).toEqual([[true, 'agent', 0, 'done']])
    }
    // In a stream it starts a piece of work every ten minutes and works each in turn, at its one worker.
    const day = simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * HOUR } }))
    expect(day.totals.started).toBeGreaterThan(8)
    expect(day.totals.done).toBeGreaterThan(8)
    expect(spansOf(day, { at: 'ask', kind: 'move' }).filter((span) => !span.back).length).toBeGreaterThanOrEqual(day.totals.done)
    expect(recordFaults(day, graph)).toEqual([])

    // "Agent, pull request, reviewer" with no trigger: the agent stands in and hands the work on. Its ten minutes,
    // its cost and its call are in the lead's record (they were skipped: the work was sent on at once, at 0 s).
    const line = factory(
      [{ id: 'agent', workers: 1, takes: 600, cost: 0.9, x: 0 }, { id: 'tool', takes: 4, x: 0, z: 300 }, { id: 'pr', x: 240 }, { id: 'reviewer', takes: 60, x: 480 }],
      [call('c', 'agent', 'tool'), flow('e1', 'agent', 'pr'), flow('e2', 'pr', 'reviewer')],
    )
    expect(line.entries).toEqual(['agent'])
    const led = simulate(line, scenario(), { part: 'lead' })
    expect(story(led)).toBe('work agent 0-604 done > move e1 604 > work pr 604 done > move e2 604 > work reviewer 604-664 done')
    expect(story(led, 1)).toBe('move c 300 > work tool 300-304 done > move c 304 back')
    expect(led.totals).toMatchObject({ started: 1, done: 1, cost: 0.9 })
    expect(readRun(led, line).cases().map((one) => [one.lead, one.source, one.fate])).toEqual([[true, 'agent', 'done']])
    // "A memory, an agent that reads it, a pull request": the memory is first in reading order and is only ever
    // called, so the agent stands in; the read is made (it never was: done at 0 s and $0).
    const reads = factory([{ id: 'memory', takes: 2, cost: 0.01, x: 0 }, { id: 'agent', takes: 600, cost: 0.9, x: 240 }, { id: 'pr', x: 480 }], [call('read', 'agent', 'memory'), flow('e', 'agent', 'pr')])
    expect(reads.entries).toEqual(['agent'])
    const read = simulate(reads, scenario())
    expect(story(read)).toBe('work agent 0-602 done > move e 602 > work pr 602 done')
    expect(spansOf(read, { at: 'memory', kind: 'work' }).map((span) => [span.start, span.end])).toEqual([[300, 302]])
    expect(read.totals.cost).toBeCloseTo(0.91, 6)
    // A stream still starts a piece of work there every ten minutes, and each visits the shape: at one worker and
    // 604 s a visit the second waits four seconds for the first.
    const stream = simulate(line, scenario({ load: 'stream', clock: { lasts: HOUR } }))
    expect(spansOf(stream, { at: 'agent', kind: 'work' }).slice(0, 3).map((span) => [span.start, span.end])).toEqual([[0, 604], [604, 1208], [1208, 1812]])
    expect(recordFaults(stream, line)).toEqual([])
    // A shape that IS a source sends its work on at once, as ever: only the one that stands in works.
    const sourced = factory([src, { id: 'a', takes: 5 }], [flow('e1', 'src', 'a')])
    expect(story(simulate(sourced, scenario()))).toBe('work src 0 > move e1 0 > work a 0-5 done')
  })

  it('R3: a record says how many of its starts were sent while watching (`sent`), and nothing when none were', () => {
    const graph = factory([src, { id: 'a', takes: 5 }], [flow('e1', 'src', 'a')])
    const own = scenario({ starts: [at('src', 0), at('src', 10)] })
    expect('sent' in simulate(graph, own)).toBe(false)
    expect('sent' in simulate(graph, own, { extra: { starts: [] } })).toBe(false)
    expect('sent' in simulate(graph, own, { extra: { changes: [{ target: { node: 'a' }, set: { takes: 9 } }] } })).toBe(false)
    const watched = simulate(graph, own, { extra: { starts: [at('src', 20), at('src', 30), at('src', 40)] } })
    // The starts of the record are the scenario's own and then what was sent: `sent` counts the last ones.
    expect([watched.sent, watched.scenario.starts.length, watched.totals.started]).toEqual([3, 5, 5])
    expect(watched.scenario.starts.slice(-3).map((start) => start.when)).toEqual([20, 30, 40])
    // In a run of the lead, too: the lead and what was sent by hand.
    const lead = simulate(graph, own, { part: 'lead', extra: { starts: [at('src', 20)] } })
    expect([lead.sent, lead.scenario.starts.length, lead.totals.started]).toEqual([1, 2, 2])
    expect(startSimulation(graph, own, { extra: { starts: [at('src', 20)] } }).run.sent).toBe(1)
  })

  it('4.3: the spans its table says are in the tree: an arrival that leaves at once leaves a wait of no length with its outcome (R5, R12, R15), and a doorway one work span for each stay (I2)', () => {
    const waits = (run: FactoryRun, id: string) => spansOf(run, { at: id, kind: 'wait' }).map((span) => [span.start, span.end, span.outcome, span.lap])
    // R12: one lap too many.
    const loop = factory([src, { id: 'a', takes: 1, laps: 2 }, { id: 'out', takes: 1 }], [flow('e1', 'src', 'a'), flow('aa', 'a', 'a'), flow('g', 'a', 'out', { on: 'gaveUp' })])
    expect(waits(simulate(loop, scenario()), 'a')).toEqual([[2, 2, 'gaveUp', 3]])
    // R15: the budget is spent. (Work that arrives at the shape itself: at a source the arrival's own span says overBudget.)
    const capped = factory([src, { id: 'a', takes: 10, cost: 4 }, { id: 'cap', role: 'none', budget: 3 }], [flow('e1', 'src', 'a')])
    expect(waits(simulate(capped, scenario({ starts: [at('a', 0), at('a', 20)] })), 'a')).toEqual([[20, 20, 'overBudget', 1]])
    // R5: no room in the line.
    const full = factory([src, { id: 'a', workers: 1, takes: 100, holds: 1 }], [flow('e1', 'src', 'a')])
    expect(waits(simulate(full, scenario({ starts: [at('src', 0), at('src', 10), at('src', 20)] })), 'a')).toEqual([[10, 100, undefined, 1], [20, 20, 'turnedAway', 1]])
    // I2: a doorway leaves one work span at itself for each stay, from going in to coming out, with the outcome
    // it came out with and no cost of its own.
    const doors = factory([src, { id: 'door', workers: 1, cost: 9, inside: 'in' }, { id: 'ok' }], [flow('e1', 'src', 'door'), flow('yes', 'door', 'ok', { on: 'passed' })], {
      in: { shapes: [{ id: 'build', takes: 40, cost: 2 }, { id: 'test', takes: 20, outcomes: { passed: 1 } }], connectors: [flow('i1', 'build', 'test')] },
    })
    const stays = spansOf(simulate(doors, scenario({ starts: [at('src', 0, 2)] })), { at: 'door', kind: 'work' })
    expect(stays.map((span) => [span.start, span.end, span.outcome, span.lap, span.cost])).toEqual([[0, 60, 'passed', 1, undefined], [60, 120, 'passed', 1, undefined]])
  })

  it('3.2 a: a change starts no source that is not an entry, unless it is the change that makes it a source', () => {
    // `idle` is a source that hands nothing on: it is no entry, and a change of its pace does not start it.
    const shapes: ShapeSpec[] = [{ ...src, every: 100 }, { id: 'a', takes: 1 }, { id: 'idle', role: 'source', by: 'system', every: 50, x: 0, z: 400 }, { id: 'late', takes: 1, x: 200, z: 400 }, { id: 'b', takes: 1, x: 400, z: 400 }]
    // (The test kit stores every role, so the graph is told here what `readFactory` says of such a shape: it is no entry.)
    const graph = { ...factory(shapes, [flow('e1', 'src', 'a'), flow('e2', 'late', 'b')]), entries: ['src'] }
    const day = (changes: FactoryRun['scenario']['changes']) => simulate(graph, scenario({ load: 'stream', clock: { lasts: 1000 }, changes }))
    const plain = day([])
    const born = (run: FactoryRun, at: string) => spansOf(run, { at, kind: 'work' }).map((span) => span.start)
    expect(born(day([{ target: { node: 'idle' }, set: { every: 10 }, from: 200 }]), 'idle')).toEqual([])
    expect(day([{ target: { node: 'idle' }, set: { every: 10 }, from: 200 }]).totals.started).toBe(plain.totals.started)
    // A change that makes a shape a source starts it: it sends from then on, at its own pace.
    const made = day([{ target: { node: 'late' }, set: { role: 'source', every: 300 }, from: 200 }])
    expect(born(made, 'late')).toEqual([500, 800])
    expect(made.totals.started).toBe(plain.totals.started + 2)
  })
})

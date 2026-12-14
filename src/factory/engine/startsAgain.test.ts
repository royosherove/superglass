import { describe, expect, it } from 'vitest'
import type { ScenarioStep } from '../../model/types'
import { checkScenario } from './graph'
import { simulate } from './simulate'
import { casesOf, factory, scenario, story } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

const flow = (id: string, from: string, to: string): ConnectorSpec => ({ id, from, to })
const step = (id: string, ...edges: string[]): ScenarioStep => ({ id, hops: edges.map((edge) => ({ edge })), say: `Step ${id}.` })
const again = (id: string, ...edges: string[]): ScenarioStep => ({ ...step(id, ...edges), startsAgain: true })

/** Two parts of a drawing that no connector joins: the second begins at a shape that is no source. */
const shapes: ShapeSpec[] = [
  { id: 'dev', role: 'source', by: 'person' },
  { id: 'review', takes: 30 },
  { id: 'oncall', takes: 10 },
  { id: 'board', takes: 5 },
  { id: 'agent', takes: 100 },
  { id: 'ci', takes: 50 },
]
const lines: ConnectorSpec[] = [flow('a1', 'dev', 'review'), flow('a2', 'review', 'oncall'), flow('b1', 'board', 'agent'), flow('b2', 'agent', 'ci')]
const codes = (steps: ScenarioStep[]): string[] => checkScenario(factory(shapes, lines), scenario({ steps })).map((problem) => `${problem.code} ${JSON.stringify(problem.at)}`)

describe('a step that says the work starts again at the shape it leaves', () => {
  it('starts a new piece of told work there: the story is told whole with no problem, and the earlier work rests where it stood', () => {
    const steps = [step('1', 'a1'), step('2', 'a2'), again('3', 'b1'), step('4', 'b2')]
    const run = simulate(factory(shapes, lines), scenario({ steps }))
    expect(story(run, 0)).toBe('work dev 0 > move a1 0 > work review 0-30 done > move a2 30 > work oncall 30-40 done')
    // Nothing travels to the shape: the new work is there the moment the story comes to the step (as new work from
    // a source is), the shape works on it, and it goes on along the connector.
    expect(story(run, 1)).toBe('work board 30-35 done > move b1 35 > work agent 35-135 done > move b2 135 > work ci 135-185 done')
    expect(casesOf(run).map((item) => [item.id, item.born, item.fate])).toEqual([
      [0, 0, 'done'],
      [1, 30, 'done'],
    ])
    expect(run.marks).toEqual([])
    expect(codes(steps)).toEqual([])
  })

  it('without the field the same step cannot happen, as before', () => {
    const steps = [step('1', 'a1'), step('2', 'a2'), step('3', 'b1'), step('4', 'b2')]
    const run = simulate(factory(shapes, lines), scenario({ steps }))
    expect(casesOf(run)).toHaveLength(1)
    expect(run.marks.map((mark) => mark.say)).toEqual(['Step 3 cannot happen: the work has not reached board.', 'Step 4 cannot happen: the work has not reached agent.'])
    expect(codes(steps)).toEqual(['stepCannotHappen {"scenario":"s","step":"3"}', 'stepCannotHappen {"scenario":"s","step":"4"}'])
  })

  it('without the field a step that leaves a start which works on its work first cannot happen, as before; with the field the work starts again there', () => {
    // No shape here is a source, so the first one stands in as the start, and it works on what it starts.
    const two: ShapeSpec[] = [
      { id: 'far', takes: 10 },
      { id: 'desk', takes: 5 },
    ]
    const round = [flow('r1', 'far', 'desk')]
    const plain = [step('1', 'r1'), step('2', 'r1')]
    expect(simulate(factory(two, round), scenario({ steps: plain })).marks.map((mark) => mark.say)).toEqual(['Step 2 cannot happen: the work has not reached far.'])
    expect(checkScenario(factory(two, round), scenario({ steps: plain })).map((problem) => problem.code)).toEqual(['stepCannotHappen'])
    const told = [step('1', 'r1'), again('2', 'r1')]
    expect(simulate(factory(two, round), scenario({ steps: told })).marks).toEqual([])
    expect(checkScenario(factory(two, round), scenario({ steps: told }))).toEqual([])
  })

  it('on a step of several hops the field does not make the story wait at a start which works on its work first: it runs as the same step without it', () => {
    const three: ShapeSpec[] = [
      { id: 'far', takes: 10, sends: 'all' },
      { id: 'desk', takes: 5 },
      { id: 'side', takes: 5 },
    ]
    const wires = [flow('r1', 'far', 'desk'), flow('r2', 'far', 'side')]
    const told = (say: (id: string, ...edges: string[]) => ScenarioStep) => scenario({ steps: [step('1', 'r1', 'r2'), say('2', 'r1', 'r2')] })
    const run = simulate(factory(three, wires), told(again))
    const plain = simulate(factory(three, wires), told(step))
    expect(plain.marks.map((mark) => mark.say)).toEqual(['Step 2 cannot happen: the work has not reached far.'])
    expect(run.marks).toEqual(plain.marks)
    expect(run.spans).toEqual(plain.spans)
    expect(run.totals).toEqual(plain.totals)
    expect(checkScenario(factory(three, wires), told(again)).map((problem) => problem.say)).toEqual(checkScenario(factory(three, wires), told(step)).map((problem) => problem.say))
  })

  it('where told work stands at the shape, that work takes the step and nothing new starts', () => {
    const steps = [step('1', 'a1'), again('2', 'a2')]
    const run = simulate(factory(shapes, lines), scenario({ steps }))
    expect(casesOf(run)).toHaveLength(1)
    expect(story(run, 0)).toBe('work dev 0 > move a1 0 > work review 0-30 done > move a2 30 > work oncall 30-40 done')
    expect(codes(steps)).toEqual([])
  })

  it('a later step that leaves the shape where the earlier work rests moves that work on', () => {
    const more = [...lines, flow('a3', 'oncall', 'ci')]
    const steps = [step('1', 'a1'), step('2', 'a2'), again('3', 'b1'), step('4', 'a3')]
    const run = simulate(factory(shapes, more), scenario({ steps }))
    expect(story(run, 0)).toBe('work dev 0 > move a1 0 > work review 0-30 done > move a2 30 > work oncall 30-40 done > move a3 40 > work ci 40-90 done')
    expect(story(run, 1)).toBe('work board 30-35 done > move b1 35 > work agent 35-135 done')
    expect(checkScenario(factory(shapes, more), scenario({ steps }))).toEqual([])
  })

  it('every such step starts one piece of work: a walk through three parts, each begun anew', () => {
    const steps = [again('1', 'b2'), again('2', 'a2'), again('3', 'b1')]
    const run = simulate(factory(shapes, lines), scenario({ steps }))
    expect(casesOf(run).map((item) => item.born)).toEqual([0, 100, 130])
    expect(story(run, 2)).toBe('work board 130-135 done > move b1 135 > work agent 135-235 done')
    expect(codes(steps)).toEqual([])
  })

  it('a walk through three phases keeps its numbers: three pieces, each told to its end, and the run ends with the second', () => {
    const more: ShapeSpec[] = [...shapes, { id: 'plan', takes: 7 }, { id: 'build', takes: 11 }, { id: 'ship', takes: 13 }]
    const wires = [...lines, flow('c1', 'plan', 'build'), flow('c2', 'build', 'ship')]
    const steps = [step('1', 'a1'), step('2', 'a2'), again('3', 'b1'), step('4', 'b2'), again('5', 'c1'), step('6', 'c2')]
    const run = simulate(factory(more, wires), scenario({ steps }))
    expect([0, 1, 2].map((item) => story(run, item))).toEqual([
      'work dev 0 > move a1 0 > work review 0-30 done > move a2 30 > work oncall 30-40 done',
      'work board 30-35 done > move b1 35 > work agent 35-135 done > move b2 135 > work ci 135-185 done',
      'work plan 135-142 done > move c1 142 > work build 142-153 done > move c2 153 > work ship 153-166 done',
    ])
    expect(casesOf(run).map((item) => [item.id, item.born, item.fate])).toEqual([
      [0, 0, 'done'],
      [1, 30, 'done'],
      [2, 135, 'done'],
    ])
    expect([run.stopped, run.ended, run.items.length, run.spans.length]).toEqual(['finished', 185, 3, 15])
    expect(run.totals).toMatchObject({ started: 3, done: 3, failed: 0, dropped: 0, open: 0, leadTime: { typical: 40, slow: 155 }, touches: 1, laps: 0, bottleneck: null })
    expect(run.marks).toEqual([])
    expect(checkScenario(factory(more, wires), scenario({ steps }))).toEqual([])
  })

  it('on a step of several hops the field starts nothing: a join and a split of 100 hops run as the same steps without it', () => {
    const H = 100
    const many: ShapeSpec[] = [{ id: 'dev', role: 'source', by: 'person' }, { id: 'h', takes: 1, sends: 'all' }, { id: 'z', takes: 1, joins: true }, ...Array.from({ length: H }, (_, i) => ({ id: `x${i}`, takes: 1 }))]
    const wires = [flow('a0', 'dev', 'z'), ...Array.from({ length: H }, (_, i) => [flow(`s${i}`, 'h', `x${i}`), flow(`j${i}`, `x${i}`, 'z')]).flat()]
    const graph = factory(many, wires)
    const split = Array.from({ length: H }, (_, i) => `s${i}`)
    const join = Array.from({ length: H }, (_, i) => `j${i}`)
    for (const wide of [join, split]) {
      const told = (say: (id: string, ...edges: string[]) => ScenarioStep) => scenario({ steps: [step('1', 'a0'), say('2', ...wide), say('3', ...wide)] })
      const run = simulate(graph, told(again))
      const plain = simulate(graph, told(step))
      expect(run.items).toEqual(plain.items)
      expect(run.spans).toEqual(plain.spans)
      expect(run.totals).toEqual(plain.totals)
      expect(run.marks).toEqual(plain.marks)
      expect(casesOf(run)).toHaveLength(1)
      expect(checkScenario(graph, told(again)).map((problem) => `${problem.code} ${problem.say}`)).toEqual(checkScenario(graph, told(step)).map((problem) => `${problem.code} ${problem.say}`))
    }
  })

  it('inside the diagram of a shape nothing starts again: the step is reported as one that cannot happen', () => {
    const outer: ShapeSpec[] = [{ id: 'dev', role: 'source', by: 'person' }, { id: 'door', inside: 'in' }]
    const inner = { in: { shapes: [{ id: 'p', takes: 5 }, { id: 'q', takes: 5 }, { id: 'r', takes: 5 }, { id: 's', takes: 5 }], connectors: [flow('i1', 'p', 'q'), flow('i2', 'r', 's')] } }
    const steps: ScenarioStep[] = [step('1', 'd1'), { id: '2', hops: [{ edge: 'i2', diagram: 'in' }], say: 'Inside.', startsAgain: true }]
    const graph = factory(outer, [flow('d1', 'dev', 'door')], inner)
    expect(checkScenario(graph, scenario({ steps })).map((problem) => problem.code)).toEqual(['stepCannotHappen'])
  })
})

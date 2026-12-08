import { describe, expect, it } from 'vitest'
import type { FactoryRun, ScenarioStep } from '../../model/types'
import { checkScenario } from './graph'
import { simulate } from './simulate'
import { casesOf, factory, recordFaults, scenario, spansOf, story } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const call = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, role: 'call', carries: 'tool-call', ...more })
const step = (id: string, ...edges: string[]): ScenarioStep => ({ id, hops: edges.map((edge) => ({ edge })), say: `Step ${id}.` })

/** An agent that asks a model three times and runs a tool, CI that passes four times in five, and a second way in. */
const shapes: ShapeSpec[] = [
  { id: 'src', role: 'source', by: 'system', every: 300, varies: 1 },
  { id: 'agent', by: 'agent', workers: 1, takes: 100, varies: 0.9, cost: 1 },
  { id: 'model', takes: 10, varies: 0.5, outcomes: { done: 1 } },
  { id: 'tool', takes: 4, varies: 0.5 },
  { id: 'ci', takes: 50, varies: 0.5, outcomes: { passed: 0.8, failed: 0.2 } },
  { id: 'merge' },
  { id: 'chat', role: 'source', by: 'person' },
  { id: 'far', takes: 5 },
]
const lines: ConnectorSpec[] = [
  flow('in', 'src', 'agent'),
  call('ask', 'agent', 'model', { times: 3, carries: 'model-call' }),
  call('run', 'agent', 'tool'),
  flow('pr', 'agent', 'ci'),
  flow('green', 'ci', 'merge', { on: 'passed' }),
  flow('red', 'ci', 'agent', { on: 'failed' }),
  flow('in2', 'chat', 'agent'),
  flow('x', 'far', 'merge'),
]
const redOnce = [step('s1', 'in'), step('s2', 'ask'), step('s3', 'pr'), step('s4', 'red'), step('s5', 'run'), step('s6', 'pr'), step('s7', 'green')]
// T3 (4.6): each visit of the agent makes all four of its calls, three to the model (10 s) and one to the tool (4 s),
// with its 100 s of work in five stretches of 20 s around them: 134 s.
const told = 'work src 0 > move in 0 > work agent 0-134 done > move pr 134 > work ci 134-184 failed > move red 184 > work agent 184-318 done > move pr 318 > work ci 318-368 passed > move green 368 > work merge 368 done'

describe('T1 to T6: a told scenario', () => {
  it('T1: the lead, its parts and its calls follow the steps, in order', () => {
    const graph = factory(shapes, lines)
    const run = simulate(graph, scenario({ steps: redOnce }))
    expect(story(run)).toBe(told)
    // A step that names a call has the first call along its connector; the calls no step names keep their place in
    // the plan and ride in the step that is on the stage when they happen: on the second visit the three calls to
    // the model go out in the step that brought the work back, before the tool's own step.
    expect(spansOf(run, { kind: 'move' }).map((span) => `${span.at}${span.back ? '<' : ''}:${span.step}`)).toEqual([
      'in:s1',
      ...['ask:s2', 'ask<:s2', 'ask:s2', 'ask<:s2', 'ask:s2', 'ask<:s2', 'run:s2', 'run<:s2'],
      'pr:s3',
      'red:s4',
      ...['ask:s4', 'ask<:s4', 'ask:s4', 'ask<:s4', 'ask:s4', 'ask<:s4', 'run:s5', 'run<:s5'],
      'pr:s6',
      'green:s7',
    ])
    // Every call goes out at the moment it does untold: the first after the first stretch of work, the tool last on both visits.
    const sent = (one: FactoryRun): string[] => spansOf(one, { kind: 'move' }).filter((span) => !span.back && one.items[span.item].call).map((span) => `${span.at} ${span.start}`)
    expect(sent(run)).toEqual(['ask 20', 'ask 50', 'ask 80', 'run 110', 'ask 204', 'ask 234', 'ask 264', 'run 294'])
    expect(sent(simulate(graph, scenario({ steps: [step('s1', 'in'), step('s3', 'pr'), step('s4', 'red'), step('s6', 'pr'), step('s7', 'green')] })))).toEqual(sent(run))
    expect(recordFaults(run, graph)).toEqual([])
    expect(checkScenario(graph, scenario({ steps: redOnce }))).toEqual([])
  })


  it('T2: a hand-off step ends the visit and sends the work that way; the outcome is the connector’s `on`, done when it has none', () => {
    const run = simulate(factory(shapes, lines), scenario({ steps: redOnce }))
    expect(spansOf(run, { at: 'ci', kind: 'work' }).map((span) => span.outcome)).toEqual(['failed', 'passed'])
    expect(spansOf(run, { at: 'agent', kind: 'work' }).map((span) => span.outcome)).toEqual(['done', 'done'])
    expect(run.items[0]).toMatchObject({ fate: 'done', outcome: 'done' })
  })

  it('T2, R10: where the connector asks for no outcome, the visit ends as the shape says by itself when a plain hand-off carries that; else as done', () => {
    const outcomes = { approved: 0.9, changed: 0.1 }
    const ends = (reviewer: Partial<ShapeSpec>, more: ConnectorSpec[] = [], steps = [step('a', 'in'), step('b', 'on')]) => {
      const graph = factory([{ id: 'src', role: 'source' }, { ...reviewer, id: 'reviewer', takes: 10 }, { id: 'join', takes: 1 }, { id: 'other', takes: 1 }], [flow('in', 'src', 'reviewer'), flow('on', 'reviewer', 'join'), ...more])
      const run = simulate(graph, scenario({ steps }))
      expect(run.marks).toEqual([])
      return [spansOf(run, { at: 'reviewer', kind: 'work' })[0].outcome, Object.keys(run.stations.reviewer.outcomes).join()]
    }
    // A reviewer that approves nine times in ten, and a plain hand-off on: the told visit is "approved", as the same work is with no steps.
    expect(ends({ outcomes })).toEqual(['approved', 'approved'])
    expect(ends({ outcomes }, [], [])).toEqual(['approved', 'approved'])
    // Where a connector asks for "approved" and the story takes the plain one, the visit does not say what it did not do.
    expect(ends({ outcomes }, [flow('ok', 'reviewer', 'other', { on: 'approved' })])).toEqual(['done', 'done'])
    // A bad outcome is never carried on by a plain hand-off (R11): the story that goes on says done.
    expect(ends({ outcomes: { failed: 0.6, passed: 0.4 } })).toEqual(['done', 'done'])
    // A shape with no outcomes of its own ends as done, as it always did.
    expect(ends({})).toEqual(['done', 'done'])
  })

  it('T3 (4.6): a told visit makes every call its connectors ask for; a step that names a call has the first call along its connector, in the order of the steps, a nested one included; the rest ride in the step on the stage', () => {
    const graph = factory(
      [{ id: 'src', role: 'source' }, { id: 'agent', takes: 90 }, { id: 'gateway', takes: 2 }, { id: 'model', takes: 6 }, { id: 'tool', takes: 4 }, { id: 'end' }],
      [flow('in', 'src', 'agent'), call('c1', 'agent', 'gateway', { times: 8 }), call('c2', 'gateway', 'model'), call('c3', 'agent', 'tool', { times: 6 }), flow('out', 'agent', 'end')],
    )
    const run = simulate(graph, scenario({ steps: [step('a', 'in'), step('b', 'c1'), step('c', 'c2'), step('d', 'c3'), step('e', 'out')] }))
    // 90 s of work in fifteen stretches of 6 s around the fourteen calls the connectors ask for: eight through the
    // gateway (2 + 6 s) and six to the tool (4 s). The calls the story names stand first in the plan, each in its step.
    const moves = spansOf(run, { kind: 'move' }).map((span) => `${span.at}${span.back ? '<' : ''} ${span.start} ${span.step}`)
    expect(moves.slice(0, 7)).toEqual(['in 0 a', 'c1 6 b', 'c2 7 c', 'c2< 13 c', 'c1< 14 c', 'c3 20 d', 'c3< 24 d'])
    // Then the rest, in the order any visit makes them, in the step that is on the stage; a call under one of them is made too.
    expect(moves.slice(7, 13)).toEqual(['c1 30 d', 'c2 31 d', 'c2< 37 d', 'c1< 38 d', 'c3 44 d', 'c3< 48 d'])
    expect(new Set(moves.slice(7, -1).map((move) => move.split(' ')[2]))).toEqual(new Set(['d']))
    expect(moves[moves.length - 1]).toBe(`out ${90 + 8 * 8 + 6 * 4} e`)
    const made = (one: typeof run, link: string) => spansOf(one, { at: link, kind: 'move' }).filter((span) => !span.back).length
    expect([made(run, 'c1'), made(run, 'c2'), made(run, 'c3')]).toEqual([8, 8, 6])
    // What the same piece of work does with no steps: the same calls, the same end.
    const untold = simulate(graph, scenario())
    expect([made(untold, 'c1'), made(untold, 'c2'), made(untold, 'c3'), untold.ended]).toEqual([8, 8, 6, run.ended])
    // Without the step for the nested call the gateway makes it all the same, in the step of the call above it.
    const short = simulate(graph, scenario({ steps: [step('a', 'in'), step('b', 'c1'), step('e', 'out')] }))
    expect(short.items.filter((item) => item.call).length).toBe(8 + 8 + 6)
    expect(spansOf(short, { at: 'c2', kind: 'move' }).map((span) => span.step)).toEqual(new Array(16).fill('b'))
    expect(short.ended).toBe(run.ended)
    expect(short.marks).toEqual([])
  })

  it('T3: the plan`s order is kept: a call no step names goes out where it does untold; the order of the steps wins among the calls they name; an answer that ends the visit takes no call away from the story', () => {
    // An agent asks a model twice, then a gate, then runs a tool. The gate says passed and a hand-off asks for that: its answer ends the visit (R10).
    const graph = factory(
      [{ id: 'src', role: 'source' }, { id: 'agent', takes: 60 }, { id: 'model', takes: 3 }, { id: 'gate', takes: 5, outcomes: { passed: 0.9, failed: 0.1 } }, { id: 'tool', takes: 1 }, { id: 'done' }, { id: 'redo' }],
      [flow('in', 'src', 'agent'), call('m', 'agent', 'model', { times: 2 }), call('g', 'agent', 'gate'), call('t', 'agent', 'tool'), flow('p', 'agent', 'done', { on: 'passed' }), flow('f', 'agent', 'redo', { on: 'failed' })],
    )
    const sent = (one: FactoryRun): string[] => spansOf(one, { kind: 'move' }).filter((span) => !span.back && one.items[span.item].call).map((span) => `${span.at} ${span.start} ${span.step ?? ''}`.trim())
    const tell = (...edges: string[]) => simulate(graph, scenario({ steps: edges.map((edge, i) => step(`s${i + 1}`, edge)) }))
    // Untold: 60 s in five stretches of 12 s; the gate's answer ends the visit, and the tool is never run.
    const untold = simulate(graph, scenario())
    expect(sent(untold)).toEqual(['m 12', 'm 27', 'g 42'])
    expect(untold.ended).toBe(47)
    // Told with the gate named: the two calls to the model, which no step names, go out before it, where they do untold.
    const gate = tell('in', 'g', 'p')
    expect(sent(gate)).toEqual(['m 12 s1', 'm 27 s1', 'g 42 s2'])
    expect([gate.ended, gate.totals.cost, gate.marks]).toEqual([untold.ended, untold.totals.cost, []])
    // The tool told first, the gate after it: the order of the steps wins over the drawing's, and both happen.
    const toolFirst = tell('in', 't', 'g', 'p')
    expect(sent(toolFirst)).toEqual(['m 12 s1', 'm 27 s1', 't 42 s2', 'g 55 s3'])
    expect(toolFirst.marks).toEqual([])
    // The tool alone: the gate keeps its place before it, and its answer ends the visit once the story's call is made.
    const tool = tell('in', 't')
    expect(sent(tool)).toEqual(['m 12 s1', 'm 27 s1', 'g 42 s1', 't 47 s2'])
    expect([tool.ended, tool.marks]).toEqual([48, []])
    expect(spansOf(tool, { at: 'agent', kind: 'work' }).map((span) => span.outcome)).toEqual(['passed'])
    // The gate told first: its answer ends the visit, and the step for the tool after it cannot happen.
    const gateFirst = tell('in', 'g', 't')
    expect(sent(gateFirst)).toEqual(['m 12 s1', 'm 27 s1', 'g 42 s2'])
    expect(gateFirst.marks.map((mark) => mark.kind)).toEqual(['problem'])
  })

  it('T3: the answer comes back by itself, in the same step, unless a later step moves the call on from a waiting place', () => {
    const graph = factory(
      [{ id: 'src', role: 'source' }, { id: 'release', takes: 60 }, { id: 'inbox', role: 'wait' }, { id: 'owner', by: 'person', workers: 1, takes: 30, outcomes: { approved: 1 } }, { id: 'end' }],
      [flow('in', 'src', 'release'), call('ask', 'release', 'inbox', { carries: 'approval' }), flow('pick', 'inbox', 'owner'), flow('out', 'release', 'end')],
    )
    const moved = simulate(graph, scenario({ steps: [step('a', 'in'), step('b', 'ask'), step('c', 'pick'), step('d', 'out')] }))
    expect(spansOf(moved, { item: 1 }).map((span) => `${span.kind} ${span.at}${span.back ? '<' : ''} ${span.start} ${span.step}`)).toEqual([
      'move ask 30 b',
      'move pick 30 c',
      'work owner 30 c',
      'move pick< 60 c',
      'move ask< 60 c',
    ])
    const itself = simulate(graph, scenario({ steps: [step('a', 'in'), step('b', 'ask'), step('d', 'out')] }))
    expect(spansOf(itself, { item: 1 }).map((span) => `${span.kind} ${span.at}${span.back ? '<' : ''} ${span.start} ${span.step}`)).toEqual([
      'move ask 30 b',
      'move pick 30 b',
      'work owner 30 b',
      'move pick< 60 b',
      'move ask< 60 b',
    ])
    expect(story(itself)).toBe('work src 0 > move in 0 > work release 0-90 done > move out 90 > work end 90 done')
  })

  it('T4: a step with several hops out of one shape is a split; a step whose hops arrive at one shape from several is the join', () => {
    const graph = factory(
      [{ id: 'src', role: 'source' }, { id: 'a', takes: 30 }, { id: 'b', takes: 50 }, { id: 'c', takes: 10 }, { id: 'join', joins: true }, { id: 'end' }],
      [flow('s1', 'src', 'a'), flow('s2', 'src', 'b'), flow('s3', 'src', 'c'), flow('j1', 'a', 'join'), flow('j2', 'b', 'join'), flow('j3', 'c', 'join'), flow('e', 'join', 'end')],
    )
    const run = simulate(graph, scenario({ steps: [step('split', 's1', 's2', 's3'), step('join', 'j1', 'j2', 'j3'), step('on', 'e')] }))
    // The source sends to one by its own rules; the step makes it a split: the work down the first hop, copies down the others.
    expect(run.items.map((item) => [item.parent, item.fate, item.into])).toEqual([
      [null, 'done', null],
      [0, 'merged', 0],
      [0, 'merged', 0],
    ])
    expect(story(run, 0)).toBe('work src 0 > move s1 0 > work a 0-30 done > move j1 30 > hold join 30-50 parts > work join 50 done > move e 50 > work end 50 done')
    expect(spansOf(run, { kind: 'move' }).map((span) => `${span.item}:${span.at}:${span.step}`).sort()).toEqual(['0:e:on', '0:j1:join', '0:s1:split', '1:j2:join', '1:s2:split', '2:j3:join', '2:s3:split'])
  })

  it('T5: a step that starts at a source where no told work is sends a new piece of work from it', () => {
    const graph = factory(shapes, lines)
    const run = simulate(graph, scenario({ steps: [step('a', 'in'), step('b', 'in2'), step('c', 'pr'), step('d', 'green'), step('e', 'pr'), step('f', 'green')] }))
    expect(casesOf(run).map((item) => [item.id, item.born])).toEqual([
      [0, 0],
      [1, 0],
    ])
    // The second person steps in while the agent is busy with the first: their work waits for it.
    expect(story(run, 0)).toBe('work src 0 > move in 0 > work agent 0-134 done > move pr 134 > work ci 134-184 passed > move green 184 > work merge 184 done')
    expect(story(run, 1)).toBe('work chat 0 > move in2 0 > wait agent 0-134 > work agent 134-268 done > move pr 268 > work ci 268-318 passed > move green 318 > work merge 318 done')
    expect(run.marks).toEqual([])
    expect(checkScenario(graph, run.scenario)).toEqual([])
  })

  it('T5: a step that starts anywhere else the work has not reached is skipped and reported', () => {
    const graph = factory(shapes, lines)
    const steps = [step('a', 'in'), step('lost', 'x'), step('c', 'pr'), step('d', 'green')]
    const run = simulate(graph, scenario({ steps }))
    expect(story(run)).toBe('work src 0 > move in 0 > work agent 0-134 done > move pr 134 > work ci 134-184 passed > move green 184 > work merge 184 done')
    expect(run.marks).toEqual([{ time: 0, kind: 'problem', at: 'far', say: 'Step 2 cannot happen: the work has not reached far.' }])
    const problems = checkScenario(graph, scenario({ steps }))
    expect(problems.map((problem) => [problem.level, problem.code, problem.at])).toEqual([['warning', 'stepCannotHappen', { scenario: 's', step: 'lost' }]])
    expect(problems[0].say).toMatch(/^Step 2 cannot happen: it starts at far, which the work has not reached/)
  })

  it('T5: a step with no hops is a caption: nothing moves', () => {
    const caption: ScenarioStep = { id: 'words', hops: [], say: 'Meanwhile, nothing happens.' }
    const plain = simulate(factory(shapes, lines), scenario({ steps: redOnce }))
    const withCaption = simulate(factory(shapes, lines), scenario({ steps: [redOnce[0], caption, ...redOnce.slice(1)] }))
    expect(withCaption.spans).toEqual(plain.spans)
    expect(withCaption.marks).toEqual([])
    expect(checkScenario(factory(shapes, lines), withCaption.scenario)).toEqual([])
  })

  it('T5: a step that names a connector that is not there, or one nothing travels along, is reported', () => {
    const graph = factory([...shapes, { id: 'note', role: 'none' }], [...lines, flow('rel', 'agent', 'note')])
    const problems = checkScenario(graph, scenario({ steps: [step('a', 'in'), step('gone', 'nowhere'), step('still', 'rel'), step('c', 'pr')] }))
    expect(problems.map((problem) => [problem.code, problem.at])).toEqual([
      ['stepWithoutConnector', { scenario: 's', step: 'gone' }],
      ['stepWithoutConnector', { scenario: 's', step: 'still' }],
    ])
    const run = simulate(graph, scenario({ steps: [step('a', 'in'), step('gone', 'nowhere'), step('c', 'pr')] }))
    expect(run.items[0].fate).toBe('done')
    expect(spansOf(run, { kind: 'move' }).filter((span) => !run.items[span.item].call).map((span) => span.at)).toEqual(['in', 'pr'])
  })

  it('T6: told work takes typical times: no chance is involved, so a story is the same every time', () => {
    const one = simulate(factory(shapes, lines), scenario({ steps: redOnce }))
    const other = simulate(factory(shapes, lines), scenario({ steps: redOnce, clock: { seed: 99 } }))
    expect(other.spans).toEqual(one.spans)
    expect(other.items).toEqual(one.items)
    // The agent takes its 100 s, the model its 10 s and CI its 50 s, though all three vary for other work.
    expect(spansOf(one, { at: 'model', kind: 'work' })[0]).toMatchObject({ start: 20, end: 30 })
    expect(spansOf(one, { at: 'ci', kind: 'work' }).map((span) => span.end - span.start)).toEqual([50, 50])
  })

  it('T6: where the steps end, the journey ends', () => {
    const run = simulate(factory(shapes, lines), scenario({ steps: [step('a', 'in')] }))
    expect(story(run)).toBe('work src 0 > move in 0 > work agent 0-134 done')
    expect(run.items[0]).toMatchObject({ fate: 'done', ended: 134 })
    expect(run.stopped).toBe('finished')
  })

  it('T1: the steps are taken in order: a part that is ready before its turn waits for the story to come to it', () => {
    const graph = factory(
      [{ id: 'src', role: 'source' }, { id: 'a', takes: 30 }, { id: 'b', takes: 50 }, { id: 'join', joins: true }, { id: 'end' }],
      [flow('s1', 'src', 'a'), flow('s2', 'src', 'b'), flow('j1', 'a', 'join'), flow('j2', 'b', 'join'), flow('e', 'join', 'end')],
    )
    // The story tells the slower lane first: the part at a is done after 30 s and moves on when b's has, at 50 s.
    const steps = [step('split', 's1', 's2'), step('slow', 'j2'), step('quick', 'j1'), step('on', 'e')]
    const run = simulate(graph, scenario({ steps }))
    expect(story(run, 0)).toBe('work src 0 > move s1 0 > work a 0-30 done > wait a 30-50 > move j1 50 > work join 50 done > move e 50 > work end 50 done')
    expect(story(run, 1)).toBe('move s2 0 > work b 0-50 done > move j2 50')
    expect(spansOf(run, { kind: 'move' }).map((span) => `${span.at} ${span.start} ${span.step}`)).toEqual(['s2 0 split', 's1 0 split', 'j2 50 slow', 'j1 50 quick', 'e 50 on'])
    expect(run.marks).toEqual([])
    expect(run.items.map((item) => item.fate)).toEqual(['done', 'merged'])
    expect(checkScenario(graph, scenario({ steps }))).toEqual([])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('T3: two pieces of told work at one shape: when one of them has taken the hand-off the story was at, the one that is left makes the call the next step names', () => {
    // Work from two sources meets at `a`. The story: one piece leaves for `b` (s3), then `a` asks `m` (s4). Each visit
    // to `a` is its 30 s in two stretches round its own call (0 to 36); the piece that ends first takes the hand-off,
    // and the other, the only told work left at `a`, makes the call of s4 before its visit ends (36 to 42).
    const graph = factory(
      [{ id: 'src', role: 'source', by: 'system' }, { id: 'a', takes: 30, workers: 2 }, { id: 'm', takes: 6, workers: 0 }, { id: 'b', takes: 5 }, { id: 'src2', role: 'source', by: 'system', x: 0, z: 300 }],
      [flow('e1', 'src', 'a'), flow('e9', 'src2', 'a'), call('c', 'a', 'm'), flow('ab', 'a', 'b')],
    )
    const steps = [step('s1', 'e1'), step('s2', 'e9'), step('s3', 'ab'), step('s4', 'c')]
    const run = simulate(graph, scenario({ steps }))
    expect(spansOf(run, { kind: 'move' }).map((span) => `${span.at}${span.back ? '<' : ''} ${span.start} ${span.step}`)).toEqual([
      'e1 0 s1',
      'e9 0 s2',
      'c 15 s2',
      'c 15 s1',
      'c< 21 s2',
      'c< 21 s1',
      'ab 36 s3',
      'c 36 s4',
      'c< 42 s4',
    ])
    expect(run.marks).toEqual([])
    expect([run.stopped, run.ended]).toEqual(['finished', 42])
    expect(run.totals).toMatchObject({ started: 2, done: 2, failed: 0, open: 0 })
    // The lead stayed at `a` and asked; the work from the second source went on to `b`.
    expect(story(run, 0)).toBe('work src 0 > move e1 0 > work a 0-42 done')
    expect(casesOf(run).map((item) => [item.fate, item.ended])).toEqual([['done', 42], ['done', 41]])
    expect(checkScenario(graph, scenario({ steps })).filter((problem) => problem.code === 'stepCannotHappen')).toEqual([])
    expect(recordFaults(run, graph)).toEqual([])

    // With nobody left at `a` the call cannot happen, as before: the one piece of work has gone on to `b`.
    const gone = simulate(graph, scenario({ steps: [step('s1', 'e1'), step('s3', 'ab'), step('s4', 'c')] }))
    expect(gone.marks.map((mark) => mark.say)).toEqual(['Step 3 cannot happen: the work has not reached a.'])
    expect(spansOf(gone, { at: 'c', kind: 'move' }).map((span) => span.step)).toEqual(['s1', 's1'])
  })

  it('T3: three pieces of told work at one shape: the first whose visit ends once the story has come to a call out of the shape makes it, and the next call step after it', () => {
    // Work from three sources meets at `a`: the lead at 0, the second through `p` at 3, the third through `q` at 10.
    // Each visit to `a` is its 30 s in two stretches round its own call: 0 to 36, 3 to 39 and 10 to 46. The story: one
    // piece leaves for `b` (s6: the lead, whose visit ends first), then `a` asks `m` twice (s7, s8). The second
    // piece's visit ends at 39 with the third still at work beside it: it makes both calls, one after the other,
    // before its visit ends (39 to 45, 45 to 51). (It passed both steps over while it was not the only one there.)
    const graph = factory(
      [
        { id: 'src', role: 'source', by: 'system' },
        { id: 'a', takes: 30, workers: 3 },
        { id: 'm', takes: 6, workers: 0 },
        { id: 'b', takes: 5 },
        { id: 'src2', role: 'source', by: 'system', x: 0, z: 300 },
        { id: 'p', takes: 3, x: 200, z: 300 },
        { id: 'src3', role: 'source', by: 'system', x: 0, z: 600 },
        { id: 'q', takes: 7, x: 200, z: 600 },
      ],
      [flow('e1', 'src', 'a'), flow('e9', 'src2', 'p'), flow('pa', 'p', 'a'), flow('e8', 'src3', 'q'), flow('qa', 'q', 'a'), call('c', 'a', 'm'), flow('ab', 'a', 'b')],
    )
    const steps = [step('s1', 'e1'), step('s2', 'e9'), step('s3', 'pa'), step('s4', 'e8'), step('s5', 'qa'), step('s6', 'ab'), step('s7', 'c'), step('s8', 'c')]
    const run = simulate(graph, scenario({ steps }))
    expect(spansOf(run, { kind: 'move' }).map((span) => `${span.at}${span.back ? '<' : ''} ${span.start} ${span.step}`)).toEqual([
      'e1 0 s1',
      'e9 0 s2',
      'pa 3 s3',
      'e8 3 s4',
      'qa 10 s5',
      'c 15 s1',
      'c 18 s3',
      'c< 21 s1',
      'c< 24 s3',
      'c 25 s5',
      'c< 31 s5',
      'ab 36 s6',
      'c 39 s7',
      'c< 45 s7',
      'c 45 s8',
      'c< 51 s8',
    ])
    expect(run.marks).toEqual([])
    expect([run.stopped, run.ended]).toEqual(['finished', 51])
    expect(run.totals).toMatchObject({ started: 3, done: 3, failed: 0, open: 0 })
    // The lead went on to `b`; the second piece stayed at `a` and asked twice; the third made its own call and no more.
    expect(story(run, 0)).toBe('work src 0 > move e1 0 > work a 0-36 done > move ab 36 > work b 36-41 done')
    expect(casesOf(run).map((item) => [item.fate, item.ended])).toEqual([['done', 41], ['done', 51], ['done', 46]])
    expect(spansOf(run, { at: 'a', kind: 'work' }).map((span) => `${span.start}-${span.end}`)).toEqual(['0-36', '3-51', '10-46'])
    expect(checkScenario(graph, scenario({ steps })).filter((problem) => problem.code === 'stepCannotHappen')).toEqual([])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('a hop against the arrow takes the work back along the connector', () => {
    const graph = factory([{ id: 'src', role: 'source' }, { id: 'a', takes: 10 }, { id: 'b', takes: 20 }], [flow('in', 'src', 'a'), flow('ab', 'a', 'b')])
    const steps: ScenarioStep[] = [step('1', 'in'), step('2', 'ab'), { id: '3', hops: [{ edge: 'ab', back: true, label: 'fix' }], say: 'Back it goes.' }]
    const run = simulate(graph, scenario({ steps }))
    expect(story(run)).toBe('work src 0 > move in 0 > work a 0-10 done > move ab 10 > work b 10-30 done > move ab 30 back > work a 30-40 done')
    expect(run.items[0].label).toBe('fix')
  })
})

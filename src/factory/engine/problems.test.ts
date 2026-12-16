import { describe, expect, it } from 'vitest'
import { TITLES } from '../advice/rules'
import { checkScenario, readFactory } from './graph'
import { NOT_CONNECTED, PROBLEM_LEVELS, PROBLEM_TITLES, problemList } from './problems'
import { simulate } from './simulate'
import { factory, factoryDoc, scenario } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'
import type { FactoryProblem, ProblemCode } from './types'

/**
 * The levels, what a problem lights and the outcome it is about (docs/design/ai-factory-spec.md, 3.2 "Levels",
 * 4.2, 8.5; and the same for a diagram inside a shape).
 */

const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const src: ShapeSpec = { id: 'src', role: 'source', by: 'system' }
const where = (problem: FactoryProblem): string => ('node' in problem.at ? problem.at.node : 'edge' in problem.at ? problem.at.edge : `step ${problem.at.step ?? ''}`)
const brief = (problems: readonly FactoryProblem[]): string[] => problems.map((problem) => `${problem.level} ${problem.code} ${where(problem)}${problem.outcome ? ` ${problem.outcome}` : ''}`)

describe('the levels (3.2)', () => {
  it('every code has the one level of the table', () => {
    const table: Record<ProblemCode, FactoryProblem['level']> = {
      callIntoNothing: 'error',
      innerWithoutEntry: 'error',
      stepWithoutConnector: 'error',
      tooMuchInside: 'error',
      noSource: 'warning',
      unreached: 'warning',
      badEndsHere: 'warning',
      outcomeNeverGiven: 'warning',
      loopWithoutLimit: 'warning',
      joinWithoutSplit: 'warning',
      usesWithoutUnits: 'warning',
      stepCannotHappen: 'warning',
      namesNothing: 'warning',
      insideNamesNothing: 'warning',
      sourceGoesNowhere: 'hint',
    }
    expect(PROBLEM_LEVELS).toEqual(table)
    expect(Object.keys(PROBLEM_LEVELS).sort()).toEqual(Object.keys(PROBLEM_TITLES).sort())
    expect(NOT_CONNECTED).toBe('hint')
  })

  it('every code has the short name of 8.5, word for word: the fallback says what advice says', () => {
    expect(PROBLEM_TITLES).toEqual({
      noSource: 'Nothing starts work',
      unreached: 'No way in',
      sourceGoesNowhere: 'Starts nothing',
      badEndsHere: 'No way on',
      loopWithoutLimit: 'Goes round for ever',
      outcomeNeverGiven: 'Never ends that way',
      joinWithoutSplit: 'Nothing to wait for',
      usesWithoutUnits: 'Never short',
      callIntoNothing: 'Calls nothing',
      innerWithoutEntry: 'No way inside',
      stepCannotHappen: 'A step cannot happen',
      stepWithoutConnector: 'A step with no connector',
      namesNothing: 'Names something that is gone',
      insideNamesNothing: 'Names no shape inside',
      tooMuchInside: 'Too much inside',
    })
    // The same names advice puts on its rows (its `TITLES`, which also has the rules of its own).
    for (const code of Object.keys(PROBLEM_TITLES) as ProblemCode[]) expect(TITLES[code], code).toBe(PROBLEM_TITLES[code])
  })

  it('a problem has the level of its code unless it says another, and is listed once for one place and sentence', () => {
    const list = problemList()
    for (const code of Object.keys(PROBLEM_LEVELS) as ProblemCode[]) list.add(code, { node: code }, 'A sentence.')
    list.add('unreached', { node: 'alone' }, 'A sentence.', { level: NOT_CONNECTED })
    list.add('unreached', { node: 'alone' }, 'A sentence.', { level: NOT_CONNECTED })
    list.add('badEndsHere', { node: 'ci' }, 'One.', { outcome: 'failed' })
    list.add('badEndsHere', { node: 'ci', diagram: 'in' }, 'One.', { outcome: 'failed', involves: { nodes: ['ci'], edges: [] } })
    expect(list.all.slice(0, 15).map((problem) => problem.level)).toEqual(Object.values(PROBLEM_LEVELS))
    expect(list.all.slice(15)).toEqual([
      { level: 'hint', code: 'unreached', at: { node: 'alone' }, say: 'A sentence.' },
      { level: 'warning', code: 'badEndsHere', at: { node: 'ci' }, say: 'One.', outcome: 'failed' },
      { level: 'warning', code: 'badEndsHere', at: { node: 'ci', diagram: 'in' }, say: 'One.', outcome: 'failed', involves: { nodes: ['ci'], edges: [] } },
    ])
    // Nothing is on a problem that was not said of it.
    expect(Object.keys(list.all[0])).toEqual(['level', 'code', 'at', 'say'])
  })

  it('each code comes out of a drawing at its level: one factory with everything wrong', () => {
    const graph = factory(
      [
        src,
        { id: 'agent', outcomes: { passed: 0.8, failed: 0.2 } },
        { id: 'ci' },
        { id: 'note', role: 'none' },
        { id: 'inbox', role: 'wait' },
        { id: 'pool', workers: 0 },
        { id: 'join', joins: true },
        { id: 'end' },
        { id: 'island' },
        { id: 'far' },
        { id: 'alone' },
        { id: 'door', inside: 'in' },
      ],
      [
        flow('e1', 'src', 'agent'),
        flow('e2', 'agent', 'ci', { on: 'passed' }),
        flow('e3', 'ci', 'agent'),
        flow('e4', 'ci', 'join', { on: 'approved' }),
        flow('e5', 'join', 'end'),
        flow('e6', 'island', 'far'),
        flow('e7', 'end', 'door'),
        { id: 'c1', from: 'agent', to: 'note', role: 'call' },
        { id: 'c2', from: 'agent', to: 'inbox', role: 'call' },
        { id: 'u', from: 'agent', to: 'pool', role: 'uses' },
      ],
      // Inside the door every shape only answers the other's call: there is no way in.
      { in: { shapes: [{ id: 'x' }, { id: 'y' }], connectors: [{ id: 'i1', from: 'x', to: 'y', role: 'call' }, { id: 'i2', from: 'y', to: 'x', role: 'call' }] } },
    )
    expect(brief(graph.problems).sort()).toEqual(
      [
        'error callIntoNothing c1',
        'error callIntoNothing c2',
        'error innerWithoutEntry door',
        'warning badEndsHere agent failed',
        'warning outcomeNeverGiven e4 approved',
        'warning loopWithoutLimit agent',
        'warning joinWithoutSplit join',
        'warning usesWithoutUnits u',
        'warning unreached island',
        'warning unreached far',
        'hint unreached alone',
        // As built: the shapes of a diagram with no way in are named too, in their own diagram.
        'warning unreached x',
        'warning unreached y',
      ].sort(),
    )
    // And those of a scenario.
    const told = checkScenario(
      graph,
      scenario({
        starts: [{ at: { node: 'gone' }, when: 0 }, { at: { node: 'note' }, when: 0 }],
        steps: [{ id: '1', hops: [{ edge: 'gone' }], say: '' }, { id: '2', hops: [{ edge: 'e5' }], say: '' }],
      }),
    )
    expect(brief(told)).toEqual(['warning namesNothing step ', 'warning noSource step ', 'error stepWithoutConnector step 1', 'warning stepCannotHappen step 2'])
  })

  it('noSource is a warning in both cases: a shape stands in, or nothing can', () => {
    const standsIn = factory([{ id: 'a' }, { id: 'b' }], [flow('e1', 'a', 'b')])
    expect(brief(standsIn.problems)).toEqual(['warning noSource a'])
    const nothing = factory([{ id: 'a' }, { id: 'b' }], [{ id: 'c1', from: 'a', to: 'b', role: 'call' }, { id: 'c2', from: 'b', to: 'a', role: 'call' }])
    expect(nothing.entries).toEqual([])
    expect(brief(nothing.problems.filter((problem) => problem.code === 'noSource'))).toEqual(['warning noSource a'])
  })
})

describe('unreached: two cases', () => {
  it('a shape with no connector that carries work is an idea; one with a hand-off, a call or a use at either end is worth fixing', () => {
    const graph = factory(
      [src, { id: 'a' }, { id: 'alone' }, { id: 'related' }, { id: 'hands' }, { id: 'handed' }, { id: 'calls' }, { id: 'called' }, { id: 'uses' }, { id: 'used', workers: 2 }],
      [
        flow('e1', 'src', 'a'),
        // A relation carries no work.
        { id: 'r', from: 'a', to: 'related', role: 'link' },
        flow('e2', 'hands', 'handed'),
        { id: 'c', from: 'calls', to: 'called', role: 'call' },
        { id: 'u', from: 'uses', to: 'used', role: 'uses' },
      ],
    )
    expect(graph.problems.map((problem) => [problem.level, where(problem), problem.involves])).toEqual([
      ['hint', 'alone', { nodes: ['alone'], edges: [] }],
      ['hint', 'related', { nodes: ['related'], edges: [] }],
      ['warning', 'hands', { nodes: ['hands', 'handed'], edges: ['e2'] }],
      ['warning', 'handed', { nodes: ['handed'], edges: [] }],
      ['warning', 'calls', { nodes: ['calls', 'called'], edges: ['c'] }],
      ['warning', 'called', { nodes: ['called'], edges: [] }],
      ['warning', 'uses', { nodes: ['uses', 'used'], edges: ['u'] }],
      ['warning', 'used', { nodes: ['used'], edges: [] }],
    ])
  })

  it('lights the shapes that hang on it along connectors that carry work, and those connectors; not what work reaches another way', () => {
    const graph = factory(
      [src, { id: 'main' }, { id: 'island' }, { id: 'next' }, { id: 'tool' }, { id: 'last' }],
      [flow('e1', 'src', 'main'), flow('i1', 'island', 'next'), { id: 'ic', from: 'island', to: 'tool', role: 'call' }, flow('i2', 'next', 'last'), flow('i3', 'last', 'island'), flow('i4', 'next', 'main')],
    )
    const at = (id: string): FactoryProblem | undefined => graph.problems.find((problem) => problem.code === 'unreached' && where(problem) === id)
    // Main is reached from the start: it does not hang on the island, and the hand-off into it is not lit.
    expect(at('island')?.involves).toEqual({ nodes: ['island', 'next', 'tool', 'last'], edges: ['i1', 'ic', 'i2', 'i3'] })
    expect(at('tool')?.involves).toEqual({ nodes: ['tool'], edges: [] })
    expect(at('main')).toBeUndefined()
  })

  it('of a join that no connector that carries work touches nothing but that is said', () => {
    const graph = factory([src, { id: 'a' }, { id: 'join', joins: true }], [flow('e1', 'src', 'a')])
    expect(brief(graph.problems)).toEqual(['hint unreached join'])
  })

  it('joinWithoutSplit is not said of a join nothing reaches (18): only that no work can get to it, until work is led there', () => {
    // A hand-off leaves it and nothing arrives.
    const out = factory([src, { id: 'a' }, { id: 'join', joins: true }], [flow('e1', 'src', 'a'), flow('e2', 'join', 'a')])
    expect(brief(out.problems)).toEqual(['warning unreached join'])
    // One hand-off arrives, from a shape no work can get to either.
    const island = factory([src, { id: 'a' }, { id: 'island' }, { id: 'join', joins: true }], [flow('e1', 'src', 'a'), flow('e2', 'island', 'join')])
    expect(brief(island.problems)).toEqual(['warning unreached island', 'warning unreached join'])
    // Led to: now it has one hand-off in and nothing to wait for, and that is said.
    const led = factory([src, { id: 'a' }, { id: 'island' }, { id: 'join', joins: true }], [flow('e1', 'src', 'a'), flow('e2', 'island', 'join'), flow('e3', 'a', 'island')])
    expect(brief(led.problems)).toEqual(['warning joinWithoutSplit join'])
  })

  it('joinWithoutSplit is a warning in both of its cases', () => {
    const one = factory([src, { id: 'a' }, { id: 'join', joins: true }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'join')])
    expect(one.problems.map((problem) => [problem.level, problem.code, problem.say.includes('only one hand-off')])).toEqual([['warning', 'joinWithoutSplit', true]])
    const two = factory([src, { id: 'a' }, { id: 'b' }, { id: 'join', joins: true }], [flow('s1', 'src', 'a'), flow('s2', 'src', 'b'), flow('e2', 'a', 'join'), flow('e3', 'b', 'join')])
    expect(two.problems.map((problem) => [problem.level, problem.code, problem.say.includes('no shape before it sends a copy each way')])).toEqual([['warning', 'joinWithoutSplit', true]])
  })
})

describe('what a problem lights, and the outcome it is about (4.2)', () => {
  it('loopWithoutLimit: the shapes of the loop from the one it is at, in the order work goes round, and the hand-offs between them', () => {
    const graph = factory(
      // In the file the reviewer comes first; as the drawing is read the agent does.
      [{ id: 'reviewer', x: 800, outcomes: { approved: 0.8, changed: 0.2 } }, src, { id: 'agent', x: 200 }, { id: 'pr', x: 400 }, { id: 'ci', x: 600 }, { id: 'main', x: 1000 }],
      [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'pr'), flow('e3', 'pr', 'ci'), flow('e4', 'ci', 'reviewer'), flow('e5', 'reviewer', 'main', { on: 'approved' }), flow('e6', 'reviewer', 'agent', { on: 'changed' })],
    )
    expect(graph.problems).toEqual([
      { level: 'warning', code: 'loopWithoutLimit', at: { node: 'agent' }, say: 'Work can come back to agent for ever: give the shape a number of laps.', involves: { nodes: ['agent', 'pr', 'ci', 'reviewer'], edges: ['e2', 'e3', 'e4', 'e6'] } },
    ])
  })

  it('loopWithoutLimit: of several ways round, the shortest through the shape it is at; a shape that hands on to itself is a loop of one', () => {
    const graph = factory(
      [src, { id: 'a', x: 200 }, { id: 'b', x: 400 }, { id: 'c', x: 600 }, { id: 'self', x: 800 }],
      [flow('e1', 'src', 'a'), flow('ab', 'a', 'b'), flow('bc', 'b', 'c'), flow('ca', 'c', 'a'), flow('ba', 'b', 'a'), flow('cs', 'c', 'self'), flow('ss', 'self', 'self')],
    )
    expect(graph.problems.filter((problem) => problem.code === 'loopWithoutLimit').map((problem) => [where(problem), problem.involves])).toEqual([
      ['self', { nodes: ['self'], edges: ['ss'] }],
      ['a', { nodes: ['a', 'b'], edges: ['ab', 'ba'] }],
    ])
  })

  it('a problem at a connector lights the connector and its two ends: outcomeNeverGiven, callIntoNothing, usesWithoutUnits', () => {
    const graph = factory(
      [src, { id: 'a', outcomes: { passed: 1 } }, { id: 'b' }, { id: 'note', role: 'none' }, { id: 'inbox', role: 'wait' }, { id: 'pool', workers: 0 }],
      [flow('e1', 'src', 'a'), flow('e2', 'a', 'b', { on: 'approved' }), { id: 'c1', from: 'a', to: 'note', role: 'call' }, { id: 'c2', from: 'a', to: 'inbox', role: 'call' }, { id: 'u', from: 'a', to: 'pool', role: 'uses' }],
    )
    expect(graph.problems.map((problem) => [problem.code, problem.at, problem.involves, problem.outcome])).toEqual([
      ['outcomeNeverGiven', { edge: 'e2' }, { nodes: ['a', 'b'], edges: ['e2'] }, 'approved'],
      ['callIntoNothing', { edge: 'c2' }, { nodes: ['a', 'inbox'], edges: ['c2'] }, undefined],
      ['usesWithoutUnits', { edge: 'u' }, { nodes: ['a', 'pool'], edges: ['u'] }, undefined],
      ['callIntoNothing', { edge: 'c1' }, { nodes: ['a', 'note'], edges: ['c1'] }, undefined],
    ])
  })

  it('badEndsHere and outcomeNeverGiven say the outcome, in the field and in double quotes in the sentence', () => {
    const graph = factory(
      [src, { id: 'ci', laps: 2, outcomes: { passed: 0.7, failed: 0.2, rejected: 0.1 } }, { id: 'end' }],
      [flow('e1', 'src', 'ci'), flow('e2', 'ci', 'end', { on: 'passed' }), flow('e3', 'ci', 'end', { on: 'merged' })],
    )
    const found = graph.problems.map((problem) => [problem.code, problem.outcome, /"([^"]*)"/.exec(problem.say)?.[1]])
    expect(found).toEqual([
      ['outcomeNeverGiven', 'merged', 'merged'],
      ['badEndsHere', 'failed', 'failed'],
      ['badEndsHere', 'rejected', 'rejected'],
      ['badEndsHere', 'gaveUp', 'gaveUp'],
    ])
  })
})

describe('badEndsHere: where work stands, and where it only answers', () => {
  it('is not said of a reviewer behind an inbox that is only called: the answer goes back along the call, and the asker is the one named', () => {
    const graph = factory(
      [{ ...src, every: 600 }, { id: 'asker', label: 'Ask a person' }, { id: 'inbox', role: 'wait', label: 'Inbox' }, { id: 'approver', by: 'person', label: 'Approver', outcomes: { approved: 0.8, rejected: 0.2 } }],
      [flow('e1', 'src', 'asker'), { id: 'c', from: 'asker', to: 'inbox', role: 'call' }, flow('e2', 'inbox', 'approver')],
    )
    expect(brief(graph.problems)).toEqual(['warning badEndsHere asker rejected'])
    // In a run the rejection is the outcome of the visit that asked, as the engine has it (R9, R10).
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 40_000 } }))
    const rejected = run.spans.filter((span) => span.outcome === 'rejected').map((span) => span.at)
    expect(new Set(rejected)).toEqual(new Set(['approver', 'asker']))
    expect(run.items.filter((item) => item.parent === null && item.outcome === 'rejected').length).toBeGreaterThan(0)
  })

  it('is said of a reviewer behind a waiting place that work is handed to: the work stands there', () => {
    const graph = factory(
      [src, { id: 'queue', role: 'wait' }, { id: 'approver', by: 'person', outcomes: { approved: 0.8, rejected: 0.2 } }, { id: 'second', role: 'wait' }, { id: 'checker', outcomes: { passed: 0.5, failed: 0.5 } }],
      [flow('e1', 'src', 'queue'), flow('e2', 'queue', 'approver'), flow('e3', 'approver', 'second', { on: 'approved' }), flow('e4', 'second', 'checker')],
    )
    expect(brief(graph.problems)).toEqual(['warning badEndsHere approver rejected', 'warning badEndsHere checker failed'])
  })

  it('is not said of a shape that is only called, and is said of the shape that asks when it has no way on either', () => {
    const graph = factory([src, { id: 'agent' }, { id: 'guard', outcomes: { allowed: 0.9, denied: 0.1 } }, { id: 'end' }], [flow('e1', 'src', 'agent'), { id: 'c', from: 'agent', to: 'guard', role: 'call' }, flow('e2', 'agent', 'end')])
    expect(brief(graph.problems)).toEqual(['warning badEndsHere agent denied'])
    const taken = factory([src, { id: 'agent' }, { id: 'guard', outcomes: { allowed: 0.9, denied: 0.1 } }, { id: 'end' }], [flow('e1', 'src', 'agent'), { id: 'c', from: 'agent', to: 'guard', role: 'call' }, flow('e2', 'agent', 'end', { on: 'denied' }), flow('e3', 'agent', 'end', { on: 'done' })])
    expect(taken.problems).toEqual([])
  })
})

describe('the shape that stands in as the start works on what it starts', () => {
  it('its own outcomes are given: a connector that waits for one is not doubted, and a bad one with no way on is said', () => {
    const graph = factory([{ id: 'ci', label: 'CI', takes: 60, outcomes: { passed: 0.5, failed: 0.5 } }, { id: 'end' }], [flow('e1', 'ci', 'end', { on: 'passed' })])
    expect(graph.entries).toEqual(['ci'])
    expect(brief(graph.problems)).toEqual(['warning noSource ci', 'warning badEndsHere ci failed'])
    // That is what a run does: half of what starts at CI ends there, failed.
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 20_000 } }))
    const fates = new Set(run.items.filter((item) => item.parent === null && item.ended !== null).map((item) => `${item.fate} ${item.outcome}`))
    expect(fates).toEqual(new Set(['done done', 'failed failed']))
    // With a way on for it nothing but the stand-in is said.
    const taken = factory([{ id: 'ci', takes: 60, laps: 3, outcomes: { passed: 0.5, failed: 0.5 } }, { id: 'end' }], [flow('e1', 'ci', 'end', { on: 'passed' }), flow('e2', 'ci', 'ci', { on: 'failed' }), flow('e3', 'ci', 'end', { on: 'gaveUp' })])
    expect(brief(taken.problems)).toEqual(['warning noSource ci'])
  })

  it('the answers to its calls count too: what the shape it asks can end with ends its visit', () => {
    const graph = factory([{ id: 'agent', takes: 60 }, { id: 'guard', outcomes: { allowed: 0.5, denied: 0.5 } }, { id: 'end' }], [{ id: 'c', from: 'agent', to: 'guard', role: 'call' }, flow('e1', 'agent', 'end')])
    expect(graph.entries).toEqual(['agent'])
    expect(brief(graph.problems)).toEqual(['warning noSource agent', 'warning badEndsHere agent denied'])
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 20_000 } }))
    expect(run.items.some((item) => item.parent === null && item.fate === 'failed' && item.outcome === 'denied')).toBe(true)
  })
})

describe('a shape that starts work: what it starts, what it is asked and what it is handed', () => {
  /** Forty pieces of work at once at a shape: how each ended, and at which shape its last visit was. */
  const ends = (graph: ReturnType<typeof factory>, at: string): Record<string, number> => {
    const run = simulate(graph, scenario({ starts: [{ at: { node: at }, when: 0, count: 40 }], clock: { lasts: 8 * 3600 } }))
    const sums: Record<string, number> = {}
    for (const item of run.items) {
      if (item.parent !== null) continue
      const last = run.spans.filter((span) => span.item === item.id && span.kind !== 'move').at(-1)
      const key = `${item.fate} as ${item.outcome} at ${last?.at}`
      sums[key] = (sums[key] ?? 0) + 1
    }
    return sums
  }

  it('a call it answers ends as its own outcomes say: a bad one with no way on is said of the shape that asks, where a run ends', () => {
    const shapes: ShapeSpec[] = [src, { id: 'asker', by: 'agent' }, { id: 'end' }, { id: 'timer', role: 'source', outcomes: { passed: 0.5, failed: 0.5 }, z: 300 }, { id: 'other', z: 300 }]
    const asks = [flow('e1', 'src', 'asker'), { id: 'c', from: 'asker', to: 'timer', role: 'call' as const }, flow('e3', 'timer', 'other')]
    const graph = factory(shapes, [...asks, flow('e2', 'asker', 'end')])
    // Nothing is said of the shape that answers: what it starts itself is sent on, done.
    expect(brief(graph.problems)).toEqual(['warning badEndsHere asker failed'])
    const run = ends(graph, 'src')
    expect(Object.keys(run).sort()).toEqual(['done as done at end', 'failed as failed at asker'])
    expect(run['done as done at end'] + run['failed as failed at asker']).toBe(40)
    // The same as of a shape that works and is asked, word for word.
    const works = factory([...shapes.slice(0, 3), { id: 'timer', outcomes: { passed: 0.5, failed: 0.5 }, z: 300 }], [asks[0], asks[1], flow('e2', 'asker', 'end')])
    expect(works.problems).toEqual(graph.problems)
    // With a way on for it at the asker nothing is said, and a connector there that waits for the good outcome is not doubted.
    const taken = factory(shapes, [...asks, flow('e2', 'asker', 'end', { on: 'passed' }), flow('e4', 'asker', 'end', { on: 'failed' })])
    expect(taken.problems).toEqual([])
  })

  it('what it starts is sent on at once: no line, no laps and no crash, so nothing is said of its limits, and no outcome of its own is given', () => {
    const graph = factory([{ id: 'src', role: 'source', by: 'system', laps: 2, patience: 30, holds: 1, workers: 1, takes: 600, fails: 0.5 }, { id: 'a' }], [flow('e', 'src', 'a')])
    expect(graph.problems).toEqual([])
    expect(ends(graph, 'src')).toEqual({ 'done as done at a': 40 })
    // Its outcomes are those of a visit, and what it starts makes none: a connector that waits for one waits in vain.
    const waits = factory([{ id: 'src', role: 'source', by: 'system', outcomes: { passed: 0.5, failed: 0.5 } }, { id: 'a' }], [flow('e', 'src', 'a', { on: 'passed' })])
    expect(brief(waits.problems)).toEqual(['warning outcomeNeverGiven e passed'])
    expect(ends(waits, 'src')).toEqual({ 'done as done at src': 40 })
  })

  it('a crash ends a try, never a visit (R14): nothing is said of a shape that crashes, and a connector that waits for "crashed" waits in vain', () => {
    const shapes: ShapeSpec[] = [src, { id: 'a', takes: 60, fails: 0.5 }, { id: 'end' }]
    const graph = factory(shapes, [flow('e1', 'src', 'a'), flow('e2', 'a', 'end')])
    expect(graph.problems).toEqual([])
    // Half of the visits crash and start again; every piece of work is done.
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 40 }], clock: { lasts: 8 * 3600 } }))
    expect(run.spans.filter((span) => span.outcome === 'crashed').length).toBeGreaterThan(0)
    expect(ends(graph, 'src')).toEqual({ 'done as done at end': 40 })
    const waits = factory([...shapes, { id: 'redo' }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'end'), flow('e3', 'a', 'redo', { on: 'crashed' })])
    expect(brief(waits.problems)).toEqual(['warning outcomeNeverGiven e3 crashed'])
  })

  it('work a hand-off brings to it does visit it: its limits and its outcomes count for that work, as a run has it', () => {
    // The agent starts the work and gets it back when CI fails: the third time it comes, the agent gives up.
    const graph = factory(
      [{ id: 'agent', role: 'source', by: 'agent', laps: 2, takes: 60 }, { id: 'ci', takes: 10, outcomes: { passed: 0.5, failed: 0.5 } }, { id: 'end' }],
      [flow('e1', 'agent', 'ci'), flow('e2', 'ci', 'end', { on: 'passed' }), flow('e3', 'ci', 'agent', { on: 'failed' })],
    )
    expect(brief(graph.problems)).toEqual(['warning badEndsHere agent gaveUp'])
    const run = ends(graph, 'agent')
    expect(run['failed as gaveUp at agent']).toBeGreaterThan(0)
    expect(Object.keys(run).sort()).toEqual(['done as done at end', 'failed as gaveUp at agent'])
  })
})

describe('a bad outcome inside a shape (I3)', () => {
  /** Build, Lint, Unit tests, Integration tests in a line: the owner's diagram inside CI pipeline. */
  const inside = {
    shapes: [{ id: 'build' }, { id: 'lint' }, { id: 'unit', label: 'Unit tests', outcomes: { passed: 0.9, failed: 0.1 } }, { id: 'integration', label: 'Integration tests', outcomes: { passed: 0.9, failed: 0.1 } }] as ShapeSpec[],
    connectors: [flow('i1', 'build', 'lint'), flow('i2', 'lint', 'unit'), flow('i3', 'unit', 'integration', { on: 'passed' })],
  }
  const line = (more: ConnectorSpec[]): ReturnType<typeof factory> =>
    factory(
      [{ ...src, every: 600 }, { id: 'agent', laps: 3 }, { id: 'ci', label: 'CI pipeline', inside: 'in' }, { id: 'end' }],
      [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'ci'), flow('e3', 'ci', 'end', { on: 'passed' }), flow('e5', 'agent', 'end', { on: 'gaveUp' }), ...more],
      { in: inside },
    )

  it('is not a finding when the shape the diagram is inside has a way on for that outcome', () => {
    const graph = line([flow('e4', 'ci', 'agent', { on: 'failed' })])
    expect(graph.stations.get('ci')?.inner).toEqual({ entries: ['ci/build'] })
    expect(graph.problems).toEqual([])
    // And that is what a run does: work that fails inside comes out as failed and leaves by the way back.
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 30_000 } }))
    const failedInside = run.spans.filter((span) => span.kind === 'work' && span.outcome === 'failed' && span.at.startsWith('ci/'))
    expect(failedInside.length).toBeGreaterThan(0)
    expect(run.spans.some((span) => span.kind === 'move' && span.at === 'e4')).toBe(true)
    expect(run.items.filter((item) => item.parent === null && item.fate === 'failed' && item.outcome === 'failed')).toEqual([])
  })

  it('where the shape has no way on for it, it is said once, of that shape, and of no shape inside', () => {
    const graph = line([])
    expect(graph.problems).toEqual([
      {
        level: 'warning',
        code: 'badEndsHere',
        at: { node: 'ci' },
        outcome: 'failed',
        say: 'Work that ends as "failed" in the diagram inside CI pipeline comes out of CI pipeline that way, and has no way on from there: it would end here, failed. Draw a hand-off for that outcome, or leave it when that is what you mean.',
      },
    ])
  })

  it('two shapes share one diagram inside: only the one with no way on is named', () => {
    const graph = factory(
      [src, { id: 'first', inside: 'in' }, { id: 'second', inside: 'in' }, { id: 'end' }, { id: 'fixer', laps: 2 }],
      [flow('e1', 'src', 'first'), flow('e2', 'first', 'second', { on: 'passed' }), flow('e3', 'second', 'end', { on: 'passed' }), flow('e4', 'first', 'fixer', { on: 'failed' }), flow('e5', 'fixer', 'first'), flow('e6', 'fixer', 'end', { on: 'gaveUp' })],
      { in: inside },
    )
    expect(brief(graph.problems)).toEqual(['warning badEndsHere second failed'])
  })

  it('two levels down: the outcome comes out of each shape in turn, and is named where the last of them has no way on', () => {
    const deep = {
      outer: { shapes: [{ id: 'stage', inside: 'in' }, { id: 'pack' }] as ShapeSpec[], connectors: [flow('o1', 'stage', 'pack', { on: 'passed' })] },
      in: inside,
    }
    const none = factory([src, { id: 'pipeline', inside: 'outer' }, { id: 'end' }], [flow('e1', 'src', 'pipeline'), flow('e2', 'pipeline', 'end', { on: 'done' })], deep)
    expect(brief(none.problems)).toEqual(['warning badEndsHere pipeline failed'])
    const taken = factory([src, { id: 'pipeline', inside: 'outer' }, { id: 'end' }, { id: 'person' }], [flow('e1', 'src', 'pipeline'), flow('e2', 'pipeline', 'end', { on: 'done' }), flow('e3', 'pipeline', 'person', { on: 'failed' })], deep)
    expect(taken.problems).toEqual([])
    // A way on at the middle level takes it too.
    const middle = { ...deep, outer: { shapes: [...deep.outer.shapes, { id: 'mend' }] as ShapeSpec[], connectors: [...deep.outer.connectors, flow('o2', 'stage', 'mend', { on: 'failed' })] } }
    expect(factory([src, { id: 'pipeline', inside: 'outer' }, { id: 'end' }], [flow('e1', 'src', 'pipeline'), flow('e2', 'pipeline', 'end', { on: 'done' })], middle).problems).toEqual([])
  })

  it('a shape with a diagram inside keeps its own limits: what it gave up on needs a way on like any other shape', () => {
    const graph = factory(
      [src, { id: 'ci', inside: 'in', laps: 2 }, { id: 'agent' }, { id: 'end' }],
      [flow('e1', 'src', 'ci'), flow('e2', 'ci', 'end', { on: 'passed' }), flow('e3', 'ci', 'agent', { on: 'failed' }), flow('e4', 'agent', 'ci')],
      { in: inside },
    )
    expect(graph.problems.map((problem) => [problem.level, problem.code, problem.at, problem.outcome, problem.say.startsWith('Work that ends as "gaveUp" at ci has no way on')])).toEqual([
      ['warning', 'badEndsHere', { node: 'ci' }, 'gaveUp', true],
    ])
  })

  it('the way in of a diagram inside is a shape work stands at: its bad outcome comes out too', () => {
    const graph = readFactory(factoryDoc([src, { id: 'door', inside: 'one' }, { id: 'end' }], [flow('e1', 'src', 'door'), flow('e2', 'door', 'end')], { one: { shapes: [{ id: 'only', outcomes: { passed: 0.5, failed: 0.5 } }], connectors: [] } }))
    expect(brief(graph.problems)).toEqual(['warning badEndsHere door failed'])
  })

  it('a shape whose call is answered by a shape with a diagram inside: what fails inside ends the visit that asked, and it is said of the asker', () => {
    const shapes: ShapeSpec[] = [{ ...src, every: 600 }, { id: 'agent', label: 'Agent' }, { id: 'checks', label: 'Checks', inside: 'in' }, { id: 'end' }]
    const asks = [flow('e1', 'src', 'agent'), { id: 'c', from: 'agent', to: 'checks', role: 'call' as const }, flow('e2', 'agent', 'end')]
    const graph = factory(shapes, asks, { in: inside })
    expect(brief(graph.problems)).toEqual(['warning badEndsHere agent failed'])
    // That is what a run does: the answer brings "failed", and the work ends at the agent, failed.
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 30_000 } }))
    const ended = run.items.filter((item) => item.parent === null && item.fate === 'failed')
    expect(ended.length).toBeGreaterThan(0)
    expect(new Set(ended.map((item) => item.outcome))).toEqual(new Set(['failed']))
    expect(new Set(ended.map((item) => run.spans.filter((span) => span.item === item.id && span.kind === 'work').at(-1)?.at))).toEqual(new Set(['agent']))
    // With a way on for it at the asker nothing is said, and a connector that waits for a good outcome is not doubted.
    const taken = factory(shapes, [...asks.slice(0, 2), flow('e2', 'agent', 'end', { on: 'passed' }), flow('e3', 'agent', 'end', { on: 'failed' })], { in: inside })
    expect(taken.problems).toEqual([])
  })

  it('a call into a shape that starts work is answered by it: what the shapes after it end with is not the answer', () => {
    const graph = factory(
      [src, { id: 'a' }, { id: 'timer', role: 'source' }, { id: 'b', laps: 2, outcomes: { passed: 0.5, failed: 0.5 } }, { id: 'end' }],
      [flow('e1', 'src', 'a'), flow('e2', 'timer', 'b'), { id: 'c', from: 'a', to: 'timer', role: 'call' }, flow('e3', 'b', 'end', { on: 'passed' }), flow('e4', 'b', 'b', { on: 'failed' }), flow('e5', 'b', 'end', { on: 'gaveUp' }), flow('e6', 'a', 'end')],
    )
    // `a` cannot end as failed: the timer answers its call, done.
    expect(graph.problems).toEqual([])
  })

  it('run alone as the main diagram, the inside says it of its own shapes', () => {
    const doc = factoryDoc([src, { id: 'ci', inside: 'in' }, { id: 'end' }], [flow('e1', 'src', 'ci'), flow('e2', 'ci', 'end')], { in: inside })
    expect(brief(readFactory(doc, { root: 'in' }).problems)).toEqual(['warning noSource build', 'warning badEndsHere unit failed', 'warning badEndsHere integration failed'])
  })
})

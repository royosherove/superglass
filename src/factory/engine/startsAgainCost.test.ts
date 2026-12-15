import { describe, expect, it } from 'vitest'
import type { Scenario, ScenarioStep } from '../../model/types'
import { countingList } from '../../testing/countingList'
import { checkScenario } from './graph'
import { simulate } from './simulate'
import { casesOf, factory, scenario } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

/**
 * What a story that starts the work again costs, held by a count and never by the clock: how often a run reads
 * the steps of its story, beside the same count for an equal story. The same figures on every machine.
 */

/** How often a pass over a story reads one of its steps: the list of its steps behind a counter. */
const stepReads = (story: Scenario, pass: (counted: Scenario) => unknown): number => {
  let reads = 0
  pass({ ...story, steps: countingList(story.steps ?? [], () => void reads++) })
  return reads
}

const STEPS = 399
const flow = (id: string, from: string, to: string): ConnectorSpec => ({ id, from, to })
const step = (id: string, edges: string[], field: boolean): ScenarioStep => ({ id, hops: edges.map((edge) => ({ edge })), say: 'Step.', ...(field ? { startsAgain: true as const } : {}) })
const told = (first: string, edges: string[], field: boolean) => scenario({ steps: [step('0', [first], false), ...Array.from({ length: STEPS }, (_, i) => step(`k${i}`, edges, field))] })

describe('the cost of a story whose steps say that the work starts again', () => {
  it('399 steps of one hop that each start a piece read the steps of the story at most ten times as often as the story of 399 pieces that a source sends', () => {
    // The equal story without the field: the shape the steps leave is a source, which sends a new piece at each
    // step. The same pieces, items and spans; the shape that is no source works on each piece first and holds it
    // until the story comes to its step, so each piece asks what it does next while it waits: an ask reads the
    // steps that leave its shape, not every step still to come.
    const drawing = (source: boolean) =>
      factory([{ id: 'dev', role: 'source', by: 'person' }, { id: 'h', takes: 1 }, { id: 'x', takes: 1, ...(source ? { role: 'source' as const } : {}) }, { id: 'z', takes: 1 }], [flow('a0', 'dev', 'h'), flow('j0', 'x', 'z')])
    const again = told('a0', ['j0'], true)
    const sent = told('a0', ['j0'], false)
    const run = simulate(drawing(false), again)
    const equal = simulate(drawing(true), sent)
    expect([run.stopped, casesOf(run).length, run.items.length, run.spans.length]).toEqual(['finished', STEPS + 1, STEPS + 1, 3 * (STEPS + 1)])
    expect([equal.stopped, casesOf(equal).length, equal.items.length, equal.spans.length]).toEqual(['finished', STEPS + 1, STEPS + 1, 3 * (STEPS + 1)])
    expect(checkScenario(drawing(false), again)).toEqual([])
    const fromSource = stepReads(sent, (story) => simulate(drawing(true), story))
    expect(stepReads(again, (story) => simulate(drawing(false), story))).toBeLessThanOrEqual(10 * fromSource)
  })

  // A step of 100 hops takes no such field (the operation refuses it and a file loses it). Handed in memory, the
  // widest story a document holds must cost what it costs without the field: counted in the reads of its steps,
  // which are the same number with the field and without.
  const H = 100
  const wide: ShapeSpec[] = [{ id: 'dev', role: 'source', by: 'person' }, { id: 'h', takes: 1, sends: 'all' }, { id: 'z', takes: 1, joins: true }, ...Array.from({ length: H }, (_, i) => ({ id: `x${i}`, takes: 1 }))]
  const wires = [flow('a0', 'dev', 'h'), ...Array.from({ length: H }, (_, i) => [flow(`s${i}`, 'h', `x${i}`), flow(`j${i}`, `x${i}`, 'z')]).flat()]
  const cases: Array<[name: string, edges: string[]]> = [
    ['joins of 100 hops', Array.from({ length: H }, (_, i) => `j${i}`)],
    ['splits of 100 hops from one shape', Array.from({ length: H }, (_, i) => `s${i}`)],
  ]
  for (const [name, edges] of cases) {
    it(`399 ${name} that say the field read the steps of the story as often as the same steps without it, the run and the check of the story`, () => {
      const graph = factory(wide, wires)
      const again = told('a0', edges, true)
      const plain = told('a0', edges, false)
      expect(stepReads(again, (story) => simulate(graph, story))).toBe(stepReads(plain, (story) => simulate(graph, story)))
      expect(stepReads(again, (story) => checkScenario(graph, story))).toBe(stepReads(plain, (story) => checkScenario(graph, story)))
      expect(simulate(graph, again).items.length).toBe(simulate(graph, plain).items.length)
    })
  }
})

describe('the cost of a story in which work waits for its turn', () => {
  it('a visit whose call waits for its step while 395 steps elsewhere each start a piece reads the steps of the story at most fifty times each', () => {
    // The story splits to an agent and to a shape that starts a piece at each of its steps. The call of the agent
    // has its step after them, so the visit of the agent asks at every move of the story which call it holds.
    const graph = factory(
      [{ id: 'dev', role: 'source', by: 'person' }, { id: 'h', takes: 1, sends: 'all' }, { id: 'agent', takes: 10 }, { id: 'tool', takes: 1 }, { id: 'x', takes: 1 }, { id: 'z', takes: 1 }],
      [flow('a0', 'dev', 'h'), flow('s0', 'h', 'agent'), flow('s1', 'h', 'x'), { id: 'c', from: 'agent', to: 'tool', role: 'call', carries: 'tool-call' }, flow('o', 'agent', 'z'), flow('j0', 'x', 'z')],
    )
    const elsewhere = Array.from({ length: STEPS - 4 }, (_, i) => step(`k${i}`, ['j0'], true))
    const story = scenario({ steps: [step('0', ['a0'], false), step('s', ['s0', 's1'], false), ...elsewhere, step('c', ['c'], false), step('o', ['o'], false)] })
    const run = simulate(graph, story)
    expect([run.stopped, casesOf(run).length, run.marks]).toEqual(['finished', STEPS - 4, []])
    expect(stepReads(story, (counted) => simulate(graph, counted))).toBeLessThanOrEqual(50 * STEPS)
  })

  it('50 lanes of a split that are told one after the other each read the steps of the story at most three times', () => {
    // No step starts the work again here: each lane waits for the step that takes it on to the join.
    const lanes = Array.from({ length: 50 }, (_, i) => i)
    const graph = factory(
      [{ id: 'dev', role: 'source', by: 'person' }, { id: 'h', takes: 1, sends: 'all' }, { id: 'z', takes: 1, joins: true }, ...lanes.map((i) => ({ id: `x${i}`, takes: 1 }))],
      [flow('a0', 'dev', 'h'), ...lanes.flatMap((i) => [flow(`s${i}`, 'h', `x${i}`), flow(`j${i}`, `x${i}`, 'z')])],
    )
    const steps = [step('0', ['a0'], false), step('s', lanes.map((i) => `s${i}`), false), ...lanes.map((i) => step(`j${i}`, [`j${i}`], false))]
    const story = scenario({ steps })
    expect(simulate(graph, story).stopped).toBe('finished')
    expect(stepReads(story, (counted) => simulate(graph, counted))).toBeLessThanOrEqual(3 * lanes.length * steps.length)
  })
})

import { describe, expect, it } from 'vitest'
import type { ScenarioStep } from '../../model/types'
import { checkScenario } from './graph'
import { simulate } from './simulate'
import { casesOf, factory, scenario } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

/**
 * What a story that starts the work again costs, by the clock. A busy machine slows a run and never speeds
 * one, so each figure is the quickest of a few runs, and each bound is a multiple of an equal story timed
 * beside it in the same process, never a number of milliseconds alone.
 */
const quickest = (run: () => void, most = 5, spend = 3000): number => {
  let best = Infinity
  const began = performance.now()
  for (let i = 0; i < most && (i === 0 || performance.now() - began < spend); i++) {
    const from = performance.now()
    run()
    best = Math.min(best, performance.now() - from)
  }
  return best
}

const STEPS = 399
const flow = (id: string, from: string, to: string): ConnectorSpec => ({ id, from, to })
const step = (id: string, edges: string[], field: boolean): ScenarioStep => ({ id, hops: edges.map((edge) => ({ edge })), say: 'Step.', ...(field ? { startsAgain: true as const } : {}) })
const told = (first: string, edges: string[], field: boolean) => scenario({ steps: [step('0', [first], false), ...Array.from({ length: STEPS }, (_, i) => step(`k${i}`, edges, field))] })

describe('the cost of a story whose steps say that the work starts again', () => {
  it('399 steps of one hop that each start a piece cost at most ten times the story of 399 pieces that a source sends', () => {
    // The equal story without the field: the shape the steps leave is a source, which sends a new piece at each
    // step. The same pieces, items and spans; the shape that is no source works on each piece first and holds it
    // until the story comes to its step. Measured: about four times. Ten leaves room for a busy machine.
    const drawing = (source: boolean) =>
      factory([{ id: 'dev', role: 'source', by: 'person' }, { id: 'h', takes: 1 }, { id: 'x', takes: 1, ...(source ? { role: 'source' as const } : {}) }, { id: 'z', takes: 1 }], [flow('a0', 'dev', 'h'), flow('j0', 'x', 'z')])
    const again = told('a0', ['j0'], true)
    const sent = told('a0', ['j0'], false)
    const run = simulate(drawing(false), again)
    const equal = simulate(drawing(true), sent)
    expect([run.stopped, casesOf(run).length, run.items.length, run.spans.length]).toEqual(['finished', STEPS + 1, STEPS + 1, 3 * (STEPS + 1)])
    expect([equal.stopped, casesOf(equal).length, equal.items.length, equal.spans.length]).toEqual(['finished', STEPS + 1, STEPS + 1, 3 * (STEPS + 1)])
    expect(checkScenario(drawing(false), again)).toEqual([])
    const withField = quickest(() => simulate(drawing(false), again), 7)
    const fromSource = quickest(() => simulate(drawing(true), sent), 7)
    expect(withField).toBeLessThan(10 * fromSource + 10)
  })

  // A step of 100 hops takes no such field (the operation refuses it and a file loses it). Handed in memory, the
  // widest story a document holds must cost what it costs without the field: three times and ten milliseconds
  // is the room of a busy machine.
  const H = 100
  const wide: ShapeSpec[] = [{ id: 'dev', role: 'source', by: 'person' }, { id: 'h', takes: 1, sends: 'all' }, { id: 'z', takes: 1, joins: true }, ...Array.from({ length: H }, (_, i) => ({ id: `x${i}`, takes: 1 }))]
  const wires = [flow('a0', 'dev', 'h'), ...Array.from({ length: H }, (_, i) => [flow(`s${i}`, 'h', `x${i}`), flow(`j${i}`, `x${i}`, 'z')]).flat()]
  const cases: Array<[name: string, edges: string[]]> = [
    ['joins of 100 hops', Array.from({ length: H }, (_, i) => `j${i}`)],
    ['splits of 100 hops from one shape', Array.from({ length: H }, (_, i) => `s${i}`)],
  ]
  for (const [name, edges] of cases) {
    it(`399 ${name} that say the field cost what the same steps cost without it, the run and the check of the story`, () => {
      const graph = factory(wide, wires)
      const again = told('a0', edges, true)
      const plain = told('a0', edges, false)
      const without = quickest(() => simulate(graph, plain))
      const withField = quickest(() => simulate(graph, again))
      expect(withField).toBeLessThan(3 * without + 10)
      const checked = quickest(() => checkScenario(graph, plain), 3)
      const checkedField = quickest(() => checkScenario(graph, again), 3)
      expect(checkedField).toBeLessThan(3 * checked + 10)
      expect(simulate(graph, again).items.length).toBe(simulate(graph, plain).items.length)
    })
  }
})
